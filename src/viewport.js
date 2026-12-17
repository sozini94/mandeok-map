// Match the Leaflet icon hit box, including pins partially clipped by the map edge.
export const PIN_WIDTH=32;
export const PIN_HEIGHT=33;
export const PIN_ANCHOR_X=16;
export const PIN_ANCHOR_Y=31;
export function groupVisibleRecords(records,pointFor,size){
  const visible=[],other=[];
  for(const record of records){
    const {x,y}=pointFor(record);
    const left=x-PIN_ANCHOR_X,top=y-PIN_ANCHOR_Y;
    const isVisible=size.x>0 && size.y>0 && left<size.x && top<size.y &&
      left+PIN_WIDTH>0 && top+PIN_HEIGHT>0;
    (isVisible?visible:other).push(record);
  }
  return {visible,other};
}
