export const tidyAddress=value=>value.trim().replace(/\s+/gu,' ');
export function selectMatch(matches){
  if(!Array.isArray(matches)||matches.length===0)return 'none';
  return matches.length===1&&matches[0].precise===true?'automatic':'options';
}
export function createAddressLookup({request,display,debounce=850}){
  const cache=new Map();
  let timer, controller, epoch=0;
  function cancel(){
    clearTimeout(timer);controller?.abort();controller=null;epoch++;
  }
  function lookup(address,country,{immediate=false}={}){
    cancel();address=tidyAddress(address);
    if(address.length<4){display({type:'idle'});return;}
    const k=country+'|'+address;
    const id=epoch;
    const run=async()=>{
      if(id!==epoch)return;
      if(cache.has(k)){display({type:'results',matches:cache.get(k)});return;}
      controller=new AbortController();
      display({type:'pending'});
      try{
        const result=await request({address,country},controller.signal);
        if(id!==epoch)return;
        if(cache.size>=50)cache.delete(cache.keys().next().value);
        cache.set(k,result);
        display({type:'results',matches:result});
      }catch(e){if(id===epoch&&e?.name!=='AbortError')display({type:'error',message:e?.message||'주소 검색에 실패했어요.'});}
      finally{if(id===epoch)controller=null;}
    };
    if(immediate)return run();
    timer=setTimeout(run,debounce);
  }
  return {cancel,lookup};
}
