// Shared, wrapped distance field for zombie navigation.
(function(root) {
  const N=240,W=120,COUNT=N*N,DI=[1,-1,0,0,1,1,-1,-1],DJ=[0,0,1,-1,1,-1,1,-1];
  const mod=n=>(n%N+N)%N,idx=(x,z)=>mod(z)*N+mod(x);
  const coord=n=>mod(Math.floor(n+W));
  const wrap=n=>((n+W)%(2*W)+2*W)%(2*W)-W;
  const point=i=>({x:i%N-W+.5,z:Math.floor(i/N)-W+.5});
  function pointSegment(px,pz,ax,az,bx,bz) {
    const x=bx-ax,z=bz-az,t=Math.max(0,Math.min(1,((px-ax)*x+(pz-az)*z)/(x*x+z*z||1)));
    return Math.hypot(px-ax-t*x,pz-az-t*z);
  }
  function segmentsNear(ax,az,bx,bz,cx,cz,dx,dz,r) {
    const cross=(x,z,u,v)=>x*v-z*u;
    const ux=bx-ax,uz=bz-az,vx=dx-cx,vz=dz-cz,den=cross(ux,uz,vx,vz);
    if(Math.abs(den)>1e-8) {
      const t=cross(cx-ax,cz-az,vx,vz)/den,s=cross(cx-ax,cz-az,ux,uz)/den;
      if(t>=0 && t<=1 && s>=0 && s<=1) return true;
    }
    return Math.min(pointSegment(ax,az,cx,cz,dx,dz),pointSegment(bx,bz,cx,cz,dx,dz),
      pointSegment(cx,cz,ax,az,bx,bz),pointSegment(dx,dz,ax,az,bx,bz))<=r;
  }
  class Heap {
    constructor(){this.items=[];}
    push(id,cost) {
      const a=this.items,v={id,cost};let i=a.length;a.push(v);
      while(i>0) {const p=(i-1)>>1;if(a[p].cost<=cost) break;a[i]=a[p];i=p;}a[i]=v;
    }
    pop() {
      const a=this.items,first=a[0],last=a.pop();
      if(a.length) {
        let i=0;
        while(i*2+1<a.length) {let c=i*2+1;if(c+1<a.length && a[c+1].cost<a[c].cost)c++;
          if(a[c].cost>=last.cost) break;a[i]=a[c];i=c;}
        a[i]=last;
      }
      return first;
    }
    get size(){return this.items.length;}
  }
  class Navigation {
    constructor(blocked) {this.blocked=blocked;this.edges=null;this.key='';this.dist=new Float32Array(COUNT);}
    buildEdges() {
      const valid=new Uint8Array(COUNT),edges=new Uint8Array(COUNT);
      for(let i=0;i<COUNT;i++) {const p=point(i);valid[i]=!this.blocked(p.x,p.z);}
      for(let i=0;i<COUNT;i++) if(valid[i]) {
        const x=i%N,z=Math.floor(i/N),p=point(i);
        for(let d=0;d<4;d++) {
          const j=idx(x+DI[d],z+DJ[d]);
          if(valid[j] && !this.blocked(p.x+DI[d]*.5,p.z+DJ[d]*.5)) edges[i]|=1<<d;
        }
      }
      // Diagonals require both adjoining cardinal routes to be clear.
      for(let i=0;i<COUNT;i++) if(valid[i]) {
        const x=i%N,z=Math.floor(i/N),p=point(i);
        for(let d=4;d<8;d++) {
          const a=DI[d]>0?0:1,b=DJ[d]>0?2:3;
          const ix=idx(x+DI[d],z),iz=idx(x,z+DJ[d]);
          if((edges[i]&(1<<a)) && (edges[i]&(1<<b)) && (edges[ix]&(1<<b)) && (edges[iz]&(1<<a)) &&
            !this.blocked(p.x+DI[d]*.5,p.z+DJ[d]*.5)) edges[i]|=1<<d;
        }
      }
      this.edges=edges;
    }
    update(target,doors) {
      if(!this.edges) this.buildEdges();
      const tx=coord(target.x),tz=coord(target.z);
      const closed=doors.filter(d=>d.hp>0 && !d.open && !d.carried);
      const key=tx+','+tz+':'+closed.map(d=>d.id+':'+Math.ceil(d.hp/25)+':'+d.ax+':'+d.az).join(',');
      if(key===this.key) return;
      this.key=key;
      const costs=new Map();
      for(const door of closed) {
        const cx=coord(door.ax),cz=coord(door.az);
        for(let x=cx-3;x<=cx+3;x++) for(let z=cz-3;z<=cz+3;z++) {
          const i=idx(x,z),p=point(i),ax=wrap(door.ax-p.x),az=wrap(door.az-p.z);
          const bx=ax+(door.bx-door.ax),bz=az+(door.bz-door.az);
          for(let d=0;d<8;d++) if(this.edges[i]&(1<<d)) {
            if(segmentsNear(0,0,DI[d],DJ[d],ax,az,bx,bz,door.streetProp ? door.radius+.34 : door.maxHp===80 ? .62 : .38)) {
              const edge=i*8+d;costs.set(edge,Math.max(costs.get(edge)||0,door.hp*.16+2));
            }
          }
        }
      }
      this.costs=costs;this.dist.fill(Infinity);
      let goal=idx(tx,tz);
      if(!this.edges[goal]) {
        let best=Infinity;
        for(let x=-2;x<=2;x++) for(let z=-2;z<=2;z++) {
          const j=idx(tx+x,tz+z),p=point(j),d=Math.hypot(wrap(p.x-target.x),wrap(p.z-target.z));
          if(this.edges[j] && d<best) {best=d;goal=j;}
        }
      }
      const heap=new Heap();this.dist[goal]=0;heap.push(goal,0);
      const opposite=[1,0,3,2,7,6,5,4];
      while(heap.size) {
        const {id:i,cost}=heap.pop();
        if(cost>this.dist[i]+.001 || cost>60) continue;
        const x=i%N,z=Math.floor(i/N);
        for(let d=0;d<8;d++) if(this.edges[i]&(1<<d)) {
          const j=idx(x+DI[d],z+DJ[d]);
          const next=cost+(d<4?1:Math.SQRT2)+(costs.get(j*8+opposite[d])||0);
          if(next+.001<this.dist[j]) {this.dist[j]=next;heap.push(j,next);}
        }
      }
    }
    waypoint(p,target) {
      if(!this.edges || !this.costs) return target;
      const x=coord(p.x),z=coord(p.z),i=idx(x,z);
      if(this.dist[i]===0) return target;
      let best=Infinity,chosen=null;
      for(let d=0;d<8;d++) if(this.edges[i]&(1<<d)) {
        const j=idx(x+DI[d],z+DJ[d]),cost=this.dist[j]+(d<4?1:Math.SQRT2)+(this.costs.get(i*8+d)||0);
        if(cost<best) {best=cost;chosen=point(j);}
      }
      return chosen||target;
    }
  }
  const api={Navigation};
  if(typeof module!=='undefined' && module.exports) module.exports=api;else root.OutpostNavigation=api;
})(globalThis);
