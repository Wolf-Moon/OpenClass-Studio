const {readFile} = require('node:fs/promises');
const capabilities = ['text','vision','ocr','asr','tts'];
const mediaType = /^(image\/(?:png|jpeg|webp)|audio\/(?:webm|wav|mpeg|mp4|ogg))(?:;codecs=[\w.-]+)?$/;
const refuse = message => {throw Error(message);};

function createStudentTasks({execute,source,groupOf,notify=()=>{}}) {
  const jobs=new Map(), queue=[];
  let active=0, retained=0;
  function forget(job){
    if(jobs.delete(job.key))retained-=job.bytes||0;
    job.controller.abort();
  }
  function invalidate(activity, allowed=[]){
    for(const job of jobs.values())if((!activity||job.activity===activity)&&!allowed.includes(job.capability))forget(job);
  }
  async function run(job){
    try{
      let media;
      if(job.resourceKey){
        const raw=job.activity.resources?.[job.resourceKey];
        const match=typeof raw==='string'&&/^data:([^;,]+);base64,(.+)$/.exec(raw);
        if(!match)refuse('活动素材不可用');
        media={mime:match[1],bytes:Buffer.from(match[2],'base64')};
      }
      if(job.fileId){
        const f=source(job.fileId);
        if((f.channel!==job.activity.id&&f.channel!==job.activity.runId)||groupOf(f.owner)!==job.group||!(f.size>0&&f.size<=4*1024*1024))refuse('只可使用本活动、本组上传的 4 MiB 以内文件');
        media={mime:f.mime.split(';')[0],bytes:await readFile(f.disk).catch(()=>refuse('无法读取上传文件'))};
      }
      if(media&&(!mediaType.test(media.mime)||!media.mime.startsWith(job.capability==='asr'?'audio/':'image/')))refuse('媒体格式与能力不匹配');
      job.controller.signal.throwIfAborted();
      const result=await execute(job.capability,job.text,media,job.controller.signal);
      if(!jobs.has(job.key)||job.controller.signal.aborted)return;
      const size=Buffer.byteLength(JSON.stringify(result));
      if(size>3*1024*1024||size+retained>48*1024*1024)refuse('本轮结果存储空间不足');
      job.result=result;job.bytes=size;retained+=size;job.status='succeeded';
    }catch(error){job.status='failed';job.error=error.message;}
    finally{delete job.text;if(jobs.get(job.key)===job&&!job.controller.signal.aborted)notify(job);active--;pump();}
  }
  function pump(){
    while(active<10&&queue.length){
      const j=queue.shift();
      if(j.controller.signal.aborted)continue;
      if(j.activity.status!=='open'){j.status='failed';j.error='活动已暂停或结束';notify(j);continue;}
      active++;j.status='running';notify(j);void run(j);
    }
  }
  const summary=j=>({requestId:j.requestId,capability:j.capability,status:j.status,...(j.error?{error:j.error}:{})});
  function invoke(actor,op,p,a){
    const group=groupOf(actor);
    if(!group||a.mode!=='group'||!a.studentView||a.studentView.ownerSlide||a.runId!==p.runId)refuse('请进入当前轮次的小组活动');
    const key=JSON.stringify([a.runId,group,p.requestId]);
    if(op==='activity.aiList')return [...jobs.values()].filter(j=>j.group===group&&j.activity===a).map(summary);
    if(typeof p.requestId!=='string'||!/^[\w.-]{1,80}$/.test(p.requestId))refuse('任务编号无效');
    const known=jobs.get(key);
    if(op==='activity.aiRead'){
      if(!known)refuse('本组没有这个任务');
      return {...summary(known),result:known.result};
    }
    if(op!=='activity.aiStart'||a.status!=='open'||!a.aiAllowed?.includes(p.capability))refuse('本活动未开放该能力');
    if(known)return summary(known);
    const {capability,text='',fileId,resourceKey}=p;
    if(typeof text!=='string'||text.length>8000)refuse('文字最多 8000 字');
    const needsMedia=['asr','ocr','vision'].includes(capability);
    if(Number(fileId!==undefined)+Number(resourceKey!==undefined)!==Number(needsMedia)||[fileId,resourceKey].some(id=>id!==undefined&&(typeof id!=='string'||!/^[\w.-]{1,100}$/.test(id))))refuse('请指定一个有效的素材引用');
    if(!needsMedia&&!text.trim())refuse('请填写文字');
    const mine=[...jobs.values()].filter(j=>j.group===group&&j.activity===a);
    if(mine.length>=80||jobs.size>=1000||mine.filter(j=>['queued','running'].includes(j.status)).length>=3)refuse('本组或课堂任务已达上限');
    const job={key,activity:a,group,requestId:p.requestId,status:'queued',capability,text,fileId,resourceKey,controller:new AbortController()};
    jobs.set(key,job);queue.push(job);queueMicrotask(pump);return summary(job);
  }
  return {invalidate,invoke};
}
module.exports={createStudentTasks,capabilities};
