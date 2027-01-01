import { COUNT, beatTime, PAT, TIE, READY, RISE, UNROLL } from './motion.js';

// Use story time so tracking pauses and slow motion also pause the cues.
const cues = [
  [.35,'wind'], [TIE+.34,'silk'], [TIE+2.74,'pull'],
  [READY+1.24,'pop'], [RISE,'spark'], [UNROLL,'paper']
];
for (let i=0;i<3;i++) {
  cues.push([2.72+i,'land',i], [PAT+[.4,.74,1.11][i],'pat',i]);
}
for (let i=0;i<COUNT;i++) {
  cues.push([beatTime(i,.11),'scoop',i],[beatTime(i,.86),'pat',i]);
}

export function playCues(from,to,burst,play) {
  for (const [time,name,index] of cues) {
    if (from<time && to>=time) play(name,index);
  }
  if (burst) play('shake',Math.abs(burst));
}

export function setupSound(button) {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) {
    button.hidden=true;
    return {stop(){}, play(){}};
  }
  let ctx, bus, noise, enabled=true;
  const key='snowman-sound';
  try { enabled=localStorage.getItem(key)!=='off'; } catch {}
  function display() {
    button.setAttribute('aria-pressed',String(enabled));
    button.title=enabled?'关闭音效':'开启音效';
  }
  display();

  function stop() {
    if (!bus) return;
    bus.disconnect();
    bus=ctx.createGain();
    bus.gain.value=.48;
    bus.connect(ctx.destination);
  }
  // iOS requires context creation/resume inside a user gesture.
  function unlock() {
    if (!enabled) return;
    try {
      if (!ctx) {
        ctx=new Audio();
        noise=ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
        const data=noise.getChannelData(0);
        for(let i=0;i<data.length;i++) data[i]=Math.random()*2-1;
        bus=ctx.createGain();
        stop();
      }
      if (ctx.state!=='running') ctx.resume().catch(()=>{});
    } catch { enabled=false; display(); }
  }
  document.addEventListener('click',e=>{
    if(e.target.closest('#start,#demo,#samples,#replay')) unlock();
  },true);
  button.onclick=()=>{
    enabled=!enabled;
    if(enabled) unlock();
    else stop();
    display();
    try { localStorage.setItem(key,enabled?'on':'off'); } catch {}
  };
  document.addEventListener('visibilitychange',()=>{ if(document.hidden) stop(); });

  // Filtered noise gives each snow contact a different grain. Pitch sweeps
  // add the weight of an impact or the short resonance of a glass chime.
  function layer(type,hz,end,volume,duration,attack=.008,delay=0) {
    const start=ctx.currentTime+delay;
    const gain=ctx.createGain();
    gain.gain.setValueAtTime(0,start);
    gain.gain.linearRampToValueAtTime(volume,start+attack);
    gain.gain.exponentialRampToValueAtTime(.0001,start+duration);
    gain.connect(bus);
    const tone=type==='sine';
    const source=tone?ctx.createOscillator():ctx.createBufferSource();
    const filter=tone?source:ctx.createBiquadFilter();
    filter.frequency.setValueAtTime(hz,start);
    filter.frequency.exponentialRampToValueAtTime(end,start+duration);
    if(!tone) {
      source.buffer=noise;
      filter.type=type;
      source.connect(filter);
    }
    filter.connect(gain);
    if(tone) source.start(start);
    else source.start(start,Math.random()*(2-duration));
    source.stop(start+duration);
  }

  function play(name,i=0) {
    if (!enabled || ctx?.state!=='running' || document.hidden) return;
    const air=(...args)=>layer('bandpass',...args);
    const tone=(...args)=>layer('sine',...args);
    switch(name) {
      case 'wind': air(480,1050,.105,1.95,.67); break;
      case 'land':
        layer('lowpass',1250+i*350,280,.72,.4);
        tone(174+i*45,65+i*22,.24,.21);
        air(4100,1500,.13,.42,.04);
        break;
      case 'scoop': air(680+i*70,3200,.36,.59,.18); break;
      case 'pat':
        layer('lowpass',1800+i*130,520,.51,.21);
        tone(248+i*15,120,.105,.12);
        break;
      case 'silk': air(2200,800,.16,.85,.21); break;
      case 'pull': air(1080,5100,.24,.46,.12); break;
      case 'shake':
        air(3400,1150,.12+.2*i,.45,.047);
        air(5900,3100,.08*i,.32,.024,.075);
        break;
      case 'pop':
        tone(280,740,.19,.14,.017);
        air(1600,4400,.17,.54,.08);
        break;
      case 'spark':
        tone(1318,1318,.092,1.47,.012);
        tone(3330,3320,.029,.66,.01);
        air(2600,5200,.11,1.32,.36);
        break;
      case 'paper':
        air(1600,3700,.21,.94,.23);
        air(3500,900,.19,.84,.14,.43);
        break;
    }
  }
  return {stop,play};
}
