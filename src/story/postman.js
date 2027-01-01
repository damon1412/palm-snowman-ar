import * as THREE from 'three';
import { group, mesh, oval, paint, twig, powderPatch } from './paint.js';
import { V, action, handAt, ease, pulse, SNOWMAN_X, START, PAT, TIE, READY, phase, glance } from './motion.js';

const sides = [-1,1];
const sphereFace = (x,y) => Math.sqrt(.17**2-x*x*.94-y*y*1.12);
function makeHead(body) {
  const head = group(body,0,.44,0);
  const snowHead = oval(head,paint.snow,0,0,0,.176,.158,.17);
  const face = group(head);
  face.rotation.x = -.078;
  const eyes = sides.map(s => {
    const eye = group(face,s*.066,.009,sphereFace(.066,.009));
    oval(eye,paint.coal,0,0,0,.015,.018,.009);
    oval(eye,paint.white,.003,.006,.008,.004);
    const brow = oval(face,paint.coal,s*.068,.043,sphereFace(.068,.043),.016,.004,.005);
    const happy = group(face,s*.067,.003,sphereFace(.067,.003)+.002);
    for(let j=-1;j<=1;j++) {
      const arch = oval(happy,paint.coal,j*.011,.008-.005*j*j,0,.009,.004,.005);
      arch.rotation.z = -j*.67;
    }
    const squint = group(face,s*.064,.005,sphereFace(.064,.005)+.003);
    for (const sign of [-1,1]) {
      const lid=oval(squint,paint.coal,0,sign*.008,0,.021,.005,.006);
      lid.rotation.z=sign*s*.45;
    }
    return {eye,brow,happy,squint,s};
  });
  const gasp = group(face,0,-.068,sphereFace(0,-.068));
  gasp.rotation.x=.39;
  oval(gasp,paint.coal,0,0,0,.023,.027,.009);
  oval(gasp,paint.blush,0,-.013,.007,.012,.006,.003);
  const mouth = [];
  for(let i=-3;i<=3;i++) mouth.push(oval(face,paint.coal,i*.022,0,0,.0067));
  const nose = mesh(face,new THREE.ConeGeometry(.027,.119,16),paint.orange,0,-.015,.211);
  nose.rotation.x = 1.66;
  const hat = group(head,0,.123,0);
  oval(hat,paint.felt,0,0,0,.213,.018,.201);
  mesh(hat,new THREE.CylinderGeometry(.137,.12,.168,40),paint.hat,0,.086,0);
  mesh(hat,new THREE.CylinderGeometry(.128,.124,.047,40),paint.ribbon,0,.04,0);
  oval(hat,paint.powder,-.009,.165,0,.129,.013,.128);
  powderPatch(hat,130,(rnd,i)=>{
    const a=i*2.4;
    const r=.117+.015*rnd();
    return [r*Math.sin(a),.171+.005*rnd(),r*Math.cos(a),.006+.013*rnd(),.55];
  });
  powderPatch(hat,80,(rnd,i)=>{
    const a=i*.044-1.8, r=.154+.045*rnd();
    return [r*Math.sin(a),.012,r*Math.cos(a),.003+.008*rnd(),.48];
  });
  return {head,face,hat,gasp,eyes,animate(t,now,pose,balance){
    snowHead.material=t>=5 ? paint.face : paint.snow;
    const {effort,bow,turn,reach,yaw} = pose;
    const delight = pulse((t-READY-1.6)/1.75);
    const {panic=0,tilt=0,squeeze=0,sigh=0,velocity=0}=balance;
    const blink = pulse((now%3.17)/.19)*(1-panic);
    const look = .08*Math.sin(2.8*t)*(1-turn)+glance(t,now);
    const curious = ease((t-READY+.7)/.7)*(1-turn);
    // Body lean is inherited. Compensate to keep the eyes on the hands.
    head.rotation.set(bow-.52*pose.lean+curious*.095*Math.cos(now*3),yaw+look,.093*curious*Math.sin(now*1.52)+.052*Math.sin(now*2)-.108*(1-turn)+.22*pose.lean+.14*delight,'ZXY');
    hat.rotation.z = -.125+.057*Math.sin(now*3.7)+effort*.11;
    // Let the viewer see the startled face even when the character
    // was looking down at the snow or glancing away with the gift.
    head.rotation.y += (tilt*.45-head.rotation.y)*panic*.92;
    head.rotation.x += (-.13-head.rotation.x)*panic+.105*sigh;
    head.rotation.z += -.31*tilt+.046*panic*Math.sin(25*now);
    hat.rotation.z += .33*tilt-.086*Math.tanh(velocity*.3);
    const fright=ease((panic-.2)/.49);
    gasp.scale.set(.55*fright+.45*fright*panic,fright*(1-.43*squeeze),fright);
    gasp.visible=fright>.01;
    for(const {eye,brow,happy,squint,s} of eyes) {
      eye.scale.y = Math.max(.065,1-blink-.82*effort);
      eye.visible = delight<.4;
      happy.visible = !eye.visible;
      brow.rotation.z = s*(.5*effort-.27*reach-.15*turn);
      eye.position.x=s*.066+tilt*.023;
      eye.position.z=sphereFace(eye.position.x,.009)+.002;
      eye.scale.x=1+.34*panic;
      eye.scale.y=(eye.scale.y*(1-panic)+1.44*panic)*(1-squeeze);
      eye.visible=eye.visible && squeeze<.48 && sigh<.49;
      squint.visible=squeeze>=.48;
      happy.visible=happy.visible || sigh>=.49;
      brow.rotation.z+=(-s*.56-brow.rotation.z)*panic;
      brow.position.y = .042-.008*effort+.012*delight+.004*Math.sin(now*3+s)+panic*(.022+s*.014*tilt);
      brow.position.z = sphereFace(brow.position.x,brow.position.y)+.004;
      brow.scale.x=.016*(1+.36*panic);
    }
    mouth.forEach((dot,i)=>{
      const x = (i-3)*(.019+.004*turn-.004*effort);
      const y = -.066+.011*effort+((i-3)/3)**2*(.021+.014*turn-.019*effort);
      const worriedY=y-((i-3)/3)**2*.048*ease(panic/.42);
      dot.position.set(x,worriedY,sphereFace(x,worriedY));
      dot.scale.setScalar(.0067*(1-fright));
      dot.visible=fright<.99;
    });
  }};
}

function createArm(root,s) {
  const upper = twig(root,.015), fore = twig(root,.0125);
  const elbow = oval(root,paint.wood,0,0,0,.0145);
  const wrist = oval(root,paint.wood,0,0,0,.012);
  const fingers = [-1,0,1].map(j=>({j,knuckle:twig(root,.008),tip:twig(root,.0062)}));
  const axis = V(), pole = V(), direction = V(), spread = V();
  const rotation = new THREE.Quaternion();
  // Transport the elbow's bend plane with the reach. Projecting a fixed
  // pole onto the arm axis used to flip it when the hand passed below it.
  const neutral = V(.91,-.34,.21).normalize();
  const outside = V(-.08,s<0 ? -.56 : -.74,-s);
  outside.addScaledVector(neutral,-outside.dot(neutral)).normalize();

  const pivot=V();
  function solve(shoulder,target,t,live) {
    pivot.copy(shoulder);
    const {u} = phase(t);
    const work = t>=START && t<PAT;
    const cradle = work ? ease((u-.07)/.15)*(1-ease((u-.635)/.135)) : 0;
    const press = work ? ease((u-.66)/.11)*(1-ease((u-.92)/.08)) : 0;
    const pinch = ease((t-TIE+.25)/.25)*(1-ease((t-TIE-3.05)/.42));
    const hug = ease((t-READY+1.12)/.72)*(1-ease((t-READY-.05)/.82));
    const wave = s<0 ? ease((t-READY-2.37)/.53) : 0;
    const pat = ease((t-PAT+.095)/.325)*(1-ease((t-PAT-.78)/.24));
    // Roll the wrist under the snow, then over its crown. The far hand
    // approaches from above so its fingers don't turn through the ball.
    direction.subVectors(target,shoulder).normalize();
    // Rotate around the far side, not through a zero-length direction
    // when changing from palm-up to palm-down.
    const sweep = Math.max(4*pat*(1-pat),4*cradle*(1-cradle),4*pinch*(1-pinch));
    direction.lerp(V(-s*.85,s<0?.36:-.53,s*.28),cradle)
      .lerp(V(.47,-.88,0),press)
      .lerp(V(-s*.84,-.33,s*.23),pat)
      .lerp(V(.55,-.8,s*.12),pinch)
      .lerp(V(-s*.94,.25,-.27),hug)
      .lerp(V(-.21,.98,.04),wave);
    direction.z+=s*.52*sweep;
    direction.normalize();

    const hand=wrist.position.copy(target).addScaledVector(direction,-.057*live);
    axis.subVectors(hand,shoulder);
    const dist=axis.length();
    if (dist<.00001) axis.copy(neutral);
    else axis.divideScalar(dist);
    rotation.setFromUnitVectors(neutral,axis);
    pole.copy(outside).applyQuaternion(rotation);
    // Swing the near elbow in front of the belly and the far elbow
    // around the parcel. Keep a little bend even at maximum extension.
    const around = s<0 ? ease((t-READY)/.66) : hug;
    const guide=s<0 ? V(-.19,-.43,1) : V(1,-.24,-.21);
    guide.addScaledVector(axis,-guide.dot(axis));
    pole.lerp(guide,.76*around).normalize();
    const half=dist*.5;
    const residual=.264**2-half**2;
    const bend=Math.sqrt(.0016+.5*(residual+Math.hypot(residual,.006)))*live;
    const joint=elbow.position.lerpVectors(shoulder,hand,.5).addScaledVector(pole,bend);
    if(s<0) {
      // Let the near elbow glide around the convex surface of the lower
      // snowball instead of cutting a chord through it.
      const front=.216+.038*ease((.34-hand.y)/.15);
      const clearance=front*ease((hand.x+.14)/.31)*live;
      const d=joint.z-clearance;
      joint.z=(joint.z+clearance+Math.hypot(d,.018))*.5;
    }
    // Redistribute excess reach between both links while keeping the
    // fingertips on their target. Avoid snapping straight at full reach.
    const correction = joint.distanceTo(shoulder)-joint.distanceTo(hand);
    joint.addScaledVector(axis,-correction*.48);
    upper(shoulder,joint);
    fore(joint,hand);

    spread.set(-direction.y,direction.x,.09*s).normalize();
    const close = .56*pinch+.22*cradle+.09*hug;
    for (const {j,knuckle,tip} of fingers) {
      const length = j===0?1:j===s?.83:.9;
      const width = j*.035*(1-close);
      const k = hand.clone().addScaledVector(direction,.03*length).addScaledVector(spread,width*.59);
      k.z -= s*(.008+.009*close);
      const end = target.clone().addScaledVector(direction,.057*(length-1)).addScaledVector(spread,width);
      end.z += s*(.007+.017*close)*Math.abs(j);
      knuckle(hand,k);
      tip(k,end);
    }
  }
  return {solve,shoulder:pivot,elbow:elbow.position,wrist:wrist.position};
}

export class Postman {
  constructor(world) {
    this.root = group(world);
    this.base = oval(this.root,paint.snow,0,.19,0,.22,.204,.215);
    const body = this.body = group(this.root,0,.234,0);
    this.chest = oval(body,paint.snow,0,.209,0,.177,.18,.171);
    this.head = makeHead(body);
    this.buttons = group(body,0,.206,0);
    for(const y of [-.092,0,.086]) oval(this.buttons,paint.coal,0,y,Math.sqrt(.17**2-y*y),.015);
    const scarf = this.scarf = group(body,0,.325,0);
    oval(scarf,paint.red,0,0,0,.172,.051,.169);
    oval(scarf,paint.red,0,.021,0,.165,.032,.159).rotation.z = .09;
    for(let i=0;i<32;i++) {
      const a=i*.195;
      const stitch=oval(scarf,paint.red,.155*Math.cos(a),.006,.155*Math.sin(a),.022,.032+.008*Math.cos(i*1.7),.018);
      stitch.rotation.z=.56*Math.sin(a);
    }
    powderPatch(scarf,48,(rnd,i)=>{
      const a=.112*i;
      return [.148*Math.sin(a),.041+.006*rnd(),.148*Math.cos(a),.002+.006*rnd(),.5];
    });
    this.tails = sides.map(s=>{
      const tail = group(scarf,-.135,.009,s*.038);
      const cloth = new THREE.CatmullRomCurve3([V(),V(-.038,-.06,.01),V(-.033,-.16,0),V(.018,-.26,.015)]);
      const fold = new THREE.TubeGeometry(cloth,16,.039,12);
      fold.scale(1,1,.44);
      mesh(tail,fold,paint.ribbon);
      for(let i=-2;i<=2;i++) {
        oval(tail,paint.red,.021+i*.014,-.269,0,.005,.037+.01*Math.cos(i*5),.007).rotation.z = .46;
      }
      return tail;
    });
    this.arms = group(this.root);
    this.joints = sides.map(s=>createArm(this.arms,s));
  }

  update(t,now,sky,balance={}) {
    const pose = action(t);
    const {yaw,dip,lean,reach,effort} = pose;
    const live = ease((t-4.92)/.54);
    const shift = ease((t-5.36)/.72);
    const x = SNOWMAN_X*shift;
    const {tilt=0,panic=0,lift=0,velocity=0}=balance;
    const holding=ease((t-READY+.58)/.58)*(1-ease((t-READY)/.76));
    // Rock around the lower ball. While crafting keep the fingertips in
    // workspace coordinates; while carrying, move the gift with the grip.
    this.root.rotation.z=tilt*.72*holding;
    this.root.position.set(x+.116*this.root.rotation.z,
      (Math.max(0,lift)+.018*Math.abs(tilt))*holding,0);
    this.base.rotation.z=tilt*(1-.7*holding);
    const gather = pulse((t-READY+1.56)/1.59);
    const give = pulse((t-READY-.04)/1.42);
    const patReach=ease((t-PAT+.06)/.29)*(1-ease((t-PAT-.71)/.35));
    const forward = .22*gather+.23*give+.235*patReach;
    this.body.rotation.z = -lean-forward-.019*Math.sin(now*2.4)*live;
    this.body.rotation.z+=tilt*(.62-.44*holding);
    this.body.rotation.x = .19*dip-.095*panic;
    this.body.position.y = .234-.037*forward-.062*dip-.022*effort+.006*Math.sin(now*3)*live;
    this.body.position.y+=.59*lift-.017*panic;
    const carrying = t>=START && t<PAT ? pulse((phase(t).u-.28)/.55) : 0;
    this.body.position.x = .066*lean+.09*reach+.053*carrying+.12*forward;
    this.buttons.rotation.y = yaw;
    this.tails.forEach((tail,j)=>{
      tail.rotation.z = -.29-j*.28-.065*Math.sin(now*2.2+j)+lean*.53;
      tail.rotation.z-=.54*tilt+.19*Math.tanh(velocity*.22);
      tail.rotation.x = -.48+j*.33+.21*panic*Math.sin(now*17+j);
    });
    this.head.animate(t,now,pose,balance);
    const parts = [this.base,this.chest,this.head.head];
    for(const [i,part] of parts.entries()) {
      const age=t-2-i;
      part.visible=age>=0;
      const after=age-.72;
      const bounce=after<0 ? (sky+.25-[.19,.443,.674][i])*(1-(age/.72)**2)
        : .103*Math.abs(Math.sin(after*12))*Math.exp(-after*5);
      part.position.y=[.19,.209,.44][i]+bounce;
      const squash=after<0?0:.12*Math.sin(24*after)*Math.exp(-after*8);
      part.scale.y=[.204,.18,1][i]*(1-squash);
    }
    const appear = ease((t-4.9)/.34);
    this.head.face.scale.setScalar(appear);
    this.head.hat.scale.setScalar(ease((t-5.1)/.28));
    this.head.hat.position.y = .124+.21*(1-ease((t-5.1)/.28));
    this.scarf.scale.setScalar(appear);
    this.buttons.scale.setScalar(appear);
    this.arms.visible=live>0;
    if (!this.arms.visible) return;
    this.body.updateMatrix();
    sides.forEach((s,i)=>{
      const cuddle = ease((t-READY+.72)/.72)*(1-ease((t-READY)/.55));
      const swing = yaw+.17*carrying+.2*reach+.32*give-.42*cuddle;
      const shoulder = V(s*.161*Math.cos(swing),.225,-s*.161*Math.sin(swing)).applyMatrix4(this.body.matrix);
      if(s<0) {
        const shiftToFront=ease((t-5.45)/.58)*(1-ease((t-READY-1.97)/.62));
        shoulder.z+=shiftToFront*(.171+.041*dip-shoulder.z);
        shoulder.x+=.03*shiftToFront;
      }
      const center = this.chest.position.clone().applyMatrix4(this.body.matrix);
      shoulder.sub(center).clampLength(0,.169).add(center);
      const target = handAt(t,s,now);
      target.x -= x;
      // An empty hand can counterbalance. Keep the grip when carrying
      // a snowball, handling the ribbon, or cradling the present.
      const free = t<START ? 1 : t<PAT ? 1-ease(phase(t).u/.115)+ease((phase(t).u-.92)/.08) : 0;
      target.y+=panic*free*(.126+.063*Math.sin(now*16+s));
      target.x+=panic*free*(s*.071+.08*tilt);
      if(s<0 && t>=READY+2.46) {
        const wave = ease((t-READY-2.46)/.5);
        target.x+=.057*Math.sin(now*4.6)*wave;
        target.y+=.021*Math.sin(now*3+s)*wave;
      }
      this.joints[i].solve(shoulder,shoulder.clone().lerp(target,live),t,live);
    });
  }
}
