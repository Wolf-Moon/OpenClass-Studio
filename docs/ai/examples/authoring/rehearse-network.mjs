// Run against a new loopback-only classroom. No teacher account or existing session is used.
import {mkdtemp,writeFile,readFile,rm} from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {createRequire} from 'node:module';
import {fileURLToPath,pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
const here=path.dirname(fileURLToPath(import.meta.url));
const app=path.resolve(process.env.OPENCLASS_APP_ROOT||path.join(here,'../../../..'));
const require=createRequire(path.join(app,'package.json'));
const {chromium}=require(process.env.OPENCLASS_PLAYWRIGHT||'playwright');
const {unpackProject}=await import(pathToFileURL(path.join(app,'dist-io/projectIO.js')));
const {exportHTML}=await import(pathToFileURL(path.join(app,'dist-io/exporter.js')));
const dir=await mkdtemp(path.join(os.tmpdir(),'openclass-rehearsal-'));
let bridge,browser;
const checks=[];
try{
  const {project}=await unpackProject(await readFile(path.join(here,'network-teacher.ocproj')));
  checks.push('工程校验');
  const file=path.join(dir,'lesson.html');
  await writeFile(file,exportHTML(project));
  bridge=await require('./electron/classroom-bridge.cjs').createClassroomBridge();
  const started=await fetch(bridge.url,{method:'POST',headers:{Authorization:'Bearer '+bridge.pairing.split(':')[1],'Content-Type':'application/json'},body:JSON.stringify({operation:'start',request:{localOnly:true}})});
  assert.ok(started.ok,'启动本地预演课堂');const state=await started.json();
  browser=await chromium.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'})});
  const teacher=await browser.newPage({viewport:{width:1920,height:1080}}),student=await browser.newPage();
  await teacher.goto(pathToFileURL(file).href);
  await teacher.getByRole('button',{name:'联网课堂',exact:true}).click();
  await teacher.getByLabel('教师连接码').fill(bridge.pairing);
  await teacher.getByRole('button',{name:'连接本机课堂服务'}).click();
  await teacher.getByRole('button',{name:'结束课堂',exact:true}).waitFor();
  await teacher.getByRole('button',{name:'关闭联网课堂面板'}).click();
  await student.goto(state.urls[0]+'#code='+state.code);
  await student.getByLabel('显示名称').fill('预演学生');
  await student.getByRole('button',{name:'加入',exact:true}).click();
  const authored=teacher.frameLocator('[data-teaching-widget] iframe').first();
  const publish=authored.locator('#publish');
  await publish.waitFor();
  await publish.evaluate(async()=>{const c=await OpenClass.request('context');await OpenClass.request('network',{operation:'activity.publish',payload:{id:c.parameters.activityId,title:c.parameters.title,mode:'group',allowReplace:true,fields:[{id:'answer',label:'我们的规则',type:'text',required:true}]}});});
  async function badView(){
    return publish.evaluate(async()=>{
      const {parameters}=await OpenClass.request('context');
      try{await OpenClass.request('network',{operation:'activity.setView',payload:{id:parameters.activityId,html:'<p>invalid</p>',parameters:{rows:[{title:document.body}]}}});}
      catch(e){return {code:e.code,path:e.path,message:e.message};}
      throw Error('错误的参数被接受');
    });
  }
  const notice=teacher.getByLabel('学生页发布状态');
  const first=await badView();
  assert.equal(first.code,'VIEW_PARAMETERS_INVALID');assert.equal(first.path,'parameters.rows[0].title');
  assert.match(await notice.innerText(),/当前使用默认表单/);
  await student.locator('#shared-activities').getByText('我们的规则',{exact:false}).first().waitFor();
  checks.push('首次失败定位到字段，学生实际显示默认表单');
  await teacher.getByRole('button',{name:'关闭提示',exact:true}).click();
  await publish.click({timeout:6000});
  await notice.getByText(/自定义学生页已发布/).waitFor();
  const custom=student.frameLocator('iframe[title="小组规则收集"]');
  const answer=custom.getByLabel('我们的规则');
  await answer.fill('本组预演答案');
  checks.push('学生打开服务端下发的自定义页面');
  await badView();
  assert.match(await notice.innerText(),/当前使用已发布的自定义页/);
  assert.equal(await answer.inputValue(),'本组预演答案');
  checks.push('更新失败保留已有学生界面');
  const serverError=await publish.evaluate(async()=>{
    const {parameters}=await OpenClass.request('context');
    try{await OpenClass.request('network',{operation:'activity.setView',payload:{id:parameters.activityId,html:'',parameters:{}}});}
    catch(e){return e.message;}
    throw Error('空学生页被接受');
  });
  assert.match(serverError,/单文件HTML/);assert.match(await notice.innerText(),/当前使用已发布的自定义页/);
  checks.push('服务端拒绝无效页面后回读当前版本');
  await custom.locator('#send').click();
  await custom.getByText('提交成功',{exact:true}).waitFor();
  await authored.locator('#read').click();
  await authored.locator('#report').filter({hasText:'本组预演答案'}).waitFor();
  checks.push('学生提交','教师读回');
  console.log(JSON.stringify({ok:true,checks}));
}catch(e){console.error(JSON.stringify({ok:false,checks,message:e.message}));process.exitCode=1;}
finally{try{await browser?.close();}finally{try{await bridge?.close();}finally{await rm(dir,{recursive:true,force:true});}}}

