// Lightweight deer behavior, shared by the browser and simulation tests.
(function(global){
  function createDeer(trees) {
    let seed=7919;
    const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
    if(!trees.length) return [];
    const herd=[];
    for(let i=0;i<8;i++) {
      const tree=trees[Math.floor((i+.5)*trees.length/8)];
      for(let j=0;j<3;j++) {
        const angle=random()*Math.PI*2,r=3+random()*4;
        herd.push({id:herd.length,x:tree.x+Math.sin(angle)*r,z:tree.z+Math.cos(angle)*r,
          y:0,hp:100,yaw:angle,speed:0,phase:random()*6,antlers:j===0,
          wander:angle,wanderTime:1+random()*4,flee:0,scale:.86+random()*.22});
      }
    }
    return herd;
  }
  function updateDeer(game,dt,{wrap,delta}) {
    for(const d of game.deer) {
      if(d.hp<=0) continue;
      let fx=0,fz=0,alarm=0;
      function threat(x,z,radius) {
        const dx=delta(d.x,x),dz=delta(d.z,z),len=Math.hypot(dx,dz);
        if(len>=radius) return;
        const strength=1-len/radius;
        fx+=(len>.01?dx/len:Math.sin(d.yaw))*strength;
        fz+=(len>.01?dz/len:Math.cos(d.yaw))*strength;
        alarm=Math.max(alarm,strength);
      }
      threat(game.player.x,game.player.z,10);
      for(const e of game.enemies) if(e.hp>0) threat(e.x,e.z,13);
      for(const noise of game.noiseEvents) threat(noise.x,noise.z,noise.radius);
      if(alarm>0) d.flee=Math.max(d.flee,2+alarm*2);
      else d.flee=Math.max(0,d.flee-dt);
      let desired=d.wander;
      if(d.flee>0 && Math.hypot(fx,fz)>.01) desired=Math.atan2(fx,fz);
      else if(d.flee>0) desired=d.yaw;
      else {
        d.wanderTime-=dt;
        if(d.wanderTime<=0) {
          d.wander+=Math.sin(d.phase*7+d.id)*1.5;
          d.wanderTime=2+(d.id%4);d.phase+=1;
        }
        desired=d.wander;
      }
      const turn=Math.atan2(Math.sin(desired-d.yaw),Math.cos(desired-d.yaw));
      d.yaw+=Math.max(-dt*5,Math.min(dt*5,turn));
      const target=d.flee>0?5.5:1.15;
      d.speed+=Math.max(-dt*4,Math.min(dt*6,target-d.speed));
      const x=d.x,z=d.z,dx=Math.sin(d.yaw),dz=Math.cos(d.yaw);
      d.x=wrap(d.x+dx*d.speed*dt);d.z=wrap(d.z+dz*d.speed*dt);
      game.resolveBody(d,.34*(d.scale||1),dx,dz);
      if(Math.hypot(delta(d.x,x),delta(d.z,z))<d.speed*dt*.35) {
        d.wander=d.yaw+1.7;d.yaw+=dt*3;
      }
      d.phase+=dt*d.speed*5;
    }
  }
  const api={createDeer,updateDeer};
  if(typeof module!=='undefined' && module.exports) module.exports=api;
  else global.OutpostWildlife=api;
})(globalThis);
