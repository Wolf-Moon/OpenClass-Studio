const {capabilities}=require('./student-ai-tasks.cjs');
function usesTool(capability, endpoint, explicitModel) {
  return !explicitModel && ['ocr','asr','tts'].includes(capability) &&
    new URL(endpoint).origin==='https://api.deepseek.com';
}

async function infer(capability, text, media, signal, config, fetchImpl=fetch) {
  if(!capabilities.includes(capability))throw Error('未知能力');
  const {key,model}=config;
  if(!key)throw Error('请教师配置该能力的服务密钥');
  const base=new URL(config.endpoint);
  const localHttp=base.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(base.hostname);
  if((base.protocol!=='https:'&&!localHttp)||base.username||base.password||base.hash||base.search)throw Error('服务地址需要有效的 HTTPS 地址');
  const deep=usesTool(capability,base.href,config.explicitModel);
  let route,body,json,format;
  if(capability==='asr'||(deep&&capability==='ocr')){
    route=deep?'/tools/'+capability:'/audio/transcriptions';
    if(deep&&capability==='asr'&&!['audio/wav','audio/ogg'].includes(media.mime))throw Error('本服务需要 WAV 或 Ogg Opus 录音');
    body=new FormData();
    body.set('file',new Blob([media.bytes],{type:media.mime}),'input.'+media.mime.split('/')[1]);
    if(capability==='ocr')body.set('purpose','text_recognition');
    else if(!deep)body.set('model',model);
  }else if(capability==='tts'){
    route=deep?'/tools/tts':'/audio/speech';
    format=deep?'audio/wav':'audio/mpeg';
    json=deep?{text,format:'wav',voice_id:config.voice||'stella'}:{input:text,model,voice:config.voice||'alloy',response_format:'mp3'};
  }else{
    route='/chat/completions';
    const prompt=capability==='ocr'?'只转写图中可见文字，保留换行。':text||'请描述图片中的物品。';
    json={model,stream:false,messages:[{role:'user',content:media?[{type:'text',text:prompt},{type:'image_url',image_url:{url:'data:'+media.mime+';base64,'+media.bytes.toString('base64')}}]:prompt}]};
  }
  const url=deep&&route.startsWith('/tools/')?base.origin+'/v1'+route:base.href.replace(/\/$/,'')+route;
  const headers={Authorization:'Bearer '+key};
  if(json){headers['Content-Type']='application/json';body=JSON.stringify(json);}
  const response=await fetchImpl(url,{method:'POST',headers,body,signal:AbortSignal.any([signal,AbortSignal.timeout(180000)]),redirect:'error'});
  if(!response.ok){await response.body?.cancel();throw Error('模型服务返回 HTTP '+response.status);}
  const chunks=[];let size=0;
  for await(const chunk of response.body){
    size+=chunk.length;if(size>2*1024*1024)throw Error('模型结果超过 2 MiB，请缩短输入');
    chunks.push(chunk);
  }
  const bytes=Buffer.concat(chunks);
  if(format){
    if(!bytes.length||!response.headers.get('content-type')?.startsWith('audio/'))throw Error('模型没有返回音频');
    return {audio:'data:'+format+';base64,'+bytes.toString('base64')};
  }
  const data=JSON.parse(bytes.toString('utf8'));
  const answer=capability==='asr'?data.text:(deep&&capability==='ocr'?data.pages?.map(p=>p.text).join('\n'):data.choices?.[0]?.message?.content);
  if(typeof answer!=='string'||!answer.trim())throw Error('服务没有返回文字结果');
  return {text:answer};
}
module.exports={infer,usesTool};
