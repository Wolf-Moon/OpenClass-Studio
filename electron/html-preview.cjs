const {BrowserWindow,session}=require('electron');
const {createHash,randomUUID}=require('node:crypto');
function createHtmlPreview(){
 const cache=new Map();let queue=Promise.resolve();
 return function preview({html,width,height}={}){
  if(typeof html!=='string'||Buffer.byteLength(html)>128*1024*1024)throw Error('首帧预览网页超过128 MiB');
  width=Math.round(Number(width));height=Math.round(Number(height));if(!Number.isFinite(width)||!Number.isFinite(height)||width<1||height<1||width>4096||height>4096)throw Error('预览尺寸无效');
  const key=createHash('sha256').update(html).update(`${width}:${height}`).digest('hex');if(cache.has(key))return cache.get(key);
  const job=queue.then(async()=>{
   const isolated=session.fromPartition('html-preview-'+randomUUID());
   // Serve the document in this disposable session rather than navigating to a
   // potentially multi-megabyte data URL (Chromium rejects oversized URLs).
   const previewUrl='https://openclass-preview.invalid/'+randomUUID();
   isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));isolated.setPermissionCheckHandler(()=>false);
   isolated.webRequest.onBeforeRequest((details,cb)=>cb({cancel:details.url!==previewUrl&&! /^(data:|blob:|about:)/.test(details.url)}));
   isolated.on('will-download',event=>event.preventDefault());
   const win=new BrowserWindow({show:false,width,height,useContentSize:true,frame:false,focusable:false,webPreferences:{session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
   win.webContents.setAudioMuted(true);win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
   let timer;
   try{return await Promise.race([(async()=>{
    const escaped=html.replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');
    const wrapper=`<!doctype html><style>html,body{margin:0;width:100%;height:100%;overflow:hidden}iframe{border:0;width:100%;height:100%}</style><iframe sandbox="allow-scripts" srcdoc="${escaped}"></iframe>`;
    isolated.protocol.handle('https',request=>request.url===previewUrl
      ?new Response(wrapper,{headers:{'content-type':'text/html; charset=utf-8','cache-control':'no-store'}})
      :new Response('',{status:403}));
    await win.loadURL(previewUrl);
    await new Promise(r=>setTimeout(r,1100));
    const image=await win.webContents.capturePage();if(image.isEmpty())throw Error('未取得网页首帧');return image.toDataURL();
   })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('网页首帧预览超时')),10000);})]);}
   catch(error){
    if(error?.message==='网页首帧预览超时'||error?.message==='未取得网页首帧')throw error;
    const code=String(error?.code||'').match(/^ERR_[A-Z_]+$/)?.[0];
    throw Error('网页首帧生成失败'+(code?'（'+code+'）':'')+'，请重新打开工程后重试');
   }
   finally{clearTimeout(timer);if(!win.isDestroyed())win.destroy();isolated.protocol.unhandle('https');isolated.webRequest.onBeforeRequest(null);void isolated.clearStorageData();}
  });queue=job.catch(()=>{});cache.set(key,job);job.catch(()=>cache.delete(key));while(cache.size>24)cache.delete(cache.keys().next().value);return job;
 };
}
module.exports={createHtmlPreview};
