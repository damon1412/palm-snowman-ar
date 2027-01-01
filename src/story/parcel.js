import * as THREE from 'three';
import { group, mesh, oval, paint, powderPatch } from './paint.js';
import {
  V, ease, carry, scoop, lidPose, ribbonPose, ribbonEnd,
  BOX, TOP, LAYER, BANK, COUNT, READY, TIE
} from './motion.js';

// Sample both surfaces on the same subdivided cube. Rounded box corners
// become smaller at internal seams as the next scoop is pressed down.
function snowLayer(parent,i) {
  const lid = i===COUNT-1;
  const half = lid ? .16 : .1525;
  const geo = new THREE.BoxGeometry(2,2,2,16,16,16);
  const m = mesh(parent,geo,paint.ice);
  m.frustumCulled = false;
  const {position,normal} = geo.attributes;
  const cube = position.clone();
  const ray = V(), point = V(), n = V(), bevel = V(), min = V();
  let lastPress, lastSeal, lastRadius;
  return (t,{p,press,r,roll,gather},seal) => {
    m.visible = r>0;
    if (!m.visible) return;
    m.position.copy(p);
    // The snow starts spread out in the bank. Gathering narrows its
    // footprint and rounds the top before either hand starts lifting.
    m.scale.set(1.14-.14*gather,.43+.57*gather,.96+.04*gather);
    m.rotation.y = -.21+roll*1.5;
    m.rotation.z = 0;
    if (lid && t>=READY) {
      const pose = lidPose(t-READY);
      m.position.copy(pose.center);
      m.rotation.z = pose.tilt;
    }
    if (lastPress===press && lastRadius===r && lastSeal===seal) return;
    lastRadius = r;
    lastPress = press;
    lastSeal = seal;
    for(let j=0;j<position.count;j++) {
      ray.fromBufferAttribute(cube,j);
      const inner = !lid && (ray.y<0 ? i>0 : i<COUNT-2);
      const seam = inner ? (ray.y<0 ? 1 : seal) : 0;
      const ry = .014-.012*seam;
      const h = LAYER*.5+.0015*seam;
      point.set(half*ray.x,h*ray.y,half*ray.z);
      bevel.set(half-.019,h-ry,half-.019);
      point.clamp(min.copy(bevel).negate(),bevel);
      n.set((half*ray.x-point.x)/.019,(h*ray.y-point.y)/ry,(half*ray.z-point.z)/.019).normalize();
      point.x += .019*n.x;
      point.z += .019*n.z;
      point.y += ry*n.y;
      ray.normalize();
      n.lerp(ray,1-press).normalize();
      point.lerp(ray.multiplyScalar(r),1-press);
      position.setXYZ(j,point.x,point.y,point.z);
      normal.setXYZ(j,n.x,n.y,n.z);
    }
    position.needsUpdate = normal.needsUpdate = true;
  };
}
// Two flexible ribbon ends. Each starts hanging from a hand, crosses the
// other end and folds back to the knot. The loop stays attached to the lid.
function bow(parent,s) {
  const geometry = new THREE.PlaneGeometry(1,1,1,32);
  const material = paint.ribbon.clone();
  material.side = THREE.DoubleSide;
  const strip = mesh(parent,geometry,material);
  strip.frustumCulled = false;
  const pos = geometry.attributes.position;
  const knots = Array.from({length:6},()=>V());
  const curve = new THREE.CatmullRomCurve3(knots);
  const p = V(), tangent = V(), dir = V();
  const offset = V(-BOX,-TOP+LAYER/2,0);
  const center = V(0,LAYER/2+.02,0);
  const axis = V(0,1,0);
  const tail = mesh(parent,new THREE.BoxGeometry(.035,.009,.16),paint.ribbon,
    s*.044,LAYER/2+.011,.062);
  tail.rotation.y = s*.57;
  let finished = false;
  return (end,{wrap,cross,loop,pull})=>{
    if(finished && pull===1) return;
    finished = pull===1;
    const hand = end.clone().add(offset).applyAxisAngle(axis,.21);
    const fold = ease((cross-.71)/.29);
    const curl = ease(loop*2);
    const loose = 1-fold;
    const extent = .072+.04*loop+.03*pull;
    for(let i=0;i<6;i++) {
      const f = i/5;
      knots[i].copy(hand);
      knots[i].x += f*s*.11*loose;
      knots[i].z -= f*s*(1-wrap)*.056*loose;
      knots[i].y -= Math.min(hand.y-offset.y-.014,.13)*f*loose;
      knots[i].y += .021*Math.sin(f*Math.PI)*loose;
    }
    // Hold the outside of the loop between two fingers while tightening.
    const h = .095-.024*pull;
    const final = [
      center,V(s*.048,.056+h*.71,-.008),V(s*extent,.056+h,-.012),
      hand,V(s*.066,.065,.014),center
    ];
    for(let i=0;i<6;i++) knots[i].lerp(final[i],fold);
    tail.scale.z = Math.max(.001,curl);
    tail.visible = fold>.1;
    for(let j=0;j<=32;j++) {
      curve.getPoint(j/32,p);
      curve.getTangent(j/32,tangent);
      dir.set(-tangent.y,tangent.x,.32).normalize().multiplyScalar(.014);
      pos.setXYZ(j*2,p.x-dir.x,p.y-dir.y,p.z-dir.z);
      pos.setXYZ(j*2+1,p.x+dir.x,p.y+dir.y,p.z+dir.z);
    }
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
  };
}
function wrapping(world) {
  const root = group(world,BOX,0,0);
  root.rotation.y = -.21;
  const lid = group(world);
  const top = group(lid);
  top.rotation.y = -.21;
  const sides = [-1,1].map(s=>{
    const bands = [0,1].map(axis=>{
      const belt = group(root);
      const cap = group(top);
      belt.rotation.y = cap.rotation.y = axis*Math.PI/2;
      const strip = mesh(belt,new THREE.BoxGeometry(.036,1,.005),paint.silk,0,0,-s*.154);
      const edge = mesh(cap,new THREE.BoxGeometry(.038,1,.005),paint.silk,0,0,-s*.161);
      const fold = mesh(cap,new THREE.BoxGeometry(.038,.005,1),paint.silk,0,LAYER/2+.002,0);
      return {strip,edge,fold};
    });
    return {bands,s,drawEnd:bow(top,s)};
  });
  const knot = oval(top,paint.red,0,LAYER/2+.026,0,.03,.025,.024);
  return t=>{
    root.visible=lid.visible=t>=TIE;
    if (!root.visible) return;
    const ribbon = ribbonPose(t);
    const {wrap,cross} = ribbon;
    const pose = lidPose(t-READY);
    lid.position.copy(pose.center);
    lid.rotation.z = pose.tilt;
    for(const {s,bands,drawEnd} of sides) {
      const end = ribbonEnd(t,s);
      for(const [i,{strip,edge,fold}] of bands.entries()) {
        const height = Math.min(TOP,end.y);
        const k = i===0 ? height : TOP*ease((wrap-.16)/.68);
        strip.scale.y = Math.min(k,TOP-LAYER);
        strip.position.y = strip.scale.y/2;
        edge.scale.y = Math.max(.0001,k-TOP+LAYER);
        edge.position.y = (edge.scale.y-LAYER)/2;
        fold.scale.z = .165*ease((wrap-.7)/.3)+.001;
        fold.position.z = -s*(.162-fold.scale.z/2);
      }
      drawEnd(end,ribbon);
    }
    knot.scale.set(.03*cross,.025*cross,.024*cross);
  };
}

export class Parcel {
  constructor(scene) {
    const world = this.root = group(scene);
    this.bank = group(world,BANK.x,0,BANK.z);
    for(let i=0;i<16;i++) {
      const a = i*2.4;
      oval(this.bank,paint.powder,.027*Math.sqrt(i)*Math.sin(a),.044-.001*i,
        .022*Math.sqrt(i)*Math.cos(a),.088,.059-.002*i,.074);
    }
    powderPatch(this.bank,104,(rnd,i)=>{
      const a=2.4*i, r=Math.sqrt(rnd());
      return [.18*r*Math.cos(a),.013+.087*(1-r*r),.128*r*Math.sin(a),.007+.023*rnd(),.65];
    });
    this.layers = Array.from({length:COUNT},(_,i)=>snowLayer(world,i));
    this.wrap = wrapping(world);
    this.inner = oval(world,paint.gold,BOX,TOP-LAYER+.003,0,.137,.01,.133);
  }

  update(t,now) {
    let remaining = COUNT;
    this.layers.forEach((render,i)=>{
      const ball = scoop(t,i);
      remaining -= ease((ball.u-.1)/.19);
      render(t,ball,i<COUNT-2 ? scoop(t,i+1).press : 0);
    });
    const height = Math.cbrt(Math.max(0,remaining/COUNT));
    this.bank.scale.setScalar(height*ease((t-1.1)/1.9));
    this.wrap(t);
    this.inner.visible = t>=READY+1.3;
    this.root.position.copy(carry(t,now));
  }
}
