import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { Parcel } from '../src/story/parcel.js';
import {
  action, BANK, BOX, COUNT, LAYER, RADIUS, READY, START, TIE,
  beatTime, handAt, ribbonEnd, scoop, lidPose
} from '../src/story/motion.js';

function near(actual,expected,tolerance=1e-6) {
  assert.ok(Math.abs(actual-expected)<=tolerance,`${actual} vs ${expected}`);
}

test('both hands follow the snow throughout each lift and roll',()=>{
  for(let i=0;i<COUNT;i++) {
    const start = scoop(START,i);
    assert.ok(start.p.distanceTo(BANK)<.13);
    for(let u=.22;u<.695;u+=.01) {
      const t = beatTime(i,u);
      const {p,press} = scoop(t,i);
      assert.equal(press,0);
      for (const side of [-1,1]) near(handAt(t,side).distanceTo(p),RADIUS,.001);
    }
  }
});

test('pressure holds the bottom of each layer on the existing stack',()=>{
  for(let i=0;i<COUNT;i++) {
    const floor = i*LAYER;
    for(let u=.79;u<.92;u+=.01) {
      const t=beatTime(i,u);
      const {p,press}=scoop(t,i);
      near(p.x,BOX);
      near(p.y-floor,(1-press)*RADIUS+press*LAYER/2);
      for(const side of [-1,1]) near(handAt(t,side).y,2*p.y-floor,.006);
    }
    near(scoop(READY,i).p.y,floor+LAYER/2);
  }
});

test('ribbon ends are held through tightening, then the character turns and lifts',()=>{
  for(let t=TIE;t<TIE+3.14;t+=.025) {
    for (const side of [-1,1]) near(handAt(t,side).distanceTo(ribbonEnd(t,side)),0);
    assert.ok(action(t).yaw>.7);
  }
  assert.equal(action(READY).turn,0);
  assert.equal(action(READY+.7).turn,1);
  assert.equal(lidPose(1.2).lift,0);
  assert.equal(lidPose(2.2).lift,1);
});

test('replay restores the original snow geometry after opening',()=>{
  const scene = new Group();
  const parcel = new Parcel(scene);
  const sample = t=>{
    parcel.update(t,t);
    const meshes=[];
    scene.traverseVisible(m=>{
      if (m.isMesh) meshes.push([m.position.toArray(),m.rotation.toArray(),m.scale.toArray(),m.geometry.attributes.position.getX(0)]);
    });
    return meshes;
  };
  const before = sample(beatTime(0,.44));
  sample(READY+3);
  assert.deepEqual(sample(beatTime(0,.44)),before);
});

test('waiting hug follows breathing until the box is returned to the ground', async()=>{
  const {carry,glance}=await import('../src/story/motion.js');
  const grip = handAt(READY,-1,0).sub(carry(READY,0));
  for(const now of [1,3,7,12]) {
    const shift = carry(READY,now);
    assert.ok(shift.y>.16);
    near(handAt(READY,-1,now).sub(shift).distanceTo(grip),0);
  }
  assert.ok(glance(READY,1)-glance(READY,3)>1);
  near(carry(READY+1,4).length(),0);
});

test('expanded scroll leaves room for the character in both orientations',async()=>{
  const {readingLayout}=await import('../src/story/scroll.js');
  for(const [w,h] of [[320,568],[390,844],[430,930],[780,390],[1366,768],[768,1024]]) {
    const {stacked,x,y,s,px,py,width,height}=readingLayout(w,h);
    assert.ok(width>150 && height>135);
    if(stacked) assert.ok(py+height*.5+23<y-s);
    else assert.ok(px-width*.54-4>x+.55*s);
  }
});

test('arm segments stay in reach and elbows do not flip across the full story',async()=>{
  const { Postman }=await import('../src/story/postman.js');
  const rig=new Postman(new Group());
  let last;
  // Include a pause for waiting and a fresh look-around phase on replay.
  for(let frame=0;frame<1700;frame++) {
    const now=5.6+frame/60;
    const t=Math.min(now,READY)+Math.max(0,now-READY-4);
    rig.update(t,now,1.6);
    const positions=[];
    for(const {shoulder,elbow,wrist} of rig.joints) {
      for(const length of [shoulder.distanceTo(elbow),elbow.distanceTo(wrist)]) {
        assert.ok(length>.23 && length<.31,'arm length '+length+' at '+t);
      }
      positions.push(elbow.clone(),wrist.clone());
    }
    if(last) positions.forEach((p,i)=>{
      assert.ok(p.distanceTo(last[i])<.055,'joint skipped at '+t);
    });
    last=positions;
  }
});
