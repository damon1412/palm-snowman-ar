import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

test('offline worker scopes navigation, models and upgrade cleanup to the project',async()=>{
  const scope='https://example.org/palm-snowman-ar/';
  const handlers={};
  const removed=[];
  const keys=['another-site','snow-post:'+scope+':old','snow-post:'+scope+':new'];
  const cache={match:url=>url};
  const caches={
    keys:async()=>keys, delete:key=>removed.push(key),
    open:async key=>{assert.equal(key,keys[2]);return cache;}
  };
  const self={registration:{scope},clients:{claim(){}},addEventListener:(k,fn)=>handlers[k]=fn};
  runInNewContext(readFileSync(new URL('../src/sw.js',import.meta.url),'utf8'),{
    self, caches, URL, VERSION:'new',FILES:['index.html','play.html','models/hand_landmarker.task']
  });
  let pending;
  handlers.activate({waitUntil:p=>pending=p});
  await pending;
  assert.deepEqual(removed,[keys[1]]);
  async function match(path,method='GET') {
    let response;
    handlers.fetch({request:{url:new URL(path,scope).href,method},respondWith:p=>response=p});
    return response;
  }
  assert.equal(await match('?sample=2#letter=private'),scope+'index.html');
  assert.equal(await match('play.html'),scope+'play.html');
  assert.equal(await match('models/hand_landmarker.task'),scope+'models/hand_landmarker.task');
  assert.equal(await match('/index.html'),undefined);
  assert.equal(await match('./','POST'),undefined);
});
