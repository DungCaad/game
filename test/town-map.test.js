const test=require('node:test');
const assert=require('node:assert/strict');
test('town map draws roads, building symbols and player on both views',async()=>{
  const {drawTownMap,MAP_LEGEND}=await import('../town-map.mjs');
  const {delta}=require('../simulation');
  for(const overview of [false,true]) {
    const calls=[];
    const ctx=new Proxy({measureText:s=>({width:s.length*6})},{
      get:(o,k)=>k in o?o[k]:(...args)=>calls.push([k,...args]),
      set:(o,k,v)=>(o[k]=v,true)
    });
    const kinds=['home','school','store','power'];
    const shapes=kinds.map((kind,i)=>({kind,marker:[i*4,0],
      points:[[i*4-1,-1],[i*4+1,-1],[i*4+1,1],[i*4-1,1]]}));
    drawTownMap(ctx,{width:200,height:200,center:{x:0,z:0},scale:2,shapes,
      roads:[[0,5,20,3,0]],cars:[{x:2,z:2,yaw:0,hp:100}],
      player:{x:0,z:0,aimYaw:0},enemies:[{x:3,z:3}],delta,overview});
    assert.ok(calls.some(c=>c[0]==='fillRect'));
    assert.ok(calls.some(c=>c[0]==='fillText' && c[1]==='BẮC ↑'));
    if(overview) for(const kind of kinds.slice(1))
      assert.ok(calls.some(c=>c[0]==='fillText' && c[1]===MAP_LEGEND[kind].name));
  }
});

test('footprints near the opposite world seam never stretch across the radar',async()=>{
  const {drawTownMap}=await import('../town-map.mjs');
  const {delta}=require('../simulation');
  const polygons=[];let path=[];
  const ctx=new Proxy({
    beginPath(){path=[];},moveTo(x,y){path.push([x,y]);},
    lineTo(x,y){path.push([x,y]);},fill(){polygons.push(path.slice());}
  },{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)});
  drawTownMap(ctx,{width:200,height:200,center:{x:0,z:0},scale:2.5,
    shapes:[{kind:'home',points:[[118,-2],[122,-2],[122,2],[118,2]]}],
    roads:[],cars:[],player:{x:0,z:0,aimYaw:0},delta});
  assert.ok(polygons.every(p=>p.length<2 ||
    Math.max(...p.map(q=>q[0]))-Math.min(...p.map(q=>q[0]))<=15));
});

test('overview draws compact copies of footprints on both sides of the seam',async()=>{
  const {drawTownMap}=await import('../town-map.mjs');
  const {delta}=require('../simulation');
  const polygons=[];let path=[];
  const ctx=new Proxy({
    beginPath(){path=[];},moveTo(x,y){path.push([x,y]);},
    lineTo(x,y){path.push([x,y]);},fill(){if(this.fillStyle==='#594b36') polygons.push(path.slice());},
    measureText(){return {width:0};}
  },{get:(o,k)=>k in o?o[k]:()=>{},set:(o,k,v)=>(o[k]=v,true)});
  drawTownMap(ctx,{width:640,height:640,center:{x:0,z:0},scale:624/240,
    shapes:[{kind:'home',points:[[118,-2],[122,-2],[122,2],[118,2]]}],
    roads:[],cars:[],player:{x:0,z:0,aimYaw:0},delta,overview:true});
  const buildings=polygons.filter(p=>p.length===4);
  assert.equal(buildings.length,2);
  for(const p of buildings) assert.ok(Math.max(...p.map(q=>q[0]))-Math.min(...p.map(q=>q[0]))<11);
});
