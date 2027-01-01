import { CameraManager } from '../camera/CameraManager.js';
import { CoordinateMapper } from '../vision/CoordinateMapper.js';
import { GestureStateMachine } from '../vision/GestureStateMachine.js';
import { Story, READY, READ } from './timeline.js';
import { mailbox } from './letter.js';
import { tipCenter } from './pickup.js';
import { themes, DEFAULT_THEME } from './scroll.js';
import { ASSEMBLED, RISE } from './motion.js';
import { demoPalm } from './balance.js';
import { setupSound, playCues } from './sound.js';
import { Stage } from './stage.js';

const get = id => document.getElementById(id);
const sound=setupSound(get('sound'));
const video = document.querySelector('video');
const camera = new CameraManager(video);
const mapper = new CoordinateMapper();
const classifier = new GestureStateMachine();
const stage = new Stage(document.querySelector('canvas'));
let story, mode, tracker, initializing, lastFrame, lastCheck, hands, anchor;
let session = 0;
let shakeAge=Infinity;
const notice = document.createElement('aside');
document.body.append(notice);
let timer;
let sample=DEFAULT_THEME;
const mail = mailbox(text => {
  notice.textContent = text;
  clearTimeout(timer);
  timer = setTimeout(() => notice.textContent = '', 3000);
},letter=>{
  sample=letter.theme ?? DEFAULT_THEME;
  stage.scroll.set(letter,sample);
  if (mode==='sample') preview(sample);
});

function preview(number,animate=false) {
  sample=number;
  reset('sample');
  story.started=story.opened=true;
  story.time=animate ? RISE-.2 : READ;
  stage.scroll.set(mail.value,number);
  get('style-name').textContent=number+' / '+themes.length+'　'+themes[number-1][0];
  get('replay').textContent='展开动画';
}

get('prev').onclick=()=>preview(sample===1?themes.length:sample-1);
get('next').onclick=()=>preview(sample%themes.length+1);
get('choose').onclick=()=>mail.choose(sample);
get('samples').onclick=()=>{ home(); preview(mail.value.theme ?? DEFAULT_THEME,true); };
function reset(next) {
  sound.stop();
  mode = next;
  story = new Story();
  hands = [];
  anchor = null;
  lastFrame = lastCheck = -1;
  get('controls').hidden = !mode;
  get('welcome').hidden = !!mode;
  get('switch').hidden = mode !== 'camera';
  video.hidden = mode !== 'camera';
  get('open').hidden = true;
  get('shake').hidden=true;
  shakeAge=Infinity;
  get('styles').hidden=mode!=='sample';
  get('status').hidden=mode==='sample';
  get('replay').textContent='重播';
  if(mode!=='sample') stage.scroll.set(mail.value,mail.value.theme ?? DEFAULT_THEME);
}

function home(message = '张开手掌，接住一场雪和一封信。') {
  session++;
  camera.stop();
  reset(null);
  get('intro').textContent = message;
  get('start').disabled = false;
}

async function start(facing) {
  home('正在加载手部识别…');
  const token = session;
  get('start').disabled = true;
  try {
    initializing ??= import('../vision/HandTracker.js').then(async ({ HandTracker }) => {
      tracker = new HandTracker();
      await tracker.init();
    }).catch(error => { initializing = null; throw error; });
    await initializing;
    if (session !== token) return;
    get('intro').textContent = '请允许访问摄像头，或选择演示。';
    await camera.start(facing);
    if (session !== token) return;
    camera.stream.getVideoTracks()[0].onended = () => {
      if (session === token) home('镜头连接已断开，请重新开启。');
    };
    reset('camera');
  } catch (error) {
    if (session === token) home(tracker?.ready ? error.message : '模型加载失败，请重试或观看演示。');
  }
}

get('start').onclick = () => start('environment');
get('switch').onclick = () => start(camera.activeFacing === 'user' ? 'environment' : 'user');
get('demo').onclick = () => { home(); reset('demo'); };
get('home').onclick = () => home();
get('replay').onclick = () => mode==='sample' ? preview(sample,true) : reset(mode);
get('shake').onclick=()=>{
  if (mode==='demo' && !story.opened && shakeAge>1.3) shakeAge=0;
};
get('open').onclick = () => { if(mode==='demo') story.open(); };
stage.canvas.onclick = e => {
  if (mode==='demo' && stage.hit(e.clientX, e.clientY)) get('open').click();
};
window.addEventListener('pagehide', () => home());
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (mode === 'camera' || get('start').disabled)) home();
});

function track(now, dt) {
  if (video.readyState < 2) { hands = []; return; }
  let fresh;
  if (video.currentTime !== lastFrame && now - lastCheck >= 40) {
    lastFrame = video.currentTime;
    fresh = now;
    lastCheck = now;
    mapper.setDimensions(video.videoWidth, video.videoHeight, innerWidth, innerHeight, camera.mirrored);
    const result = tracker.detect(video, now);
    hands = (result?.landmarks || []).map((points, i) => {
      const screen = k => mapper.videoToScreenNorm(points[k].x, points[k].y);
      const palm = [0, 5, 9, 13, 17].map(screen);
      const avg = key => palm.reduce((sum, p) => sum + p[key], 0) / palm.length;
      const width = Math.hypot((palm[1].x - palm[4].x)*innerWidth, (palm[1].y - palm[4].y)*innerHeight);
      const id = result.handedness?.[i]?.[0]?.categoryName ?? i;
      const tips = tipCenter(screen(4),screen(8),innerWidth,innerHeight);
      const roll=Math.atan2((palm[1].y-palm[4].y)*innerHeight,(palm[1].x-palm[4].x)*innerWidth);
      return { id,tips,roll,...classifier.classifyHand(points, result.worldLandmarks?.[i]),
        x: avg('x') * innerWidth, y: avg('y') * innerHeight, size: width * 1.65 };
    }).filter(h => h.x > 0 && h.y > 0 && h.x < innerWidth && h.y < innerHeight);
  }
  if (now - lastCheck > 400) hands = [];
  if (!hands.length || story.opened) return fresh;
  if (story.lost > 0.6) anchor = null;
  const distance = h => Math.hypot(h.x-anchor.x, h.y-anchor.y);
  // Keep the supporting palm as anchor while the other hand reaches in.
  const target = anchor && story.started
    ? hands.find(h=>h.id===anchor.id) || hands.slice().sort((a,b) => distance(a)-distance(b))[0]
    : hands.find(h => h.posture === 'OPEN_PALM') || hands[0];
  if (anchor && story.time===READY && target.id!==anchor.id) return fresh;
  if (fresh!==undefined && story.time>=ASSEMBLED) story.balance.sample(target,fresh);
  anchor ??= { ...target };
  anchor.id=target.id;
  for (const key of ['x','y','size']) anchor[key] += (target[key]-anchor[key])*(1-Math.exp(-14*dt));
  return fresh;
}

let previous = performance.now();
function frame(now) {
  const dt = Math.min(0.08, (now-previous)/1000);
  previous = now;
  if (mode && !document.querySelector('dialog[open]')) {
    const frameTime = mode==='camera' ? track(now,dt) : undefined;
    if (mode!=='camera') hands = [{ posture:'OPEN_PALM', pinchDist:1 }];
    if (mode==='demo' && shakeAge<1.4) {
      shakeAge+=dt;
      story.demoPalm=demoPalm(shakeAge);
      if (!story.opened) story.balance.sample(story.demoPalm,now);
    }
    const from=story.time;
    story.tick(dt,hands,stage.box,frameTime);
    playCues(from,story.time,story.balance.burst,sound.play);
    get('shake').hidden=mode!=='demo' || story.opened || story.time<ASSEMBLED;
    get('open').hidden = mode!=='demo' || story.time!==READY || story.opened;
    const hint = mode==='demo' && story.time===READY && story.balance.panic<=.5 ? '轻点礼盒，模拟捏合' : story.hint;
    if (get('status').textContent !== hint) get('status').textContent = hint;
  }
  stage.draw(now/1000, mode, story, anchor);
  requestAnimationFrame(frame);
}
home();
const requested = Number(new URLSearchParams(location.search).get('sample'));
if (Number.isInteger(requested) && themes[requested-1]) preview(requested);
requestAnimationFrame(frame);
