import assert from 'node:assert/strict';
import test from 'node:test';
import {createGeocodeHandler,formatMatches} from '../lib/geocode.js';
import {createAddressLookup,selectMatch} from '../src/address.js';
const meta={address:'경기도 안양시 동안구 시민대로 230',country:'kr'};
const exact={lat:37.39,lon:126.95,formatted:'경기도 안양시 동안구 시민대로 230',result_type:'building',rank:{confidence:0.99,match_type:'full_match'}};
const conf={supabaseUrl:'https://local.supabase.co',supabaseKey:'sb_publishable_fake',geoKey:'secret-only-on-server'};
const req=(body=meta,token='test.jwt.literal')=>new Request('https://map.test/api/geocode',{method:'POST',headers:{authorization:'Bearer '+token,'content-type':'application/json'},body:JSON.stringify(body)});
test('auto-pins only a single precise result and confirms rough or multiple addresses',()=>{
 assert.equal(selectMatch(formatMatches({results:[exact]})),'automatic');
 assert.equal(selectMatch(formatMatches({results:[exact,exact]})),'automatic');
 const rough={...exact,result_type:'street'};
 assert.equal(selectMatch(formatMatches({results:[rough]})),'options');
 assert.equal(selectMatch(formatMatches({results:[exact,{...exact,lat:37.5}]})),'options');
 assert.equal(selectMatch(formatMatches({results:[{...exact,lat:null}]})),'none');
});
test('verifies Supabase login before forwarding only the address to Geoapify',async()=>{
 const calls=[];
 const handler=createGeocodeHandler(conf,async (url,opt)=>{
   calls.push(String(url));
   if(url.hostname==='local.supabase.co'){assert.equal(opt.headers.Authorization,'Bearer test.jwt.literal');assert.equal(url.pathname,'/rest/v1/rpc/is_food_map_editor');return Response.json(true);}
   assert.equal(url.hostname,'api.geoapify.com');assert.equal(url.searchParams.get('text'),meta.address);
   assert.equal(url.searchParams.get('filter'),'countrycode:kr');assert.equal(url.searchParams.get('apiKey'),conf.geoKey);
   assert.ok(!JSON.stringify(opt).includes('test.jwt.literal'));assert.ok(!url.href.includes('secret-diary'));
   return Response.json({results:[exact]});
 });
 const res=await handler(req({...meta,review:'secret-diary'}));assert.equal(res.status,200);assert.match(res.headers.get('cache-control'),/no-store/);
 const data=await res.text();assert.ok(!data.includes(conf.geoKey));assert.equal(JSON.parse(data).matches[0].precise,true);assert.equal(calls.length,2);
});
test('denied logins, missing server key and invalid regions never call the address provider',async()=>{
 let calls=0;
 const deny=createGeocodeHandler(conf,async()=>{calls++;return new Response('',{status:401});});
 assert.equal((await deny(req())).status,401);
 assert.equal((await deny(req({...meta,country:'xx'}))).status,400);
 assert.equal(calls,1);
 const unapproved=createGeocodeHandler(conf,async()=>Response.json(false));
 assert.equal((await unapproved(req())).status,403);
 const missing=createGeocodeHandler({...conf,geoKey:''},async()=>{calls++;return Response.json(true);});
 assert.equal((await missing(req())).status,503);assert.equal(calls,2);
});
test('a stale address response cannot override a newer pin; repeat lookups use temporary cache',async()=>{
 const seen=[],inputs=[],resolvers=[];
 const lookup=createAddressLookup({
   request:(payload,signal)=>new Promise(resolve=>{inputs.push({payload,signal});resolvers.push(resolve);}),
   display:event=>seen.push(event)
 });
 const first=lookup.lookup('경기도 안양시 첫 주소','kr',{immediate:true});
 const next=lookup.lookup('경기도 군포시 새 주소','kr',{immediate:true});
 assert.equal(inputs[0].signal.aborted,true);
 resolvers[1]([{label:'새 주소',precise:true}]);await next;
 resolvers[0]([{label:'첫 주소',precise:true}]);await first;
 assert.deepEqual(seen.filter(x=>x.type==='results').map(x=>x.matches[0].label),['새 주소']);
 await lookup.lookup('경기도 군포시 새 주소','kr',{immediate:true});assert.equal(inputs.length,2);
});
