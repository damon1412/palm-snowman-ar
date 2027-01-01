/**
 * Manages webcam lifecycle, front/back camera switching, automatic fallback,
 * and mirror-state synchronization.
 */
export class CameraManager {
  /**
   * @param {HTMLVideoElement} videoElement
   */
  constructor(videoElement) {
    this.video = videoElement;
    this.stream = null;
    this.desiredFacing = 'environment'; // Default preference: rear camera
    this.activeFacing = 'environment';
    this.mirrored = false;
    this.activeDeviceId = null;
    this.activeLabel = '';
    this.isRunning = false;
  }

  /**
   * Starts the camera stream, preferring `desiredFacing` ('environment' or 'user')
   * and falling back gracefully to any available camera.
   * @param {'environment'|'user'} [facing]
   * @returns {Promise<{facing: 'environment'|'user', mirrored: boolean, label: string, fellBack: boolean}>}
   */
  async start(facing = this.desiredFacing) {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      throw new Error('当前浏览器不支持摄像头访问（请在 HTTPS 或 localhost 环境下打开）。');
    }

    this.desiredFacing = facing;
    this.stop();
    const session = this.session;
    const check = () => {
      if (session !== this.session) throw new DOMException('Camera cancelled', 'AbortError');
    };

    let stream = null;
    let fellBack = false;

    const baseVideo = {
      width: { ideal: 1280 },
      height: { ideal: 720 },
      frameRate: { ideal: 30, max: 60 },
    };

    // 1. Try exact facingMode first so we know immediately if the requested lens exists
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        video: { ...baseVideo, facingMode: { exact: facing } },
        audio: false,
      });
    } catch (err) {
      // If user explicitly denied permission or hardware is busy, abort immediately
      if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
        throw new Error('摄像头权限被拒绝，请在浏览器地址栏中允许摄像头访问后重试。');
      }
      check();
      fellBack = true;

      // 2. Fallback: try enumerating devices and picking a different deviceId if switching
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        check();
        const videoDevices = devices.filter((d) => d.kind === 'videoinput');

        if (videoDevices.length > 1 && this.activeDeviceId) {
          const currentIdx = videoDevices.findIndex((d) => d.deviceId === this.activeDeviceId);
          const nextDevice = videoDevices[(currentIdx + 1) % videoDevices.length];
          if (nextDevice && nextDevice.deviceId) {
            stream = await navigator.mediaDevices.getUserMedia({
              video: { ...baseVideo, deviceId: { exact: nextDevice.deviceId } },
              audio: false,
            });
          }
        }
      } catch {
        // Ignore and continue to generic fallback
      }

      // 3. Fallback: ideal facingMode
      if (!stream) {
        check();
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { ...baseVideo, facingMode: { ideal: facing } },
            audio: false,
          });
        } catch {
          check();
          // 4. Ultimate fallback: any available video camera
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }
      }
    }

    if (session !== this.session) {
      stream.getTracks().forEach(track => track.stop());
      check();
    }
    this.stream = stream;
    this.video.srcObject = stream;
    this.video.playsInline = true;
    this.video.muted = true;

    try {
      await new Promise((resolve, reject) => {
        const onLoaded = () => {
          cleanup();
          resolve();
        };
        const onError = () => {
          cleanup();
          reject(new Error('视频流加载失败，请检查摄像头是否被其他应用占用。'));
        };
        const cleanup = () => {
          this.cancelLoad = null;
          clearTimeout(timeout);
          this.video.removeEventListener('loadedmetadata', onLoaded);
          this.video.removeEventListener('error', onError);
        };
        const timeout = setTimeout(onError, 12000);
        this.cancelLoad = onError;
        if (this.video.readyState >= 1) {
          onLoaded();
        } else {
          this.video.addEventListener('loadedmetadata', onLoaded);
          this.video.addEventListener('error', onError);
        }
      });

      check();
      await this.video.play();
      check();
    } catch (error) {
      if (session === this.session) this.stop();
      throw error;
    }

    const track = stream.getVideoTracks()[0];
    const settings = track?.getSettings ? track.getSettings() : {};
    this.activeDeviceId = settings.deviceId || null;
    this.activeLabel = track?.label || '默认摄像头';

    // Determine actual facing mode and mirror policy:
    // Front ('user') -> mirrored = true (mirror-like selfie intuition)
    // Back ('environment') -> mirrored = false (natural world view)
    if (settings.facingMode === 'user' || settings.facingMode === 'environment') {
      this.activeFacing = settings.facingMode;
    } else if (!fellBack) {
      this.activeFacing = facing;
    } else {
      const lower = this.activeLabel.toLowerCase();
      if (lower.includes('back') || lower.includes('rear') || lower.includes('environment')) {
        this.activeFacing = 'environment';
      } else {
        // Desktop webcams or single-camera fallbacks default to front-facing mirrored behavior
        this.activeFacing = 'user';
      }
    }

    this.mirrored = this.activeFacing === 'user';
    this.applyVideoMirror();
    this.isRunning = true;

    return {
      facing: this.activeFacing,
      mirrored: this.mirrored,
      label: this.activeLabel,
      fellBack,
    };
  }

  /**
   * Switches between front ('user') and back ('environment') cameras.
   */
  async switchCamera() {
    const nextFacing = this.activeFacing === 'environment' ? 'user' : 'environment';
    const prevDeviceId = this.activeDeviceId;
    const result = await this.start(nextFacing);

    // Check if there is only a single physical camera (deviceId didn't change and fell back)
    let onlyOneCamera = false;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs = devices.filter((d) => d.kind === 'videoinput');
      if (videoInputs.length <= 1 && prevDeviceId && prevDeviceId === this.activeDeviceId) {
        onlyOneCamera = true;
      }
    } catch {
      // Ignore enumeration errors
    }

    return { ...result, onlyOneCamera };
  }

  /**
   * Toggles horizontal mirroring on the video element if needed.
   */
  applyVideoMirror() {
    this.video.style.transform = this.mirrored ? 'scaleX(-1)' : 'scaleX(1)';
  }

  /**
   * Stops all active media tracks and clears the video element.
   */
  stop() {
    this.session = (this.session || 0) + 1;
    this.cancelLoad?.();
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
    this.isRunning = false;
  }
}
