// Author-side runner. Each invocation uses a fresh browser profile and a private classroom.
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));
const options = { scenario: {type:'string'}, out: {type:'string'}, help: {type:'boolean'} };
const {values, positionals} = parseArgs({options, allowPositionals:true});
if (values.help || positionals.length !== 1) {
  console.log('rehearse.mjs <课件.ocproj|完整工程.json|导出的.html> [--scenario 步骤.json] [--out 报告父目录]');
  process.exit(values.help ? 0 : 2);
}
const lesson = path.resolve(positionals[0]);
const parent = path.resolve(values.out || 'rehearsal-results');
await mkdir(parent,{recursive:true});
const output = await mkdtemp(path.join(parent,'run-'));
const report = {ok:false, lesson:path.basename(lesson), steps:[], traffic:[], browserErrors:[], screenshots:[]};
const pages = new Map();
let browser, bridge, temp, current = {phase:'读取预演设置'};
let stepNumber = 0;

function locator(root, spec) {
  if (typeof spec !== 'string' || !spec.trim()) throw Error('需要非空的目标选择器');
  return root.locator(spec);
}
// Playwright's iframe hit test can use unscaled child coordinates for a scaled slide.
// Use a physical mouse click and require the real event to reach the intended control.
async function clickFrameControl(page, target) {
  await target.waitFor({state:'visible'});
  try { await target.click({trial:true,timeout:1500}); }
  catch (err) {
    if (String(err).includes('intercepts pointer events')) return clickScaledControl(page,target);
  }
  return target.click();
}
async function clickScaledControl(page,target) {
  await target.scrollIntoViewIfNeeded();
  if (!await target.isEnabled()) throw Error('点击目标当前不可用');
  const handle = await target.elementHandle();
  const received = await handle.evaluateHandle(element => {
    const state = {clicked:false};
    element.addEventListener('click',()=>{state.clicked=true;},{capture:true,once:true});
    return state;
  });
  try {
    let point = await handle.evaluate(el=>{
      const r=el.getBoundingClientRect();
      return {x:r.left+r.width/2,y:r.top+r.height/2};
    });
    let frame = await handle.ownerFrame();
    while (frame?.parentFrame()) {
      const host = await frame.frameElement();
      try {
        point = await host.evaluate((el,p)=>{
          const r=el.getBoundingClientRect();
          return {x:r.left+(el.clientLeft+p.x)*r.width/el.offsetWidth,
            y:r.top+(el.clientTop+p.y)*r.height/el.offsetHeight};
        },point);
      } finally {await host.dispose();}
      frame = frame.parentFrame();
    }
    await page.mouse.click(point.x,point.y);
    // A navigation caused by the click can destroy the old frame.
    const clicked = await received.evaluate(s=>s.clicked).catch(err=>{
      if (String(err).includes('Execution context was destroyed')) return true;
      throw err;
    });
    if (!clicked) throw Error('实际点击未到达目标，请查看截图是否被遮盖');
  } finally {
    await Promise.allSettled([received.dispose(),handle.dispose()]);
  }
}
async function action(page, step) {
  let root = page;
  for (const frame of [step.frame ?? []].flat()) root = root.frameLocator(frame);
  const target = locator(root,step.target);
  switch (step.action) {
    case 'click': return step.frame ? clickFrameControl(page,target) : target.click();
    case 'fill': return target.fill(step.value);
    case 'select': return target.selectOption(step.value);
    case 'check': return target.setChecked(step.value);
    case 'press': return target.press(step.value);
    case 'drag': return target.dragTo(locator(root,step.to));
    case 'visible': return target.waitFor({state:'visible'});
    case 'text':
      if (typeof step.value !== 'string' || !step.value.length) throw Error('文字断言需要非空的预期文字');
      return target.filter({hasText:step.value}).waitFor({state:'visible'});
    default: throw Error('未知预演动作 '+step.action);
  }
}
function observe(page, role) {
  pages.set(role,page);
  page.setDefaultTimeout(10000);
  page.on('pageerror',err=>report.browserErrors.push({role,step:stepNumber,message:err.message.slice(0,1000)}));
  page.on('response',response=>{
    const url = new URL(response.url());
    if (!['127.0.0.1','localhost'].includes(url.hostname) || !['/control','/api/transfer','/api/submit'].includes(url.pathname)) return;
    const req = response.request();
    if (req.method() !== 'POST') return;
    let payload;
    try { payload = req.postDataJSON(); } catch { return; }
    const operation = payload?.request?.operation || payload?.operation || url.pathname;
    if (operation !== 'status' && report.traffic.length < 2000)
      report.traffic.push({role,step:stepNumber,operation,status:response.status()});
  });
}
async function capture(prefix) {
  for (const [role,page] of pages) {
    const file = prefix+'-'+role+'.png';
    try {
      await page.screenshot({path:path.join(output,file),timeout:4000,
        mask:[page.getByLabel('教师连接码'),page.locator('input[type=password]')]});
      report.screenshots.push(file);
    } catch (err) { (report.captureErrors ??= []).push({role,message:err.message}); }
  }
}
async function appRoot() {
  const candidates = process.env.OPENCLASS_APP_ROOT ? [process.env.OPENCLASS_APP_ROOT] :
    [path.resolve(here,'../../../..'),path.resolve(here,'../../../resources/app')];
  for (const candidate of candidates) {
    try { await access(path.join(candidate,'dist-io/exporter.js')); return candidate; } catch {}
  }
  throw Error('找不到放映运行环境，请指定 OPENCLASS_APP_ROOT 或从完整便携包的 AI使用文档运行');
}
try {
  const scenario = values.scenario ? JSON.parse(await readFile(values.scenario,'utf8')) : {steps:[]};
  const students = scenario.students ?? [];
  if (!Array.isArray(students) || students.length > 32 || !Array.isArray(scenario.steps))
    throw Error('预演设置需要 steps 数组，students 最多 32 人');
  const names = new Set(['teacher']);
  for (const student of students) {
    if (!/^[a-zA-Z0-9_-]{1,32}$/.test(student?.id ?? '') || names.has(student.id) ||
        typeof student.name !== 'string' || !student.name.trim() || students.some(s=>s!==student && s.name===student.name))
      throw Error('模拟学生需要唯一 id 和姓名，teacher 为教师保留');
    names.add(student.id);
  }
  const app = await appRoot();
  const require = createRequire(path.join(app,'package.json'));
  const {chromium} = require(process.env.OPENCLASS_PLAYWRIGHT || 'playwright-core');
  const runtime = name=>import(pathToFileURL(path.join(app,'dist-io',name+'.js')).href);
  current = {phase:'读取课件'};
  let file = lesson;
  const ext = path.extname(lesson).toLowerCase();
  if (ext === '.ocproj' || ext === '.json') {
    const parsed = ext === '.ocproj' ? await (await runtime('projectIO')).unpackProject(await readFile(lesson))
      : (await runtime('projectJson')).parseProjectJSON(await readFile(lesson,'utf8'));
    report.warnings = parsed.warnings;
    temp = await mkdtemp(path.join(tmpdir(),'openclass-lesson-'));
    file = path.join(temp,'lesson.html');
    await writeFile(file,(await runtime('exporter')).exportHTML(parsed.project));
  } else if (!['.html','.htm'].includes(ext)) throw Error('预演支持 ocproj、完整工程 JSON 和放映 HTML');
  current = {phase:'启动预演浏览器'};
  if (process.env.CHROME_PATH) browser = await chromium.launch({executablePath:process.env.CHROME_PATH});
  else {
    try { browser = await chromium.launch({channel:'chrome'}); }
    catch { browser = await chromium.launch({channel:'msedge'}); }
  }
  const teacher = await browser.newPage({viewport:scenario.teacherViewport ?? {width:1366,height:768}});
  observe(teacher,'teacher');
  current = {phase:'打开放映页',role:'teacher'};
  await teacher.goto(pathToFileURL(file).href,{waitUntil:'domcontentloaded'});
  await teacher.locator('#viewport').waitFor({state:'visible'});
  if (students.length) {
    current = {phase:'连接本机预演课堂',role:'teacher'};
    bridge = await require('./electron/classroom-bridge.cjs').createClassroomBridge();
    const started = await fetch(bridge.url,{method:'POST',headers:{
      Authorization:'Bearer '+bridge.pairing.split(':')[1],'Content-Type':'application/json'
    },body:JSON.stringify({operation:'start',request:{localOnly:true}})});
    if (!started.ok) throw Error('临时课堂启动失败 '+started.status);
    const state = await started.json();
    await teacher.getByRole('button',{name:'联网课堂',exact:true}).click();
    await teacher.getByLabel('教师连接码').fill(bridge.pairing);
    await teacher.getByRole('button',{name:'连接本机课堂服务'}).click();
    await teacher.getByRole('button',{name:'结束课堂',exact:true}).waitFor();
    await teacher.getByRole('button',{name:'关闭联网课堂面板'}).click();
    for (const student of students) {
      current = {phase:'学生加入预演课堂',role:student.id};
      const page = await browser.newPage({viewport:student.viewport ?? {width:820,height:1180}});
      observe(page,student.id);
      await page.goto(state.urls[0]+'#code='+state.code);
      await page.getByLabel('显示名称').fill(student.name);
      const joined = page.waitForResponse(r=>new URL(r.url()).pathname==='/api/join' && r.request().method()==='POST');
      const [response] = await Promise.all([joined,page.getByRole('button',{name:'加入',exact:true}).click()]);
      if (!response.ok()) throw Error('学生加入失败 '+response.status());
      if (student.group) {
        const member = (await bridge.manage('roster.list',{})).find(m=>m.name===student.name);
        if (!member) throw Error('名册中找不到模拟学生');
        await bridge.manage('group.assign',{participantId:member.id,groupName:student.group});
      }
    }
  }
  for (const step of scenario.steps) {
    stepNumber++;
    const role = step.role ?? 'teacher';
    current = {phase:'执行预演步骤',step:stepNumber,role,action:step.action,target:step.target,frame:step.frame,
      expected:step.action === 'text' ? step.value : undefined, to:step.to};
    if (!pages.has(role)) throw Error('未知预演角色 '+role);
    await action(pages.get(role),step);
    report.steps.push({...current,ok:true});
  }
  current = {phase:'检查浏览器运行错误'};
  if (report.browserErrors.length) throw Error('浏览器出现未捕获异常，详见 browserErrors');
  report.ok = true;
} catch(err) {
  report.error = {...current,code:err.code ?? 'REHEARSAL_FAILED',path:err.path,elementId:err.elementId,message:err.message};
  if (current.phase === '执行预演步骤') {
    const notice = pages.get('teacher')?.getByLabel('学生页发布状态');
    if (notice && await notice.isVisible().catch(()=>false)) report.error.publishStatus = await notice.innerText().catch(()=>undefined);
  }
  process.exitCode = 1;
} finally {
  try { await capture(report.ok?'final':'failed'); }
  finally {
    await Promise.allSettled([browser?.close(),bridge?.close()]);
    if (temp) await rm(temp,{recursive:true,force:true});
  }
  const reportFile = path.join(output,'report.json');
  await writeFile(reportFile,JSON.stringify(report,null,2));
  console.log(JSON.stringify({ok:report.ok,steps:report.steps.length,reportFile,error:report.error}));
}

