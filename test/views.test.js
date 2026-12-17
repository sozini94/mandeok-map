import test from 'node:test';
import assert from 'node:assert/strict';
import {VIEWS,normalizeView,rowMetadata} from '../src/views.js';

test('three modes are available and stale or malformed preferences fall back to map',()=>{
  assert.deepEqual(Object.keys(VIEWS),['cards','map','diary']);
  for(const v of ['cards','map','diary'])assert.equal(normalizeView(v),v);
  for(const v of [null,undefined,'grid','constructor','__proto__'])assert.equal(normalizeView(v),'map');
});
test('card and diary metadata use real photo counts and the assigned pin number',()=>{
  assert.equal(rowMetadata({category:'양식',photos:['a','b','c','d']},3),'양식 · 사진 4장 · 지도 3번');
  assert.equal(rowMetadata({category:'한식',photos:[]},undefined),'한식');
});
