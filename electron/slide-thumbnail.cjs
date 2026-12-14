const {BrowserWindow,session,nativeImage}=require('electron');
const {randomUUID}=require('node:crypto');
const fs=require('node:fs/promises');
exports.renderSlideThumbnail=async({html,width,height}={})=>{
 if(typeof html!=='string'||Buffer.byteLength(html)>256*1024*1024||![width,height].every(v=>Number.isInteger(v)&&v>=1&&v<=4096))throw Error('缩略图内容或尺寸无效');
 const isolated=session.fromPartition('thumbnail-'+randomUUID()),url='https://thumbnail.openclass.invalid/';let win,timer;
 try{
  isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));isolated.setPermissionCheckHandler(()=>false);
  isolated.webRequest.onBeforeRequest((d,cb)=>cb({cancel:d.url!==url&&!/^(data:|blob:|about:)/.test(d.url)}));isolated.on('will-download',e=>e.preventDefault());
  isolated.protocol.handle('https',()=>new Response(html,{headers:{'content-type':'text/html;charset=utf-8'}}));
  win=new BrowserWindow({show:false,width,height,useContentSize:true,frame:false,webPreferences:{session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false}});
  win.webContents.setAudioMuted(true);win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
  return await Promise.race([(async()=>{
   await win.loadURL(url);
   await win.webContents.executeJavaScript(`(async()=>{await document.fonts.ready;await Promise.all([...document.images].filter(i=>i.src).map(i=>i.decode()));document.querySelectorAll('audio,video').forEach(m=>{m.pause();m.controls=false;});})()`);
   await new Promise(r=>setTimeout(r,250));const image=await win.webContents.capturePage();if(image.isEmpty())throw Error('无法取得页面画面');return image.resize({width,height}).toDataURL();
  })(),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('生成缩略图超时，请检查本页素材')),20000);})]);
 }finally{clearTimeout(timer);if(win&&!win.isDestroyed())win.destroy();isolated.protocol.unhandle('https');isolated.webRequest.onBeforeRequest(null);await isolated.clearStorageData();}
};
exports.saveThumbnailGrid=async(png,pickSave)=>{
 if(typeof png!=='string'||png.length>180000000||!png.startsWith('data:image/png;base64,'))throw Error('缩略图图片无效或体积过大');
 const image=nativeImage.createFromDataURL(png),size=image.getSize();
 if(image.isEmpty()||size.width>16384||size.height>16384||size.width*size.height>64000000)throw Error('缩略图尺寸无效');
 const target=await pickSave();if(!target)return {status:'cancel'};
 await fs.writeFile(target,Buffer.from(png.slice(png.indexOf(',')+1),'base64'));return {status:'ok',path:target};
};
