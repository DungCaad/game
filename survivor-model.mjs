import * as THREE from 'three';

// The supplied FBX export mixes centimetre joint translations with metre
// geometry. Rebuild the bind pose in the geometry's units.
export function createSurvivorModel(gltf) {
  gltf.scene.updateMatrixWorld(true);
  const sources=[];
  gltf.scene.traverse(o=>{if(o.isSkinnedMesh) sources.push(o);});
  if(!sources.length) throw new Error('Mô hình nhân vật không có bộ xương');
  const source=sources[0], oldBones=source.skeleton.bones;
  // Use the inverse bind matrices: the node transforms in this export already
  // contain a pose with the arms down, while the vertices are in the bind pose.
  const globals=source.skeleton.boneInverses.map(inverse=>{
    const bind=inverse.clone().invert();
    const p=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
    bind.decompose(p,q,s);
    return new THREE.Matrix4().compose(p,q,new THREE.Vector3(1,1,1));
  });
  const root=new THREE.Group();
  const bones=oldBones.map(b=>{const n=new THREE.Bone();n.name=b.name;return n;});
  const indices=new Map(oldBones.map((b,i)=>[b,i]));
  for(let i=0;i<bones.length;i++) {
    const parent=indices.get(oldBones[i].parent);
    const local=parent===undefined ? globals[i] :
      globals[parent].clone().invert().multiply(globals[i]);
    local.decompose(bones[i].position,bones[i].quaternion,bones[i].scale);
    if(parent===undefined) root.add(bones[i]); else bones[parent].add(bones[i]);
  }
  root.updateMatrixWorld(true);
  const skeleton=new THREE.Skeleton(bones);
  for(const original of sources) {
    const mesh=new THREE.SkinnedMesh(original.geometry,original.material);
    mesh.name=original.name;mesh.castShadow=true;mesh.receiveShadow=true;mesh.frustumCulled=false;
    root.add(mesh);mesh.bind(skeleton,new THREE.Matrix4());
  }
  const names=new Set(bones.map(b=>b.name));
  const clips=gltf.animations.map(clip=>{
    const tracks=clip.tracks.filter(t=>names.has(t.name.split('.')[0])).map(t=>{
      const track=t.clone();
      if(track.name.endsWith('.position')) for(let i=0;i<track.values.length;i++) track.values[i]*=.01;
      return track;
    });
    return new THREE.AnimationClip(clip.name,clip.duration,tracks);
  });
  root.updateMatrixWorld(true);
  return {root,clips};
}
