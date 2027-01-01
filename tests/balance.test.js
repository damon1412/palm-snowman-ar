import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group } from 'three';
import { Balance, demoPalm } from '../src/story/balance.js';
import { Postman } from '../src/story/postman.js';
import { Story, READY } from '../src/story/timeline.js';

test('small jitter, slow drift, angle wrap and tracking changes do not startle the snowman',()=>{
  const b=new Balance();
  const palm={id:'Left',size:165,x:0,y:0};
  for(let i=0;i<25;i++) {
    const sign=i%2 ? -1 : 1;
    b.sample({...palm,x:i+sign*.45,roll:sign*(Math.PI-.002)},i*40);
    b.advance(.04);
  }
  b.sample({...palm,x:280},1000);
  b.sample({...palm,x:230,id:'Right'},1040);
  b.sample({...palm,x:200,id:'Right'},1400);
  b.sample(null,1440);
  b.sample(palm,1480);
  b.advance(.04);
  assert.deepEqual([b.panic,b.tilt,b.lift,b.burst],[0,0,0,0]);
});

test('palm displacement and rotation cause directional rocking and stronger shakes shed more snow',()=>{
  function move(x,roll=0) {
    const b=new Balance();
    const start={id:'Left',size:165,x:0,y:0,roll:0};
    b.sample(start,0);
    b.sample({...start,x,roll},40);
    b.advance(.04);
    return b;
  }
  const light=move(6), strong=move(15);
  assert.ok(light.tilt>0 && light.tilt<strong.tilt);
  assert.ok(light.burst>0 && light.burst<strong.burst);
  assert.equal(move(-15).tilt,-strong.tilt);
  assert.ok(move(0,-.21).tilt<0);
});

test('a shake produces surprise, a squint and relief, then returns to waiting without opening',()=>{
  const rig=new Postman(new Group());
  for(const fps of [15,25,60,120]) {
    const story=new Story();
    story.started=true;
    story.time=READY;
    const b=story.balance;
    const expressions=new Set();
    let bursts=0;
    for(let i=0;i<fps*5;i++) {
      const now=i/fps;
      const hand={...demoPalm(now),posture:'OPEN_PALM',pinchDist:1,tips:{x:0,y:0}};
      b.sample(hand,now*1000);
      story.tick(1/fps,[hand],{x:0,y:0,r:50},now*1000);
      if(b.burst) bursts++;
      b.burst=0;
      rig.update(READY,now,1.6,b);
      assert.ok(Math.abs(b.tilt)<=.4);
      const {gasp,eyes}=rig.head;
      for(const {eye,squint,happy,brow} of eyes) {
        assert.ok(brow.scale.x<.024);
        assert.equal([eye,squint,happy].filter(part=>part.visible).length,1);
        if(gasp.visible && eye.visible) expressions.add('surprise');
        if(squint.visible) expressions.add('squint');
        if(happy.visible) expressions.add('relief');
      }
    }
    assert.deepEqual([...expressions],['surprise','squint','relief']);
    assert.ok(bursts>1 && bursts<=7);
    assert.ok(Math.abs(b.tilt)<.001 && b.panic===0 && b.sigh<.001);
    assert.equal(story.opened,false);
    assert.equal(story.time,READY);
  }
});
