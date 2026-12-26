import {roadMarkings} from './roads.mjs';
const markingCache=new WeakMap();
const COLORS={
  home:{fill:'#594b36',line:'#d4af73',icon:'#f7d394',name:'Nhà dân'},
  school:{fill:'#254b65',line:'#65a9d2',icon:'#a7defd',name:'Trường học'},
  store:{fill:'#634026',line:'#e3a561',icon:'#ffd49c',name:'Cửa hàng'},
  power:{fill:'#514b23',line:'#c8b64e',icon:'#f9de62',name:'Trạm điện'},
  bandit:{fill:'#422d2b',line:'#d46a58',icon:'#ff957c',name:'Căn cứ cướp'}
};
export const MAP_LEGEND=COLORS;
function symbol(ctx,kind,x,y,r,color) {
  ctx.save();ctx.translate(x,y);ctx.fillStyle=color;ctx.strokeStyle=color;ctx.lineWidth=1.4;
  ctx.beginPath();
  if(kind==='power') {
    ctx.moveTo(.1*r,-r);ctx.lineTo(-.65*r,.15*r);ctx.lineTo(0,.15*r);
    ctx.lineTo(-.15*r,r);ctx.lineTo(.7*r,-.2*r);ctx.lineTo(.1*r,-.2*r);ctx.closePath();ctx.fill();
  } else if(kind==='school') {
    ctx.moveTo(-.55*r,r);ctx.lineTo(-.55*r,-r);ctx.lineTo(.8*r,-.65*r);
    ctx.lineTo(.2*r,-.12*r);ctx.lineTo(-.55*r,-.28*r);ctx.stroke();
  } else if(kind==='store') {
    ctx.strokeRect(-.8*r,-.1*r,1.6*r,1.05*r);
    ctx.moveTo(-r,-.12*r);ctx.lineTo(-.65*r,-.85*r);ctx.lineTo(.65*r,-.85*r);
    ctx.lineTo(r,-.12*r);ctx.closePath();ctx.fill();
  } else if(kind==='bandit') {
    ctx.arc(0,0,.65*r,0,Math.PI*2);ctx.stroke();
    ctx.beginPath();ctx.arc(-.22*r,-.1*r,.08*r,0,Math.PI*2);ctx.arc(.22*r,-.1*r,.08*r,0,Math.PI*2);ctx.fill();
    ctx.fillRect(-.25*r,.18*r,.5*r,.08*r);
  } else {
    ctx.moveTo(-r,-.05*r);ctx.lineTo(0,-r);ctx.lineTo(r,-.05*r);
    ctx.lineTo(.68*r,-.05*r);ctx.lineTo(.68*r,.9*r);ctx.lineTo(-.68*r,.9*r);
    ctx.lineTo(-.68*r,-.05*r);ctx.closePath();ctx.fill();
  }
  ctx.restore();
}
export function drawTownMap(ctx,{width,height,center,scale,shapes,roads,cars,player,players=[],enemies=[],delta,worldSize=240,overview=false}) {
  const px=x=>width/2+delta(x,center.x)*scale;
  const pz=z=>height/2+delta(z,center.z)*scale;
  const period=worldSize*scale;
  // Project a whole footprint around one anchor. Wrapping each vertex separately
  // can stretch a small building across the map at the opposite world seam.
  function footprintCopies(points) {
    if(!points.length) return [];
    const [ax,az]=points[0],baseX=px(ax),baseZ=pz(az);
    const local=points.map(([x,z])=>[baseX+delta(x,ax)*scale,baseZ+delta(z,az)*scale]);
    const copies=[];
    for(const ox of [-period,0,period]) for(const oz of [-period,0,period]) {
      const p=local.map(([x,z])=>[x+ox,z+oz]);
      if(p.every(q=>q[0]<-2)||p.every(q=>q[0]>width+2)||
        p.every(q=>q[1]<-2)||p.every(q=>q[1]>height+2)) continue;
      copies.push(p);
    }
    return copies;
  }
  ctx.clearRect(0,0,width,height);ctx.fillStyle='#172724';ctx.fillRect(0,0,width,height);
  // A world-aligned grid and streets give the buildings a readable context.
  const grid=10,step=grid*scale;
  ctx.strokeStyle='#263b34';ctx.lineWidth=1;ctx.beginPath();
  const gx=width/2-center.x*scale,gz=height/2-center.z*scale;
  for(let x=((gx%step)+step)%step;x<width;x+=step) {ctx.moveTo(x,0);ctx.lineTo(x,height);}
  for(let z=((gz%step)+step)%step;z<height;z+=step) {ctx.moveTo(0,z);ctx.lineTo(width,z);}
  ctx.stroke();
  for(const [x,z,length,roadWidth,yaw=0] of roads) {
    const cx=px(x),cz=pz(z);
    for(const ox of [-period,0,period]) for(const oz of [-period,0,period]) {
      ctx.save();ctx.translate(cx+ox,cz+oz);ctx.rotate(-yaw);
      ctx.fillStyle='#535a58';ctx.fillRect(-length*scale/2,-roadWidth*scale/2,length*scale,roadWidth*scale);
      ctx.restore();
    }
  }
  if(overview) {
    if(!markingCache.has(roads)) markingCache.set(roads,roadMarkings(roads));
    ctx.fillStyle='#c3b88e';
    for(const [x,z,yaw] of markingCache.get(roads)) {
      const cx=px(x),cz=pz(z);
      for(const ox of [-period,0,period]) for(const oz of [-period,0,period]) {
        ctx.save();ctx.translate(cx+ox,cz+oz);ctx.rotate(-yaw);
        ctx.fillRect(-.7*scale,-.045*scale,1.4*scale,.09*scale);ctx.restore();
      }
    }
  }
  for(const shape of shapes) {
    const colors=COLORS[shape.kind]||COLORS.home;
    for(const points of footprintCopies(shape.points)) {
      ctx.beginPath();ctx.moveTo(...points[0]);for(const p of points.slice(1)) ctx.lineTo(...p);
      ctx.closePath();ctx.fillStyle=colors.fill;ctx.strokeStyle=colors.line;
      ctx.lineWidth=overview?1.5:1.2;ctx.fill();ctx.stroke();
    }
  }
  for(const shape of shapes) if(shape.marker) {
    const x=px(shape.marker[0]),z=pz(shape.marker[1]);
    if(x<0||z<0||x>width||z>height) continue;
    const colors=COLORS[shape.kind]||COLORS.home;
    symbol(ctx,shape.kind,x,z,overview?5:5,colors.icon);
    if(overview && shape.kind!=='home') {
      ctx.font='600 11px "Segoe UI", sans-serif';ctx.textAlign='center';
      ctx.fillStyle='#101a18';ctx.fillRect(x-ctx.measureText(colors.name).width/2-3,z+8,ctx.measureText(colors.name).width+6,15);
      ctx.fillStyle=colors.icon;ctx.fillText(colors.name,x,z+19);
    }
  }
  for(const e of enemies) {
    const x=px(e.x),z=pz(e.z);if(x<0||z<0||x>width||z>height) continue;
    ctx.fillStyle='#ff775c';ctx.beginPath();ctx.arc(x,z,overview?2.5:2,0,Math.PI*2);ctx.fill();
  }
  for(const car of cars) {
    const x=px(car.x),z=pz(car.z);if(x<0||z<0||x>width||z>height) continue;
    ctx.save();ctx.translate(x,z);ctx.rotate(Math.PI-car.yaw);
    ctx.fillStyle=car.hp>0?'#65e5ef':'#97776b';ctx.strokeStyle='#102b2a';ctx.lineWidth=1;
    const s=overview?1.1:1;
    ctx.fillRect(-2.8*s,-4.5*s,5.6*s,9*s);ctx.strokeRect(-2.8*s,-4.5*s,5.6*s,9*s);ctx.restore();
  }
  // Teammates are shown on every map at their replicated world positions.
  // Use a distinct blue marker and a small heading arrow so it stays readable
  // beside the local player's pale green marker.
  for(const teammate of players) {
    if(!teammate || teammate.id===player.id)continue;
    const x=px(teammate.x),z=pz(teammate.z);if(x<0||z<0||x>width||z>height)continue;
    ctx.save();ctx.translate(x,z);ctx.rotate(Math.PI-(teammate.yaw||0));
    const r=overview?4.8:4.4;
    ctx.fillStyle=teammate.dead?'#83949a':'#6de5e6';ctx.strokeStyle='#102724';ctx.lineWidth=1.4;
    ctx.beginPath();ctx.arc(0,0,r+1.6,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.strokeStyle=teammate.dead?'#b2b9b6':'#d4ffff';ctx.lineWidth=2.2;
    ctx.beginPath();ctx.moveTo(0,-r*.2);ctx.lineTo(0,-r-8);ctx.stroke();
    ctx.beginPath();ctx.moveTo(0,-r-5);ctx.lineTo(r*.72,-r*.55);ctx.lineTo(0,-r*.9);ctx.lineTo(-r*.72,-r*.55);ctx.closePath();
    ctx.fillStyle=teammate.dead?'#b2b9b6':'#d4ffff';ctx.fill();ctx.stroke();ctx.restore();
  }
  const x=px(player.x),z=pz(player.z);
  ctx.save();ctx.translate(x,z);ctx.rotate(Math.PI-player.aimYaw);
  ctx.fillStyle='#d9f4a62b';ctx.beginPath();ctx.moveTo(0,0);
  ctx.arc(0,0,overview?17:15,-Math.PI/2-.55,-Math.PI/2+.55);ctx.closePath();ctx.fill();
  ctx.fillStyle='#f3ffdb';ctx.strokeStyle='#263b27';ctx.lineWidth=1.5;ctx.beginPath();
  ctx.moveTo(0,-7);ctx.lineTo(5,5);ctx.lineTo(0,2.5);ctx.lineTo(-5,5);ctx.closePath();ctx.fill();ctx.stroke();ctx.restore();
  ctx.fillStyle='#b6c8b9';ctx.font='bold 10px "Segoe UI", sans-serif';ctx.textAlign='left';ctx.fillText('BẮC ↑',6,12);
}
