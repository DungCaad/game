// A seamless, seeded ground texture keeps the flat world readable at a low draw cost.
export function makeGroundTexture(THREE) {
  const size=512, canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const ctx=canvas.getContext('2d');
  let seed=73129;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};
  const layers=[8,24,64].map(n=>({n,values:Float32Array.from({length:n*n},()=>random()*2-1)}));
  function noise(layer,x,y) {
    const {n,values}=layer,fx=x*n/size,fy=y*n/size,ix=Math.floor(fx),iy=Math.floor(fy);
    let u=fx-ix,v=fy-iy;u=u*u*(3-2*u);v=v*v*(3-2*v);
    const at=(a,b)=>values[(b%n)*n+(a%n)];
    return (at(ix,iy)*(1-u)+at(ix+1,iy)*u)*(1-v)+(at(ix,iy+1)*(1-u)+at(ix+1,iy+1)*u)*v;
  }
  const pixels=ctx.createImageData(size,size);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++) {
    const i=(y*size+x)*4, broad=noise(layers[0],x,y),
      shade=broad*10+noise(layers[1],x,y)*6+noise(layers[2],x,y)*4+(random()-.5)*9;
    pixels.data[i]=98+shade+broad*3;pixels.data[i+1]=108+shade;
    pixels.data[i+2]=82+shade-broad*3;pixels.data[i+3]=255;
  }
  ctx.putImageData(pixels,0,0);
  // Wrap small gravel flecks and worn scratches across tile borders.
  for(let i=0;i<620;i++) {
    const x=random()*size,y=random()*size,r=.5+random()*2.2,angle=random()*Math.PI;
    const scratch=i<48, length=4+random()*12;
    ctx.fillStyle=random()<.5?'rgba(45,52,35,.32)':'rgba(169,163,122,.32)';
    ctx.strokeStyle='rgba(49,54,38,.28)';ctx.lineWidth=.8+random();
    for(const ox of [-size,0,size]) for(const oy of [-size,0,size]) {
      ctx.save();ctx.translate(x+ox,y+oy);ctx.rotate(angle);ctx.beginPath();
      if(scratch){ctx.moveTo(-length/2,0);ctx.lineTo(0,r*.4);ctx.lineTo(length/2,-r*.3);ctx.stroke();}
      else {ctx.ellipse(0,0,r,r*.55,0,0,Math.PI*2);ctx.fill();}
      ctx.restore();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  // A 15-unit tile divides the 240-unit world period exactly.
  texture.repeat.set(40,40);texture.anisotropy=4;
  return texture;
}
