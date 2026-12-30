import * as THREE from 'three';
import { CameraManager } from './camera/CameraManager.js';
import { CoordinateMapper } from './vision/CoordinateMapper.js';
import { OneEuroVector3, AdaptiveQuaternionFilter } from './vision/OneEuroFilter.js';
import { HandTracker } from './vision/HandTracker.js';
import { GestureStateMachine } from './vision/GestureStateMachine.js';
import { SnowParticles } from './ar/SnowParticles.js';
import { SnowmanRig } from './ar/SnowmanRig.js';
import { HandOcclusion } from './ar/HandOcclusion.js';
import { SkeletonOverlay } from './ui/SkeletonOverlay.js';

const STATE_LABELS = {
  WAITING: '等待伸出张开的手掌…',
  ENTERING: '雪球掉落组装中…',
  IDLE: '掌心锚定 · 呼吸眨眼待机',
  FIST_PINCH: '握拳/轻捏 · 抱头缩成团',
  WAVE: '快速挥动 · 弹跳旋转摇晃',
  POKE: '戳一戳 · 躲闪变脸反馈',
  WARMTH_MELT: '双掌升温 · 雪人融化中',
};

const OCCLUSION_MODES = [
  { id: 'on', label: '遮挡: 开启' },
  { id: 'inspect', label: '遮挡: 检查层级' },
  { id: 'off', label: '遮挡: 关闭' },
];

class PalmSnowmanApp {
  constructor() {
    this.videoEl = document.getElementById('ar-video');
    this.webglCanvas = document.getElementById('ar-webgl');
    this.skeletonCanvas = document.getElementById('ar-skeleton');

    this.ui = {
      statusText: document.getElementById('status-text'),
      camDot: document.getElementById('cam-dot'),
      cameraModeLabel: document.getElementById('camera-mode-label'),
      occlusionLabel: document.getElementById('occlusion-label'),
      fpsLabel: document.getElementById('fps-label'),
      warmthMeter: document.getElementById('warmth-meter'),
      warmthFill: document.getElementById('warmth-fill'),
      toast: document.getElementById('toast'),
      overlay: document.getElementById('camera-overlay'),
      overlayTitle: document.getElementById('overlay-title'),
      overlayDesc: document.getElementById('overlay-desc'),
      btnStartOverlay: document.getElementById('btn-start-overlay'),
      btnDemoMode: document.getElementById('btn-demo-mode'),
      demoControls: document.getElementById('demo-controls'),
      gestureGuide: document.getElementById('gesture-guide'),
      btnCamera: document.getElementById('btn-camera'),
      btnSwitchCam: document.getElementById('btn-switch-cam'),
      btnReplay: document.getElementById('btn-replay'),
      btnSkeleton: document.getElementById('btn-skeleton'),
      btnSnow: document.getElementById('btn-snow'),
      btnOcclusion: document.getElementById('btn-occlusion'),
      btnGuide: document.getElementById('btn-guide'),
      btnCloseGuide: document.getElementById('btn-close-guide'),
    };

    // Core subsystems
    this.cameraManager = new CameraManager(this.videoEl);
    this.coordMapper = new CoordinateMapper();
    this.handTracker = new HandTracker();
    this.gestureMachine = new GestureStateMachine();
    this.skeletonOverlay = new SkeletonOverlay(this.skeletonCanvas);

    // Smooth filters
    this.posFilter = new OneEuroVector3(2.4, 0.55, 1.0);
    this.rotFilter = new AdaptiveQuaternionFilter(7.5, 22.0);
    this.lastAnchorPos = new THREE.Vector3(0, 0, -3.2);
    this.lastAnchorQuat = new THREE.Quaternion();
    this.anchorVel = new THREE.Vector3();
    this.hasValidAnchor = false;

    // Three.js scene
    this.renderer = new THREE.WebGLRenderer({
      canvas: this.webglCanvas,
      alpha: true,
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(45, window.innerWidth / window.innerHeight, 0.1, 100);
    this.camera.position.set(0, 0, 0);

    this._setupLighting();

    this.particles = new SnowParticles(this.scene);
    this.snowman = new SnowmanRig(this.scene, this.particles);
    this.occlusion = new HandOcclusion(this.scene);
    this.occlusionIndex = 0;

    // Raycaster for direct click/tap poke
    this.raycaster = new THREE.Raycaster();
    this.pointerNDC = new THREE.Vector2();

    // Runtime & FPS
    this.running = true;
    this.lastTime = performance.now();
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.toastTimer = null;

    // Demo fallback mode (for testing without physical camera)
    this.demoMode = false;
    this.demoPose = 'OPEN_PALM';
    this.demoTime = 0;

    this._bindEvents();
    this._handleResize();
    this._boot();
  }

  _setupLighting() {
    const hemi = new THREE.HemisphereLight(0xf0f8ff, 0x3b5278, 1.35);
    this.scene.add(hemi);

    const key = new THREE.DirectionalLight(0xfffaf0, 1.55);
    key.position.set(1.8, 3.2, 2.8);
    this.scene.add(key);

    const rim = new THREE.DirectionalLight(0x7dd3fc, 0.75);
    rim.position.set(-2.4, 1.2, -1.5);
    this.scene.add(rim);
  }

  _bindEvents() {
    window.addEventListener('resize', () => this._handleResize());

    this.ui.btnStartOverlay.addEventListener('click', () => this.startCameraFlow());
    this.ui.btnDemoMode.addEventListener('click', () => this.enterDemoMode());

    this.ui.btnCamera.addEventListener('click', () => this.toggleCamera());
    this.ui.btnSwitchCam.addEventListener('click', () => this.switchCamera());
    this.ui.btnReplay.addEventListener('click', () => {
      this.gestureMachine.replayDrop();
      this.showToast('重播 3 球掉落组装');
    });

    this.ui.btnSkeleton.addEventListener('click', () => {
      const next = !this.skeletonOverlay.enabled;
      this.skeletonOverlay.setEnabled(next);
      this.ui.btnSkeleton.classList.toggle('active', next);
    });

    this.ui.btnSnow.addEventListener('click', () => {
      const next = !this.particles.snowEnabled;
      this.particles.setSnowEnabled(next);
      this.ui.btnSnow.classList.toggle('active', next);
    });

    this.ui.btnOcclusion.addEventListener('click', () => {
      this.occlusionIndex = (this.occlusionIndex + 1) % OCCLUSION_MODES.length;
      const mode = OCCLUSION_MODES[this.occlusionIndex];
      this.occlusion.setMode(mode.id);
      this.ui.btnOcclusion.querySelector('.btn-label').textContent = mode.label;
      this.ui.occlusionLabel.textContent = mode.label;
      this.ui.btnOcclusion.classList.toggle('active', mode.id !== 'off');
      if (mode.id === 'inspect') {
        this.showToast('遮挡检查：青色为手部深度遮罩层 (renderOrder 0 -> 雪人 1/2)');
      }
    });

    this.ui.btnGuide.addEventListener('click', () => {
      const hidden = this.ui.gestureGuide.classList.toggle('hidden');
      this.ui.btnGuide.classList.toggle('active', !hidden);
    });

    this.ui.btnCloseGuide.addEventListener('click', () => {
      this.ui.gestureGuide.classList.add('hidden');
      this.ui.btnGuide.classList.remove('active');
    });

    // Direct canvas click/tap poke raycast
    this.webglCanvas.addEventListener('pointerdown', (e) => this._onCanvasPoke(e));

    // Demo chips
    this.ui.demoControls.querySelectorAll('.demo-chip').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.ui.demoControls.querySelectorAll('.demo-chip').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const mode = btn.dataset.demo;
        this.demoPose = mode;
        if (mode === 'POKE') {
          this.gestureMachine.triggerPoke('nose', (Math.random() - 0.5) * 0.4, 0);
        }
      });
    });
  }

  _onCanvasPoke(e) {
    if (!this.snowman.root.visible) return;
    const rect = this.webglCanvas.getBoundingClientRect();
    this.pointerNDC.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointerNDC.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;

    this.raycaster.setFromCamera(this.pointerNDC, this.camera);
    const targets = [
      this.snowman.nosePivot,
      this.snowman.headMesh,
      this.snowman.hatGroup,
      this.snowman.torsoMesh,
      this.snowman.baseMesh,
    ];
    const hits = this.raycaster.intersectObjects(targets, true);
    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const isHeadOrNose =
        hitObj === this.snowman.headMesh ||
        this.snowman.nosePivot.children.includes(hitObj) ||
        this.snowman.hatGroup.children.includes(hitObj);

      const dirX = -this.pointerNDC.x * 0.35;
      const triggered = this.gestureMachine.triggerPoke(isHeadOrNose ? 'nose' : 'body', dirX, 0);
      if (triggered) {
        this.showToast(isHeadOrNose ? '戳到鼻子啦！' : '戳到小雪人！');
      }
    }
  }

  _handleResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h, false);
    this.skeletonOverlay.resize(w, h);
    this.coordMapper.setDimensions(
      this.videoEl.videoWidth || 1280,
      this.videoEl.videoHeight || 720,
      w,
      h,
      this.cameraManager.mirrored
    );
  }

  showToast(msg, durationMs = 2400) {
    this.ui.toast.textContent = msg;
    this.ui.toast.classList.remove('hidden');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.ui.toast.classList.add('hidden');
    }, durationMs);
  }

  async _boot() {
    requestAnimationFrame((t) => this._loop(t));

    try {
      await this.handTracker.init((msg) => {
        this.ui.statusText.textContent = msg;
      });
    } catch (err) {
      console.error('HandTracker init failed:', err);
      this.ui.overlayTitle.textContent = '手部模型加载失败';
      this.ui.overlayDesc.textContent = '无法加载本地 MediaPipe WASM/模型，请刷新页面或检查本地资源服务。';
      return;
    }

    await this.startCameraFlow();
  }

  async startCameraFlow() {
    this.demoMode = false;
    this.ui.demoControls.classList.add('hidden');
    this.ui.statusText.textContent = '正在请求摄像头权限…';

    try {
      const info = await this.cameraManager.start(this.cameraManager.desiredFacing);
      this.ui.overlay.classList.add('hidden');
      this._updateCameraUI(info);

      if (info.fellBack && info.facing === 'user') {
        this.showToast('未检测到后置摄像头，已自动切换至前置镜像模式');
      }
    } catch (err) {
      console.warn('Camera start failed:', err);
      this.ui.overlay.classList.remove('hidden');
      this.ui.overlayTitle.textContent = '未能开启摄像头';
      this.ui.overlayDesc.textContent = err.message || '请检查摄像头权限或设备连接，也可以使用下方的演示模式体验。';
      this.ui.statusText.textContent = '摄像头未开启';
      this._updateCameraStoppedUI();
    }
  }

  async toggleCamera() {
    if (this.demoMode) {
      await this.startCameraFlow();
      return;
    }

    if (this.cameraManager.isRunning) {
      this.cameraManager.stop();
      this.hasValidAnchor = false;
      this.posFilter.reset();
      this.rotFilter.reset();
      this.skeletonOverlay.clear();
      this._updateCameraStoppedUI();
      this.showToast('摄像头已停止');
    } else {
      await this.startCameraFlow();
    }
  }

  async switchCamera() {
    if (this.demoMode) {
      this.showToast('当前处于虚拟演示模式');
      return;
    }
    if (!this.cameraManager.isRunning) {
      await this.startCameraFlow();
      return;
    }
    try {
      const info = await this.cameraManager.switchCamera();
      this.posFilter.reset();
      this.rotFilter.reset();
      this._updateCameraUI(info);
      if (info.onlyOneCamera) {
        this.showToast('当前设备仅检测到 1 个摄像头');
      } else {
        this.showToast(info.mirrored ? '已切换至前置镜头（镜像已开启）' : '已切换至后置镜头（镜像已关闭）');
      }
    } catch (err) {
      this.showToast('切换摄像头失败：' + (err.message || '未知错误'));
    }
  }

  enterDemoMode() {
    this.cameraManager.stop();
    this.demoMode = true;
    this.demoPose = 'OPEN_PALM';
    this.ui.overlay.classList.add('hidden');
    this.ui.demoControls.classList.remove('hidden');
    this.ui.camDot.classList.add('live');
    this.ui.cameraModeLabel.textContent = '虚拟手掌演示 · 镜像同步';
    this.ui.btnCamera.classList.add('active');
    this.ui.btnCamera.querySelector('.btn-label').textContent = '切换真机镜头';
    this.coordMapper.setDimensions(1280, 720, window.innerWidth, window.innerHeight, false);
    this.gestureMachine.replayDrop();
    this.showToast('已进入虚拟手掌演示模式，可切换下方手势测试');
  }

  _updateCameraUI(info) {
    this.ui.camDot.classList.add('live');
    this.ui.btnCamera.classList.add('active');
    this.ui.btnCamera.querySelector('.btn-label').textContent = '关闭镜头';

    const modeText = info.facing === 'user' ? '前置 · 镜像同步' : '后置 · 正常视角';
    this.ui.cameraModeLabel.textContent = modeText;

    this.coordMapper.setDimensions(
      this.videoEl.videoWidth || 1280,
      this.videoEl.videoHeight || 720,
      window.innerWidth,
      window.innerHeight,
      info.mirrored
    );
  }

  _updateCameraStoppedUI() {
    this.ui.camDot.classList.remove('live');
    this.ui.btnCamera.classList.remove('active');
    this.ui.btnCamera.querySelector('.btn-label').textContent = '开启镜头';
    this.ui.cameraModeLabel.textContent = '镜头已停止';
    this.ui.statusText.textContent = '等待开启摄像头';
  }

  _buildSyntheticHand(time) {
    if (this.demoPose === 'RETRACT') return [];

    const wobbleX = this.demoPose === 'WAVE' ? Math.sin(time * 11.0) * 0.18 : Math.sin(time * 1.2) * 0.015;
    const wobbleY = this.demoPose === 'WAVE' ? Math.cos(time * 9.0) * 0.05 : Math.cos(time * 1.5) * 0.01;
    const cx = 0.5 + wobbleX;
    const cy = 0.62 + wobbleY;

    const curled = this.demoPose === 'FIST';
    const spread = curled ? 0.04 : 0.11;
    const tipUp = curled ? 0.03 : 0.19;

    const lm = new Array(21);
    lm[0] = { x: cx, y: cy + 0.11, z: 0 };
    // Thumb
    lm[1] = { x: cx - 0.05, y: cy + 0.07, z: -0.01 };
    lm[2] = { x: cx - 0.08, y: cy + 0.03, z: -0.02 };
    lm[3] = { x: cx - 0.10, y: cy - 0.01, z: -0.02 };
    lm[4] = { x: cx - (curled ? 0.03 : 0.12), y: cy - 0.04, z: -0.03 };

    const bases = [-0.06, -0.02, 0.02, 0.06];
    for (let f = 0; f < 4; f++) {
      const idx = 5 + f * 4;
      const bx = cx + bases[f];
      const by = cy - 0.01;
      lm[idx] = { x: bx, y: by, z: 0 };
      lm[idx + 1] = { x: bx + bases[f] * (spread * 4), y: by - tipUp * 0.42, z: curled ? -0.04 : -0.01 };
      lm[idx + 2] = { x: bx + bases[f] * (spread * 6), y: by - tipUp * 0.72, z: curled ? -0.06 : -0.015 };
      lm[idx + 3] = {
        x: bx + bases[f] * (spread * 8),
        y: curled ? by + 0.03 : by - tipUp,
        z: curled ? -0.05 : -0.02,
      };
    }

    const worldLm = lm.map((p) => ({
      x: (p.x - cx) * 0.7,
      y: (p.y - cy) * 0.7,
      z: p.z,
    }));

    const buildHand = (offsetX) => {
      const shiftedLm = lm.map((p) => ({ x: p.x + offsetX, y: p.y, z: p.z }));
      const anchor = this.coordMapper.computePalmAnchor(shiftedLm, worldLm, 'Right', this.camera);
      const classification = this.gestureMachine.classifyHand(shiftedLm, worldLm);
      const indexTipScreen = this.coordMapper.videoToScreenNorm(shiftedLm[8].x, shiftedLm[8].y);
      return { landmarks: shiftedLm, worldLandmarks: worldLm, handedness: 'Right', anchor, classification, indexTipScreen };
    };

    if (this.demoPose === 'WARMTH') {
      const rub = Math.sin(time * 7) * 0.04;
      return [buildHand(-0.02 + rub), buildHand(0.02 - rub)];
    }

    return [buildHand(0)];
  }

  _loop(now) {
    if (!this.running) return;
    requestAnimationFrame((t) => this._loop(t));

    const dt = Math.min((now - this.lastTime) / 1000, 0.08);
    this.lastTime = now;
    const timeSec = now / 1000;

    // FPS counter
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 0.5) {
      const fps = Math.round(this.fpsFrames / this.fpsAccum);
      this.ui.fpsLabel.textContent = `${fps} FPS`;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
    }

    let trackedHands = [];

    if (this.demoMode) {
      trackedHands = this._buildSyntheticHand(timeSec);
    } else if (this.cameraManager.isRunning && this.videoEl.readyState >= 2) {
      this.coordMapper.setDimensions(
        this.videoEl.videoWidth,
        this.videoEl.videoHeight,
        window.innerWidth,
        window.innerHeight,
        this.cameraManager.mirrored
      );

      const res = this.handTracker.detect(this.videoEl, now);
      if (res && res.landmarks && res.landmarks.length > 0) {
        for (let i = 0; i < res.landmarks.length; i++) {
          const lm = res.landmarks[i];
          const wlm = res.worldLandmarks?.[i] || lm;
          const handLabel = res.handedness?.[i]?.[0]?.categoryName || 'Right';
          const anchor = this.coordMapper.computePalmAnchor(lm, wlm, handLabel, this.camera);
          const classification = this.gestureMachine.classifyHand(lm, wlm);
          const indexTipScreen = this.coordMapper.videoToScreenNorm(lm[8].x, lm[8].y);
          trackedHands.push({
            landmarks: lm,
            worldLandmarks: wlm,
            handedness: handLabel,
            anchor,
            classification,
            indexTipScreen,
          });
        }
      }
    }

    // Update Gesture State Machine
    const snapshot = this.gestureMachine.update(trackedHands, dt);

    // Smooth anchor pose with One-Euro Filter + drop-frame inertia
    if (trackedHands.length > 0) {
      const rawAnchor = trackedHands[0].anchor;
      const filteredPos = this.posFilter.filter(rawAnchor.worldPos, dt);
      const filteredQuat = this.rotFilter.filter(rawAnchor.quaternion, dt);

      if (this.hasValidAnchor && dt > 1e-4) {
        this.anchorVel.subVectors(filteredPos, this.lastAnchorPos).divideScalar(dt);
        this.anchorVel.clampLength(0, 3.0);
      }
      this.lastAnchorPos.copy(filteredPos);
      this.lastAnchorQuat.copy(filteredQuat);
      this.hasValidAnchor = true;
    } else if (this.hasValidAnchor && snapshot.opacity > 0.01) {
      // Drop-frame inertia glide so brief occlusion never flickers
      this.lastAnchorPos.addScaledVector(this.anchorVel, dt);
      this.anchorVel.multiplyScalar(Math.exp(-7 * dt));
    } else if (snapshot.state === 'WAITING') {
      this.hasValidAnchor = false;
      this.posFilter.reset();
      this.rotFilter.reset();
      this.anchorVel.set(0, 0, 0);
    }

    // Update 3D subsystems
    this.occlusion.update(trackedHands, this.lastAnchorPos, this.coordMapper);
    this.snowman.update(dt, timeSec, this.lastAnchorPos, this.lastAnchorQuat, snapshot);
    this.particles.update(dt, timeSec);

    // Update 2D skeleton overlay
    this.skeletonOverlay.draw(trackedHands, this.coordMapper, snapshot);

    // Update HUD status & guide highlights
    if (this.cameraManager.isRunning || this.demoMode) {
      this.ui.statusText.textContent = STATE_LABELS[snapshot.state] || STATE_LABELS.WAITING;
    }

    if (snapshot.warmth > 0.08) {
      this.ui.warmthMeter.classList.remove('hidden');
      this.ui.warmthFill.style.width = `${Math.round(snapshot.warmth * 100)}%`;
    } else {
      this.ui.warmthMeter.classList.add('hidden');
    }

    this._highlightGuide(snapshot.state);

    this.renderer.render(this.scene, this.camera);
  }

  _highlightGuide(state) {
    const map = {
      ENTERING: 'OPEN_PALM',
      IDLE: 'OPEN_PALM',
      FIST_PINCH: 'FIST_PINCH',
      WAVE: 'WAVE',
      POKE: 'POKE',
      WARMTH_MELT: 'WARMTH_MELT',
    };
    const activeKey = map[state] || '';
    this.ui.gestureGuide.querySelectorAll('.guide-list li').forEach((li) => {
      li.classList.toggle('active', li.dataset.gesture === activeKey);
    });
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.__palmSnowmanApp = new PalmSnowmanApp();
});
