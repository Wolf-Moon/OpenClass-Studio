// No server, token, or fake approval. These functions run inside the existing OpenClass bridge.
function studentMain(){
 const answer=document.getElementById('answer'),report=document.getElementById('report'),send=document.getElementById('send');
 let pending=null,busy=false;
 const run=async()=>{
  if(busy)return;busy=true;send.disabled=true;
  try{
   const context=await OpenClass.request('context'),id=context.parameters.activityId;
   const network=(operation,payload)=>OpenClass.request('network',{operation,payload});
   const state=await network('activity.read',{id});
   if(state.status!=='open')throw Error('活动暂未开放，请稍后再试');
   if(pending&&pending.runId!==state.runId){pending=null;throw Error('活动已经重开，请再次确认答案后提交');}
   if(!pending){if(!answer.value.trim())throw Error('请先填写答案');pending={id,runId:state.runId,requestId:'reply-'+Date.now()+'-'+Math.random().toString(36).slice(2),values:{answer:answer.value.trim()}};}
   await network('activity.submit',pending);pending=null;report.textContent='提交成功';
  }catch(e){report.textContent=String(e.message||e)+(pending?'；再次点击将重试同一份答案，不会发送修改后的文本。':'');}
  finally{busy=false;send.disabled=false;}
 };
 send.onclick=()=>void run();
 document.getElementById('read').onclick=async()=>{try{const c=await OpenClass.request('context');const s=await OpenClass.request('network',{operation:'activity.read',payload:{id:c.parameters.activityId}});report.textContent='活动状态：'+s.status+'；本组答案：'+JSON.stringify(s.own);}catch(e){report.textContent=String(e.message||e);}};
}
function teacherMain(studentHTML){
 const report=document.getElementById('report');
 let busy=false;
 async function run(action){
  if(busy)return;busy=true;
  document.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{
   const context=await OpenClass.request('context'),id=context.parameters.activityId;
   const network=(operation,payload)=>OpenClass.request('network',{operation,payload});
   if(action==='publish'){
    await network('activity.publish',{id,title:context.parameters.title,mode:'group',allowReplace:true,fields:[{id:'answer',label:'我们的规则',type:'text',required:true}]});
    await network('activity.setView',{id,html:studentHTML,parameters:{activityId:id}});
    report.textContent='已发布。请先由教师分组，再由学生提交。重复发布会重载学生界面。';
   }else{
    const list=await network('activity.list',{});const activity=list.find(a=>a.id===id);
    report.textContent=activity?JSON.stringify(activity.submissions,null,2):'请先发布活动';
   }
  }catch(e){report.textContent=String(e.message||e);}
  finally{busy=false;document.querySelectorAll('button').forEach(b=>b.disabled=false);}
 }
 document.getElementById('publish').onclick=()=>void run('publish');
 document.getElementById('read').onclick=()=>void run('read');
}
function shell(body,script){return '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><style>body{font:20px system-ui;padding:24px;color:#17385e}button,textarea{font:inherit;padding:12px;margin:8px}textarea{width:90%;height:100px}pre{white-space:pre-wrap}</style>'+body+'<script>if(!window.OpenClass){document.getElementById("report").textContent="请放入 OpenClass 使用，本页没有独立联网服务。";}else{'+script.replace(/<\/script/gi,'<\\/script')+'}</script></html>';}
export function networkDemo(){
 const student=shell('<h2>小组规则收集</h2><textarea id="answer" aria-label="我们的规则" maxlength="2000"></textarea><button id="send">提交 / 重试</button><button id="read">读取本组答案</button><pre id="report" role="status"></pre>','('+studentMain.toString()+')()');
 const html=shell('<h2>小组规则收集 · 教师端</h2><button id="publish">发布学生界面</button><button id="read">读取各组提交</button><pre id="report" role="status"></pre>','('+teacherMain.toString()+')('+JSON.stringify(student)+')');
 return {student,source:{name:'创作教材-小组规则收集',html,networkCapabilities:['network.activities.v1'],parameters:[{key:'activityId',label:'活动编号（每个新活动使用不同编号）',type:'shortText',default:'authoring-rule-demo'},{key:'title',label:'活动标题',type:'shortText',default:'小组规则收集'}],editor:{version:1,title:'活动设置',tabs:[{id:'content',label:'内容',groups:[{label:'活动',fields:[{key:'activityId',label:'活动编号',kind:'text'},{key:'title',label:'活动标题',kind:'text'}]}]}]},assetReferences:[],ai:{version:1,summary:'教师发布自定义学生界面，按组收集自由文字',usage:'设置activityId和title，连接课堂服务，教师分组后发布。只演示收集，不含随机交换或存档下载。',examples:['修改活动标题']}}};
}
