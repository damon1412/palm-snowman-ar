import * as THREE from 'three';

function createSnowBumpTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 180 + Math.floor(Math.random() * 75);
    img.data[i] = v;
    img.data[i + 1] = v;
    img.data[i + 2] = v;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 3);
  return tex;
}

function createShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 6, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(15, 32, 58, 0.45)');
  g.addColorStop(0.55, 'rgba(15, 32, 58, 0.16)');
  g.addColorStop(1, 'rgba(15, 32, 58, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(canvas);
}

function elasticPop(t) {
  if (t <= 0) return 0;
  if (t >= 1) return 1;
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

/**
 * 3D Procedural Snowman Rig with sequential 3-snowball drop, squash & stretch,
 * detachable carrot nose, expressive faces, scarf/hat/twig-arm animation, and melt physics.
 */
export class SnowmanRig {
  constructor(scene, snowParticles) {
    this.scene = scene;
    this.particles = snowParticles;

    this.root = new THREE.Group();
    this.root.visible = false;
    this.root.renderOrder = 1;
    this.scene.add(this.root);

    this.spinGroup = new THREE.Group();
    this.root.add(this.spinGroup);

    this.bumpTex = createSnowBumpTexture();
    this.shadowTex = createShadowTexture();

    this.materials = [];
    this._buildRig();

    // Dynamic state
    this.opacity = 0;
    this.spinAngle = 0;
    this.spinVel = 0;
    this.bounceY = 0;
    this.bounceVel = 0;
    this.leanX = 0;
    this.leanZ = 0;
    this.leanVelX = 0;
    this.leanVelZ = 0;
    this.dodgeX = 0;
    this.dodgeZ = 0;

    // Squash & stretch springs per ball
    this.squash = [
      { y: 1, vel: 0 },
      { y: 1, vel: 0 },
      { y: 1, vel: 0 },
    ];

    // Drop timeline flags so impact particles fire exactly once per landing
    this.landed = [false, false, false];
    this.accPopped = false;

    // Blinking
    this.blinkTimer = 2.4;
    this.isBlinking = false;

    // Expression & detached nose
    this.expression = 'happy'; // 'happy' | 'shock' | 'panic'
    this.expressionTimer = 0;
    this.noseDetached = false;
    this.noseTimer = 0;
    this.noseFlight = {
      pos: new THREE.Vector3(),
      vel: new THREE.Vector3(),
      rot: new THREE.Euler(),
    };

    // Temp vectors for world particle emission
    this._tmpWorld = new THREE.Vector3();
  }

  _regMat(mat, baseOpacity = 1) {
    mat.userData.baseOpacity = baseOpacity;
    mat.transparent = true;
    this.materials.push(mat);
    return mat;
  }

  _buildRig() {
    const snowMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xf8fbff,
      roughness: 0.72,
      metalness: 0.02,
      bumpMap: this.bumpTex,
      bumpScale: 0.012,
      emissive: 0x16263d,
      emissiveIntensity: 0.16,
    }));

    const scarfMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xe63946,
      roughness: 0.65,
      metalness: 0.04,
      emissive: 0x3b0a10,
      emissiveIntensity: 0.18,
    }));

    const hatCuffMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xfdf8f0,
      roughness: 0.85,
      metalness: 0.0,
      emissive: 0x22201d,
      emissiveIntensity: 0.12,
    }));

    const coalMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0x1c212b,
      roughness: 0.4,
      metalness: 0.08,
    }));

    const carrotMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xff7b29,
      roughness: 0.55,
      metalness: 0.04,
      emissive: 0x451a03,
      emissiveIntensity: 0.15,
    }));

    const twigMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0x6b4423,
      roughness: 0.88,
      metalness: 0.02,
    }));

    const blushMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xff8fa3,
      roughness: 0.8,
      emissive: 0x5c1826,
      emissiveIntensity: 0.15,
    }));

    const puddleMat = this._regMat(new THREE.MeshStandardMaterial({
      color: 0xa5d8ff,
      roughness: 0.18,
      metalness: 0.15,
    }), 0.72);

    const shadowMat = this._regMat(new THREE.MeshBasicMaterial({
      map: this.shadowTex,
      transparent: true,
      depthWrite: false,
    }), 0.85);

    // Contact shadow on palm
    this.shadowMesh = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.72), shadowMat);
    this.shadowMesh.rotation.x = -Math.PI / 2;
    this.shadowMesh.position.y = 0.005;
    this.spinGroup.add(this.shadowMesh);

    // Melt puddle
    this.puddleMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.02, 24), puddleMat);
    this.puddleMesh.position.y = 0.01;
    this.puddleMesh.scale.set(0.01, 1, 0.01);
    this.puddleMesh.visible = false;
    this.spinGroup.add(this.puddleMesh);

    // 1. Base snowball (Large)
    this.basePivot = new THREE.Group();
    this.spinGroup.add(this.basePivot);
    this.baseMesh = new THREE.Mesh(new THREE.SphereGeometry(0.25, 28, 22), snowMat);
    this.baseMesh.position.y = 0.245;
    this.basePivot.add(this.baseMesh);

    // 2. Torso snowball (Medium)
    this.torsoPivot = new THREE.Group();
    this.torsoPivot.position.y = 0.41;
    this.spinGroup.add(this.torsoPivot);
    this.torsoMesh = new THREE.Mesh(new THREE.SphereGeometry(0.185, 26, 20), snowMat);
    this.torsoMesh.position.y = 0.155;
    this.torsoPivot.add(this.torsoMesh);

    // Coal buttons
    this.buttonsGroup = new THREE.Group();
    this.torsoPivot.add(this.buttonsGroup);
    const btnGeo = new THREE.SphereGeometry(0.022, 12, 10);
    [0.09, 0.16, 0.23].forEach((by, idx) => {
      const btn = new THREE.Mesh(btnGeo, coalMat);
      const zOff = Math.sqrt(Math.max(0.01, 0.185 * 0.185 - Math.pow(by - 0.155, 2)));
      btn.position.set(0, by, zOff + 0.008);
      btn.scale.setScalar(1 - idx * 0.05);
      this.buttonsGroup.add(btn);
    });

    // Twig arms
    this.leftArmPivot = this._buildTwigArm(twigMat, -1);
    this.leftArmPivot.position.set(-0.165, 0.21, 0.02);
    this.torsoPivot.add(this.leftArmPivot);

    this.rightArmPivot = this._buildTwigArm(twigMat, 1);
    this.rightArmPivot.position.set(0.165, 0.21, 0.02);
    this.torsoPivot.add(this.rightArmPivot);

    // Red scarf
    this.scarfGroup = new THREE.Group();
    this.scarfGroup.position.y = 0.325;
    this.torsoPivot.add(this.scarfGroup);
    const scarfRing = new THREE.Mesh(new THREE.TorusGeometry(0.138, 0.036, 14, 28), scarfMat);
    scarfRing.rotation.x = Math.PI / 2;
    this.scarfGroup.add(scarfRing);

    this.scarfTail = new THREE.Group();
    this.scarfTail.position.set(0.085, -0.01, 0.125);
    const tailMesh = new THREE.Mesh(new THREE.BoxGeometry(0.062, 0.17, 0.024), scarfMat);
    tailMesh.position.y = -0.085;
    this.scarfTail.add(tailMesh);
    this.scarfTail.rotation.z = 0.22;
    this.scarfTail.rotation.x = -0.18;
    this.scarfGroup.add(this.scarfTail);

    // 3. Head snowball (Small)
    this.headPivot = new THREE.Group();
    this.headPivot.position.y = 0.74;
    this.spinGroup.add(this.headPivot);
    this.headMesh = new THREE.Mesh(new THREE.SphereGeometry(0.142, 24, 18), snowMat);
    this.headMesh.position.y = 0.13;
    this.headPivot.add(this.headMesh);

    // Face features
    this.faceGroup = new THREE.Group();
    this.faceGroup.position.set(0, 0.13, 0);
    this.headPivot.add(this.faceGroup);

    // Eyes (normal + shocked + panic)
    const eyeGeo = new THREE.SphereGeometry(0.018, 12, 10);
    this.eyeL = new THREE.Mesh(eyeGeo, coalMat);
    this.eyeL.position.set(-0.048, 0.032, 0.128);
    this.eyeR = new THREE.Mesh(eyeGeo, coalMat);
    this.eyeR.position.set(0.048, 0.032, 0.128);
    this.faceGroup.add(this.eyeL, this.eyeR);

    // Panic > < eyes (hidden by default)
    this.panicEyes = new THREE.Group();
    this.panicEyes.visible = false;
    const barGeo = new THREE.BoxGeometry(0.032, 0.008, 0.01);
    const makeChevron = (x, dir) => {
      const g = new THREE.Group();
      g.position.set(x, 0.032, 0.134);
      const b1 = new THREE.Mesh(barGeo, coalMat);
      b1.rotation.z = dir * 0.45;
      b1.position.y = 0.006;
      const b2 = new THREE.Mesh(barGeo, coalMat);
      b2.rotation.z = -dir * 0.45;
      b2.position.y = -0.006;
      g.add(b1, b2);
      return g;
    };
    this.panicEyes.add(makeChevron(-0.048, -1), makeChevron(0.048, 1));
    this.faceGroup.add(this.panicEyes);

    // Cheeks
    const cheekGeo = new THREE.SphereGeometry(0.022, 10, 8);
    const cheekL = new THREE.Mesh(cheekGeo, blushMat);
    cheekL.scale.set(1.2, 0.75, 0.5);
    cheekL.position.set(-0.075, -0.01, 0.112);
    const cheekR = new THREE.Mesh(cheekGeo, blushMat);
    cheekR.scale.set(1.2, 0.75, 0.5);
    cheekR.position.set(0.075, -0.01, 0.112);
    this.faceGroup.add(cheekL, cheekR);

    // Smile dots
    this.smileGroup = new THREE.Group();
    const dotGeo = new THREE.SphereGeometry(0.009, 8, 8);
    for (let i = -2; i <= 2; i++) {
      const d = new THREE.Mesh(dotGeo, coalMat);
      const angle = i * 0.22;
      d.position.set(Math.sin(angle) * 0.045, -0.038 + Math.abs(i) * 0.005, 0.131 - Math.abs(i) * 0.005);
      this.smileGroup.add(d);
    }
    this.faceGroup.add(this.smileGroup);

    // Shocked O mouth
    this.shockMouth = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.006, 8, 16), coalMat);
    this.shockMouth.position.set(0, -0.042, 0.132);
    this.shockMouth.visible = false;
    this.faceGroup.add(this.shockMouth);

    // Carrot nose
    this.nosePivot = new THREE.Group();
    this.nosePivot.position.set(0, 0.005, 0.135);
    this.headPivot.add(this.nosePivot);
    const noseMesh = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.125, 14), carrotMat);
    noseMesh.rotation.x = Math.PI / 2;
    noseMesh.position.z = 0.06;
    noseMesh.position.y = 0.13;
    this.nosePivot.add(noseMesh);

    // Detached flying carrot nose clone
    this.flyingNose = new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.125, 14), carrotMat);
    this.flyingNose.visible = false;
    this.spinGroup.add(this.flyingNose);

    // Pom-pom knit hat
    this.hatGroup = new THREE.Group();
    this.hatGroup.position.set(0, 0.245, -0.01);
    this.hatGroup.rotation.z = -0.14;
    this.hatGroup.rotation.x = -0.12;
    this.headPivot.add(this.hatGroup);

    const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.112, 0.028, 12, 24), hatCuffMat);
    cuff.rotation.x = Math.PI / 2;
    this.hatGroup.add(cuff);

    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.112, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.56),
      scarfMat
    );
    dome.position.y = 0.01;
    dome.scale.set(1, 1.35, 1);
    this.hatGroup.add(dome);

    const pom = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), hatCuffMat);
    pom.position.y = 0.165;
    this.hatGroup.add(pom);

    // Set initial renderOrder on all child meshes
    this.root.traverse((obj) => {
      if (obj.isMesh) {
        obj.renderOrder = obj === this.shadowMesh ? 1 : 2;
      }
    });
  }

  _buildTwigArm(mat, side) {
    const pivot = new THREE.Group();
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.014, 0.21, 8), mat);
    main.rotation.z = side * -Math.PI * 0.34;
    main.position.set(side * 0.095, 0.04, 0);
    pivot.add(main);

    const twig1 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.065, 6), mat);
    twig1.rotation.z = side * -0.25;
    twig1.position.set(side * 0.165, 0.095, 0.01);
    pivot.add(twig1);

    const twig2 = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.008, 0.055, 6), mat);
    twig2.rotation.z = side * -1.45;
    twig2.position.set(side * 0.175, 0.05, -0.01);
    pivot.add(twig2);

    return pivot;
  }

  _setAccessoriesScale(sScarf, sArms, sButtons, sFace, sNose, sHat) {
    this.scarfGroup.scale.setScalar(sScarf);
    this.leftArmPivot.scale.setScalar(sArms);
    this.rightArmPivot.scale.setScalar(sArms);
    this.buttonsGroup.scale.setScalar(sButtons);
    this.faceGroup.scale.setScalar(sFace);
    this.nosePivot.scale.setScalar(this.noseDetached ? 0 : sNose);
    this.hatGroup.scale.setScalar(sHat);
  }

  _triggerSquash(idx, impulse) {
    this.squash[idx].vel += impulse;
  }

  handleEvent(ev) {
    if (ev.type === 'START_DROP') {
      this.landed = [false, false, false];
      this.accPopped = false;
      this.noseDetached = false;
      this.flyingNose.visible = false;
      this.expression = 'happy';
      this.spinAngle = 0;
      this.spinVel = 0;
      this.dodgeX = 0;
      this.dodgeZ = 0;
      this.squash.forEach((s) => {
        s.y = 1;
        s.vel = 0;
      });
    } else if (ev.type === 'FIST_PUFF') {
      this._emitLocalBurst(new THREE.Vector3(0, 0.45, 0), 22, 1.4, 0.9);
      this._triggerSquash(0, -4.5);
      this._triggerSquash(1, -3.5);
    } else if (ev.type === 'POKE') {
      this.expression = 'shock';
      this.expressionTimer = 1.4;
      const dx = ev.dirX || (Math.random() > 0.5 ? 1 : -1);
      this.dodgeX = THREE.MathUtils.clamp(dx * 2.2, -0.18, 0.18);
      this.leanVelZ = -this.dodgeX * 22;
      this._triggerSquash(2, -4.2);
      this._emitLocalBurst(new THREE.Vector3(0, 0.85, 0.12), 16, 1.2, 0.8);

      if (ev.zone === 'nose' && !this.noseDetached) {
        this.noseDetached = true;
        this.noseTimer = 1.6;
        this.flyingNose.visible = true;
        this.noseFlight.pos.set(0, 0.87, 0.2);
        this.noseFlight.vel.set((Math.random() - 0.5) * 1.1, 1.45, 1.35);
        this.noseFlight.rot.set(Math.PI / 2, 0, 0);
      }
    }
  }

  _emitLocalBurst(localPos, count, speed, upwardBias, isSteam = false) {
    this._tmpWorld.copy(localPos);
    this.spinGroup.localToWorld(this._tmpWorld);
    this.particles.emitSnowBurst(this._tmpWorld, count, speed, upwardBias, isSteam);
  }

  update(dt, time, anchorPos, anchorQuat, gestureSnapshot) {
    const safeDt = Math.min(Math.max(dt, 1e-4), 0.05);

    if (gestureSnapshot.events) {
      for (const ev of gestureSnapshot.events) {
        this.handleEvent(ev);
      }
    }

    const op = gestureSnapshot.opacity;
    if (op <= 0.01 || gestureSnapshot.state === 'WAITING') {
      this.root.visible = false;
      return;
    }

    this.root.visible = true;
    this.root.position.copy(anchorPos);
    this.root.quaternion.copy(anchorQuat);

    // Apply global opacity to all materials
    for (const mat of this.materials) {
      mat.opacity = mat.userData.baseOpacity * op;
    }

    // Update squash & stretch springs
    for (let i = 0; i < 3; i++) {
      const s = this.squash[i];
      const force = (1 - s.y) * 165 - s.vel * 12;
      s.vel += force * safeDt;
      s.y = THREE.MathUtils.clamp(s.y + s.vel * safeDt, 0.45, 1.45);
    }

    // ---------------------------------------------------------
    // ENTRANCE DROP ANIMATION
    // ---------------------------------------------------------
    if (gestureSnapshot.state === 'ENTERING') {
      const t = gestureSnapshot.enterTimer;
      const g = 24.0;

      // Ball 1: 0.00 -> 0.30s fall
      const t1 = t / 0.30;
      if (t1 < 1) {
        const y1 = 2.4 * (1 - t1 * t1);
        this.basePivot.visible = true;
        this.basePivot.position.y = y1;
        this.basePivot.scale.set(0.92, 1.12, 0.92);
        this.shadowMesh.scale.setScalar(0.35 + t1 * 0.65);
      } else {
        if (!this.landed[0]) {
          this.landed[0] = true;
          this._triggerSquash(0, -7.2);
          this._emitLocalBurst(new THREE.Vector3(0, 0.06, 0), 22, 1.6, 1.0);
        }
        this.basePivot.visible = true;
        this.basePivot.position.y = 0;
        const sy0 = this.squash[0].y;
        const sxz0 = 1 / Math.sqrt(sy0);
        this.basePivot.scale.set(sxz0, sy0, sxz0);
        this.shadowMesh.scale.setScalar(1.0);
      }

      // Ball 2: 0.36 -> 0.68s fall
      if (t < 0.36) {
        this.torsoPivot.visible = false;
      } else {
        this.torsoPivot.visible = true;
        const t2 = (t - 0.36) / 0.32;
        const targetY2 = 0.41 * this.squash[0].y;
        if (t2 < 1) {
          this.torsoPivot.position.y = targetY2 + 2.5 * (1 - t2 * t2);
          this.torsoPivot.scale.set(0.92, 1.12, 0.92);
        } else {
          if (!this.landed[1]) {
            this.landed[1] = true;
            this._triggerSquash(1, -6.8);
            this._triggerSquash(0, -2.6);
            this._emitLocalBurst(new THREE.Vector3(0, 0.44, 0), 20, 1.45, 0.95);
          }
          this.torsoPivot.position.y = targetY2;
          const sy1 = this.squash[1].y;
          const sxz1 = 1 / Math.sqrt(sy1);
          this.torsoPivot.scale.set(sxz1, sy1, sxz1);
        }
      }

      // Ball 3: 0.72 -> 1.06s fall
      if (t < 0.72) {
        this.headPivot.visible = false;
      } else {
        this.headPivot.visible = true;
        const t3 = (t - 0.72) / 0.34;
        const targetY3 = 0.41 * this.squash[0].y + 0.33 * this.squash[1].y;
        if (t3 < 1) {
          this.headPivot.position.y = targetY3 + 2.6 * (1 - t3 * t3);
          this.headPivot.scale.set(0.92, 1.12, 0.92);
        } else {
          if (!this.landed[2]) {
            this.landed[2] = true;
            this._triggerSquash(2, -6.2);
            this._triggerSquash(1, -2.2);
            this._emitLocalBurst(new THREE.Vector3(0, 0.78, 0), 18, 1.35, 0.9);
          }
          this.headPivot.position.y = targetY3;
          const sy2 = this.squash[2].y;
          const sxz2 = 1 / Math.sqrt(sy2);
          this.headPivot.scale.set(sxz2, sy2, sxz2);
        }
      }

      // Accessories pop-in after 3rd ball settles (1.16 -> 1.90s)
      const popT = (t - 1.16) / 0.28;
      this._setAccessoriesScale(
        elasticPop(popT),
        elasticPop(popT - 0.22),
        elasticPop(popT - 0.42),
        elasticPop(popT - 0.62),
        elasticPop(popT - 0.85),
        elasticPop(popT - 1.08)
      );
      const hatPop = Math.max(0, Math.min(1, popT - 1.08));
      this.hatGroup.position.y = 0.245 + (1 - hatPop) * 0.25;

      this.spinGroup.position.set(0, 0, 0);
      this.spinGroup.rotation.set(0, 0, 0);
      return;
    }

    // ---------------------------------------------------------
    // ASSEMBLED INTERACTIVE STATES
    // ---------------------------------------------------------
    this.basePivot.visible = true;
    this.torsoPivot.visible = true;
    this.headPivot.visible = true;
    this._setAccessoriesScale(1, 1, 1, 1, 1, 1);

    // Breathing
    const breath = Math.sin(time * 2.8) * 0.025;

    // Blinking
    this.blinkTimer -= safeDt;
    if (this.blinkTimer <= 0) {
      if (!this.isBlinking) {
        this.isBlinking = true;
        this.blinkTimer = 0.13;
      } else {
        this.isBlinking = false;
        this.blinkTimer = 2.4 + Math.random() * 2.2;
      }
    }

    // Expression timer
    if (this.expressionTimer > 0) {
      this.expressionTimer -= safeDt;
      if (this.expressionTimer <= 0) {
        this.expression = 'happy';
      }
    }

    // Detached flying carrot nose physics
    if (this.noseDetached) {
      this.noseTimer -= safeDt;
      this.noseFlight.vel.y -= 5.8 * safeDt;
      this.noseFlight.pos.addScaledVector(this.noseFlight.vel, safeDt);
      if (this.noseFlight.pos.y < 0.05) {
        this.noseFlight.pos.y = 0.05;
        this.noseFlight.vel.y = Math.abs(this.noseFlight.vel.y) * 0.45;
        this.noseFlight.vel.x *= 0.7;
        this.noseFlight.vel.z *= 0.7;
      }
      this.flyingNose.position.copy(this.noseFlight.pos);
      this.flyingNose.rotation.x += 9 * safeDt;
      this.flyingNose.rotation.z += 7 * safeDt;
      if (this.noseTimer <= 0) {
        this.noseDetached = false;
        this.flyingNose.visible = false;
        this.nosePivot.scale.setScalar(1);
        this._triggerSquash(2, 3.2);
      }
    }

    // Posture offsets
    let targetCurl = 0;
    if (gestureSnapshot.state === 'FIST_PINCH') {
      targetCurl = 1;
    }

    // Wave bounce & spin
    const wave = gestureSnapshot.waveIntensity || 0;
    if (wave > 0.2) {
      this.spinVel = THREE.MathUtils.lerp(this.spinVel, wave * 9.5, safeDt * 5);
      this.bounceY = Math.abs(Math.sin(time * (8 + wave * 6))) * (0.08 + wave * 0.22);
      if (Math.random() < wave * 0.45) {
        this._emitLocalBurst(new THREE.Vector3(0, 0.55, 0), 2, 0.9, 0.5);
      }
    } else {
      this.spinVel *= Math.exp(-5 * safeDt);
      this.bounceY *= Math.exp(-10 * safeDt);
    }
    this.spinAngle += this.spinVel * safeDt;
    if (wave <= 0.15 && Math.abs(this.spinVel) < 0.2) {
      // Gently return facing front
      const wrapped = ((this.spinAngle + Math.PI) % (Math.PI * 2)) - Math.PI;
      this.spinAngle = THREE.MathUtils.lerp(wrapped, 0, safeDt * 3.5);
    }

    // Inertia lean opposite hand velocity
    const targetLeanZ = THREE.MathUtils.clamp(-gestureSnapshot.velocity.x * 0.16, -0.42, 0.42);
    const targetLeanX = THREE.MathUtils.clamp(gestureSnapshot.velocity.y * 0.12, -0.32, 0.32);
    this.leanVelZ += ((targetLeanZ - this.leanZ) * 90 - this.leanVelZ * 10) * safeDt;
    this.leanVelX += ((targetLeanX - this.leanX) * 90 - this.leanVelX * 10) * safeDt;
    this.leanZ += this.leanVelZ * safeDt;
    this.leanX += this.leanVelX * safeDt;

    // Dodge spring return
    this.dodgeX *= Math.exp(-6 * safeDt);

    // Warmth melt factor
    const melt = gestureSnapshot.warmth || 0;
    if (melt > 0.18 && Math.random() < melt * 0.35) {
      this._emitLocalBurst(new THREE.Vector3(0, 0.35 * (1 - melt * 0.6), 0), 1, 0.45, 0.65, true);
    }

    // Apply melt + curl + squash onto snowballs
    const baseScaleY = this.squash[0].y * (1 - targetCurl * 0.34) * (1 - melt * 0.72) * (1 + breath * 0.4);
    const baseScaleXZ = (1 / Math.sqrt(Math.max(0.25, this.squash[0].y))) * (1 + targetCurl * 0.18) * (1 + melt * 0.58);
    this.basePivot.position.y = 0;
    this.basePivot.scale.set(baseScaleXZ, Math.max(0.18, baseScaleY), baseScaleXZ);

    const torsoScaleY = this.squash[1].y * (1 - targetCurl * 0.25) * (1 - melt * 0.55) * (1 + breath);
    const torsoScaleXZ = (1 / Math.sqrt(Math.max(0.25, this.squash[1].y))) * (1 + targetCurl * 0.14) * (1 + melt * 0.25);
    this.torsoPivot.position.y = 0.41 * baseScaleY - targetCurl * 0.10 - melt * 0.12;
    this.torsoPivot.scale.set(torsoScaleXZ, Math.max(0.22, torsoScaleY), torsoScaleXZ);

    const headScale = Math.max(0.32, 1 - melt * 0.48);
    this.headPivot.position.y = this.torsoPivot.position.y + 0.33 * torsoScaleY - targetCurl * 0.08 - melt * 0.08;
    this.headPivot.scale.set(
      (1 / Math.sqrt(this.squash[2].y)) * headScale,
      this.squash[2].y * headScale,
      (1 / Math.sqrt(this.squash[2].y)) * headScale
    );

    // Puddle visibility
    if (melt > 0.08) {
      this.puddleMesh.visible = true;
      const pScale = 0.4 + melt * 1.45;
      this.puddleMesh.scale.set(pScale, 1, pScale);
    } else {
      this.puddleMesh.visible = false;
    }

    // Twig arm pose: hug head on curl/fist, wave during spin, gentle idle sway
    if (targetCurl > 0.5) {
      this.leftArmPivot.rotation.set(-0.4, 0, -1.25);
      this.rightArmPivot.rotation.set(-0.4, 0, 1.25);
    } else {
      const sway = Math.sin(time * 3.2) * 0.12 + Math.sin(time * 12) * wave * 0.45;
      this.leftArmPivot.rotation.set(0, 0, sway);
      this.rightArmPivot.rotation.set(0, 0, -sway);
    }

    // Scarf tail flutter
    this.scarfTail.rotation.z = 0.22 + this.leanZ * 0.9 + Math.sin(time * 5 + wave * 6) * (0.06 + wave * 0.25);

    // Hat droop on curl/melt
    this.hatGroup.position.y = 0.245 - melt * 0.04;
    this.hatGroup.rotation.x = -0.12 + targetCurl * 0.32 + this.leanX * 0.5;
    this.hatGroup.rotation.z = -0.14 + this.leanZ * 0.6;

    // Face expression switching
    const panic = targetCurl > 0.5;
    const shock = this.expression === 'shock' && !panic;
    this.panicEyes.visible = panic;
    this.eyeL.visible = !panic;
    this.eyeR.visible = !panic;
    this.smileGroup.visible = !shock && !panic;
    this.shockMouth.visible = shock || panic;

    const blinkY = this.isBlinking ? 0.1 : 1.0;
    const eyeScale = shock ? 1.48 : 1.0;
    this.eyeL.scale.set(eyeScale, eyeScale * blinkY, eyeScale);
    this.eyeR.scale.set(eyeScale, eyeScale * blinkY, eyeScale);

    // Spin, bounce, dodge, lean
    this.spinGroup.position.set(this.dodgeX, this.bounceY, this.dodgeZ);
    this.spinGroup.rotation.set(this.leanX, this.spinAngle, this.leanZ);
    this.shadowMesh.scale.setScalar(Math.max(0.45, 1 - this.bounceY * 1.1) * (1 + melt * 0.5));
  }
}
