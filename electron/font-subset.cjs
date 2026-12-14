const {Worker}=require('node:worker_threads');
const path=require('node:path');
let running=false;
async function subsetFont(request){
 const {fontLimit,base64ByteLength}=await import('../dist-io/assetLimits.js');
 if(running)throw Error('正在处理字体，请稍候再导出');
 if(!request||typeof request.src!=='string'||typeof request.text!=='string'||request.text.length>200000)throw Error('字体子集参数无效或过大');
 const header=/^data:font\/(?:ttf|otf|woff2?);base64,/.exec(request.src);
 if(!header)throw Error('字体子集参数无效');
 const payload=request.src.slice(header[0].length);
 if(base64ByteLength(payload)>fontLimit)throw Error(`单个字体上限 ${fontLimit / 1048576} MB`);
 if(payload.length%4||!(/^[A-Za-z0-9+/]+={0,2}$/).test(payload))throw Error('字体编码无效');
 running=true;
 try{return await new Promise((resolve,reject)=>{
  const worker=new Worker(path.join(__dirname,'font-subset-worker.cjs'),{workerData:request});
  let received=false;
  const timer=setTimeout(()=>{void worker.terminate();reject(Error('字体子集处理超时，请取消“仅嵌入使用文字”后重试'));},60000);
  worker.once('message',r=>{received=true;clearTimeout(timer);if(r.error)reject(Error(r.error));else resolve(r.src);});
  worker.once('error',e=>{clearTimeout(timer);reject(e);});
  worker.once('exit',code=>{clearTimeout(timer);if(code||!received)reject(Error('字体子集进程异常退出'));});
 });}finally{running=false;}
}
module.exports={subsetFont};
