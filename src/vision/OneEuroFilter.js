import * as THREE from 'three';

/**
 * One-Euro low-pass adaptive filter for low-latency jitter removal.
 */
export class OneEuroFilter {
  constructor(minCutoff = 1.6, beta = 0.04, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
    this.xPrev = null;
    this.dxPrev = 0;
  }

  alpha(cutoff, dt) {
    const tau = 1.0 / (2 * Math.PI * cutoff);
    return 1.0 / (1.0 + tau / Math.max(dt, 1e-4));
  }

  filter(x, dt) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.dxPrev = 0;
      return x;
    }
    const clampedDt = Math.max(dt, 1e-4);
    const dx = (x - this.xPrev) / clampedDt;
    const aD = this.alpha(this.dCutoff, clampedDt);
    const dxHat = aD * dx + (1 - aD) * this.dxPrev;
    const cutoff = this.minCutoff + this.beta * Math.abs(dxHat);
    const a = this.alpha(cutoff, clampedDt);
    const xHat = a * x + (1 - a) * this.xPrev;
    this.xPrev = xHat;
    this.dxPrev = dxHat;
    return xHat;
  }

  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
}

/**
 * 3D Vector One-Euro filter for smooth AR anchor translation.
 */
export class OneEuroVector3 {
  constructor(minCutoff = 2.2, beta = 0.45, dCutoff = 1.0) {
    this.fx = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fy = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.fz = new OneEuroFilter(minCutoff, beta, dCutoff);
    this.value = new THREE.Vector3();
  }

  filter(vec, dt) {
    this.value.set(
      this.fx.filter(vec.x, dt),
      this.fy.filter(vec.y, dt),
      this.fz.filter(vec.z, dt)
    );
    return this.value;
  }

  reset() {
    this.fx.reset();
    this.fy.reset();
    this.fz.reset();
  }
}

/**
 * Adaptive SLERP filter for smooth, tremor-free 3D orientation.
 */
export class AdaptiveQuaternionFilter {
  constructor(minRate = 7.0, maxRate = 24.0) {
    this.minRate = minRate;
    this.maxRate = maxRate;
    this.current = new THREE.Quaternion();
    this.initialized = false;
  }

  filter(target, dt) {
    if (!this.initialized) {
      this.current.copy(target);
      this.initialized = true;
      return this.current;
    }
    const dot = Math.min(1, Math.max(-1, Math.abs(this.current.dot(target))));
    const angle = 2 * Math.acos(dot);
    const rate = THREE.MathUtils.lerp(
      this.minRate,
      this.maxRate,
      THREE.MathUtils.clamp(angle / 0.5, 0, 1)
    );
    const alpha = 1 - Math.exp(-rate * Math.max(dt, 1e-4));
    this.current.slerp(target, alpha);
    return this.current;
  }

  reset() {
    this.initialized = false;
  }
}
