const CONNECTIONS = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [0, 9], [9, 10], [10, 11], [11, 12],
  [0, 13], [13, 14], [14, 15], [15, 16],
  [0, 17], [17, 18], [18, 19], [19, 20],
  [5, 9], [9, 13], [13, 17],
];

/**
 * Draws synchronized 2D hand skeleton landmarks and palm anchor reticle onto a transparent overlay canvas.
 */
export class SkeletonOverlay {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.enabled = true;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.clear();
    }
  }

  resize(width, height, dpr = window.devicePixelRatio || 1) {
    this.canvas.width = Math.round(width * dpr);
    this.canvas.height = Math.round(height * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  clear() {
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }

  draw(hands, coordinateMapper, stateSnapshot) {
    this.clear();
    if (!this.enabled || !hands || hands.length === 0) return;

    const ctx = this.ctx;
    ctx.save();

    hands.forEach((hand, hIdx) => {
      const pts = hand.landmarks.map((lm) => {
        const sn = coordinateMapper.videoToScreenNorm(lm.x, lm.y);
        return coordinateMapper.screenNormToPixels(sn.x, sn.y);
      });

      const isPrimary = hIdx === 0;
      ctx.strokeStyle = isPrimary ? 'rgba(125, 211, 252, 0.85)' : 'rgba(253, 186, 116, 0.85)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';

      // Bone connections
      ctx.beginPath();
      for (const [a, b] of CONNECTIONS) {
        ctx.moveTo(pts[a].x, pts[a].y);
        ctx.lineTo(pts[b].x, pts[b].y);
      }
      ctx.stroke();

      // Landmark joints
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        const isTip = i === 4 || i === 8 || i === 12 || i === 16 || i === 20;
        ctx.beginPath();
        ctx.arc(p.x, p.y, isTip ? 4.5 : 3.0, 0, Math.PI * 2);
        ctx.fillStyle = isTip ? '#ffffff' : (isPrimary ? '#38bdf8' : '#fb923c');
        ctx.fill();
      }

      // Palm anchor reticle
      const centerPx = coordinateMapper.screenNormToPixels(
        hand.anchor.centerScreen.x,
        hand.anchor.centerScreen.y
      );
      ctx.beginPath();
      ctx.arc(centerPx.x, centerPx.y, 12, 0, Math.PI * 2);
      ctx.strokeStyle = isPrimary ? 'rgba(255, 77, 79, 0.92)' : 'rgba(253, 186, 116, 0.8)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(centerPx.x, centerPx.y, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#ff4d4f';
      ctx.fill();

      // Label posture near wrist (staggered per hand to prevent overlap when palms are close)
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.fillStyle = isPrimary ? 'rgba(224, 242, 254, 0.95)' : 'rgba(255, 237, 213, 0.95)';
      const labelOffsetX = isPrimary ? -56 : 14;
      const labelOffsetY = isPrimary ? 22 : 38;
      ctx.fillText(
        `${isPrimary ? '主手' : '副手'} · ${hand.classification.posture}`,
        pts[0].x + labelOffsetX,
        pts[0].y + labelOffsetY
      );
    });

    // Draw warmth indicator ring if melting
    if (stateSnapshot && stateSnapshot.warmth > 0.05 && hands[0]) {
      const c = coordinateMapper.screenNormToPixels(
        hands[0].anchor.centerScreen.x,
        hands[0].anchor.centerScreen.y
      );
      ctx.beginPath();
      ctx.arc(c.x, c.y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * stateSnapshot.warmth);
      ctx.strokeStyle = '#fb923c';
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    ctx.restore();
  }
}
