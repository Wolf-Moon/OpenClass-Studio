const {BrowserWindow,session}=require('electron');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {randomUUID}=require('node:crypto');
const {spawn}=require('node:child_process');
const {once}=require('node:events');
const {installCaptureClock}=require('./capture-clock.cjs');

// Runs inside an isolated renderer; no filesystem or IPC bridge is exposed to lesson scripts.
async function prepareRecording(ids){
 await document.fonts.ready;
 const visibleMedia=()=>Array.from(document.querySelectorAll('.scene:not([hidden]) audio,.scene:not([hidden]) video')).filter(m=>ids.includes(m.closest('.scene > [data-object]')?.dataset.object));
 const media=visibleMedia();media.forEach(m=>{m.pause();m.controls=false;});
 await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));
 await Promise.all(media.map(m=>m.readyState>=2?Promise.resolve():new Promise((resolve,reject)=>{m.addEventListener('loadeddata',resolve,{once:true});m.addEventListener('error',()=>reject(Error('音视频加载失败')),{once:true});})));
 const ctx=new AudioContext(),destination=ctx.createMediaStreamDestination(),attached=new WeakSet();
 function attach(){for(const m of visibleMedia())if(!attached.has(m)){ctx.createMediaElementSource(m).connect(destination);attached.add(m);}}
 attach();const observer=new MutationObserver(attach);observer.observe(document.body,{childList:true,subtree:true});
 // Keep an audio clock even for silent slides or delayed media playback.
 const silence=ctx.createConstantSource();silence.offset.value=0;silence.connect(destination);silence.start();
 const recorder=new MediaRecorder(destination.stream,{mimeType:'audio/webm;codecs=opus'}),chunks=[];
 recorder.ondataavailable=e=>{if(e.data.size)chunks.push(e.data);};
 window.__ocRecording={
  async start(){await ctx.resume();recorder.start(1000);document.dispatchEvent(new Event('openclass-capture-start'));
   for(const m of media){const object=m.closest('.scene > [data-object]');const animations=JSON.parse(object?.dataset.animations||'[]');if(!animations.some(a=>a.enabled&&['play','popup'].includes(a.mediaAction)))await m.play();}
  },
  stop(){return new Promise(resolve=>{recorder.onstop=async()=>{observer.disconnect();media.forEach(m=>m.pause());await ctx.close();const blob=new Blob(chunks,{type:recorder.mimeType});const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.readAsDataURL(blob);};recorder.stop();});}
 };
}

exports.createSelectionExporter=({pickSave,binaries})=>{
 let active;
 function cancel(){if(active){active.cancelled=true;active.process?.kill();if(active.win&&!active.win.isDestroyed())active.win.destroy();}}
 async function run(args,job){
  const child=spawn(path.join(binaries,process.platform==='win32'?'ffmpeg.exe':'ffmpeg'),args,{windowsHide:true,stdio:['pipe','ignore','pipe']});job.process=child;let error='';child.stderr.on('data',b=>{error=(error+b).slice(-3000);});child.stdin.on('error',()=>{});
  const done=new Promise((resolve,reject)=>{child.on('error',reject);child.on('close',code=>code===0?resolve():reject(Error(job.cancelled?'已取消导出':'视频编码失败：'+error)));});done.catch(()=>{});
  return {child,done};
 }
 async function save(request){
  if(active)return {status:'error',message:'已有导出正在进行'};
  const {html,width,height,kind,seconds,mediaIds,mode='realtime'}=request??{};
  const speed=kind==='video'&&mode==='fast'?2:1;
  if(!['realtime','fast'].includes(mode)||typeof html!=='string'||Buffer.byteLength(html)>256*1024*1024||!Number.isInteger(width)||!Number.isInteger(height)||width<2||height<2||width>1920||height>1080||!['image','video'].includes(kind)||!Array.isArray(mediaIds)||mediaIds.some(x=>typeof x!=='string')||(kind==='video'&&(!Number.isFinite(seconds)||seconds<1||seconds>300)))return {status:'error',message:'导出尺寸、时长或内容无效'};
  const job={cancelled:false};active=job;let isolated,dir;
  try{
   const target=await pickSave(kind);if(!target)return {status:'cancel'};
   if(kind==='video')await fs.access(path.join(binaries,process.platform==='win32'?'ffmpeg.exe':'ffmpeg'));
   dir=await fs.mkdtemp(path.join(os.tmpdir(),'openclass-selection-'));
   isolated=session.fromPartition('selection-'+randomUUID());const url='https://openclass-selection.invalid/';
   isolated.setPermissionRequestHandler((_w,_p,cb)=>cb(false));isolated.setPermissionCheckHandler(()=>false);
   isolated.webRequest.onBeforeRequest((d,cb)=>cb({cancel:d.url!==url&&!/^(data:|blob:|about:)/.test(d.url)}));
   isolated.on('will-download',e=>e.preventDefault());
   isolated.protocol.handle('https',()=>new Response(speed===1?html:html.replace(/<head(?:\s[^>]*)?>/i,match=>match+'<script>('+installCaptureClock.toString()+')(2);</script>'),{headers:{'content-type':'text/html;charset=utf-8'}}));
   const win=new BrowserWindow({show:false,width,height,useContentSize:true,frame:false,transparent:kind==='image',backgroundColor:'#00000000',webPreferences:{offscreen:kind==='video',session:isolated,sandbox:true,nodeIntegration:false,contextIsolation:true,backgroundThrottling:false,autoplayPolicy:'no-user-gesture-required'}});job.win=win;win.webContents.setAudioMuted(true);
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',e=>e.preventDefault());
   // Paint events avoid capturePage readback stalls. Fast high-quality JPEG keeps the pipe bounded
   // without sending hundreds of MB/s of raw BGRA or repeatedly encoding/decoding slow PNG.
   let painted;
   if(kind==='video'){
    win.webContents.setFrameRate(speed===2?60:30);
    win.webContents.on('paint',(_event,_dirty,image)=>{
     const size=image.getSize();
     painted=(size.width===width&&size.height===height?image:image.resize({width,height})).toJPEG(92);
    });
   }
   const check=()=>{if(job.cancelled)throw Error('已取消导出');};
   const timeout=setTimeout(()=>cancel(),(seconds||10)*1000+90000);job.timer=timeout;
   await win.loadURL(url);check();
   if(kind==='image'){
    await win.webContents.executeJavaScript('document.fonts.ready.then(()=>Promise.all([...document.images].map(i=>i.decode().catch(()=>{}))))');
    await new Promise(r=>setTimeout(r,300));check();
    const image=await win.webContents.capturePage();if(image.isEmpty())throw Error('未获取到画面');await fs.writeFile(target,image.resize({width,height}).toPNG());
   }else{
    await win.webContents.executeJavaScript('('+prepareRecording.toString()+')('+JSON.stringify(mediaIds)+')',true);check();
    const silent=path.join(dir,'video.mp4'),audio=path.join(dir,'audio.webm'),output=path.join(dir,'output.mp4');
    const fps=speed===2?24:30;
    const encode=await run(['-y','-f','image2pipe','-vcodec','mjpeg','-framerate',String(fps),'-probesize','32','-analyzeduration','0','-i','pipe:0','-an','-c:v','libx264','-preset','ultrafast','-crf','18','-threads','2','-pix_fmt','yuv420p',silent],job);
    while(!painted){check();await new Promise(r=>setTimeout(r,10));}
    await win.webContents.executeJavaScript('window.__ocRecording.start()',true);
    const start=performance.now(),frames=Math.ceil(seconds*fps);let frame=0;
    while(frame<frames){check();const jpeg=painted;
     const until=Math.min(frames,Math.max(frame+1,Math.floor((performance.now()-start)*fps*speed/1000)+1));
     while(frame<until){if(!encode.child.stdin.write(jpeg))await Promise.race([once(encode.child.stdin,'drain'),encode.done.then(()=>{throw Error('编码进程提前结束');})]);frame++;check();}
     const wait=frame*1000/(fps*speed)-(performance.now()-start);if(wait>0)await new Promise(r=>setTimeout(r,wait));
    }
    const sound=await win.webContents.executeJavaScript('window.__ocRecording.stop()');encode.child.stdin.end();await encode.done;check();
    await fs.writeFile(audio,Buffer.from(sound,'base64'));
    const mux=await run(['-y','-i',silent,'-i',audio,'-map','0:v:0','-map','1:a:0','-c:v','copy','-c:a','aac',...(speed===2?['-af','atempo=0.5']:[]),'-t',String(seconds),'-movflags','+faststart',output],job);mux.child.stdin.end();await mux.done;check();await fs.copyFile(output,target);
   }
   return {status:'ok',path:target};
  }catch(e){return job.cancelled?{status:'cancel'}:{status:'error',message:e.message};}
  finally{clearTimeout(job.timer);job.process?.kill();if(job.win&&!job.win.isDestroyed())job.win.destroy();if(isolated){isolated.protocol.unhandle('https');isolated.webRequest.onBeforeRequest(null);await isolated.clearStorageData();}if(dir&&path.dirname(path.resolve(dir))===path.resolve(os.tmpdir())&&path.basename(dir).startsWith('openclass-selection-'))await fs.rm(dir,{recursive:true,force:true});active=undefined;}
 }
 return {save,cancel};
};
