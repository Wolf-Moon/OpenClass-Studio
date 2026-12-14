import {KNOWN_ELEMENT_TYPES,type Project} from './model.js';
import {assertJson,assertProject,record,locatedProjectError} from './projectValidation.js';
import {migrateProject} from './migration.js';
import {migrateHostProject} from './hostMigration.js';
import {validateDefinition} from './components/validation.js';
import {definitionKey,type ComponentDefinition} from './components/model.js';
import {declaredAssetIds} from './components/resourceReferences.js';
import {exportProblems} from './actions.js';
import {modelViewerBuiltin} from './components/modelViewerBuiltin.generated.js';

export const PROJECT_JSON_LIMIT=64*1024*1024;
export function readProjectJSON(text:string) {
 if(new TextEncoder().encode(text).byteLength>PROJECT_JSON_LIMIT)throw Error('JSON 超过64 MiB，请使用 .ocproj 工程包处理大型媒体课件');
 let input:unknown;
 try{input=JSON.parse(text.replace(/^\uFEFF/,'').trim());}catch(e){throw Error('JSON 语法错误：'+(e instanceof Error?e.message:String(e)));}
 assertJson(input);
 const raw=record(input,'完整课件 JSON');
 if('plan' in raw || 'operations' in raw || 'contextId' in raw)throw Error('这里需要完整课件 JSON，不是半自动编辑指令；无需 contextId 或 plan');
 if(!Array.isArray(raw.slides))throw Error('缺少 slides 页面数组；请使用完整工程结构，不是 pages/objects 转换结果');
 // Expand the exact built-in reference once. Embedded definitions keep their own version and assets.
 const builtin=modelViewerBuiltin(), key=definitionKey(builtin.definition);
 const defs=raw.componentDefinitions===undefined?{}:record(raw.componentDefinitions,'componentDefinitions');
 for (const previousModel of ['user.model-viewer@1.1.0','user.model-viewer@1.1.1','user.model-viewer@1.2.0','user.model-viewer@1.3.0','user.model-viewer@1.3.1','user.model-viewer@1.4.0']) {
   if(Object.hasOwn(defs,previousModel)) continue;
   for (const slide of raw.slides) {
     if (!Array.isArray(slide?.elements)) continue;
     for (const element of slide.elements) {
       const instance=element?.props?.component;
       if (element?.type==='component' && instance?.definitionId===previousModel) instance.definitionId=key;
     }
   }
 }
 if(!Object.hasOwn(defs,key) && raw.slides.some(s=>Array.isArray(s?.elements) && s.elements.some((e:any)=>e?.type==='component' && e.props?.component?.definitionId===key))){
   const assets=record(raw.assets,'assets 资源表');
   for(const [id,value] of Object.entries(builtin.assets)){
     if(Object.hasOwn(assets,id) && assets[id]!==value)throw Error('内置 3D 模型播放器素材 ID 冲突：'+id);
     assets[id]=value;
   }
   raw.componentDefinitions={...defs,[key]:builtin.definition};
 }
 return raw;
}
export type AssetRequirement={id:string;fileName:string;embedded:boolean};
export function projectAssetRequirements(text:string):AssetRequirement[]{
 const raw=readProjectJSON(text),assets=record(raw.assets,'assets 资源表');
 const manifest=raw.assetFiles===undefined?{}:record(raw.assetFiles,'assetFiles 素材文件清单');
 const ids=new Set([...Object.keys(assets),...Object.keys(manifest)]);
 for(const id of declaredAssetIds(raw.slides))ids.add(id);
 for(const id of declaredAssetIds(raw.fonts))ids.add(id);
 for(const id of declaredAssetIds(raw.componentDefinitions))ids.add(id);
 function parameterRefs(value:unknown){
  if(!value||typeof value!=='object'||Array.isArray(value))return;
  const d=value as Record<string,unknown>;
  if(Array.isArray(d.parameters))for(const p of d.parameters){
   if(p&&typeof p==='object'&&['image','media','scratchProject'].includes(p.type)&&typeof p.default==='string'&&p.default)ids.add(p.default);
  }
  if(d.definitions&&typeof d.definitions==='object')Object.values(d.definitions).forEach(parameterRefs);
 }
 if(raw.componentDefinitions&&typeof raw.componentDefinitions==='object')Object.values(raw.componentDefinitions).forEach(parameterRefs);
 return [...ids].map(id=>{
  const entry=manifest[id];
  if(entry!==undefined&&(typeof entry!=='string'||!entry.trim()))throw Error('assetFiles 中 '+id+' 必须是文件名字符串');
  return {id,fileName:typeof entry==='string'?entry:id,embedded:typeof assets[id]==='string'&&assets[id].startsWith('data:')};
 });
}
export function matchAssetFiles(name:string,files:readonly {name:string;webkitRelativePath?:string}[]){
 const normalize=(s:string)=>s.replace(/\\/g,'/').replace(/^\.\//,'').toLowerCase();
 const wanted=normalize(name);
 return files.filter(f=>{const path=normalize(f.webkitRelativePath||f.name),relative=path.split('/').slice(1).join('/');return wanted.includes('/')?(path===wanted||relative===wanted):normalize(f.name)===wanted;});
}
export function parseProjectJSON(text:string,replacements:Record<string,string>={}):{project:Project;warnings:string[]} {
 const raw=readProjectJSON(text),requirements=projectAssetRequirements(text);
 const assets=record(raw.assets,'assets 资源表');
 for(const [id,src] of Object.entries(replacements)){if(!requirements.some(r=>r.id===id))throw Error('未知素材 ID：'+id);assets[id]=src;}
 const missing=requirements.filter(r=>typeof assets[r.id]!=='string'||!String(assets[r.id]).startsWith('data:'));
 if(missing.length){
   const ids=new Set(missing.map(r=>r.id)),hint='缺少资源，请先补齐素材：'+[...ids].join('、');
   if(Array.isArray(raw.slides))for(const [i,s] of raw.slides.entries())if(Array.isArray(s?.elements)){
     const j=s.elements.findIndex((e:any)=>ids.has(e?.props?.assetId));
     if(j>=0)throw locatedProjectError(hint,i,s,j,s.elements[j],'props.assetId');
   }
   throw Object.assign(Error(hint),{code:'ASSET_MISSING',path:'assets',hint});
 }
 delete raw.assetFiles;
 if(!Array.isArray(raw.slides))throw Error("缺少 slides");
 for(const [i,s] of raw.slides.entries()){
   const slide=record(s,`第${i+1}页`);
   if(!Array.isArray(slide.elements))throw Error(`第${i+1}页缺少 elements 对象数组`);
   for(const [j,r] of slide.elements.entries()){
     const e=record(r,`第${i+1}页对象`);
     if(!KNOWN_ELEMENT_TYPES.includes(e.type as never))throw locatedProjectError('对象类型不支持：'+String(e.type),i,slide,j,e,'type');
     if(['image','audio','video'].includes(String(e.type))){
       const props=record(e.props,'媒体 props');
       if(typeof props.assetId!=='string'||!Object.hasOwn(assets,props.assetId))throw Error(`第${i+1}页对象 ${String(e.id)} 缺少资源 ${String(props.assetId)}`);
       if(!Object.hasOwn(replacements,props.assetId)&&props.src!==undefined&&props.src!==assets[props.assetId])throw locatedProjectError('src 与 assetId 不一致，请使用资源表',i,slide,j,e,'props.src');
       props.src=assets[props.assetId];
     }
   }
 }
 assertProject(raw);
 const project=migrateHostProject(migrateProject(raw).project);
 for(const [key,d] of Object.entries(project.componentDefinitions??{})){
   validateDefinition(d as ComponentDefinition,project);
   if(key!==definitionKey(d as ComponentDefinition))throw Error('组件定义键与 componentId@componentVersion 不一致：'+key);
 }
 assertProject(project);
 const report=exportProblems(project);
 if(report.errors.length)throw Error('课件引用或组件校验失败：\n'+report.errors.slice(0,20).join('\n'));
 return {project,warnings:[...new Set(report.warnings)]};
}
