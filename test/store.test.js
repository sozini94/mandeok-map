import test from 'node:test';
import assert from 'node:assert/strict';
import {checkRecord,createFoodStore} from '../src/store.js';
const row={name:'군포 스미야',review:'짬뽕 국물이 기억남ㅋㅋ',address:'금정역',category:'일식',latitude:37.37,longitude:126.94,keep:[]};
const jpeg=new Blob([new Uint8Array([255,216,255,217])],{type:'image/jpeg'});
function fake(){
 const rows=[],objects=new Map();
 const db={storage:{from:()=>({
  upload:async(k,v)=>{objects.set(k,v);return {data:{path:k}};},
  remove:async keys=>{keys.forEach(k=>objects.delete(k));return {data:keys};},
  createSignedUrls:async keys=>({data:keys.filter(k=>objects.has(k)).map(k=>({path:k,signedUrl:'https://signed.test/'+k}))})
 })},rpc(name){assert.equal(name,'read_food_map');const chain={order:()=>chain,range:async(a,b)=>({data:rows.filter(r=>r.user_id==='owner').slice(a,b+1).map(({user_id,version,...data})=>data)})};return chain;},from(){
   let op='list',patch,filters=[];
   const match=row=>filters.every(([k,v])=>row[k]===v);
   const b={select:()=>b,eq:(k,v)=>{filters.push([k,v]);return b;},order:()=>b,
    range:async(a,z)=>({data:rows.filter(match).slice(a,z+1).map(x=>({...x}))}),
    insert:v=>{op='insert';patch=v;return b;},update:v=>{op='update';patch=v;return b;},delete:()=>{op='delete';return b;},
    maybeSingle:async()=>{
      if(op==='insert'){rows.push(patch);return {data:{id:patch.id}};}
      const i=rows.findIndex(match);
      if(i<0)return {data:null};
      const {id}=rows[i];
      if(op==='update')rows[i]={...rows[i],...patch};else rows.splice(i,1);
      return {data:{id}};
    }};return b;
 }};
 return {db,objects,rows};
}
test('validates coordinates and required content without a visit date',()=>{
 assert.doesNotThrow(()=>checkRecord(row));for(const patch of [{latitude:null},{review:' '},{category:'unknown'}])assert.throws(()=>checkRecord({...row,...patch}));
});
test('adds photo and note, reloads them, isolates records, edits, rejects stale changes and deletes media',async()=>{
 const f=fake(), first=createFoodStore(f.db,'owner'), second=createFoodStore(f.db,'other');
 const {id}=await first.save(row,[jpeg],null);
 const restored=(await first.list())[0];
 assert.equal(restored.id,id);assert.equal('visited' in restored,false);assert.equal(restored.review,row.review);assert.ok(first.urlFor(restored.photos[0]));
 assert.deepEqual(await second.list(),[]);assert.equal(second.urlFor(restored.photos[0]),null);
 await assert.rejects(second.save({...row,keep:restored.photos},[],restored),/사진/);
 await first.save({...row,review:'후기 고침',keep:restored.photos},[],restored);
 assert.equal((await first.list())[0].review,'후기 고침');assert.equal(f.objects.size,1);
 await assert.rejects(first.save({...row,review:'오래된 화면'},[jpeg],restored),/다른 기기/);
 assert.equal(f.objects.size,1);
 const current=(await first.list())[0];await first.remove(current);
 assert.equal(f.objects.size,0);assert.deepEqual(await first.list(),[]);
});

test('public reads use the public projection but cannot save or remove',async()=>{
 const f=fake(), admin=createFoodStore(f.db,'owner'), viewer=createFoodStore(f.db,null);
 await admin.save(row,[jpeg],null);
 const list=await viewer.list();assert.equal(list.length,1);assert.equal(list[0].review,row.review);
 assert.equal('user_id' in list[0],false);assert.ok(viewer.urlFor(list[0].photos[0]));
 await assert.rejects(viewer.save(row,[jpeg],null),/관리자/);
 await assert.rejects(viewer.remove(list[0]),/관리자/);
 assert.equal((await viewer.list()).length,1);
});
