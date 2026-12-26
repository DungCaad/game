// Shared, bounded representation of the visual poses used by local and remote avatars.
const signatures = {
  setStowed:'b', poseBag:'nn', poseLoot:'nnnnn', poseConsume:'nnnns',
  poseHeal:'nnnn', poseCarry:'nn', poseDig:'nnnn', poseRepair:'nnnnn',
  poseReload:'nnn', poseShotgun:'nnn', poseSaw:'nnnbn', poseTorch:'nn',
  poseStrike:'strike', poseAim:'nnn',
};

export function sanitizeAvatarPose(commands) {
  if (!Array.isArray(commands)) return null;
  const result=[];
  for (const command of commands.slice(0, 12)) {
    if (!Array.isArray(command) || !Object.hasOwn(signatures,command[0])) continue;
    const [name,...args]=command, signature=signatures[name];
    if (signature==='strike') {
      const a=args[0];
      if (!a || !['hands','pickaxe','shovel','light','axe'].includes(a.item)) continue;
      const n=(v,f=0)=>Number.isFinite(v)?Math.max(-1e7,Math.min(1e7,v)):f;
      result.push([name,{item:a.item,age:Math.max(0,Math.min(1,n(a.age))),
        duration:Math.max(.1,Math.min(1,n(a.duration,.5))),side:n(a.side,1)<0?-1:1,
        aimX:n(a.aimX),aimZ:n(a.aimZ,1)}]);
      continue;
    }
    const clean=[];
    let valid=true;
    for (const [i,type] of [...signature.replaceAll(' ','')].entries()) {
      const v=args[i];
      if(type==='n') {if(!Number.isFinite(v)){valid=false;break;} clean.push(Math.max(-1e7,Math.min(1e7,v)));}
      else if(type==='b') clean.push(v===true);
      else if(type==='s') {if(!['eat','drink'].includes(v)){valid=false;break;} clean.push(v);}
    }
    if(valid) result.push([name,...clean]);
  }
  return result;
}

export function applyAvatarPose(equipment, commands, age=0) {
  if(!commands) return;
  for(const [name,...args] of commands) {
    if(!Object.hasOwn(signatures,name)) continue;
    if(name==='poseStrike') args[0]={...args[0],age:Math.min(args[0].duration,args[0].age+age)};
    if(name==='poseReload') args[2]=Math.min(1,args[2]+age/2.2);
    if(name==='poseLoot' || name==='poseRepair') args[3]+=age;
    if(name==='poseHeal' || name==='poseConsume') args[3]+=age;
    if(name==='poseSaw') args[4]+=age;
    equipment[name]?.(...args);
  }
}
