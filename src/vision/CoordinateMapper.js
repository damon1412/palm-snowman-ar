import * as THREE from 'three';

/**
 * Synchronizes raw video coordinates, CSS object-fit: cover cropping,
 * front/rear horizontal mirroring, 2D skeleton overlay, and 3D Three.js world space.
 */
export class CoordinateMapper {
  constructor() {
    this.videoWidth = 1280;
    this.videoHeight = 720;
    this.viewportWidth = window.innerWidth;
    this.viewportHeight = window.innerHeight;
    this.mirrored = false;

    this._v0 = new THREE.Vector3();
    this._v5 = new THREE.Vector3();
    this._v9 = new THREE.Vector3();
    this._v17 = new THREE.Vector3();
    this._fingerUp = new THREE.Vector3();
    this._across = new THREE.Vector3();
    this._palmNormal = new THREE.Vector3();
    this._snowmanUp = new THREE.Vector3();
    this._right = new THREE.Vector3();
    this._forward = new THREE.Vector3();
    this._mat = new THREE.Matrix4();
  }

  setDimensions(videoWidth, videoHeight, viewportWidth, viewportHeight, mirrored) {
    if (videoWidth > 0) this.videoWidth = videoWidth;
    if (videoHeight > 0) this.videoHeight = videoHeight;
    if (viewportWidth > 0) this.viewportWidth = viewportWidth;
    if (viewportHeight > 0) this.viewportHeight = viewportHeight;
    this.mirrored = Boolean(mirrored);
  }

  /**
   * Maps a normalized MediaPipe image landmark (x, y in [0, 1] of raw video)
   * into normalized screen space [0, 1], accounting for object-fit: cover and horizontal mirroring.
   */
  videoToScreenNorm(vx, vy) {
    const va = this.videoWidth / this.videoHeight;
    const ca = this.viewportWidth / this.viewportHeight;

    let sx = vx;
    let sy = vy;

    if (va > ca) {
      // Video is wider than viewport: cropped horizontally
      sx = (vx - 0.5) * (va / ca) + 0.5;
    } else {
      // Video is taller than viewport: cropped vertically
      sy = (vy - 0.5) * (ca / va) + 0.5;
    }

    if (this.mirrored) {
      sx = 1.0 - sx;
    }

    return { x: sx, y: sy };
  }

  /**
   * Converts screen normalized coordinates [0, 1] to viewport pixel coordinates.
   */
  screenNormToPixels(sx, sy) {
    return {
      x: sx * this.viewportWidth,
      y: sy * this.viewportHeight,
    };
  }

  /**
   * Projects a screen normalized point onto a Three.js world plane at distance `depth` along -Z.
   */
  screenNormToWorld(sx, sy, depth, camera, target = new THREE.Vector3()) {
    const ndcX = sx * 2 - 1;
    const ndcY = -(sy * 2 - 1);
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const halfH = depth * Math.tan(fovRad * 0.5);
    const halfW = halfH * (this.viewportWidth / this.viewportHeight);
    target.set(ndcX * halfW, ndcY * halfH, -depth);
    return target;
  }

  /**
   * Converts a MediaPipe 3D landmark (image-space or worldLandmarks) into Three.js camera space:
   * +X right (flipped when mirrored), +Y up, +Z toward viewer.
   */
  landmarkToThreeDir(lm, target = new THREE.Vector3()) {
    const mirrorSign = this.mirrored ? -1 : 1;
    target.set(mirrorSign * lm.x, -lm.y, -lm.z);
    return target;
  }

  /**
   * Computes full 3D anchor pose (position, scale, orientation, palm basis) from MediaPipe hand landmarks.
   * Ensures left/right motion matches screen coordinates identically in both front-mirrored and rear-unmirrored modes.
   */
  computePalmAnchor(landmarks, worldLandmarks, handednessLabel, camera) {
    const ca = this.viewportWidth / this.viewportHeight;

    // 1. Palm center in screen-normalized coordinates (average of wrist + 4 MCP knuckles)
    const palmIndices = [0, 5, 9, 13, 17];
    let sumX = 0;
    let sumY = 0;
    for (const idx of palmIndices) {
      const p = this.videoToScreenNorm(landmarks[idx].x, landmarks[idx].y);
      sumX += p.x;
      sumY += p.y;
    }
    const centerScreen = {
      x: sumX / palmIndices.length,
      y: sumY / palmIndices.length,
    };

    // 2. Apparent palm size in aspect-corrected viewport-height units
    const p0 = this.videoToScreenNorm(landmarks[0].x, landmarks[0].y);
    const p5 = this.videoToScreenNorm(landmarks[5].x, landmarks[5].y);
    const p9 = this.videoToScreenNorm(landmarks[9].x, landmarks[9].y);
    const p17 = this.videoToScreenNorm(landmarks[17].x, landmarks[17].y);

    const palmHeight = Math.hypot((p9.x - p0.x) * ca, p9.y - p0.y);
    const palmWidth = Math.hypot((p5.x - p17.x) * ca, p5.y - p17.y);
    const apparentPalmSize = Math.max(palmHeight, palmWidth * 1.12);

    // 3. Convert apparent palm size into camera depth Z so snowman scales naturally with hand distance
    const fovRad = THREE.MathUtils.degToRad(camera.fov);
    const refSnowmanHeight = 1.08;
    // Target snowman visual height ≈ 1.65x apparent palm span
    const desiredScreenFrac = THREE.MathUtils.clamp(apparentPalmSize * 1.65, 0.12, 0.72);
    const depth = THREE.MathUtils.clamp(
      refSnowmanHeight / (2 * desiredScreenFrac * Math.tan(fovRad * 0.5)),
      1.35,
      7.2
    );

    const worldPos = this.screenNormToWorld(centerScreen.x, centerScreen.y, depth, camera);

    // 4. Compute 3D palm orientation from metric worldLandmarks (or image landmarks fallback)
    const src = worldLandmarks && worldLandmarks.length === 21 ? worldLandmarks : landmarks;
    this.landmarkToThreeDir(src[0], this._v0);
    this.landmarkToThreeDir(src[5], this._v5);
    this.landmarkToThreeDir(src[9], this._v9);
    this.landmarkToThreeDir(src[17], this._v17);

    // Finger direction (wrist -> middle knuckle)
    this._fingerUp.subVectors(this._v9, this._v0).normalize();
    // Across palm (pinky -> index knuckle)
    this._across.subVectors(this._v5, this._v17).normalize();

    // Palmar normal candidate
    this._palmNormal.crossVectors(this._across, this._fingerUp).normalize();

    // Correct sign using handedness + mirror state, and also guard against dorsal flip when holding tray
    // In raw (unmirrored) MediaPipe coords, "Left" label has palm facing camera when cross(index-wrist, pinky-wrist) points +Z
    const mirrorSign = this.mirrored ? -1 : 1;
    const handSign = handednessLabel === 'Left' ? 1 : -1;
    if (mirrorSign * handSign < 0) {
      this._palmNormal.negate();
    }

    // Blend upright-palm pose (webcam facing hand) vs horizontal-tray pose (looking down onto palm):
    // When palm normal points significantly up (+Y), snowman stands perpendicular to palm normal;
    // When hand is vertical facing camera, snowman stands aligned with finger direction (matching roll tilt).
    const trayFactor = THREE.MathUtils.smoothstep(Math.abs(this._palmNormal.y), 0.35, 0.78);
    const uprightAxis = this._fingerUp.y >= -0.15
      ? this._fingerUp.clone()
      : this._fingerUp.clone().negate();

    const normalTarget = this._palmNormal.y >= -0.1
      ? this._palmNormal.clone()
      : new THREE.Vector3(this._palmNormal.x, Math.abs(this._palmNormal.y), this._palmNormal.z).normalize();

    this._snowmanUp.copy(uprightAxis).lerp(normalTarget, trayFactor).normalize();

    // Forward axis faces toward camera with subtle yaw follow from palm normal
    const targetForward = new THREE.Vector3(
      THREE.MathUtils.clamp(this._palmNormal.x * 0.55, -0.55, 0.55),
      0.08,
      1.0
    ).normalize();

    // Orthonormal basis (Right, Up, Forward)
    this._right.crossVectors(this._snowmanUp, targetForward);
    if (this._right.lengthSq() < 1e-4) {
      this._right.set(1, 0, 0);
    } else {
      this._right.normalize();
    }
    this._forward.crossVectors(this._right, this._snowmanUp).normalize();

    this._mat.makeBasis(this._right, this._snowmanUp, this._forward);
    const quaternion = new THREE.Quaternion().setFromRotationMatrix(this._mat);

    // Offset snowman base slightly forward/up onto the palm surface
    const palmOffset = new THREE.Vector3(0, 0.04, 0.14);
    worldPos.add(palmOffset);

    // Metric scale factor to align 21 worldLandmarks (in meters) with 3D snowman space
    const metricPalmWidth = this._v5.distanceTo(this._v17);
    const worldToArScale = metricPalmWidth > 1e-4 ? 0.42 / metricPalmWidth : 4.5;

    return {
      centerScreen,
      apparentPalmSize,
      depth,
      worldPos,
      quaternion,
      palmNormal: this._palmNormal.clone(),
      snowmanUp: this._snowmanUp.clone(),
      worldToArScale,
      palmWidthPx: palmWidth * this.viewportHeight,
    };
  }
}
