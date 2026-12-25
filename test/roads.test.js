const test=require('node:test');
const assert=require('node:assert/strict');

test('each road has two lanes wide enough for a car',async()=>{
  const {TOWN_ROADS,ROAD_LANE_WIDTH}=await import('../roads.mjs');
  assert.ok(ROAD_LANE_WIDTH>=3);
  for(const [,, ,width] of TOWN_ROADS) assert.equal(width,ROAD_LANE_WIDTH*2);
});

test('all roads form one connected network and junction surfaces do not overlap',async()=>{
  const {TOWN_ROADS,roadBounds,roadSurfaceRects}=await import('../roads.mjs');
  const boxes=TOWN_ROADS.map(roadBounds);
  const intersects=(a,b)=>a.minX<b.maxX && a.maxX>b.minX && a.minZ<b.maxZ && a.maxZ>b.minZ;
  const reached=new Set([0]);
  for(let pass=0;pass<boxes.length;pass++)
    boxes.forEach((b,i)=>{if([...reached].some(j=>intersects(b,boxes[j]))) reached.add(i);});
  assert.equal(reached.size,boxes.length);
  const surfaces=roadSurfaceRects(TOWN_ROADS);
  for(let i=0;i<surfaces.length;i++) for(let j=i+1;j<surfaces.length;j++)
    assert.equal(intersects(surfaces[i],surfaces[j]),false);
});

test('road markings stop before intersections',async()=>{
  const {TOWN_ROADS,roadBounds,roadMarkings}=await import('../roads.mjs');
  const boxes=TOWN_ROADS.map(roadBounds);
  const marks=roadMarkings(TOWN_ROADS);
  assert.ok(marks.length>100);
  for(const [x,z] of marks) {
    const containing=boxes.filter(b=>x>=b.minX && x<=b.maxX && z>=b.minZ && z<=b.maxZ);
    assert.equal(containing.length,1);
  }
});
