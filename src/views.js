export const VIEWS={
  cards:{title:'만덕이가 먹어본 집',intro:'직접 가서 먹고, 직접 찍은 맛집을 사진으로 모았어요.',label:'사진으로 보는 맛집'},
  map:{title:'오늘 뭐 먹지?',intro:'만덕이가 직접 먹어본 집, 가까운 핀부터 골라봐요.',label:'맛집 기록'},
  diary:{title:'만덕이의 한입 일기',intro:'맛있었던 데는 지도에 콕, 그날의 한 줄은 여기에.',label:'한입 일기'},
};
export const DEFAULT_VIEW='map';
export const normalizeView=value=>Object.hasOwn(VIEWS,value)?value:DEFAULT_VIEW;
export function rowMetadata(record,number){
  return [record.category,record.photos.length?'사진 '+record.photos.length+'장':null,Number.isSafeInteger(number)?'지도 '+number+'번':null].filter(Boolean).join(' · ');
}
