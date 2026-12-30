/**
 * Gesture State Machine for the Palm Snowman AR experience.
 *
 * States:
 *  - WAITING: No active snowman; waiting for open palm reach-out
 *  - ENTERING: 3 snowballs dropping sequentially + accessories pop-in
 *  - IDLE: Open palm breathing & blinking idle
 *  - FIST_PINCH: Curled up / hugging head in panic with snow puff
 *  - WAVE: Fast palm movement triggering bounce, spin & inertia wobble
 *  - POKE: Finger poke / tap collision reaction (dodge, face swap, nose pop-off)
 *  - WARMTH_MELT: (Optional) Two palms clasped / rubbing -> warmth accumulation & melt
 */
export class GestureStateMachine {
  constructor() {
    this.state = 'WAITING';
    this.hasAssembled = false;
    this.enterTimer = 0;
    this.enterDuration = 1.92;

    this.openPalmHoldTimer = 0;
    this.lostTimer = 0;
    this.graceDuration = 0.2;
    this.fadeDuration = 0.45;
    this.resetTimeout = 0.85;

    this.opacity = 0;
    this.hasAnchor = false;

    // Velocity & waving
    this.prevCenter = null;
    this.velocity = { x: 0, y: 0 };
    this.speed = 0;
    this.waveIntensity = 0;

    // Poke cooldown & state
    this.pokeCooldown = 0;
    this.pokeTimer = 0;
    this.lastPokeZone = null;

    // Two-palm warmth / melt extension
    this.warmth = 0;
    this.isMelting = false;
    this.wasMelted = false;
    this.prevTwoPalmDist = null;

    // Track primary hand continuity
    this.lastPrimaryScreen = null;

    // Pending one-shot events consumed by SnowmanRig / SnowParticles
    this.events = [];
  }

  replayDrop() {
    this.hasAssembled = false;
    this.enterTimer = 0;
    this.warmth = 0;
    this.isMelting = false;
    this.wasMelted = false;
    if (this.hasAnchor) {
      this.state = 'ENTERING';
      this.events.push({ type: 'START_DROP' });
    } else {
      this.state = 'WAITING';
    }
  }

  consumeEvents() {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  /**
   * Triggers a poke interaction from either 2nd-hand index finger or pointer tap.
   * @param {'nose'|'head'|'body'} zone
   * @param {number} dirX - push direction X in screen space
   * @param {number} dirY - push direction Y in screen space
   */
  triggerPoke(zone = 'nose', dirX = 0, dirY = 0) {
    if (this.pokeCooldown > 0 || !this.hasAssembled || this.state === 'ENTERING') return false;
    this.pokeCooldown = 0.55;
    this.pokeTimer = 1.4;
    this.lastPokeZone = zone;
    this.events.push({ type: 'POKE', zone, dirX, dirY });
    return true;
  }

  /**
   * Analyzes a single hand's 21 landmarks to classify posture.
   */
  classifyHand(landmarks, worldLandmarks) {
    const pts = worldLandmarks && worldLandmarks.length === 21 ? worldLandmarks : landmarks;

    const dist = (a, b) => Math.hypot(
      pts[a].x - pts[b].x,
      pts[a].y - pts[b].y,
      (pts[a].z || 0) - (pts[b].z || 0)
    );

    const palmScale = Math.max(dist(0, 9), 1e-4);

    // Finger extension checks: tip farther from wrist than PIP joint
    const indexExt = dist(8, 0) > dist(6, 0) * 1.16 && dist(8, 5) > palmScale * 0.42;
    const middleExt = dist(12, 0) > dist(10, 0) * 1.16 && dist(12, 9) > palmScale * 0.45;
    const ringExt = dist(16, 0) > dist(14, 0) * 1.16 && dist(16, 13) > palmScale * 0.42;
    const pinkyExt = dist(20, 0) > dist(18, 0) * 1.14 && dist(20, 17) > palmScale * 0.35;

    const extCount = [indexExt, middleExt, ringExt, pinkyExt].filter(Boolean).length;
    const pinchDist = dist(4, 8) / palmScale;

    let posture = 'NEUTRAL';
    if (extCount >= 3 && pinchDist > 0.36) {
      posture = 'OPEN_PALM';
    } else if (extCount === 0) {
      posture = 'FIST';
    } else if (pinchDist < 0.34 && extCount <= 2) {
      posture = 'PINCH';
    } else if (indexExt && !middleExt && !ringExt && !pinkyExt) {
      posture = 'INDEX_POINT';
    } else if (pinchDist < 0.38) {
      posture = 'PINCH';
    }

    return {
      posture,
      extCount,
      pinchDist,
      indexExt,
      palmScale,
    };
  }

  /**
   * Advances state machine for the current frame.
   * @param {Array} hands - array of { landmarks, worldLandmarks, handedness, anchor, classification }
   * @param {number} dt - frame delta seconds
   */
  update(hands, dt) {
    const safeDt = Math.min(Math.max(dt, 1e-4), 0.1);
    this.pokeCooldown = Math.max(0, this.pokeCooldown - safeDt);
    this.pokeTimer = Math.max(0, this.pokeTimer - safeDt);

    if (!hands || hands.length === 0) {
      this.lostTimer += safeDt;
      this.openPalmHoldTimer = 0;
      this.prevCenter = null;
      this.prevTwoPalmDist = null;
      this.speed *= Math.exp(-8 * safeDt);
      this.waveIntensity *= Math.exp(-5 * safeDt);

      // Anti-flicker grace + inertia fade-out
      if (this.hasAnchor) {
        if (this.lostTimer <= this.graceDuration) {
          this.opacity = 1;
        } else {
          const fadeT = (this.lostTimer - this.graceDuration) / this.fadeDuration;
          this.opacity = Math.max(0, 1 - fadeT);
        }
      }

      // If hand retracted past resetTimeout, allow re-triggering drop on next reach-out
      if (this.lostTimer >= this.resetTimeout) {
        this.hasAnchor = false;
        this.lastPrimaryScreen = null;
        this.hasAssembled = false;
        this.enterTimer = 0;
        this.warmth = 0;
        this.isMelting = false;
        this.wasMelted = false;
        this.state = 'WAITING';
      }

      return this.getSnapshot();
    }

    // At least one hand detected
    this.lostTimer = 0;
    this.hasAnchor = true;
    this.opacity = Math.min(1, this.opacity + safeDt * 12);

    // Choose primary hand (closest to previous primary screen position, or first hand)
    let primaryIdx = 0;
    if (this.lastPrimaryScreen && hands.length > 1) {
      let bestDist = Infinity;
      for (let i = 0; i < hands.length; i++) {
        const c = hands[i].anchor.centerScreen;
        const d = Math.hypot(c.x - this.lastPrimaryScreen.x, c.y - this.lastPrimaryScreen.y);
        if (d < bestDist) {
          bestDist = d;
          primaryIdx = i;
        }
      }
    }

    const primary = hands[primaryIdx];
    const secondary = hands.length > 1 ? hands[1 - primaryIdx] : null;
    const center = primary.anchor.centerScreen;
    this.lastPrimaryScreen = { x: center.x, y: center.y };

    // Velocity calculation (in viewport-heights per second)
    if (this.prevCenter) {
      const vx = (center.x - this.prevCenter.x) / safeDt;
      const vy = (center.y - this.prevCenter.y) / safeDt;
      this.velocity.x = this.velocity.x * 0.55 + vx * 0.45;
      this.velocity.y = this.velocity.y * 0.55 + vy * 0.45;
      this.speed = Math.hypot(this.velocity.x, this.velocity.y);
    } else {
      this.speed = 0;
    }
    this.prevCenter = { x: center.x, y: center.y };

    // Update waving intensity
    if (this.speed > 0.72) {
      const targetWave = Math.min(1, (this.speed - 0.55) / 1.8);
      this.waveIntensity = Math.max(this.waveIntensity, targetWave);
    } else {
      this.waveIntensity *= Math.exp(-2.6 * safeDt);
    }

    const posture = primary.classification.posture;

    // 1. Check Entrance Trigger (Reach out open palm)
    if (!this.hasAssembled) {
      if (this.state !== 'ENTERING') {
        if (posture === 'OPEN_PALM') {
          this.openPalmHoldTimer += safeDt;
          if (this.openPalmHoldTimer >= 0.08) {
            this.state = 'ENTERING';
            this.enterTimer = 0;
            this.events.push({ type: 'START_DROP' });
          }
        } else {
          this.openPalmHoldTimer = Math.max(0, this.openPalmHoldTimer - safeDt * 2);
        }
      }

      if (this.state === 'ENTERING') {
        this.enterTimer += safeDt;
        if (this.enterTimer >= this.enterDuration) {
          this.hasAssembled = true;
          this.state = 'IDLE';
          this.events.push({ type: 'ASSEMBLED' });
        }
      }
      return this.getSnapshot(primary, secondary);
    }

    // 2. Two-palm warmth / rub melting extension
    let twoPalmsClose = false;
    if (secondary) {
      const c2 = secondary.anchor.centerScreen;
      const palmDist = Math.hypot(center.x - c2.x, center.y - c2.y);
      const threshold = Math.max(0.18, primary.anchor.apparentPalmSize * 1.35);
      twoPalmsClose = palmDist < threshold;

      if (twoPalmsClose) {
        let rubSpeed = 0;
        if (this.prevTwoPalmDist !== null) {
          rubSpeed = Math.abs(palmDist - this.prevTwoPalmDist) / safeDt;
        }
        this.prevTwoPalmDist = palmDist;
        const heatRate = 0.38 + Math.min(0.9, rubSpeed * 1.2);
        this.warmth = Math.min(1, this.warmth + heatRate * safeDt);
        this.isMelting = this.warmth > 0.15;
        if (this.warmth > 0.85) {
          this.wasMelted = true;
        }
      } else {
        this.prevTwoPalmDist = palmDist;
      }
    } else {
      this.prevTwoPalmDist = null;
    }

    if (!twoPalmsClose) {
      if (this.warmth > 0) {
        this.warmth = Math.max(0, this.warmth - safeDt * 0.55);
        if (this.warmth <= 0.05) {
          this.isMelting = false;
          if (this.wasMelted) {
            // Re-stack when palms separate after melting!
            this.wasMelted = false;
            this.replayDrop();
            return this.getSnapshot(primary, secondary);
          }
        }
      }
    }

    // 3. Second-hand index finger poke collision check (in screen space)
    if (secondary && !twoPalmsClose && secondary.classification.posture === 'INDEX_POINT') {
      const tipScreen = secondary.indexTipScreen;
      if (tipScreen) {
        const palmSz = primary.anchor.apparentPalmSize;
        // Snowman occupies region above palm center: head ~0.95*palmSz above, body ~0.45*palmSz above
        const noseTarget = { x: center.x, y: center.y - palmSz * 0.92 };
        const bodyTarget = { x: center.x, y: center.y - palmSz * 0.48 };

        const dNose = Math.hypot(tipScreen.x - noseTarget.x, tipScreen.y - noseTarget.y);
        const dBody = Math.hypot(tipScreen.x - bodyTarget.x, tipScreen.y - bodyTarget.y);
        const hitRadius = Math.max(0.065, palmSz * 0.42);

        if (dNose < hitRadius) {
          this.triggerPoke('nose', noseTarget.x - tipScreen.x, noseTarget.y - tipScreen.y);
        } else if (dBody < hitRadius) {
          this.triggerPoke('body', bodyTarget.x - tipScreen.x, bodyTarget.y - tipScreen.y);
        }
      }
    }

    // 4. Primary gesture priority selection
    if (this.isMelting && this.warmth > 0.22) {
      this.state = 'WARMTH_MELT';
    } else if (this.pokeTimer > 0) {
      this.state = 'POKE';
    } else if (posture === 'FIST' || posture === 'PINCH') {
      if (this.state !== 'FIST_PINCH') {
        this.events.push({ type: 'FIST_PUFF', posture });
      }
      this.state = 'FIST_PINCH';
    } else if (this.waveIntensity > 0.24) {
      this.state = 'WAVE';
    } else {
      this.state = 'IDLE';
    }

    return this.getSnapshot(primary, secondary);
  }

  getSnapshot(primary = null, secondary = null) {
    return {
      state: this.state,
      hasAssembled: this.hasAssembled,
      enterTimer: this.enterTimer,
      enterDuration: this.enterDuration,
      opacity: this.opacity,
      hasAnchor: this.hasAnchor,
      speed: this.speed,
      velocity: { ...this.velocity },
      waveIntensity: this.waveIntensity,
      warmth: this.warmth,
      isMelting: this.isMelting,
      posture: primary?.classification?.posture || 'NONE',
      handCount: primary ? (secondary ? 2 : 1) : 0,
      events: this.consumeEvents(),
    };
  }
}
