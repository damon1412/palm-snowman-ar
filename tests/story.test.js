import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Story, READY, READ } from '../src/story/timeline.js';
import { parseLetter } from '../src/story/letter.js';
import { CameraManager } from '../src/camera/CameraManager.js';

const target = {x:200,y:240,r:50};
const tips = {x:205,y:235};
const reach = {id:'left',tips,pinchDist:.6,posture:'NEUTRAL'};
const palm = { posture: 'OPEN_PALM', pinchDist: 1 };
const pinch = { ...reach,posture: 'PINCH', pinchDist: 0.15 };
function advance(s, frames, ...hands) {
  for(let i=0;i<frames;i++) s.tick(0.05,hands,target,s.clock=(s.clock||0)+50);
}

test('requires palm, waits through early pinch, then accepts a second hand', () => {
  const s = new Story();
  s.open();
  advance(s, 30, pinch);
  assert.equal(s.time,0);
  advance(s,20,palm);
  advance(s,450,palm,pinch);
  assert.equal(s.time,READY);
  assert.equal(s.opened,false);
  advance(s,4,palm,reach);
  advance(s,1,palm,pinch);
  assert.equal(s.opened,false);
  advance(s,5,palm,pinch);
  assert.equal(s.opened,true);
  advance(s,140);
  assert.equal(s.time,READ);
});

test('loss pauses and a fist does not open the box', () => {
  const s = new Story();
  advance(s,60,palm);
  const t = s.time;
  advance(s,30);
  assert.equal(s.time,t);
  advance(s,450,palm);
  advance(s,5,reach);
  advance(s,10,{...pinch,posture:'FIST'});
  advance(s,8,pinch);
  assert.equal(s.opened,false);
  advance(s,4,reach);
  assert.equal(s.opened,false);
  advance(s,5,pinch);
  assert.equal(s.opened,true);
});

test('letter format, unicode and limits', () => {
  const value = {to:'朋友',body:'❄\n<&>',from:'我'};
  assert.deepEqual(parseLetter(JSON.stringify(value)), value);
  for(const body of [' ',null,'雪'.repeat(361)]) {
    assert.throws(() => parseLetter(JSON.stringify({...value,body})));
  }
});

test('late camera grants release tracks after cancellation', async () => {
  let grant, stopped = false;
  Object.defineProperty(navigator,'mediaDevices',{ configurable:true, value:{
    getUserMedia: () => new Promise(resolve => { grant = resolve; })
  }});
  const cam = new CameraManager({});
  const pending = cam.start();
  cam.stop();
  grant({getTracks:()=>[{stop:()=>{stopped=true;}}]});
  await assert.rejects(pending,{name:'AbortError'});
  assert.equal(stopped,true);
  delete navigator.mediaDevices;
});

test('pinching elsewhere or arriving already pinched cannot collect a gift',()=>{
  const s=new Story();
  advance(s,500,palm);
  advance(s,5,reach);
  advance(s,10,{...pinch,tips:{x:330,y:240}});
  advance(s,20,pinch);
  assert.equal(s.opened,false);
  advance(s,4,reach);
  advance(s,10,{...pinch,id:'right'});
  assert.equal(s.opened,false);
  advance(s,5,reach);
  for (let i=0;i<20;i++) s.tick(.04,[pinch],target,s.clock+50);
  assert.equal(s.opened,false);
  advance(s,10);
  advance(s,5,pinch);
  assert.equal(s.opened,false);
  advance(s,5,reach);
  advance(s,5,pinch);
  assert.equal(s.opened,true);
});

test('legacy letters still load and all five styles survive sharing',()=>{
  const letter={to:'你',body:'一场雪',from:'我'};
  for(let i=1;i<=5;i++) {
    assert.deepEqual(parseLetter(JSON.stringify({...letter,theme:String(i)})),{...letter,theme:i});
  }
  assert.deepEqual(parseLetter(JSON.stringify({...letter,theme:7})),letter);
});
