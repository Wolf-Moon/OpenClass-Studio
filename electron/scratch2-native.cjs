// Native SB2 projection is for validation only. Save the original ZIP, never a fake SB3.
const fail=message=>{throw Object.assign(Error(message),{status:400})};
function project(raw){
 if(!raw||typeof raw.objName!=='string'||!Array.isArray(raw.children))fail('原版 Scratch 2 只接受有效 SB2 工程，请绑定 .sb2 文件');
 if(raw.info?.savedExtensions?.length)fail('原版 Scratch 2 课堂暂不支持外部扩展');
 const targets=[raw,...raw.children.filter(x=>x&&typeof x.objName==='string')].map((r,index)=>{
  const counts=Object.create(null),blocks=Object.create(null);let nodes=0;
  function visit(v){if(++nodes>100000)fail('SB2积木结构过大');if(!Array.isArray(v))return;if(typeof v[0]==='string'){const op=v[0];const n=counts[op]=(counts[op]||0)+1;blocks[op+':'+n]={opcode:op};}for(const x of v)if(Array.isArray(x))visit(x)}
  for(const script of r.scripts||[]){if(!Array.isArray(script)||!Array.isArray(script[2]))fail('SB2积木结构无效');visit(script[2]);}
  return {name:r.objName,isStage:index===0,blocks,raw:r};
 });return {targets,nativeSB2:true,raw};
}
function validateSubmission(incoming,previous,template,protectedNames,allowNew){
 const fail=m=>{throw Object.assign(Error(m),{status:403})};
 for(const [name,ids]of Object.entries(template||{})){const t=incoming.targets.find(t=>t.name===name);if(!t||ids.some(id=>!Object.hasOwn(t.blocks,id)))fail('不能删除教师模板中的角色或预置积木');}
 for(const t of previous.targets){const n=incoming.targets.find(x=>x.name===t.name);if(!n){if(protectedNames.includes(t.name))fail('不能删除保护角色：'+t.name);continue;}if(protectedNames.includes(t.name)){
  // Runtime position/costume/variable values can change while playing; authoring data cannot.
  const stable=r=>({scripts:r.scripts,costumes:r.costumes,sounds:r.sounds,variables:(r.variables||[]).map(v=>v.name),lists:(r.lists||[]).map(v=>v.listName)});
  if(JSON.stringify(stable(t.raw))!==JSON.stringify(stable(n.raw)))fail('不能修改保护角色：'+t.name);
 }}
 if(!allowNew&&incoming.targets.some(t=>!previous.targets.some(p=>p.name===t.name)))fail('教师禁止新增角色');
}
module.exports={project,validateSubmission};
