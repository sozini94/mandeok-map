import {createClient} from '@supabase/supabase-js';
import {createFoodStore} from './store.js';
const L=window.L;
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const action=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b;};
const categories=['한식','일식','중식','양식','카페·디저트','술집','그 외'];
const HOME=[37.394,126.949];
const dateKR=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const field=$('form').elements;
for(const c of categories)field.category.add(new Option(c,c));
let map, layer, store, client;
function tiles(m){
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
  }).addTo(m);
}
const pin=active=>L.divIcon({className:'pin'+(active?' active':''),html:'<b><i></i></b>',iconSize:[32,33],iconAnchor:[16,31]});
const photoUrl=id=>store.urlFor(id)||'/favicon.svg';
const phrase=p=>p.review;
let records=[], filtered=[], filter='전체', openId=null, loaded=false;
let editorMap, editorMarker, editing=null, coordinates=null, keep=[], pending=[], editorGeneration=0, compressing=false, saving=false, dirty=false;
function errorText(e,fallback){return e instanceof Error&&e.message?e.message:fallback;}
function fit(){
  if(!filtered.length){map.setView(HOME,12);return;}
  if(filtered.length===1){map.setView([filtered[0].latitude,filtered[0].longitude],15);return;}
  map.fitBounds(filtered.map(p=>[p.latitude,p.longitude]),{padding:[34,40],maxZoom:15,animate:false});
}
function renderPins(){
  layer.clearLayers();
  for(const p of filtered){
    const marker=L.marker([p.latitude,p.longitude],{icon:pin(p.id===openId),title:p.name,alt:p.name,keyboard:true}).addTo(layer);
    const name=make('span',p.name);
    marker.bindTooltip(name);
    marker.on('click',()=>showDetail(p.id,false,true));
  }
}
function resetDetail(){
  openId=null;$('detail').hidden=true;$('detail').replaceChildren();$('results').hidden=false;renderPins();
}
function showDetail(id,center=false,scroll=false){
  const p=records.find(x=>x.id===id);if(!p)return;
  openId=id;$('results').hidden=true;
  const detail=$('detail');detail.hidden=false;
  const back=action('목록으로',resetDetail);
  const heading=make('h3',p.name);heading.tabIndex=-1;
  const meta=make('p',[p.category,p.visited,p.address].filter(Boolean).join(' · '),'meta');
  const quote=make('p',phrase(p),'quoted');
  const gallery=make('div',undefined,'gallery');
  p.photos.forEach((path,i)=>{
    const thumb=make('img');thumb.src=photoUrl(path);thumb.alt=p.name+' 사진 '+(i+1);thumb.loading='lazy';
    const open=action('',()=>{$('largeImage').src=thumb.src;$('largeImage').alt=thumb.alt;$('lightbox').showModal();});
    open.setAttribute('aria-label',thumb.alt+' 크게 보기');open.append(thumb);gallery.append(open);
  });
  const actions=make('div',undefined,'detail-actions');
  actions.append(action('수정',()=>openEditor(p)),action('삭제',()=>removePlace(p),'delete'));
  const link=make('a','지도 앱에서 위치 열기');link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.latitude+','+p.longitude);link.target='_blank';link.rel='noopener noreferrer';
  const route=make('p');route.append(link);
  detail.replaceChildren(back,heading,meta,quote,gallery,actions,route);detail.scrollTop=0;
  if(center)map.setView([p.latitude,p.longitude],Math.max(map.getZoom(),15));
  renderPins();
  if(scroll&&matchMedia('(max-width:830px)').matches){detail.parentElement.scrollIntoView({block:'nearest'});heading.focus({preventScroll:true});}
}
function render(){
  const needle=$('search').value.trim().toLocaleLowerCase('ko');
  filtered=records.filter(p=>(filter==='전체'||p.category===filter)&&[p.name,p.address,p.review].some(x=>x.toLocaleLowerCase('ko').includes(needle)));
  $('count').textContent=filtered.length+'곳';$('totalNote').textContent=records.length?'지금까지 '+records.length+'곳 기록했어요':'오늘 먹은 곳부터 시작해봐요';
  $('filters').replaceChildren(...['전체',...categories].map(c=>{
    const b=action(c,()=>{filter=c;resetDetail();render();fit();});b.setAttribute('aria-pressed',String(c===filter));return b;
  }));
  const out=$('results');out.replaceChildren();
  if(!filtered.length){
    const box=make('div',undefined,'empty');
    box.append(make('strong',!loaded?'기록을 불러오는 중이에요':records.length?'조건에 맞는 기록이 없어요':'첫 맛집을 찍어볼까요?'));
    if(loaded){
      box.append(make('p',records.length?'다른 분류나 검색어로 찾아보세요.':'가게 이름이랑 사진, 그날의 한 줄을 남겨봐요.'));
      if(!records.length)box.append(action('＋ 첫 맛집 기록',()=>openEditor(), 'primary'));
    }
    out.append(box);
  }
  for(const p of filtered){
    const row=make('div',undefined,'record'), b=action('',()=>showDetail(p.id,true,true));
    const img=make('img');img.src=photoUrl(p.photos[0]);img.alt='';img.loading='lazy';
    const text=make('div',undefined,'text');text.append(make('strong',p.name),make('span',phrase(p)));
    b.append(img,text);row.append(b);out.append(row);
  }
  if(openId && !filtered.some(x=>x.id===openId))resetDetail();
  renderPins();
}
async function load(first=false){
  try{
    records=await store.list();loaded=true;render();
    if(first)fit();
    return true;
  }catch(e){$('status').textContent=errorText(e,'기록을 불러오지 못했어요.');$('results').textContent='기록을 불러오지 못했어요.';return false;}
}
function startMap(user){
  store=createFoodStore(client,user.id);
  $('loginBox').hidden=true;$('workspace').hidden=false;$('footer').hidden=false;$('logout').hidden=false;
  map=L.map('map',{scrollWheelZoom:false,worldCopyJump:true}).setView(HOME,12);tiles(map);
  layer=L.layerGroup().addTo(map);
  map.on('click',e=>{
    const b=action('이 위치에 맛집 기록',()=>{map.closePopup();openEditor(null,e.latlng);});
    L.popup().setLatLng(e.latlng).setContent(b).openOn(map);
  });
  render();load(true);
}
$('fit').onclick=fit;
$('add').onclick=()=>openEditor();
$('search').oninput=()=>{resetDetail();render();};
$('lightClose').onclick=()=>$('lightbox').close();
$('lightbox').addEventListener('close',()=>{$('largeImage').removeAttribute('src');});
function chooseCoordinates(lat,lng,recenter=false){
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>85||Math.abs(lng)>180)return false;
  coordinates={latitude:Number(lat.toFixed(6)),longitude:Number(lng.toFixed(6))};
  dirty=true;
  const point=[coordinates.latitude,coordinates.longitude];
  if(!editorMarker)editorMarker=L.marker(point,{icon:pin(true)}).addTo(editorMap);
  else editorMarker.setLatLng(point);
  if(recenter)editorMap.setView(point,Math.max(editorMap.getZoom(),16));
  $('coordinates').textContent='위치 선택됨';
  $('positionHint').textContent=point.map(n=>n.toFixed(5)).join(', ')+' · 지도에서 다시 누르면 위치가 바뀌어요.';
  return true;
}
$('applyCoords').onclick=()=>{
  const v=$('manual').value.trim();
  const at=v.match(/!3d(-?[\d.]+)!4d(-?[\d.]+)/)||v.match(/@(-?[\d.]+),\s*(-?[\d.]+)/)||v.match(/^(-?[\d.]+)\s*[, ]\s*(-?[\d.]+)$/);
  if(!at||!chooseCoordinates(Number(at[1]),Number(at[2]),true))$('formStatus').textContent='위도와 경도를 쉼표로 구분해서 넣어주세요.';
  else $('formStatus').textContent='';
};
function resetMedia(){
  for(const p of pending)URL.revokeObjectURL(p.url);
  pending=[];keep=[];$('files').value='';
}
function openEditor(p=null,location=null){
  if($('editor').open)return;
  editorGeneration++;editing=p;dirty=false;compressing=saving=false;
  $('form').reset();resetMedia();coordinates=null;
  $('editorTitle').textContent=p?'맛집 기록 수정':'맛집 기록';
  $('coordinates').textContent='아직 안 찍었어요';
  $('formStatus').textContent='';$('positionHint').textContent='아래 지도에서 가게 위치를 눌러주세요.';
  field.name.value=p?.name??'';field.address.value=p?.address??'';field.visited.value=p?.visited??dateKR();
  field.category.value=p?.category??categories[0];field.review.value=p?.review??'';
  if(p)keep=[...p.photos];
  $('editor').showModal();
  if(!editorMap){
    editorMap=L.map('pickMap',{scrollWheelZoom:false,worldCopyJump:true}).setView(HOME,12);
    tiles(editorMap);
    editorMap.on('click',e=>chooseCoordinates(e.latlng.lat,e.latlng.lng));
  }
  if(editorMarker){editorMap.removeLayer(editorMarker);editorMarker=null;}
  editorMap.invalidateSize();
  if(p||location){
    const lat=p?.latitude??location.lat,lng=p?.longitude??location.lng;
    editorMap.setView([lat,lng],16);chooseCoordinates(lat,lng);dirty=false;
  }else editorMap.setView(map.getCenter(),map.getZoom());
  renderMedia();field.name.focus({preventScroll:true});
}
function requestClose(){
  if(saving)return;
  if(dirty&&!confirm('저장하지 않은 내용이 있어요. 닫을까요?'))return;
  $('editor').close();
}
$('editor').addEventListener('cancel',e=>{e.preventDefault();requestClose();});
$('editor').addEventListener('close',()=>{editorGeneration++;resetMedia();});
$('close').onclick=$('cancel').onclick=requestClose;
$('form').addEventListener('input',()=>{dirty=true;});
function renderMedia(){
  const preview=$('preview');preview.replaceChildren();
  const list=[...keep.map(k=>({url:photoUrl(k),remove:()=>{keep=keep.filter(x=>x!==k);}})),...pending.map(p=>({url:p.url,remove:()=>{pending=pending.filter(x=>x!==p);URL.revokeObjectURL(p.url);}}))];
  list.forEach((p,i)=>{const frame=make('div'), img=make('img');img.src=p.url;img.alt='선택한 사진 '+(i+1);const drop=action('빼기',()=>{if(saving)return;p.remove();dirty=true;renderMedia();});drop.setAttribute('aria-label',img.alt+' 빼기');frame.append(img,drop);preview.append(frame);});
  $('photoCount').textContent=list.length+' / 4장';$('files').disabled=list.length>=4||compressing||saving;$('save').disabled=saving||compressing;
}
async function decodedPhoto(file){
  if(file.size>35*1024*1024)throw new Error('사진 한 장이 너무 커요. 35MB 이하 사진을 골라주세요.');
  let bitmap, temp;
  try{
    if(typeof createImageBitmap==='function'){try{bitmap=await createImageBitmap(file);}catch{}}
    if(!bitmap){temp=URL.createObjectURL(file);bitmap=new Image();bitmap.src=temp;await bitmap.decode();}
    if(!bitmap.width||!bitmap.height)throw new Error();
    const canvas=make('canvas');
    let max=1400;
    for(const quality of [.84,.72,.58,.52]){
      const ratio=Math.min(1,max/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*ratio));canvas.height=Math.max(1,Math.round(bitmap.height*ratio));
      const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if(blob&&blob.size<1100000)return blob;
      max=Math.round(max*.8);
    }
    throw new Error();
  }catch{throw new Error('이 사진을 읽지 못했어요. JPG나 PNG로 저장한 뒤 다시 골라주세요.');}
  finally{if(temp)URL.revokeObjectURL(temp);bitmap?.close?.();}
}
$('files').onchange=async()=>{
  const files=Array.from($('files').files),room=4-keep.length-pending.length, gen=editorGeneration;
  if(!files.length||compressing||saving)return;
  $('files').value='';compressing=true;renderMedia();$('formStatus').textContent='사진 크기 줄이는 중…';
  const issues=[];
  if(files.length>room)issues.push('사진은 최대 4장까지 넣을 수 있어요.');
  for(const f of files.slice(0,Math.max(0,room))){
    try{const blob=await decodedPhoto(f);if(gen!==editorGeneration)return;pending.push({blob,url:URL.createObjectURL(blob)});dirty=true;}
    catch(e){issues.push(errorText(e,'사진을 열지 못했어요.'));}
  }
  if(gen!==editorGeneration)return;
  compressing=false;$('formStatus').textContent=[...new Set(issues)].join(' ');renderMedia();
};
$('form').onsubmit=async e=>{
  e.preventDefault();
  if(saving||compressing)return;
  if(!coordinates){$('formStatus').textContent='저장할 위치를 지도에서 눌러주세요.';return;}
  if(!keep.length&&!pending.length){$('formStatus').textContent='사진을 한 장 이상 골라주세요.';return;}
  saving=true;renderMedia();$('formStatus').textContent='맛집을 저장하는 중…';
  const entry={name:field.name.value,visited:field.visited.value,category:field.category.value,address:field.address.value,review:field.review.value,...coordinates,keep};
  try{
    const res=await store.save(entry,pending.map(p=>p.blob),editing);
    saving=false;dirty=false;$('editor').close();
    $('search').value='';filter='전체';$('status').textContent='';
    if(await load()){showDetail(res.id,true,true);$('status').textContent='맛집 기록을 저장했어요.';}
    else $('status').textContent='기록은 저장됐어요. 새로고침하면 확인할 수 있어요.';
  }catch(err){$('formStatus').textContent=errorText(err,'기록을 저장하지 못했어요.');}
  finally{saving=false;renderMedia();}
};
async function removePlace(p){
  if(!confirm('‘'+p.name+'’ 기록과 사진을 삭제할까요?'))return;
  try{
    await store.remove(p);
    resetDetail();$('status').textContent='기록을 삭제했어요.';await load();
  }catch(e){$('status').textContent=errorText(e,'기록을 삭제하지 못했어요.');}
}
const login=$('loginForm'), auth=$('authStatus');
const url=import.meta.env.VITE_SUPABASE_URL?.trim(), key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const configured=url&&/^https:\/\//i.test(url)&&key?.startsWith('sb_publishable_');
if(configured&&L){
  try{
    client=createClient(url,key,{auth:{detectSessionInUrl:false}});
    const {data,error}=await client.auth.getSession();
    if(data?.session?.user)startMap(data.session.user);
    else {login.hidden=false;auth.textContent=error?'로그인 연결을 확인해 주세요.':'';}
  }catch{auth.textContent='Supabase URL과 키를 다시 확인해 주세요.';}
}else auth.textContent='Vercel에서 Supabase 환경 변수를 먼저 설정해 주세요. ZIP 안 README에 순서를 적어뒀어요.';
login.onsubmit=async e=>{
  e.preventDefault();if(!client||map)return;
  const button=login.querySelector('button');button.disabled=true;auth.textContent='로그인하는 중…';
  try{
    const d=new FormData(login);
    const {data,error}=await client.auth.signInWithPassword({email:d.get('email').trim(),password:d.get('password')});
    if(error||!data?.user)throw new Error();
    login.reset();auth.textContent='';startMap(data.user);
  }catch{auth.textContent='로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.';}
  finally{button.disabled=false;}
};
$('logout').onclick=async()=>{
  try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.reload();}
  catch{$('status').textContent='로그아웃하지 못했어요. 다시 시도해 주세요.';}
};
document.addEventListener('visibilitychange',async()=>{
  if(!document.hidden&&store&&store.needsPhotoRefresh()&&!$('editor').open&&loaded){
    const id=openId;
    if(await load()&&id&&records.some(p=>p.id===id))showDetail(id);
  }
});
