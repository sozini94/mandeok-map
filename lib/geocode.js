const JSON_HEADERS={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
const reply=(obj,status=200)=>Response.json(obj,{status,headers:JSON_HEADERS});
const allowedCountries=new Set(['kr','jp','world']);
export function normalizeInput(value){
  if(!value||!allowedCountries.has(value.country)||typeof value.address!=='string')return null;
  const address=value.address.trim().replace(/\s+/gu,' ');
  return address.length>=4&&address.length<=180?{address,country:value.country}:null;
}
export function formatMatches(json){
  const seen=new Set(),results=[];
  for(const row of Array.isArray(json?.results)?json.results:[]){
    if(!row||!Number.isFinite(row.lat)||Math.abs(row.lat)>85||!Number.isFinite(row.lon)||Math.abs(row.lon)>180||typeof row.formatted!=='string'||!row.formatted.trim())continue;
    const latitude=Number(row.lat.toFixed(6)), longitude=Number(row.lon.toFixed(6));
    const key=latitude.toFixed(5)+','+longitude.toFixed(5);
    if(seen.has(key))continue;
    seen.add(key);
    const precise=['building','amenity'].includes(row.result_type)
      && Number(row.rank?.confidence)>=0.85
      && (row.rank?.match_type==='full_match'||Number(row.rank?.confidence_building_level)>=0.9);
    results.push({latitude,longitude,label:row.formatted.trim().slice(0,260),precise});
    if(results.length>=6)break;
  }
  return results;
}
async function readBody(request){
  if(Number(request.headers.get('content-length')||0)>2048||!request.body)return null;
  const reader=request.body.getReader();let body='',size=0;const decoder=new TextDecoder();
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>2048){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}
    return JSON.parse(body+decoder.decode());
  }catch{return null;}
}
export function createGeocodeHandler(config,fetcher=fetch){
  return async function geocode(req){
    if(req.method!=='POST')return reply({error:'지원하지 않는 요청이에요.'},405);
    const auth=req.headers.get('authorization')||'';
    if(auth.length>4096||!/^Bearer [A-Za-z0-9_.-]+$/.test(auth))return reply({error:'다시 로그인해 주세요.'},401);
    if(!(req.headers.get('content-type')||'').toLowerCase().startsWith('application/json'))return reply({error:'주소 입력을 확인해 주세요.'},400);
    const query=normalizeInput(await readBody(req));
    if(!query)return reply({error:'도로명과 건물번호를 포함해서 주소를 입력해 주세요.'},400);
    if(!config.supabaseUrl||!config.supabaseKey)return reply({error:'Supabase 연결 설정을 확인해 주세요.'},503);
    try{
      const identity=await fetcher(new URL('/rest/v1/rpc/is_food_map_editor',config.supabaseUrl),{
        method:'POST',redirect:'error',headers:{apikey:config.supabaseKey,Authorization:auth,'Content-Type':'application/json'},body:'{}',signal:AbortSignal.timeout(5000)
      });
      if(identity.status===401||identity.status===403)return reply({error:'다시 로그인해 주세요.'},401);
      if(!identity.ok)return reply({error:'로그인 확인이 늦어지고 있어요. 다시 시도해 주세요.'},502);
      if(await identity.json()!==true)return reply({error:'지도 관리자만 주소를 검색할 수 있어요.'},403);
      if(!config.geoKey)return reply({error:'주소 검색 키가 아직 설정되지 않았어요. Vercel에 GEOAPIFY_API_KEY를 추가해 주세요.'},503);
      const url=new URL('https://api.geoapify.com/v1/geocode/search');
      url.search=new URLSearchParams({text:query.address,format:'json',limit:'6',lang:'ko',apiKey:config.geoKey}).toString();
      if(query.country!=='world')url.searchParams.set('filter','countrycode:'+query.country);
      const res=await fetcher(url,{redirect:'error',signal:AbortSignal.timeout(6500)});
      if(res.status===429)return reply({error:'주소 검색 사용량에 도달했어요. 잠시 후 다시 시도하거나 지도에 직접 찍어주세요.'},429);
      if(!res.ok)return reply({error:'주소 검색에 연결하지 못했어요. 잠시 후 다시 시도해 주세요.'},502);
      return reply({matches:formatMatches(await res.json())});
    }catch{return reply({error:'주소 검색이 지연되고 있어요. 다시 시도하거나 지도에 직접 찍어주세요.'},502);}
  };
}
