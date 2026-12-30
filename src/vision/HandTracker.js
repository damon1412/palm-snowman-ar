import { FilesetResolver, HandLandmarker } from '@mediapipe/tasks-vision';

/**
 * Wraps MediaPipe Tasks Vision HandLandmarker using locally bundled WASM and .task model.
 */
export class HandTracker {
  constructor() {
    this.landmarker = null;
    this.ready = false;
    this.delegate = 'GPU';
    this.lastTimestampMs = -1;
  }

  /**
   * Initializes HandLandmarker from local /wasm and /models/hand_landmarker.task.
   */
  async init(onStatus) {
    if (this.ready && this.landmarker) return;

    onStatus?.('正在加载手部追踪模型…');
    const assetBase = new URL('./', window.location.href).href;
    const vision = await FilesetResolver.forVisionTasks(`${assetBase}wasm`);

    const baseOptions = {
      modelAssetPath: `${assetBase}models/hand_landmarker.task`,
    };

    try {
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'GPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.52,
        minHandPresenceConfidence: 0.52,
        minTrackingConfidence: 0.52,
      });
      this.delegate = 'GPU';
    } catch (gpuErr) {
      console.warn('GPU delegate unavailable, falling back to CPU:', gpuErr);
      this.landmarker = await HandLandmarker.createFromOptions(vision, {
        baseOptions: { ...baseOptions, delegate: 'CPU' },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.52,
        minHandPresenceConfidence: 0.52,
        minTrackingConfidence: 0.52,
      });
      this.delegate = 'CPU';
    }

    this.ready = true;
    onStatus?.(`手部模型就绪 (${this.delegate})`);
  }

  /**
   * Detects hands in the current video frame.
   * @param {HTMLVideoElement} video
   * @param {number} timestampMs
   */
  detect(video, timestampMs) {
    if (!this.ready || !this.landmarker || !video || video.readyState < 2) {
      return null;
    }

    // Ensure strictly increasing timestamps for MediaPipe VIDEO mode
    const ts = Math.max(Math.floor(timestampMs), this.lastTimestampMs + 1);
    this.lastTimestampMs = ts;

    try {
      return this.landmarker.detectForVideo(video, ts);
    } catch (err) {
      console.warn('Hand detection frame error:', err);
      return null;
    }
  }

  dispose() {
    if (this.landmarker) {
      this.landmarker.close();
      this.landmarker = null;
    }
    this.ready = false;
  }
}
