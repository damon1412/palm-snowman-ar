import { Vector3 } from 'three';

export const V = (x=0,y=0,z=0) => new Vector3(x,y,z);
export const clamp = x => Math.max(0,Math.min(1,x));
export function ease(x) {
  x = clamp(x);
  return x*x*(3-2*x);
}
export const pulse = x => Math.sin(Math.PI*clamp(x))**2;
export const BOX = 0.235;
export const SNOWMAN_X = -.208;
export const ASSEMBLED = 5.6;
export const LAYER = 0.072;
export const RADIUS = 0.118;
export const START = 6.1;
// The first scoop establishes the rhythm, the middle ones are quicker,
// and the last one allows extra time to shape the lid.
export const beats = [START, 8.67, 10.86, 12.91, 15.5];
export const COUNT = beats.length-1;
export const PAT = beats[COUNT];
export const beatTime = (i,u) => beats[i]+(beats[i+1]-beats[i])*u;
export function phase(t) {
  const i = beats.findIndex(end=>end>t)-1;
  return i<0 ? {i:-1,u:0} : {i,u:(t-beats[i])/(beats[i+1]-beats[i])};
}
export const TIE = PAT + 1.68;
const WRAPPED = TIE + 3.45;
export const READY = WRAPPED + 1.06;
export const RISE = READY + 2.05;
export const UNROLL = RISE + 2.2;
export const READ = UNROLL + 1.95;

// One transform for the snow, bow, contact points and projected hit area.
export function carry(t,now) {
  const amount = ease((t-WRAPPED-.16)/.89)*(1-ease((t-READY-.06)/.86));
  return V(-.234,.183+.009*Math.sin(now*2.8),.223).multiplyScalar(amount);
}

export function glance(t,now) {
  const weight = ease((t-WRAPPED)/.98)*(1-ease((t-READY)/.58));
  return weight*(.85*Math.tanh(2*Math.sin(now*1.52))-.71);
}
export const TOP = LAYER*COUNT;
export const BANK = V(.048,.118,.21);
const mix = (a,b,t) => a+(b-a)*t;

// Time, x, y, z. A zero tangent at each stop keeps fingertips on the
// material during changes of grip.
export function path(t, keys) {
  const [first,...rest] = keys;
  let [a,x,y,z] = first;
  for (const [b,u,v,w] of rest) {
    if (t <= b) {
      const k = ease((t-a)/(b-a));
      return V(mix(x,u,k),mix(y,v,k),mix(z,w,k));
    }
    [a,x,y,z] = [b,u,v,w];
  }
  return V(x,y,z);
}

// Each scoop follows the same piece of snow from bank to finished layer.
// The lower surface stays on the previous layer throughout compression.
export function scoop(t,i) {
  const u = clamp((t-beats[i])/(beats[i+1]-beats[i]));
  const floor = i*LAYER;
  const press = ease((u-.785)/.135);
  const roll = Math.sin(u*(i%2 ? 36 : 42)+i)*pulse((u-.265)/.308);
  const gather = ease((u-.105)/.115);
  const deposit = ease((t-1.1-.18*i)/1.4);
  const p = path(u,[
    [.105,BANK.x+(i%2 ? -.05 : .05),.046*deposit,BANK.z+(i<2 ? .05 : -.046)],
    [.21,BANK.x,BANK.y,BANK.z],
    [.41,.093,.346+.027*i,.22],
  ]);
  // A continuous arc carries the snow forward over the previous layers.
  if(u>.41) {
    const travel=ease((u-.41)/.285);
    p.x+=(BOX-p.x)*travel;
    p.z*=1-travel;
    p.y=mix(p.y,floor+RADIUS,travel)+.1*pulse((u-.41)/.285);
  }
  p.y += roll*.012;
  if (u>=.695) p.y = floor + mix(RADIUS,LAYER/2,press);
  const r = RADIUS * deposit;
  return { u, p, r, press, floor, roll, gather };
}

export function lidPose(turn) {
  const lift = ease((turn-1.23)/.9);
  const setDown = ease((turn-2.11)/1.08);
  return { lift, center:V(BOX+.124*lift+.032*setDown, TOP-LAYER/2+.405*lift-.551*setDown, -.08*lift+.34*setDown), tilt:-.32*lift+.41*setDown };
}

export function ribbonPose(t) {
  const u = t-TIE;
  return { wrap:ease(u/1.25), cross:ease((u-1.25)/.58),
    loop:ease((u-1.83)/.85), pull:ease((u-2.68)/.46) };
}

export function ribbonEnd(t,side) {
  const {wrap,cross,loop,pull} = ribbonPose(t);
  const height = (TOP+.014)*ease(wrap/.72);
  const around = 1-ease((wrap-.7)/.3);
  const loose = .068*Math.sin(cross*Math.PI);
  return V(BOX+side*(.035*around+.012+loose+.096*loop+.032*pull),
    .019+height+.077*Math.sin(cross*Math.PI)+.065*loop-.026*pull,
    -side*(.187*around+.032-.067*cross+.035*loop));
}

function rest(side) {
  return side<0 ? V(.032,.303,.214) : V(.186,.37,-.132);
}

// side -1 is the near arm. The shoulder, elbow and wrist are solved by the rig.
export function handAt(t,side,now=0) {
  const s = side;
  const idle = rest(s);
  const waiting = s<0 ? V(-.208,.112,.239) : V(.035,.14,-.043);
  const approach = V(BANK.x+s*.139,.069,BANK.z-s*.087);
  if (t < START) {
    const prepare=ease((t-5.59+s*.035)/(.51+s*.035));
    const hand=waiting.lerp(idle,prepare);
    hand.z-=s*.048*Math.sin(Math.PI*prepare);
    return hand;
  }
  if (t < PAT) {
    const {i} = phase(t);
    const {u,p,press,floor,roll} = scoop(t,i);
    // Slide around the sphere only after it hits the layer below.
    const release = ease((u-.686+s*.009)/(.099+s*.009));
    const angle = -.14 + 1.4*release + s*(.36+.54*roll)*(1-release);
    const radius = RADIUS+.012*pulse((u-.695)/.09);
    const grip = p.clone().add(V(s*.91*Math.cos(angle),Math.sin(angle),-s*.415*Math.cos(angle)).multiplyScalar(radius));
    if (u < .135) {
      const down=ease(u/.135);
      const hand = idle.lerp(approach,down);
      const arc = Math.sin(down*Math.PI);
      hand.x -= (s>0 ? .089 : .034)*arc;
      hand.y += s*.032*arc;
      hand.z += .044*arc;
      return hand;
    }
    if (u < .21) return approach.lerp(grip,ease((u-.135)/.075));
    if (u < .756) return grip;
    const top = V(BOX+s*(.03+.049*press), floor+mix(1.95*RADIUS,LAYER,press)+.003, -s*(.022+.03*press));
    if (u<.785) return grip.lerp(top,ease((u-.756)/.029));
    const relax = ease((u-.92)/.08);
    top.lerp(idle,relax);
    top.y+=(s<0?.028:.049)*Math.sin(Math.PI*relax);
    top.z-=s*.037*Math.sin(Math.PI*relax);
    return top;
  }
  if (t<TIE) {
    const u = t-PAT;
    return path(u,[
      [0,...idle.toArray()],
      [.245,BOX+s*.19,.168,-s*.109],
      [.4,BOX+s*.166,.16,-s*.092],
      [.58,BOX+s*.197,.18,-s*.102],
      [.74,BOX+s*.166,.18,-s*.092],
      [.98,BOX+s*.063,TOP+.112,-s*.065],
      [1.11,BOX+s*.063,TOP,-s*.065],
      [1.27,BOX+s*.083,TOP+.07,-s*.09],
      [1.43,BOX+s*.065,TOP+.034,-s*.21],
      [TIE-PAT,...ribbonEnd(TIE,s).toArray()]
    ]);
  }
  // First grasp the sides. Slide onto the front face only once
  // the parcel has been drawn close enough to wrap both arms around it.
  const offset=carry(t,now);
  const close=ease(offset.y/.165);
  const embrace=V(BOX+s*mix(.158,.11,close),.147,
    s<0 ? mix(.112,.151,close) : mix(-.042,.194,close)).add(offset);
  if (t<WRAPPED+.16) {
    const hand = ribbonEnd(t,s);
    const release = ease((t-TIE-3.14)/.47);
    hand.lerp(embrace,release);
    hand.x += s*.051*Math.sin(Math.PI*release);
    return hand;
  }
  const turn = t-READY;
  const {center,tilt} = lidPose(turn);
  // Grip opposite edges, keeping the rear wrist clear of its shoulder
  // as the lid rises through chest height.
  const grasp = s<0 ? V(-.14,.012,.117) : V(-.031,.01,-.151);
  grasp.applyAxisAngle(V(0,0,1),tilt).add(center);
  const reach = ease((turn-.78)/.45);
  const hand = embrace.lerp(grasp,reach);
  hand.y+=.063*Math.sin(Math.PI*reach);
  hand.z-=s*.102*Math.sin(Math.PI*reach);
  if (s>0) return hand.lerp(V(.043,.331,.12),ease((turn-3.18)/.6));
  // Release the lid into the other hand and sweep in front of the
  // chest before raising the free hand beside the face.
  const wave=ease((turn-2.04)/.82);
  hand.lerp(V(-.49,.74,.145),wave);
  hand.y-=.212*Math.sin(Math.PI*wave);
  hand.z+=.214*Math.sin(Math.PI*wave);
  return hand;
}

export function action(t) {
  const {u:cycle,i} = phase(t);
  const working = t>=START && t<PAT;
  const dip = working ? pulse(cycle/.404) : 0;
  const push = working ? pulse((cycle-.53)/.47) : 0;
  const wrap = pulse((t-TIE+.24)/.96);
  const pat = pulse((t-PAT-.17)/.44)+pulse((t-PAT-.54)/.4)+pulse((t-PAT-.91)/.4);
  const effort = working ? pulse((cycle-.77)/.18) : pat;
  const turn = ease((t-READY)/.63);
  const reach = pulse((t-READY-.55)/1.68);
  const rock = working ? scoop(t,i).roll : 0;
  const tie = pulse((t-TIE-.71)/2.6);
  const lean = .28*pulse((t-WRAPPED+.33)/1.05)+.59*dip+.43*push+.163*pat+.52*wrap+.39*reach+.06*rock+.165*tie;
  return {dip,push,lean,effort,turn,reach,
    yaw:.83+.085*push-.06*dip-turn*.83+.39*reach-.088*rock,
    bow:.02+.32*dip+.19*push+.14*pat+.16*wrap-.12*turn+.21*reach+.126*tie+.085*rock};
}
