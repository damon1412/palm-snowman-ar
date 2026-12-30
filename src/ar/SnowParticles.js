import * as THREE from 'three';

function createSnowflakeTexture() {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(232, 246, 255, 0.85)');
  grad.addColorStop(1, 'rgba(232, 246, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Manages both ambient falling snow and burst snow/steam particles in 3D space.
 */
export class SnowParticles {
  constructor(scene) {
    this.scene = scene;
    this.sprite = createSnowflakeTexture();
    this.snowEnabled = true;

    // 1. Ambient snowfall
    this.ambientCount = 260;
    const ambPos = new Float32Array(this.ambientCount * 3);
    this.ambientVel = [];
    for (let i = 0; i < this.ambientCount; i++) {
      ambPos[i * 3] = (Math.random() - 0.5) * 9.0;
      ambPos[i * 3 + 1] = (Math.random() - 0.5) * 6.5;
      ambPos[i * 3 + 2] = -1.2 - Math.random() * 5.0;
      this.ambientVel.push({
        vy: -(0.35 + Math.random() * 0.55),
        vx: (Math.random() - 0.5) * 0.18,
        phase: Math.random() * Math.PI * 2,
      });
    }
    const ambGeo = new THREE.BufferGeometry();
    ambGeo.setAttribute('position', new THREE.BufferAttribute(ambPos, 3));
    const ambMat = new THREE.PointsMaterial({
      size: 0.085,
      map: this.sprite,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.ambientPoints = new THREE.Points(ambGeo, ambMat);
    this.ambientPoints.renderOrder = 3;
    this.scene.add(this.ambientPoints);

    // 2. Burst particles (snow splashes, fist puffs, melt steam)
    this.maxBurst = 220;
    this.burstPool = [];
    const burstPos = new Float32Array(this.maxBurst * 3);
    const burstCol = new Float32Array(this.maxBurst * 3);
    for (let i = 0; i < this.maxBurst; i++) {
      burstPos[i * 3 + 1] = -999;
      burstCol[i * 3] = 1;
      burstCol[i * 3 + 1] = 1;
      burstCol[i * 3 + 2] = 1;
      this.burstPool.push({
        active: false,
        life: 0,
        maxLife: 1,
        x: 0,
        y: -999,
        z: 0,
        vx: 0,
        vy: 0,
        vz: 0,
        gravity: 3.5,
      });
    }

    const burstGeo = new THREE.BufferGeometry();
    burstGeo.setAttribute('position', new THREE.BufferAttribute(burstPos, 3));
    burstGeo.setAttribute('color', new THREE.BufferAttribute(burstCol, 3));
    const burstMat = new THREE.PointsMaterial({
      size: 0.095,
      map: this.sprite,
      transparent: true,
      opacity: 0.95,
      vertexColors: true,
      depthWrite: false,
      blending: THREE.NormalBlending,
    });
    this.burstPoints = new THREE.Points(burstGeo, burstMat);
    this.burstPoints.renderOrder = 4;
    this.burstPoints.frustumCulled = false;
    this.scene.add(this.burstPoints);
  }

  setSnowEnabled(enabled) {
    this.snowEnabled = Boolean(enabled);
    this.ambientPoints.visible = this.snowEnabled;
  }

  /**
   * Emits a radial splash of snow particles around a 3D world point.
   */
  emitSnowBurst(origin, count = 24, speed = 1.6, upwardBias = 1.1, isSteam = false) {
    let spawned = 0;
    for (let i = 0; i < this.maxBurst && spawned < count; i++) {
      const p = this.burstPool[i];
      if (p.active) continue;
      p.active = true;
      p.life = 0;
      p.maxLife = isSteam ? 0.65 + Math.random() * 0.45 : 0.45 + Math.random() * 0.45;
      p.x = origin.x + (Math.random() - 0.5) * 0.14;
      p.y = origin.y + (Math.random() - 0.5) * 0.08;
      p.z = origin.z + (Math.random() - 0.5) * 0.14;

      const theta = Math.random() * Math.PI * 2;
      const radial = (0.35 + Math.random() * 0.75) * speed;
      p.vx = Math.cos(theta) * radial;
      p.vz = Math.sin(theta) * radial;
      p.vy = (0.3 + Math.random() * 0.9) * upwardBias;
      p.gravity = isSteam ? -0.45 : 3.2;

      const colAttr = this.burstPoints.geometry.attributes.color;
      if (isSteam) {
        colAttr.setXYZ(i, 1.0, 0.88, 0.76);
      } else {
        colAttr.setXYZ(i, 0.94 + Math.random() * 0.06, 0.97 + Math.random() * 0.03, 1.0);
      }
      spawned++;
    }
    this.burstPoints.geometry.attributes.color.needsUpdate = true;
  }

  update(dt, time) {
    const safeDt = Math.min(dt, 0.05);

    if (this.snowEnabled) {
      const pos = this.ambientPoints.geometry.attributes.position;
      for (let i = 0; i < this.ambientCount; i++) {
        const v = this.ambientVel[i];
        let x = pos.getX(i) + (v.vx + Math.sin(time * 1.4 + v.phase) * 0.12) * safeDt;
        let y = pos.getY(i) + v.vy * safeDt;
        if (y < -3.3) {
          y = 3.3;
          x = (Math.random() - 0.5) * 9.0;
        }
        pos.setXY(i, x, y);
      }
      pos.needsUpdate = true;
    }

    const bPos = this.burstPoints.geometry.attributes.position;
    let dirty = false;
    for (let i = 0; i < this.maxBurst; i++) {
      const p = this.burstPool[i];
      if (!p.active) continue;
      dirty = true;
      p.life += safeDt;
      if (p.life >= p.maxLife) {
        p.active = false;
        bPos.setXYZ(i, 0, -999, 0);
        continue;
      }
      p.vy -= p.gravity * safeDt;
      p.x += p.vx * safeDt;
      p.y += p.vy * safeDt;
      p.z += p.vz * safeDt;
      bPos.setXYZ(i, p.x, p.y, p.z);
    }
    if (dirty) {
      bPos.needsUpdate = true;
    }
  }
}
