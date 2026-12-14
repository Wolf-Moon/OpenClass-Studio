import {useEffect,useRef,useState} from 'react';
import type {Project} from './model';
import {parseProjectJSON,PROJECT_JSON_LIMIT,projectAssetRequirements,matchAssetFiles,type AssetRequirement} from './projectJson';
import {readLocalAsset} from './media';
import {verifyImageResources} from './desktop';
export function ProjectJsonImport({onClose,onImport}:{onClose:()=>void;onImport:(project:Project)=>Promise<boolean>}){
 const dialog=useRef<HTMLDialogElement>(null),generation=useRef(0);
 const [text,setText]=useState(''),[name,setName]=useState('尚未选择文件'),[error,setError]=useState(''),[busy,setBusy]=useState(false);
 const [requirements,setRequirements]=useState<AssetRequirement[]>([]),[supplied,setSupplied]=useState<Record<string,string>>({}),[chosen,setChosen]=useState<Record<string,string>>({}),[replaceExisting,setReplaceExisting]=useState(false);
 const [result,setResult]=useState<ReturnType<typeof parseProjectJSON>>();
 useEffect(()=>{dialog.current?.showModal();return()=>{generation.current++;};},[]);
 function change(value:string){generation.current++;setRequirements([]);setSupplied({});setChosen({});setText(value);setResult(undefined);setError('');}
 async function file(f?:File){if(!f)return;const token=++generation.current;setResult(undefined);setError('');setName(f.name);setRequirements([]);setSupplied({});setChosen({});setBusy(true);
   try{if(f.size>PROJECT_JSON_LIMIT)throw Error('文件超过64 MiB，请使用 .ocproj 工程包');const value=await f.text();if(token===generation.current)setText(value);}
   catch(e){if(token===generation.current){setText('');setError(String(e));}}finally{if(token===generation.current)setBusy(false);}}
 async function supply(files:File[],id?:string){
  const token=++generation.current;setBusy(true);setResult(undefined);setError('');
  const next={...supplied},names={...chosen},messages:string[]=[];
  try{
   for(const row of requirements){
    if(id?row.id!==id:(!replaceExisting&&(row.embedded||next[row.id])))continue;
    const matches=id?files:matchAssetFiles(row.fileName,files);
    if(matches.length!==1){messages.push(row.id+(matches.length?'：同名文件不唯一，请单独选择':'：未找到 '+row.fileName));continue;}
    const f=matches[0] as File;
    try{const asset=await readLocalAsset(f);if(token!==generation.current)return;next[row.id]=asset.src;names[row.id]=f.webkitRelativePath||f.name;}catch(e){messages.push(row.id+'：'+String(e));}
   }
   if(token===generation.current){setSupplied(next);setChosen(names);setError(messages.join('\n'));}
  }finally{if(token===generation.current)setBusy(false);}
 }
 return <dialog ref={dialog} aria-label="导入完整课件 JSON" onCancel={e=>{if(e.target!==e.currentTarget)return;if(busy)e.preventDefault();else onClose();}} style={{width:'min(960px,92vw)',maxHeight:'90vh',overflow:'auto'}}>
  <div className="preview-heading"><h2>导入完整课件 JSON</h2><button disabled={busy} onClick={onClose}>关闭</button></div>
  <p>直接粘贴或选择完整工程 JSON，无需提出需求或取得 contextId。校验不会改变当前课件；生成时将打开为一份新工程，未保存内容会先询问。</p>
  <label>选择 JSON 文件 <input aria-label="选择课件 JSON 文件" type="file" accept=".json,application/json" disabled={busy} onChange={e=>{void file(e.target.files?.[0]);e.target.value='';}}/></label><small>{name} · 最大64 MiB</small>
  <textarea aria-label="完整课件 JSON" value={text} disabled={busy} onChange={e=>change(e.target.value)} spellCheck={false} style={{display:'block',width:'100%',height:'36vh',boxSizing:'border-box',fontFamily:'monospace',margin:'12px 0'}}/>
  <button disabled={busy||!text.trim()} onClick={async()=>{setResult(undefined);setError('');setBusy(true);try{setRequirements(projectAssetRequirements(text));const parsed=parseProjectJSON(text,supplied);await verifyImageResources(parsed.project);setResult(parsed);}catch(e){setError(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}}>校验 JSON</button>
  <button className="primary" disabled={busy||!result} onClick={async()=>{if(!result)return;setBusy(true);setError('');try{if(await onImport(result.project))onClose();}catch(e){setError(String(e));}finally{setBusy(false);}}}>生成课件</button>
  <section aria-label="素材补齐">
   <h3>素材补齐与替换</h3>
   <p>先识别素材，再逐项选择文件，或选择素材文件夹按文件名匹配。重名文件需手动选择；补齐后请重新校验。</p>
   <button disabled={busy||!text.trim()} onClick={()=>{setResult(undefined);setError('');try{setRequirements(projectAssetRequirements(text));}catch(e){setError(String(e));}}}>识别素材清单</button>
   <label><input type="checkbox" checked={replaceExisting} disabled={busy} onChange={e=>setReplaceExisting(e.target.checked)}/>文件夹匹配时也替换已就绪素材</label>
   <label>选择素材文件夹 <input type="file" aria-label="选择素材文件夹" multiple ref={node=>{node?.setAttribute('webkitdirectory','');}} disabled={busy||!requirements.length} onChange={e=>{void supply(Array.from(e.target.files||[]));e.target.value='';}}/></label>
   {requirements.length>0&&<div style={{maxHeight:240,overflow:'auto'}}><table style={{width:'100%'}}><thead><tr><th>素材 ID</th><th>约定文件名</th><th>状态 / 已选文件</th><th>操作</th></tr></thead><tbody>{requirements.map(r=><tr key={r.id}><td>{r.id}</td><td>{r.fileName}</td><td>{chosen[r.id]|| (r.embedded?'已内嵌':'待补齐')}</td><td><input aria-label={'补齐素材 '+r.id} type="file" accept="image/*,audio/*,video/*,.woff,.woff2,.ttf,.otf" disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void supply([f],r.id);e.target.value='';}}/>{supplied[r.id]&&<button disabled={busy} onClick={()=>{setSupplied(v=>{const n={...v};delete n[r.id];return n;});setChosen(v=>{const n={...v};delete n[r.id];return n;});setResult(undefined);}}>撤销替换</button>}</td></tr>)}</tbody></table></div>}
  </section>
  {error&&<pre role="alert" style={{whiteSpace:'pre-wrap',color:'#b42318'}}>{error}</pre>}
  {result&&<section aria-label="JSON 校验结果"><p>校验通过：{result.project.slides.length} 页，{result.project.slides.reduce((n,s)=>n+s.elements.length,0)} 个对象，{Object.keys(result.project.assets).length} 项资源。</p>{result.warnings.map((w,i)=><p key={i}>{w}</p>)}<p>组件及嵌入网页的原有交互会在生成后运行，请仅导入可信来源。</p></section>}
 </dialog>;
}
