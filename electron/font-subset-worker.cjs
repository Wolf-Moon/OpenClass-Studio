const {parentPort,workerData}=require('node:worker_threads');
(async()=>{
 try{
  const input=Buffer.from(workerData.src.split(',')[1],'base64');
  const compressed=['wOFF','wOF2'].includes(input.toString('ascii',0,4));
  const expandedSize=compressed && input.length>=20 ? input.readUInt32BE(16) : input.length;
  const subset=Math.max(input.length,expandedSize)>=32*1024*1024
    ? require('../vendor/font-subset/large-subset.cjs')
    : require('../vendor/font-subset/node_modules/subset-font');
  const output=await subset(input,workerData.text||' ',{targetFormat:'woff2'});
  if(output.toString('ascii',0,4)!=='wOF2')throw Error('字体子集格式无效');
  parentPort.postMessage({src:'data:font/woff2;base64,'+output.toString('base64')});
 }catch(e){parentPort.postMessage({error:'无法生成字体子集：'+e.message});}
})();
