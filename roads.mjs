// Shared road network for the world, map and vegetation placement.
export const ROAD_LANE_WIDTH=3.2;
export const ROAD_WIDTH=ROAD_LANE_WIDTH*2;
function between(ax,az,bx,bz) {
  const dx=bx-ax,dz=bz-az;
  return [(ax+bx)/2,(az+bz)/2,Math.hypot(dx,dz)+ROAD_WIDTH,ROAD_WIDTH,Math.atan2(-dz,dx)];
}
export const TOWN_ROADS=[
  [0,-4,240,ROAD_WIDTH,0],
  between(-112,-110,-112,110),between(112,-110,112,110),
  between(-112,-110,112,-110),between(-112,110,112,110),
  between(18,-4,18,35),between(18,19,112,19),between(-112,35,18,35)
];
export function roadBounds([x,z,length,width,yaw=0]) {
  const vertical=Math.abs(Math.sin(yaw))>.5;
  const hx=(vertical?width:length)/2,hz=(vertical?length:width)/2;
  return {minX:x-hx,maxX:x+hx,minZ:z-hz,maxZ:z+hz};
}
// Partition the union into non-overlapping rectangles so junctions never z-fight.
export function roadSurfaceRects(roads) {
  const boxes=roads.map(roadBounds);
  const xs=[...new Set(boxes.flatMap(b=>[b.minX,b.maxX]))].sort((a,b)=>a-b);
  const zs=[...new Set(boxes.flatMap(b=>[b.minZ,b.maxZ]))].sort((a,b)=>a-b);
  const result=[];
  for(let j=0;j<zs.length-1;j++) {
    let start=null;
    for(let i=0;i<xs.length-1;i++) {
      const x=(xs[i]+xs[i+1])/2,z=(zs[j]+zs[j+1])/2;
      const covered=boxes.some(b=>x>=b.minX && x<=b.maxX && z>=b.minZ && z<=b.maxZ);
      if(covered && start===null) start=xs[i];
      if(start!==null && (!covered || i===xs.length-2)) {
        const end=covered?xs[i+1]:xs[i];
        const previous=result.find(b=>b.minX===start && b.maxX===end && b.maxZ===zs[j]);
        if(previous) previous.maxZ=zs[j+1];
        else result.push({minX:start,maxX:end,minZ:zs[j],maxZ:zs[j+1]});
        start=null;
      }
    }
  }
  return result;
}
export function roadMarkings(roads) {
  const boxes=roads.map(roadBounds),marks=[];
  roads.forEach(([x,z,length,width,yaw=0],index)=>{
    const c=Math.cos(yaw),s=-Math.sin(yaw);
    for(let d=-length/2+2;d<length/2-1;d+=3.5) {
      const mx=x+d*c,mz=z+d*s;
      if(boxes.some((b,i)=>i!==index && mx>b.minX-1.5 && mx<b.maxX+1.5 &&
        mz>b.minZ-1.5 && mz<b.maxZ+1.5)) continue;
      marks.push([mx,mz,yaw]);
    }
  });
  return marks;
}
