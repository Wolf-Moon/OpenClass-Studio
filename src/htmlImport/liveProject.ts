import type {Project} from '../model';
import {stageOptions,type StageSource} from './stageOptions';
import {definitions} from '../components/resolve';
import {instanceData} from '../components/validation';
import {assertProject, dataURL, parseDataURL} from '../projectValidation';

export type CurrentCourse = {
  project: Project; name: string; slideId: string; selection: string[];
  apply: (base: Project, next: Project) => void;
};
type Part = {
  id:string; label:string; html:string; path:string[]; rank:number;
  sources:StageSource[]; uses:Set<string>;
};
function walk(value:unknown,path:string[],visit:(text:string,path:string[])=>void){
  if(typeof value==='string')visit(value,path);
  else if(value && typeof value==='object'){
    for(const [key,v] of Object.entries(value))walk(v,[...path,key],visit);
  }
}
export function readLivePages(course:CurrentCourse){
  const {project,slideId,selection}=course;
  const defs=definitions(project),parts=new Map<string,Part>();
  const decoder=new TextDecoder('utf-8',{fatal:true});
  const seenDefs=new Set<string>();
  function scan(obj:unknown,path:string[],source:StageSource,rank:number){
    const {label}=source;
    walk(obj,path,(value,keys)=>{
      const isAsset=Object.hasOwn(project.assets,value)&&project.assets[value].startsWith('data:text/html;base64,');
      if(!isAsset && !(/^(html|studentHtml|teacherHtml|srcdoc)$/i.test(keys.at(-1)!)&&/^\s*</.test(value)))return;
      const target=isAsset?['assets',value]:keys;
      const id=JSON.stringify(target);
      let part=parts.get(id);
      if(!part){
        const html=isAsset?decoder.decode(parseDataURL(project.assets[value]).bytes):value;
        part={id,label,html,path:target,rank,sources:[],uses:new Set()};
        parts.set(id,part);
      }
      part.uses.add(label);
      if(!part.sources.some(s=>s.id===source.id))part.sources.push(source);
      if(rank<part.rank)Object.assign(part,{rank,label});
    });
  }
  project.slides.forEach((slide,i)=>slide.elements.forEach((el,j)=>{
    const instance=instanceData(el),def=instance&&defs[instance.definitionId];
    const parameters={...Object.fromEntries((def?.parameters??[]).map(p=>[p.key,p.default])),...instance?.overrides};
    const label='第 '+(i+1)+' 页 · '+(el.name||def?.name||slide.name)+'（对象 '+(j+1)+'）';
    const rank=slide.id===slideId?(selection.includes(el.id)?0:1):2;
    const source={id:el.id,label,parameters,fields:def?.parameters??[],rank};
    scan(el.props,['slides',String(i),'elements',String(j),'props'],source,rank);
    if(def){
      seenDefs.add(instance.definitionId);
      scan(def,['componentDefinitions',instance.definitionId],source,rank);
    }
  }));
  for(const [id,def] of Object.entries(defs)){
    if(!seenDefs.has(id))scan(def,['componentDefinitions',id],{id,label:def.name,fields:def.parameters,parameters:Object.fromEntries(def.parameters.map(p=>[p.key,p.default]))},3);
  }
  if(!parts.size)throw Error('当前课件没有可编辑的内嵌网页。只引用网址的组件没有本地 HTML 源码。');
  return [...parts.values()].sort((a,b)=>a.rank-b.rank).map(p=>{
    const key=p.path.at(-1)!;
    const detail=p.path[0]==='assets'?project.assetNames?.[key]||key:key==='studentHtml'?'学生端':key==='teacherHtml'?'教师端':key;
    const stages=stageOptions(p.sources);
    const initialStage=Math.max(0,stages.findIndex(s=>s.rank===p.rank));
    return {...p,stages,initialStage,label:p.label+' · '+detail+(p.uses.size>1?'（共 '+p.uses.size+' 处）':'')};
  });
}
export function previewAssets(project:Project,part:Pick<StageSource,'parameters'>){
  const assets:Record<string,string>=Object.create(null);
  walk(part.parameters,[],id=>{
    if(Object.hasOwn(project.assets,id)&&/^data:(image|video|audio)\//.test(project.assets[id]))assets[id]=project.assets[id];
  });
  return assets;
}
export function applyPages(base:Project,parts:Part[],drafts:Record<string,string>){
  let result=base;
  for(const p of parts){
    const html=drafts[p.id];
    if(html===undefined||html===p.html)continue;
    if(!html.trim())throw Error('网页内容不能为空，请检查 '+p.label);
    const value=p.path[0]==='assets'?dataURL(new TextEncoder().encode(html),'text/html'):html;
    // Only clone the edited branches. Media and unrelated slides stay shared with the undo snapshot.
    function patch(node:any,index:number):any{
      if(index===p.path.length)return value;
      const key=p.path[index];
      if(!Object.hasOwn(node,key))throw Error('原网页已不存在，请重新读取课件。');
      const next=Array.isArray(node)?node.slice():{...node};
      Object.defineProperty(next,key,{value:patch(node[key],index+1),enumerable:true,writable:true,configurable:true});
      return next;
    }
    result=patch(result,0);
  }
  if(result!==base)assertProject(result);
  return result;
}
