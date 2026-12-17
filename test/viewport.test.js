import test from 'node:test';
import assert from 'node:assert/strict';
import {groupVisibleRecords} from '../src/viewport.js';
const size={x:800,y:480};
test('four visible pins are first and the remaining twelve records are kept in order',()=>{
  const list=Array.from({length:16},(_,i)=>({id:i,x:1200,y:100}));
  for(const i of [2,5,7,12])list[i].x=300+i;
  const {visible,other}=groupVisibleRecords(list,p=>p,size);
  assert.deepEqual(visible.map(p=>p.id),[2,5,7,12]);
  assert.equal(other.length,12);
  assert.equal(new Set([...visible,...other].map(p=>p.id)).size,16);
});
test('partial edge pins are included, fully clipped pins are not',()=>{
  const list=[{x:-9,y:100},{x:808,y:100},{x:25,y:489},{x:-20,y:100},{x:25,y:-5}];
  assert.deepEqual(groupVisibleRecords(list,p=>p,size).visible,list.slice(0,3));
  assert.equal(groupVisibleRecords(list,p=>p,{x:0,y:0}).visible.length,0);
});
