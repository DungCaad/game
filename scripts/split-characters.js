// Split a GLB containing independently rigged characters into self-contained GLBs.
const fs=require('node:fs');
const path=require('node:path');

function readGlb(file) {
  const bytes=fs.readFileSync(file),jsonSize=bytes.readUInt32LE(12);
  if(bytes.toString('ascii',0,4)!=='glTF') throw new Error('Expected a GLB file');
  const json=JSON.parse(bytes.toString('utf8',20,20+jsonSize));
  const binStart=20+jsonSize+8;
  return {json,bin:bytes.subarray(binStart,binStart+bytes.readUInt32LE(binStart-8))};
}
function writeGlb(json,bin) {
  const raw=Buffer.from(JSON.stringify(json)),j=Buffer.concat([raw,Buffer.alloc((4-raw.length%4)%4,32)]);
  const b=Buffer.concat([bin,Buffer.alloc((4-bin.length%4)%4)]),header=Buffer.alloc(20),bh=Buffer.alloc(8);
  header.write('glTF');header.writeUInt32LE(2,4);header.writeUInt32LE(28+j.length+b.length,8);
  header.writeUInt32LE(j.length,12);header.writeUInt32LE(0x4e4f534a,16);
  bh.writeUInt32LE(b.length);bh.writeUInt32LE(0x004e4942,4);
  return Buffer.concat([header,j,bh,b]);
}
function splitCharacters({json:src,bin}) {
  const parents=[];src.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>{parents[c]=i;}));
  const ancestors=i=>{const a=[];while(i!=null){a.unshift(i);i=parents[i];}return a;};
  const roots=src.skins.map(s=>s.skeleton??s.joints[0]),paths=roots.map(ancestors);
  let common=0;
  while(paths.every(p=>p[common]!=null && p[common]===paths[0][common])) common++;
  const branches=[...new Set(paths.map(p=>p[common]??p.at(-1)))];
  return branches.map(branch=>{
    const keep=new Set(ancestors(branch));
    function visit(i){keep.add(i);for(const c of src.nodes[i].children||[]) visit(c);}
    visit(branch);
    const nodeIds=[...keep].sort((a,b)=>a-b),nodeMap=new Map(nodeIds.map((v,i)=>[v,i]));
    const out={asset:src.asset,scene:0,scenes:[{nodes:(src.scenes[src.scene||0].nodes||[]).filter(i=>keep.has(i)).map(i=>nodeMap.get(i))}]};
    if(src.extensionsUsed) out.extensionsUsed=src.extensionsUsed;
    if(src.extensionsRequired) out.extensionsRequired=src.extensionsRequired;
    function select(key,ids,convert=x=>structuredClone(x)) {
      const unique=[...new Set(ids)],map=new Map(unique.map((v,i)=>[v,i]));
      if(unique.length) out[key]=unique.map(i=>convert(src[key][i],i));
      return map;
    }
    const nodes=nodeIds.map(i=>structuredClone(src.nodes[i]));
    const meshMap=select('meshes',nodes.flatMap(n=>n.mesh==null?[]:[n.mesh]));
    const skinMap=select('skins',nodes.flatMap(n=>n.skin==null?[]:[n.skin]));
    out.nodes=nodes.map(n=>{
      if(n.children) {n.children=n.children.filter(c=>keep.has(c)).map(c=>nodeMap.get(c));if(!n.children.length) delete n.children;}
      if(n.mesh!=null) n.mesh=meshMap.get(n.mesh);
      if(n.skin!=null) n.skin=skinMap.get(n.skin);
      return n;
    });
    for(const skin of out.skins||[]) {
      skin.joints=skin.joints.map(i=>nodeMap.get(i));
      if(skin.skeleton!=null) skin.skeleton=nodeMap.get(skin.skeleton);
      if(skin.joints.some(i=>i==null)) throw new Error('Character has joints outside its branch');
    }
    const primitives=(out.meshes||[]).flatMap(m=>m.primitives);
    const materialMap=select('materials',primitives.flatMap(p=>p.material==null?[]:[p.material]));
    for(const p of primitives) if(p.material!=null) p.material=materialMap.get(p.material);
    const textureRefs=[];
    function walkTextures(value,fn) {
      if(!value || typeof value!=='object') return;
      for(const [key,v] of Object.entries(value)) {
        if(key.endsWith('Texture') && v && Number.isInteger(v.index)) fn(v);
        else walkTextures(v,fn);
      }
    }
    for(const m of out.materials||[]) walkTextures(m,v=>textureRefs.push(v.index));
    const textureMap=select('textures',textureRefs);
    for(const m of out.materials||[]) walkTextures(m,v=>{v.index=textureMap.get(v.index);});
    const imageMap=select('images',(out.textures||[]).flatMap(t=>t.source==null?[]:[t.source]));
    const samplerMap=select('samplers',(out.textures||[]).flatMap(t=>t.sampler==null?[]:[t.sampler]));
    for(const t of out.textures||[]) {
      if(t.source!=null) t.source=imageMap.get(t.source);
      if(t.sampler!=null) t.sampler=samplerMap.get(t.sampler);
    }
    if(src.animations) {
      out.animations=src.animations.flatMap(a=>{
        const channels=a.channels.filter(c=>nodeMap.has(c.target.node));
        if(!channels.length) return [];
        const ids=[...new Set(channels.map(c=>c.sampler))],map=new Map(ids.map((v,i)=>[v,i]));
        return [{...structuredClone(a),samplers:ids.map(i=>structuredClone(a.samplers[i])),
          channels:channels.map(c=>({...structuredClone(c),sampler:map.get(c.sampler),target:{...c.target,node:nodeMap.get(c.target.node)}}))}];
      });
      if(!out.animations.length) delete out.animations;
    }
    const accessorIds=[];
    for(const p of primitives) {
      accessorIds.push(...Object.values(p.attributes||{}));
      if(p.indices!=null) accessorIds.push(p.indices);
      for(const target of p.targets||[]) accessorIds.push(...Object.values(target));
    }
    for(const s of out.skins||[]) if(s.inverseBindMatrices!=null) accessorIds.push(s.inverseBindMatrices);
    for(const a of out.animations||[]) for(const s of a.samplers) accessorIds.push(s.input,s.output);
    const accessorMap=select('accessors',accessorIds);
    for(const p of primitives) {
      for(const k of Object.keys(p.attributes||{})) p.attributes[k]=accessorMap.get(p.attributes[k]);
      if(p.indices!=null) p.indices=accessorMap.get(p.indices);
      for(const t of p.targets||[]) for(const k of Object.keys(t)) t[k]=accessorMap.get(t[k]);
    }
    for(const s of out.skins||[]) if(s.inverseBindMatrices!=null) s.inverseBindMatrices=accessorMap.get(s.inverseBindMatrices);
    for(const a of out.animations||[]) for(const s of a.samplers) {s.input=accessorMap.get(s.input);s.output=accessorMap.get(s.output);}
    const chunks=[],views=[];let offset=0;
    function copyView(id,start=0,length) {
      const v=src.bufferViews[id];
      if(v.buffer!==0) throw new Error('Only embedded GLB buffers are supported');
      const size=length??v.byteLength,begin=(v.byteOffset||0)+start;
      if(start+size>v.byteLength) throw new Error('Accessor exceeds its buffer view');
      const data=bin.subarray(begin,begin+size),index=views.length;
      views.push({...v,buffer:0,byteOffset:offset,byteLength:size});chunks.push(data);
      const pad=(4-size%4)%4;chunks.push(Buffer.alloc(pad));offset+=size+pad;
      return index;
    }
    const componentBytes={5120:1,5121:1,5122:2,5123:2,5125:4,5126:4};
    const components={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT2:4,MAT3:9,MAT4:16};
    for(const a of out.accessors||[]) {
      if(a.bufferView!=null) {
        const v=src.bufferViews[a.bufferView],element=componentBytes[a.componentType]*components[a.type];
        const stride=v.byteStride||element,size=(a.count-1)*stride+element;
        a.bufferView=copyView(a.bufferView,a.byteOffset||0,size);delete a.byteOffset;
      }
      if(a.sparse) {a.sparse.indices.bufferView=copyView(a.sparse.indices.bufferView);a.sparse.values.bufferView=copyView(a.sparse.values.bufferView);}
    }
    for(const i of out.images||[]) if(i.bufferView!=null) i.bufferView=copyView(i.bufferView);
    out.bufferViews=views;
    out.buffers=[{byteLength:offset}];
    return writeGlb(out,Buffer.concat(chunks));
  });
}
if(require.main===module) {
  const [input,output]=process.argv.slice(2);
  if(!input || !output) throw new Error('Usage: node scripts/split-characters.js input.glb output-directory');
  const models=splitCharacters(readGlb(input));fs.mkdirSync(output,{recursive:true});
  models.forEach((model,i)=>fs.writeFileSync(path.join(output,`character-${String(i+1).padStart(2,'0')}.glb`),model));
  console.log(`Wrote ${models.length} character files to ${output}`);
}
module.exports={readGlb,splitCharacters};
