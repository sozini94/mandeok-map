import {createClient} from '@supabase/supabase-js';
import {createFoodStore} from './store.js';
import {groupVisibleRecords,PIN_WIDTH,PIN_HEIGHT,PIN_ANCHOR_X,PIN_ANCHOR_Y} from './viewport.js';
import {VIEWS,DEFAULT_VIEW,normalizeView,rowMetadata} from './views.js';
import {createAddressLookup,selectMatch,tidyAddress} from './address.js';
const L=window.L;
const $=id=>document.getElementById(id);
const make=(tag,text,cls)=>{const el=document.createElement(tag);if(text!==undefined)el.textContent=text;if(cls)el.className=cls;return el;};
const action=(label,fn,cls)=>{const b=make('button',label,cls);b.type='button';b.onclick=fn;return b;};
const categories=['한식','일식','중식','양식','카페·디저트','술집','그 외'];
const HOME=[37.394,126.949];
const field=$('form').elements;
for(const [i,c] of categories.entries()){
  const label=make('label'), radio=make('input');
  radio.type='radio';radio.name='category';radio.value=c;radio.defaultChecked=i===0;
  label.append(radio,make('span',c));$('editorCategories').append(label);
}
let view=DEFAULT_VIEW;
try{view=normalizeView(localStorage.getItem('mandeok-food-map-view'));}catch{}
const tabs=[...$('views').querySelectorAll('[role="tab"]')];
function setView(value,{remember=true,focus=false}={}){
  view=normalizeView(value);
  $('browsePanel').dataset.view=view;
  $('browsePanel').setAttribute('aria-labelledby','tab-'+view);
  $('main-title').textContent=VIEWS[view].title;
  $('viewIntro').textContent=VIEWS[view].intro;
  $('recordsTitle').textContent=VIEWS[view].label;
  $('diaryStats').hidden=view!=='diary';
  for(const tab of tabs){
    const active=tab.dataset.view===view;
    tab.setAttribute('aria-selected',String(active));tab.tabIndex=active?0:-1;
    if(active&&focus)tab.focus();
  }
  if(remember)try{localStorage.setItem('mandeok-food-map-view',view);}catch{}
  if(map){
    // Force the rendered map size to catch up with the new grid before grouping pins.
    map.invalidateSize({animate:false});
    renderList(true);
  }
}
for(const [i,tab] of tabs.entries()){
  tab.onclick=()=>setView(tab.dataset.view);
  tab.onkeydown=e=>{
    const targets={ArrowRight:(i+1)%tabs.length,ArrowLeft:(i+tabs.length-1)%tabs.length,Home:0,End:tabs.length-1};
    if(!Object.hasOwn(targets,e.key))return;
    e.preventDefault();setView(tabs[targets[e.key]].dataset.view,{focus:true});
  };
}
let map, layer, store, client, isEditor=false, readerRevision=0;
function tiles(m){
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
    maxZoom:19,attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a>'
  }).addTo(m);
}
const pin=(active,n)=>L.divIcon({className:'pin'+(active?' active':''),html:Number.isSafeInteger(n)?'<b><span>'+n+'</span></b>':'<b><i></i></b>',iconSize:[PIN_WIDTH,PIN_HEIGHT],iconAnchor:[PIN_ANCHOR_X,PIN_ANCHOR_Y]});
const pinNumbers=new Map();
function paintPin(id,active){
  if(id)markers.get(id)?.setIcon(pin(active,pinNumbers.get(id)));
}
const photoUrl=id=>store.urlFor(id)||'/favicon.svg';
const phrase=p=>p.review;
let listSignature=null,returnRecordId=null;
const markers=new Map();
let records=[], filtered=[], filter='전체', openId=null, loaded=false;
let editorMap, editorMarker, editing=null, coordinates=null, keep=[], pending=[], editorGeneration=0, compressing=false, saving=false, dirty=false, addressKey='';
function errorText(e,fallback){return e instanceof Error&&e.message?e.message:fallback;}
function fit(){
  if(!filtered.length){map.setView(HOME,12);return;}
  if(filtered.length===1){map.setView([filtered[0].latitude,filtered[0].longitude],15);return;}
  map.fitBounds(filtered.map(p=>[p.latitude,p.longitude]),{padding:[34,40],maxZoom:15,animate:false});
}
function renderPins(){
  layer.clearLayers();markers.clear();pinNumbers.clear();
  for(const [i,p] of filtered.entries()){
    const number=i+1;pinNumbers.set(p.id,number);
    const marker=L.marker([p.latitude,p.longitude],{icon:pin(p.id===openId,number),title:p.name,alt:number+'번 핀 '+p.name,keyboard:true}).addTo(layer);
    markers.set(p.id,marker);
    marker.bindTooltip(make('span',p.name));
    marker.on('click',()=>showDetail(p.id));
  }
}
function closeDetail(){
  if($('detail').open)$('detail').close();
}
$('detail').addEventListener('close',()=>{
  if($('detail').open)return;
  paintPin(openId,false);
  openId=null;
  if(returnRecordId&&!$('results').contains(document.activeElement))
    [...$('results').querySelectorAll('[data-record-id]')].find(b=>b.dataset.recordId===returnRecordId)?.focus({preventScroll:true});
  returnRecordId=null;
});
function showDetail(id,center=false){
  const p=records.find(x=>x.id===id);if(!p)return;
  if(openId!==id)paintPin(openId,false);
  openId=id;paintPin(id,true);
  const detail=$('detail');
  const close=action('닫기',closeDetail);
  const heading=make('h2',p.name);heading.id='placeTitle';
  const header=make('div',undefined,'detail-head');header.append(heading,close);
  const meta=make('p',[p.category,p.address].filter(Boolean).join(' · '),'meta');
  const quote=make('p',phrase(p),'quoted');
  const quoteLabel=make('h3','만덕이 한줄평','quote-label');
  const gallery=make('div',undefined,'gallery');
  p.photos.forEach((path,i)=>{
    const thumb=make('img');thumb.src=photoUrl(path);thumb.alt=p.name+' 사진 '+(i+1);thumb.loading='lazy';
    const open=action('',()=>{$('largeImage').src=thumb.src;$('largeImage').alt=thumb.alt;$('lightbox').showModal();});
    open.setAttribute('aria-label',thumb.alt+' 크게 보기');open.append(thumb);gallery.append(open);
  });
  const actions=make('div',undefined,'detail-actions');
  if(isEditor)actions.append(action('수정',()=>openEditor(p)),action('삭제',()=>removePlace(p),'delete'));
  const link=make('a','지도 앱에서 위치 열기');link.href='https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(p.latitude+','+p.longitude);link.target='_blank';link.rel='noopener noreferrer';
  const route=make('p',undefined,'detail-route');route.append(link);
  detail.replaceChildren(header,meta,quoteLabel,quote,gallery,...(isEditor?[actions]:[]),route);detail.scrollTop=0;
  if(!detail.open)returnRecordId=document.activeElement?.dataset.recordId??null;
  // Open before moving the map so the browser can remember the list button for focus.
  if(!detail.open)detail.showModal();
  close.focus({preventScroll:true});
  if(center)map.setView([p.latitude,p.longitude],Math.max(map.getZoom(),15),{animate:false});
}
function buildEntry(p){
  const row=make('li',undefined,'record'), b=action('',()=>showDetail(p.id,view==='map'),'entry-open');
  b.dataset.recordId=p.id;
  const category=make('span',p.category,'record-kind');
  const name=make('strong',p.name,'record-name');
  const review=make('span',p.review,'record-review');
  const chevron=make('span','›','record-arrow');chevron.setAttribute('aria-hidden','true');
  const number=pinNumbers.get(p.id);
  if(view==='map'){
    const badge=make('span',String(number),'record-pin');badge.setAttribute('aria-hidden','true');
    const copy=make('span',undefined,'record-inline');copy.append(name,review);
    b.append(badge,category,copy,chevron);
  }else{
    const photo=make('span',undefined,'entry-photo');
    const url=p.photos[0]&&store.urlFor(p.photos[0]);
    if(url){
      const img=make('img');img.alt='';img.loading='lazy';img.decoding='async';img.src=url;photo.append(img);
    }else{
      photo.textContent='사진 미리보기 없음';
      photo.classList.add('no-photo');
    }
    const copy=make('span',undefined,'entry-copy');
    const heading=make('span',undefined,'entry-heading');heading.append(name,category);
    const meta=make('span',rowMetadata(p,number),'entry-meta');
    if(view==='diary')copy.append(review,heading,meta);
    else copy.append(heading,review,meta);
    b.append(photo,copy,chevron);
  }
  row.append(b);return row;
}
function recordGroup(title,items){
  const section=make('section',undefined,'record-group');
  const heading=make('h3',title,'record-group-title');
  heading.append(make('span',items.length+'곳'));
  section.append(heading,recordList(items));return section;
}
function recordList(items){
  const list=make('ul',undefined,'record-list');
  for(const p of items)list.append(buildEntry(p));
  return list;
}
function renderList(force=false){
  const out=$('results');
  if(!filtered.length){
    if(!force)return;
    const box=make('div',undefined,'empty');
    box.append(make('strong',!loaded?'기록을 불러오는 중이에요':records.length?'조건에 맞는 기록이 없어요':(isEditor?'첫 맛집을 찍어볼까요?':'아직 등록된 맛집이 없어요.')));
    if(loaded){
      box.append(make('p',records.length?'다른 분류나 검색어로 찾아보세요.':(isEditor?'가게 이름이랑 사진, 그날의 한 줄을 남겨봐요.':'기록이 추가되면 여기에 보여요.')));
      if(!records.length&&isEditor)box.append(action('＋ 첫 맛집 기록',()=>openEditor(), 'primary'));
    }
    out.replaceChildren(box);return;
  }
  if(view!=='map'){
    if(!force)return;
    const focused=out.contains(document.activeElement)?document.activeElement?.dataset.recordId:null;
    out.replaceChildren(recordList(filtered));
    if(focused)[...out.querySelectorAll('[data-record-id]')].find(b=>b.dataset.recordId===focused)?.focus({preventScroll:true});
    return;
  }
  const size=map.getSize();
  const {visible,other}=groupVisibleRecords(filtered,p=>map.latLngToContainerPoint([p.latitude,p.longitude]),size);
  const signature=JSON.stringify([visible.map(p=>p.id),other.map(p=>p.id)]);
  if(!force&&signature===listSignature)return;
  listSignature=signature;
  const focused=out.contains(document.activeElement)?document.activeElement?.dataset.recordId:null;
  const groups=[];
  if(visible.length)groups.push(recordGroup('지금 지도에 보이는 맛집',visible));
  else groups.push(make('p','지금 지도 범위에 보이는 맛집이 없어요.','no-visible'));
  if(other.length)groups.push(recordGroup('지도 밖의 기록',other));
  out.replaceChildren(...groups);
  if(focused)[...out.querySelectorAll('[data-record-id]')].find(b=>b.dataset.recordId===focused)?.focus({preventScroll:true});
}
function render(){
  const needle=$('search').value.trim().toLocaleLowerCase('ko');
  filtered=records.filter(p=>(filter==='전체'||p.category===filter)&&[p.name,p.address,p.review].some(x=>x.toLocaleLowerCase('ko').includes(needle)));
  $('count').textContent=filtered.length+'곳';
  $('diaryTotal').textContent=records.length+'곳';
  $('diaryRecent').textContent=records[0]?.name??'아직 없어요';
  const arrow=make('span','↓');arrow.setAttribute('aria-hidden','true');
  $('totalNote').replaceChildren(records.length?'맛집 기록 '+records.length+'곳 ': '맛집 기록 보기 ',arrow);
  $('filters').replaceChildren(...['전체',...categories].map(c=>{
    const b=action(c,()=>{filter=c;closeDetail();render();fit();const current=$('filters').querySelector('[aria-pressed="true"]');current?.focus({preventScroll:true});});
    b.setAttribute('aria-pressed',String(c===filter));return b;
  }));
  if(openId && !filtered.some(x=>x.id===openId))closeDetail();
  renderPins();
  renderList(true);
}
async function load(first=false){
  const rev=readerRevision;
  try{
    const fresh=await store.list();if(rev!==readerRevision)return false;
    records=fresh;loaded=true;render();
    if(first)fit();
    return true;
  }catch(e){if(rev!==readerRevision)return false;$('status').textContent=errorText(e,'기록을 불러오지 못했어요.');$('results').textContent='기록을 불러오지 못했어요.';return false;}
}
function mountMap(){
  $('workspace').hidden=false;$('footer').hidden=false;
  map=L.map('map',{scrollWheelZoom:false,worldCopyJump:true}).setView(HOME,12);tiles(map);
  layer=L.layerGroup().addTo(map);
  map.on('moveend resize',()=>renderList());
  if(typeof ResizeObserver==='function')new ResizeObserver(()=>map.invalidateSize({pan:false})).observe($('map'));
  map.on('click',e=>{
    if(!isEditor)return;
    const b=action('이 위치에 맛집 기록',()=>{map.closePopup();openEditor(null,e.latlng);});
    L.popup().setLatLng(e.latlng).setContent(b).openOn(map);
  });
}
function switchMode(user=null){
  readerRevision++;isEditor=!!user;
  store=createFoodStore(client,user?.id??null);
  $('mode').textContent=isEditor?'관리 모드':'공개 지도';
  $('mapHint').textContent=isEditor?'핀을 누르면 상세가 열려요. 빈 곳을 누르면 기록을 추가할 수 있어요.':'핀을 누르면 사진과 한줄평을 볼 수 있어요.';
  $('adminLogin').hidden=isEditor;$('logout').hidden=!isEditor;$('add').hidden=!isEditor;
  $('status').textContent='';
  records=[];loaded=false;closeDetail();render();return load(true);
}
$('fit').onclick=()=>{filter='전체';$('search').value='';closeDetail();render();fit();};
$('add').onclick=()=>openEditor();
$('search').oninput=()=>{closeDetail();render();if($('search').value.trim()&&filtered.length)fit();};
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
  else {
    addressLookup.cancel();$('addressMatches').replaceChildren();$('addressStatus').textContent='좌표로 위치를 선택했어요.';
    $('formStatus').textContent='';
  }
};
const addressLookup=createAddressLookup({
  async request(body,signal){
    const {data:{session}}=await client.auth.getSession();
    if(!session?.access_token)throw new Error('다시 로그인해 주세요.');
    const res=await fetch('/api/geocode',{method:'POST',signal,headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},body:JSON.stringify(body)});
    let payload;try{payload=await res.json();}catch{throw new Error('주소 찾기는 Vercel 배포 후 사용할 수 있어요.');}
    if(!res.ok)throw new Error(payload.error||'주소를 찾지 못했어요.');
    return payload.matches;
  },
  display(event){
    if(!$('editor').open||saving)return;
    const info=$('addressStatus'), list=$('addressMatches');
    list.replaceChildren();
    if(event.type==='idle'){info.textContent='';return;}
    if(event.type==='pending'){info.textContent='주소로 위치 찾는 중…';return;}
    if(event.type==='error'){info.textContent=event.message;return;}
    const {matches}=event;
    const result=selectMatch(matches);
    if(result==='none'){info.textContent='일치하는 주소가 없어요. 도로명·건물번호나 검색 지역을 확인해 주세요.';return;}
    if(result==='automatic'){
      const match=matches[0];
      chooseCoordinates(match.latitude,match.longitude,true);
      info.textContent='핀을 찍었어요: '+match.label;
      return;
    }
    info.textContent=matches.length===1?'이 주소의 대략적인 위치를 찾았어요. 위치가 맞는지 확인해 주세요.':'비슷한 주소가 여러 개예요. 맞는 주소를 골라주세요.';
    for(const match of matches){
      const li=make('li');
      li.append(action(match.label+(match.precise?'':' · 위치 확인 필요'),()=>{
        addressLookup.cancel();
        if(match.precise){field.address.value=match.label.slice(0,180);addressKey=$('addressCountry').value+'|'+tidyAddress(field.address.value);}
        chooseCoordinates(match.latitude,match.longitude,true);
        info.textContent='핀을 찍었어요: '+match.label;
        list.replaceChildren();
      }));
      list.append(li);
    }
  }
});
function onAddressEdited(immediate=false){
  if(!$('editor').open||saving)return;
  const address=tidyAddress(field.address.value), country=$('addressCountry').value;
  const k=country+'|'+address;
  if(!immediate&&k===addressKey)return;
  if(k!==addressKey){
    dirty=true;addressKey=k;coordinates=null;
    if(editorMarker){editorMap.removeLayer(editorMarker);editorMarker=null;}
    $('coordinates').textContent='아직 핀을 안 찍었어요';
    $('positionHint').textContent='주소를 몰라도 아래 지도에 직접 찍을 수 있어요.';
  }
  $('addressStatus').textContent='';$('addressMatches').replaceChildren();
  addressLookup.lookup(address,country,{immediate});
  if(immediate&&address.length<4)$('addressStatus').textContent='주소를 4글자 이상 입력해 주세요.';
}
field.address.addEventListener('input',e=>{if(!e.isComposing)onAddressEdited();});
field.address.addEventListener('compositionend',()=>onAddressEdited());
field.address.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();onAddressEdited(true);}});
$('addressCountry').onchange=()=>onAddressEdited();
$('lookup').onclick=()=>onAddressEdited(true);
function resetMedia(){
  for(const p of pending)URL.revokeObjectURL(p.url);
  pending=[];keep=[];$('files').value='';
}
function openEditor(p=null,location=null){
  if(!isEditor||$('editor').open)return;
  editorGeneration++;editing=p;dirty=false;compressing=saving=false;addressLookup.cancel();
  $('form').reset();resetMedia();coordinates=null;
  $('editorTitle').textContent=p?'맛집 기록 수정':'어디 다녀왔어요?';
  $('coordsBox').open=false;$('manual').value='';
  $('coordinates').textContent='아직 핀을 안 찍었어요';
  $('formStatus').textContent='';$('positionHint').textContent='주소를 몰라도 아래 지도에 직접 찍을 수 있어요.';
  $('addressStatus').textContent='';$('addressMatches').replaceChildren();
  field.name.value=p?.name??'';field.address.value=p?.address??'';
  if(p){
    const home=p.latitude>=33&&p.latitude<=39&&p.longitude>=124&&p.longitude<=132;
    const japan=p.latitude>=24&&p.latitude<=46&&p.longitude>=122&&p.longitude<=146;
    $('addressCountry').value=home?'kr':japan?'jp':'world';
  }
  addressKey=$('addressCountry').value+'|'+tidyAddress(field.address.value);
  field.category.value=p?.category??categories[0];field.review.value=p?.review??'';
  if(p)keep=[...p.photos];
  $('editor').showModal();$('editor').scrollTop=0;
  if(!editorMap){
    editorMap=L.map('pickMap',{scrollWheelZoom:false,worldCopyJump:true}).setView(HOME,12);
    tiles(editorMap);
    editorMap.on('click',e=>{addressLookup.cancel();$('addressStatus').textContent='지도에서 위치를 직접 선택했어요.';$('addressMatches').replaceChildren();chooseCoordinates(e.latlng.lat,e.latlng.lng);});
  }
  if(editorMarker){editorMap.removeLayer(editorMarker);editorMarker=null;}
  editorMap.invalidateSize();
  if(p||location){
    const lat=p?.latitude??location.lat,lng=p?.longitude??location.lng;
    editorMap.setView([lat,lng],16);chooseCoordinates(lat,lng);dirty=false;
  }else editorMap.setView(map.getCenter(),map.getZoom());
  renderMedia();$('close').focus({preventScroll:true});
}
function requestClose(){
  if(saving)return;
  if(dirty&&!confirm('저장하지 않은 내용이 있어요. 닫을까요?'))return;
  $('editor').close();
}
$('editor').addEventListener('cancel',e=>{e.preventDefault();requestClose();});
$('editor').addEventListener('close',()=>{editorGeneration++;addressLookup.cancel();resetMedia();});
$('close').onclick=$('cancel').onclick=requestClose;
$('form').addEventListener('input',()=>{dirty=true;});
function renderMedia(){
  const preview=$('preview');
  const restoreFocus=preview.contains(document.activeElement);
  const list=[...keep.map(k=>({url:photoUrl(k),remove:()=>{keep=keep.filter(x=>x!==k);}})),...pending.map(p=>({url:p.url,remove:()=>{pending=pending.filter(x=>x!==p);URL.revokeObjectURL(p.url);}}))];
  preview.replaceChildren();
  for(let i=0;i<4;i++){
    const item=list[i],first=i===0;
    const slot=make('div',undefined,'photo-slot'+(first?' cover-slot':'')+(item?' filled':''));
    if(item){
      const img=make('img');img.src=item.url;img.alt=first?'대표 사진':'선택한 사진 '+(i+1);
      const drop=action('×',()=>{if(saving||compressing)return;item.remove();dirty=true;renderMedia();},'photo-remove');
      drop.setAttribute('aria-label',img.alt+' 빼기');drop.disabled=saving||compressing;
      slot.append(img,drop);
      if(first)slot.append(make('span','대표','cover-label'));
    }else{
      const next=i===list.length;
      if(next){
        const addPhoto=action(first?'＋ 대표':'＋',()=>$('files').click(),'photo-add');
        addPhoto.disabled=compressing||saving;
        addPhoto.setAttribute('aria-label',first?'대표 사진부터 선택':'사진 추가');
        slot.append(addPhoto);
      }else{
        const plus=make('span','＋','photo-placeholder');plus.setAttribute('aria-hidden','true');slot.append(plus);
      }
    }
    preview.append(slot);
  }
  $('photoCount').textContent=list.length+' / 4장';
  $('files').disabled=list.length>=4||compressing||saving;$('save').disabled=saving||compressing;
  if(restoreFocus)preview.querySelector('button:not(:disabled)')?.focus({preventScroll:true});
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
  if(!isEditor||saving||compressing)return;
  if(!coordinates){$('formStatus').textContent='주소 검색으로 위치를 찾거나 지도에서 직접 찍어주세요.';return;}
  if(!keep.length&&!pending.length){$('formStatus').textContent='사진을 한 장 이상 골라주세요.';return;}
  addressLookup.cancel();saving=true;renderMedia();$('formStatus').textContent='맛집을 저장하는 중…';
  const entry={name:field.name.value,category:field.category.value,address:field.address.value,review:field.review.value,...coordinates,keep};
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
  if(!isEditor||!confirm('‘'+p.name+'’ 기록과 사진을 삭제할까요?'))return;
  try{
    await store.remove(p);
    closeDetail();$('status').textContent='기록을 삭제했어요.';await load();
  }catch(e){$('status').textContent=errorText(e,'기록을 삭제하지 못했어요.');}
}
const login=$('loginForm'), auth=$('authStatus'), loginBox=$('loginBox');
const url=import.meta.env.VITE_SUPABASE_URL?.trim(), key=import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
const configured=url&&/^https:\/\//i.test(url)&&key?.startsWith('sb_publishable_');
async function validateEditor(){
  const {data,error}=await client.rpc('is_food_map_editor');
  if(error)throw new Error('Supabase에서 public-map.sql을 먼저 실행하고 관리자 이메일을 확인해 주세요.');
  return data===true;
}
if(L){
  setView(view,{remember:false});
  mountMap();
  if(configured){
    try{
      client=createClient(url,key,{auth:{detectSessionInUrl:false}});
      const {data}=await client.auth.getSession();
      let admin=null;
      if(data?.session?.user){
        try{if(await validateEditor())admin=data.session.user;}catch{}
      }
      switchMode(admin);
    }catch{$('status').textContent='Supabase URL과 키를 다시 확인해 주세요.';}
  }else $('status').textContent='Vercel에서 Supabase 환경 변수를 먼저 설정해 주세요.';
}else{$('workspace').hidden=false;$('status').textContent='지도를 불러오지 못했어요. 새로고침해 주세요.';}
$('adminLogin').onclick=()=>{auth.textContent='';login.hidden=false;loginBox.showModal();login.elements.email.focus();};
$('closeLogin').onclick=()=>loginBox.close();
loginBox.addEventListener('close',()=>{login.reset();auth.textContent='';});
login.onsubmit=async e=>{
  e.preventDefault();if(!client||isEditor)return;
  const button=login.querySelector('button');button.disabled=true;auth.textContent='로그인하는 중…';
  try{
    const d=new FormData(login);
    const {data,error}=await client.auth.signInWithPassword({email:d.get('email').trim(),password:d.get('password')});
    if(error||!data?.user)throw new Error('로그인하지 못했어요. 이메일과 비밀번호를 확인해 주세요.');
    try{
      if(!await validateEditor())throw new Error('이 계정에는 지도 수정 권한이 없어요. 공개 지도는 계속 볼 수 있어요.');
    }catch(err){try{await client.auth.signOut({scope:'local'});}catch{}throw err;}
    loginBox.close();switchMode(data.user);
  }catch(err){auth.textContent=errorText(err,'로그인하지 못했어요.');}
  finally{button.disabled=false;}
};
$('logout').onclick=async()=>{
  try{const {error}=await client.auth.signOut({scope:'local'});if(error)throw error;location.reload();}
  catch{$('status').textContent='로그아웃하지 못했어요. 다시 시도해 주세요.';}
};
async function refreshPhotos(){
  if(!document.hidden&&store&&store.needsPhotoRefresh()&&!$('editor').open&&loaded){
    const id=openId;
    if(await load()&&id&&records.some(p=>p.id===id))showDetail(id);
  }
}
document.addEventListener('visibilitychange',refreshPhotos);
setInterval(refreshPhotos,60000);
