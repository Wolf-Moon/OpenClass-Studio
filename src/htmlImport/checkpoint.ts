import type { Analysis } from './source';
import type { ConversionCatalog } from './native';
import type { RebuildPlan } from './rebuild';

export type PageProgress = { state: 'pending' | 'running' | 'ready' | 'failed' | 'skipped'; raw?: string; error?: string };
export type ConversionCheckpoint = {
  version: 1; fingerprint: string; savedAt: number; draft?: RebuildPlan;
  pages: Record<string, PageProgress>;
};

/** Only use after an exact source/settings fingerprint match. */
export function rebindCheckpoint(saved:ConversionCheckpoint,contextId:string):ConversionCheckpoint {
 const next=structuredClone(saved);
 if(next.draft)next.draft.contextId=contextId;
 for(const item of Object.values(next.pages)) {
   if(item.state==='running'){item.state='failed';item.error='上次任务中断，可重试本页';}
   if(item.raw)try {
     const json=JSON.parse(item.raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```\s*$/,''));
     if(json.version===2 && typeof json.contextId==='string'){json.contextId=contextId;item.raw=JSON.stringify(json,null,2);}
   }catch{/* Keep incomplete or invalid model output available for manual repair. */}
 }
 return next;
}

/** Exact source and settings identity; contextId is intentionally excluded. No model credentials. */
export async function checkpointKey(analysis: Analysis, settings: unknown) {
  const bytes = new TextEncoder().encode(JSON.stringify([analysis.entry,
    Object.entries(analysis.source.files).sort(([a],[b])=>a.localeCompare(b)), settings]));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), b=>b.toString(16).padStart(2,'0')).join('');
}

async function database() {
  return new Promise<IDBDatabase>((resolve,reject)=>{
    const request=indexedDB.open('openclass-html-conversion',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('checkpoints',{keyPath:'fingerprint'});
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error);
  });
}
export async function readCheckpoint(key:string):Promise<ConversionCheckpoint|undefined> {
  const db=await database();
  try{return await new Promise((resolve,reject)=>{
    const r=db.transaction('checkpoints').objectStore('checkpoints').get(key);
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);
  });}finally{db.close();}
}
export async function writeCheckpoint(value:ConversionCheckpoint) {
  const db=await database();
  try{await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction('checkpoints','readwrite');
    tx.objectStore('checkpoints').put(value);
    tx.oncomplete=()=>resolve();tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);
  });}finally{db.close();}
}

/** Keep every page slot and target ID. Missing work is visible, never silently omitted. */
export function partialRebuild(draft:RebuildPlan,catalog:ConversionCatalog):RebuildPlan {
  return {...draft,contextId:catalog.contextId,includeOriginal:true,
    pages:catalog.pages.map(page=>draft.pages.find(p=>p.id===page.id) || {
      id:page.id,name:page.name+'（待转换）',background:'#ffffff',variables:[],
      objects:[{id:'conversion_pending',type:'text',x:32,y:32,width:560,height:160,
        props:{text:'本页尚未完成原生转换，请在转换面板重试。原网页对照保留在课件末尾。',fontSize:24}}],
      features:[{source:'本页转换',status:'unsupported',objectIds:[],note:'待转换占位页，不代表原生转换完成。'}],
    }),notes:[...draft.notes,'部分结果：待转换页保留原位置；原网页仅作对照。'].slice(-80)};
}
