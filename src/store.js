const TABLE='food_map_places';
const BUCKET='mandeok-food-map';
const COLUMNS='id,name,review,address,category,latitude,longitude,photos,version,updated';
const types=new Set(['한식','일식','중식','양식','카페·디저트','술집','그 외']);
const MAX=1100000;
export function checkRecord(m){
  const text=(v,n)=>typeof v==='string'&&v.trim().length>0&&v.length<=n;
  if(!text(m.name,80)||!text(m.review,180)||!types.has(m.category))
    throw new Error('가게 이름, 분류, 한줄평을 확인해 주세요.');
  if(!Number.isFinite(m.latitude)||Math.abs(m.latitude)>85||!Number.isFinite(m.longitude)||Math.abs(m.longitude)>180)
    throw new Error('지도에 위치를 찍어 주세요.');
  if(typeof m.address!=='string'||m.address.length>180)throw new Error('주소는 180자 이내로 입력해 주세요.');
}
export function createFoodStore(db,uid){
  const bucket=db.storage.from(BUCKET);
  let signed=new Map();
  let at=0;
  const owned=path=>typeof path==='string'&&path.startsWith(uid+'/');
  const photoTTL=uid?3600:900;
  const urlFor=key=>signed.get(key)||null;
  function handle(error,defaultMessage){
    if(['42P01','42883','PGRST202','PGRST205'].includes(error?.code))throw new Error('Supabase에서 public-map.sql을 먼저 실행해 주세요.');
    throw new Error(defaultMessage);
  }
  async function addUrls(paths,target=signed){
    const keys=[...new Set(paths)].filter(path=>uid?owned(path):typeof path==='string');
    for(let i=0;i<keys.length;i+=75){
      const {data,error}=await bucket.createSignedUrls(keys.slice(i,i+75),photoTTL);
      if(error)continue;
      for(const img of data??[])if(img.signedUrl&&!img.error)target.set(img.path,img.signedUrl);
    }
  }
  async function list(){
    const places=[];
    for(let offset=0;;offset+=100){
      const query=uid?db.from(TABLE).select(COLUMNS).eq('user_id',uid):db.rpc('read_food_map');
      const {data,error}=await query.order('updated',{ascending:false}).order('id').range(offset,offset+99);
      if(error)handle(error,'맛집 기록을 불러오지 못했어요. 로그인과 DB 연결을 확인해 주세요.');
      places.push(...data);
      if(data.length<100)break;
    }
    const next=new Map();
    await addUrls(places.flatMap(p=>p.photos),next);
    signed=next;at=Date.now();return places;
  }
  async function discard(paths){
    if(paths.length)await bucket.remove(paths).catch(()=>{});
    for(const p of paths)signed.delete(p);
  }
  async function save(m,newFiles,previous){
    if(!uid)throw new Error('관리자만 수정할 수 있어요.');
    checkRecord(m);
    const keep=m.keep;
    if(!Array.isArray(keep)||keep.some(p=>!owned(p)||!previous?.photos.includes(p))||new Set(keep).size!==keep.length||
      keep.length+newFiles.length<1||keep.length+newFiles.length>4)throw new Error('사진을 1~4장 남겨 주세요.');
    if(newFiles.some(f=>f.type!=='image/jpeg'||f.size>MAX||!f.size))throw new Error('사진은 한 장당 약 1MB 이하여야 해요.');
    const id=previous?.id||crypto.randomUUID();
    const added=[];
    try{
      for(const file of newFiles){
        const path=uid+'/'+id+'/'+crypto.randomUUID()+'.jpg';
        added.push(path);
        const {error}=await bucket.upload(path,file,{contentType:'image/jpeg',upsert:false});
        if(error)throw new Error('사진을 저장하지 못했어요. food-map.sql 실행 여부를 확인해 주세요.');
      }
      const patch={name:m.name.trim(),review:m.review.trim(),address:m.address.trim(),category:m.category,
        latitude:m.latitude,longitude:m.longitude,photos:[...keep,...added],
        updated:new Date().toISOString(),version:crypto.randomUUID()};
      const q=previous?db.from(TABLE).update(patch).eq('id',id).eq('user_id',uid).eq('version',previous.version):
        db.from(TABLE).insert({...patch,id,user_id:uid});
      const {data,error}=await q.select('id').maybeSingle();
      if(error)handle(error,'맛집을 저장하지 못했어요. DB 설정과 연결을 확인해 주세요.');
      if(!data)throw new Error('다른 기기에서 바뀐 기록이에요. 새로고침한 뒤 다시 수정해 주세요.');
    }catch(e){await discard(added);throw e;}
    await discard((previous?.photos??[]).filter(p=>owned(p)&&!keep.includes(p)));
    return {id};
  }
  async function remove(p){
    if(!uid)throw new Error('관리자만 삭제할 수 있어요.');
    const {data,error}=await db.from(TABLE).delete().eq('id',p.id).eq('user_id',uid).eq('version',p.version).select('id').maybeSingle();
    if(error||!data)throw new Error('이미 바뀌었거나 삭제할 수 없는 기록이에요. 새로고침해 주세요.');
    await discard(p.photos.filter(owned));
  }
  return {list,save,remove,urlFor,needsPhotoRefresh:()=>Date.now()-at>(uid?45:12)*60000};
}
