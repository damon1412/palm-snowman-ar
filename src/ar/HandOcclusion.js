import * as THREE from 'three';

const HAND_CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

/**
 * Provides basic depth occlusion & layer inspection for real hand vs. 3D snowman.
 * Modes:
 *  - 'off': Snowman renders cleanly on top of video without depth masking
 *  - 'on': Writes real hand bone/palm geometry to the Z-buffer (colorWrite: false) so
 *          fingers crossing in front of the snowman naturally occlude it
 *  - 'inspect': Visualizes the occlusion depth mask & renderOrder layers in translucent cyan
 */
export class HandOcclusion {
  constructor(scene) {
    this.mode = 'on'; // 'off' | 'on' | 'inspect'
    this.group = new THREE.Group();
    this.group.renderOrder = 0; // Renders BEFORE snowman (renderOrder = 1)
    scene.add(this.group);

    this.depthMaterial = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      colorWrite: false,
      depthWrite: true,
      depthTest: true,
      transparent: false,
      opacity: 0.35,
    });

    this.inspectMaterial = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      colorWrite: true,
      depthWrite: true,
      depthTest: true,
      transparent: true,
      opacity: 0.38,
      wireframe: false,
    });

    // Create 2 hand occlusion proxies (up to 2 hands)
    this.handProxies = [this._createProxy(), this._createProxy()];
    for (const proxy of this.handProxies) {
      this.group.add(proxy.root);
    }

    this._vA = new THREE.Vector3();
    this._vB = new THREE.Vector3();
    this._mid = new THREE.Vector3();
    this._dir = new THREE.Vector3();
    this._up = new THREE.Vector3(0, 1, 0);
    this._quat = new THREE.Quaternion();
  }

  _createProxy() {
    const root = new THREE.Group();
    root.visible = false;

    const jointGeo = new THREE.SphereGeometry(0.042, 10, 8);
    const boneGeo = new THREE.CylinderGeometry(0.032, 0.032, 1, 8);

    const joints = [];
    for (let i = 0; i < 21; i++) {
      const m = new THREE.Mesh(jointGeo, this.depthMaterial);
      m.renderOrder = 0;
      root.add(m);
      joints.push(m);
    }

    const bones = [];
    for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
      const m = new THREE.Mesh(boneGeo, this.depthMaterial);
      m.renderOrder = 0;
      root.add(m);
      bones.push(m);
    }

    const palmGeo = new THREE.BufferGeometry();
    palmGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(5 * 3), 3));
    palmGeo.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4]);
    const palmSlab = new THREE.Mesh(palmGeo, this.depthMaterial);
    palmSlab.renderOrder = 0;
    palmSlab.frustumCulled = false;
    root.add(palmSlab);

    return { root, joints, bones, palmSlab };
  }

  setMode(mode) {
    this.mode = mode;
    const activeMat = mode === 'inspect' ? this.inspectMaterial : this.depthMaterial;
    activeMat.side = THREE.DoubleSide;
    for (const proxy of this.handProxies) {
      for (const j of proxy.joints) j.material = activeMat;
      for (const b of proxy.bones) b.material = activeMat;
      proxy.palmSlab.material = activeMat;
    }
    this.group.visible = mode !== 'off';
  }

  /**
   * Updates 3D occlusion meshes aligned to the anchor and camera-space worldLandmarks.
   */
  update(hands, primaryAnchorWorldPos, coordinateMapper) {
    if (this.mode === 'off' || !hands || hands.length === 0) {
      for (const p of this.handProxies) p.root.visible = false;
      return;
    }

    for (let h = 0; h < this.handProxies.length; h++) {
      const proxy = this.handProxies[h];
      const hand = hands[h];
      if (!hand) {
        proxy.root.visible = false;
        continue;
      }

      proxy.root.visible = true;
      const wlm = hand.worldLandmarks && hand.worldLandmarks.length === 21
        ? hand.worldLandmarks
        : hand.landmarks;
      const scale = hand.anchor.worldToArScale;
      const anchorPos = h === 0 && primaryAnchorWorldPos ? primaryAnchorWorldPos : hand.anchor.worldPos;

      // Compute palm center in worldLandmarks space so proxy aligns precisely with anchorPos
      const palmIds = [0, 5, 9, 13, 17];
      const wCenter = new THREE.Vector3();
      const tmp = new THREE.Vector3();
      for (const id of palmIds) {
        coordinateMapper.landmarkToThreeDir(wlm[id], tmp);
        wCenter.add(tmp);
      }
      wCenter.divideScalar(palmIds.length);

      const pts = [];
      for (let i = 0; i < 21; i++) {
        coordinateMapper.landmarkToThreeDir(wlm[i], tmp);
        tmp.sub(wCenter).multiplyScalar(scale);
        // Push slightly behind snowman contact plane by -0.06 so palm doesn't clip bottom of snowman,
        // while fingers curling forward (+Z) naturally occlude the snowman!
        tmp.z -= 0.06;
        tmp.add(anchorPos);
        pts.push(tmp.clone());
        proxy.joints[i].position.copy(tmp);
      }

      for (let i = 0; i < HAND_CONNECTIONS.length; i++) {
        const [a, b] = HAND_CONNECTIONS[i];
        this._vA.copy(pts[a]);
        this._vB.copy(pts[b]);
        this._mid.addVectors(this._vA, this._vB).multiplyScalar(0.5);
        this._dir.subVectors(this._vB, this._vA);
        const len = Math.max(this._dir.length(), 1e-4);
        this._dir.normalize();
        this._quat.setFromUnitVectors(this._up, this._dir);

        const bone = proxy.bones[i];
        bone.position.copy(this._mid);
        bone.quaternion.copy(this._quat);
        bone.scale.set(1, len, 1);
      }

      // Update dynamic palm polygon vertices (landmarks 0, 5, 9, 13, 17)
      const palmPosAttr = proxy.palmSlab.geometry.attributes.position;
      const palmOrder = [0, 5, 9, 13, 17];
      for (let k = 0; k < palmOrder.length; k++) {
        const p = pts[palmOrder[k]];
        palmPosAttr.setXYZ(k, p.x, p.y, p.z - 0.02);
      }
      palmPosAttr.needsUpdate = true;
    }
  }
}
