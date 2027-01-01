import { test } from 'node:test';
import assert from 'node:assert/strict';
import { playCues } from '../src/story/sound.js';
import { READY, READ } from '../src/story/motion.js';

test('sound follows story time, even when waiting or shaking',()=>{
  const events=[];
  const record=name=>events.push(name);
  for(let t=0;t<READY;t+=.067) playCues(t,Math.min(t+.067,READY),0,record);
  assert.equal(events.filter(x=>x==='land').length,3);
  assert.equal(events.filter(x=>x==='scoop').length,4);
  assert.equal(events.filter(x=>x==='pat').length,7);
  assert.equal(events.includes('pop'),false);
  events.length=0;
  playCues(READY,READY,0,record);
  playCues(READY,READY,-.5,record);
  playCues(READY,READ,0,record);
  assert.deepEqual(events,['shake','pop','spark','paper']);
});
