// Node-only launcher. Never imports Electron or opens the editor.
const http=require('node:http');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const crypto=require('node:crypto');
const {createClassroomBridge}=require('./classroom-bridge.cjs');

const {readServerModelPresets}=require('./server-model-presets.cjs');

async function startStandalone({traceDirectory,traceClient:providedTraceClient,websiteAccounts,
  presetFile=process.env.OPENCLASS_SERVER_ENV_FILE || path.join(__dirname,'..','.env')}={}){
  const {preset,studentBindings,presetInfo,defaultStudentCapabilities}=await readServerModelPresets(presetFile);
  const directory=await fs.mkdtemp(path.join(os.tmpdir(),'openclass-server-'));
  const key=crypto.randomBytes(32);
  const safeStorage={isEncryptionAvailable:()=>true,
    encryptString(value){const iv=crypto.randomBytes(12),c=crypto.createCipheriv('aes-256-gcm',key,iv);const body=Buffer.concat([c.update(value,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),body]);},
    decryptString(value){const c=crypto.createDecipheriv('aes-256-gcm',key,value.subarray(0,12));c.setAuthTag(value.subarray(12,28));return Buffer.concat([c.update(value.subarray(28)),c.final()]).toString('utf8');}
  };
  const ai=require('./ai-service.cjs').createAIService({directory,safeStorage,studentBindings,presetInfo});
  if (Object.keys(preset).length) {
    const defaults = (await ai('config')).data;
    const result = await ai('configure', {provider:defaults.provider, endpoint:defaults.endpoint, model:defaults.model, ...preset});
    if (!result.ok) {
      await fs.rm(directory, {recursive:true,force:true});
      throw Error('.env 模型配置无效：' + (result.error?.message || '请检查配置'));
    }
  }
  const traceClient=providedTraceClient||await require('./trace-client.cjs').createTraceClient({directory:traceDirectory});
  const bridge=await createClassroomBridge({ai,traceClient,websiteAccounts,defaultStudentCapabilities});
  const traceTimer=setInterval(()=>{void bridge.traceTick()?.catch(()=>{});},5000);traceTimer.unref();
  const token=crypto.randomBytes(32).toString('hex');let origin,stopServer;
  const server=http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store');res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    const send=(status,data,type='application/json; charset=utf-8')=>{res.writeHead(status,{'Content-Type':type});res.end(type.startsWith('application/json')?JSON.stringify(data):data);};
    if(req.headers.host!==new URL(origin).host || (req.headers.origin&&req.headers.origin!==origin))return send(403,{error:'仅允许本机管理页面'});
    try{
      if(req.method==='GET'){
        if(req.url==='/'){
          let html=await fs.readFile(path.join(__dirname,'classroom/host.html'),'utf8');
          html=html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,'').replace('<script defer src="host.js">','<script defer src="standalone-admin.js"></script><script defer src="trace-host.js"></script><script defer src="host.js">');
          html=html.replace('与编辑器的模型配置共用。','启动时读取服务器旁的 .env；此处修改只在本次运行生效。修改 .env 后请重启服务器。').replace('仅保存在本机加密配置中','仅保存在本次会话的临时加密配置中');
          return send(200,html,'text/html; charset=utf-8');
        }
        if(['/host.js','/host-navigation.js','/host.css','/website-author.js','/student.css','/standalone-admin.js','/trace-host.js'].includes(req.url))return send(200,await fs.readFile(path.join(__dirname,'classroom',req.url.slice(1))),req.url.endsWith('.css')?'text/css':'text/javascript');
        return send(404,{error:'不存在'});
      }
      const supplied=(req.headers.authorization||'').replace(/^Bearer /,'');
      if(!/^[a-f0-9]{64}$/.test(supplied)||!crypto.timingSafeEqual(Buffer.from(supplied),Buffer.from(token)))return send(401,{error:'请重新打开服务器提供的管理地址'});
      if(req.method!=='POST'||req.url!=='/admin'||!/^application\/json\b/.test(req.headers['content-type']||''))return send(400,{error:'无效请求'});
      const chunks=[];let size=0;for await(const c of req){size+=c.length;if(size>524288)return send(413,{error:'请求过大'});chunks.push(c);}
      const input=JSON.parse(Buffer.concat(chunks).toString('utf8'));
      if(input.kind==='shutdown'){send(200,{ok:true});setTimeout(()=>{void stopServer();},50);return;}
      if(input.kind==='pairing')return send(200,{value:bridge.pairing});
      if(input.kind==='manage')return send(200,await bridge.manage(input.operation,input.payload));
      if(input.kind==='ai'&&['config','configure','models','studentBindingRead','studentBindingSave'].includes(input.operation))return send(200,await ai(input.operation,input.payload));
      return send(400,{error:'未知操作'});
    }catch(e){if(!res.headersSent)send(400,{error:e.message});}
  });
  server.requestTimeout=15000;server.headersTimeout=10000;server.maxConnections=32;
  await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(0,'127.0.0.1',resolve);});
  origin='http://127.0.0.1:'+server.address().port;
  let closed=false;
  const app={url:origin+'/#'+token,pairing:bridge.pairing,async close(){if(closed)return;closed=true;clearInterval(traceTimer);await bridge.traceTick();await bridge.close();if(!providedTraceClient)await traceClient.close();await new Promise(r=>{server.close(r);server.closeAllConnections();});key.fill(0);if(path.dirname(directory)===os.tmpdir()&&path.basename(directory).startsWith('openclass-server-'))await fs.rm(directory,{recursive:true,force:true});}};
  stopServer=()=>app.close();return app;
}
if(require.main===module){
  startStandalone().then(app=>{
    console.log('OpenClass standalone classroom server\nOpen this local management address in your browser:\n'+app.url+'\nKeep this window open. Press Ctrl+C to stop.');
    for(const signal of ['SIGINT','SIGTERM'])process.once(signal,()=>{void app.close().then(()=>process.exit(0));});
  }).catch(e=>{console.error(e.message);process.exitCode=1;});
}
module.exports={startStandalone};
