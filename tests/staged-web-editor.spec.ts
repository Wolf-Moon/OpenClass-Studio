import { test, expect } from '@playwright/test';
import { createProject } from '../src/model';
import { parseComponentSource } from '../src/components/componentAssistantProtocol';
import { instantiate } from '../src/components/resolve';
import { loadProject, savedProject } from './iteration-helpers';
import { packProject, unpackProject } from '../src/projectIO';
import { exportHTML } from '../src/exporter';
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

test('选取禁用的导航项并只修改标题，保留状态、点击逻辑和阶段范围', async ({page}, info) => {
  const p=createProject();
  const entry=parseComponentSource(JSON.stringify({
    name:'学生导航',ai:{version:1,summary:'学生导航',usage:'选取导航',examples:[]},
    size:{width:600,height:320},
    html:`<!doctype html><html><head><style>button:disabled{pointer-events:none}button{padding:8px}small{display:block}</style></head>
      <body><nav id="tabs"></nav><output id="opened">0</output>
      <script>
      const nav=document.getElementById('tabs'),opened=document.getElementById('opened');
      function draw(status){
        nav.innerHTML='<button>当前环节<small>'+status+'</small></button><button disabled>下一环节<small>未开放</small></button>';
        nav.firstElementChild.onclick=()=>draw('已提交');
        nav.lastElementChild.onclick=()=>opened.textContent='1';
      }
      draw('未提交');
      </script></body></html>`,
  }),p);
  entry.definition.parameters.push({key:'stage',label:'教学环节',type:'enum',default:'start',options:['start','end']});
  const {project,element}=instantiate(p,entry.definition,{stage:'start'},entry.assets);
  project.slides[0].elements.push(element);
  await loadProject(page,project);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  await button('文件').click();
  await button('HTML 保真转换').click();
  await button('编辑当前课件中的网页').click();
  const frame=page.frameLocator('.ocpkg .oci-stage iframe').frameLocator('#oci-frame');
  const tabs=frame.locator('#tabs button');
  const input=page.getByLabel('所选元素文字',{exact:true});
  const pick=async(i:number)=>{
    const box=await tabs.nth(i).boundingBox();
    await page.mouse.click(box!.x+box!.width/2,box!.y+box!.height*0.3);
  };
  await expect(tabs).toHaveCount(2);
  await pick(0);
  await expect(input).toHaveValue('当前环节');
  await input.fill('修改标题');
  await expect(tabs.first().locator('small')).toHaveText('未提交');
  await pick(1);
  await expect(input).toHaveValue('下一环节');
  await input.fill('新环节');
  await expect(tabs.last()).toHaveText('新环节未开放');
  await expect(tabs.last()).toBeDisabled();
  await page.getByRole('button',{name:/^撤销/}).first().click();
  await expect(tabs.last()).toHaveText('下一环节未开放');
  await page.getByRole('button',{name:/^重做/}).first().click();
  await expect(tabs.last()).toHaveText('新环节未开放');
  await page.locator('.ocpkg').getByRole('button',{name:'页面操作',exact:true}).click();
  await pick(1);
  await expect(frame.locator('#opened')).toHaveText('0');
  await tabs.first().click();
  await expect(tabs.first()).toHaveText('修改标题已提交');
  await expect(tabs.last()).toHaveText('新环节未开放');
  await page.getByLabel('预览阶段',{exact:true}).selectOption('1');
  await expect(tabs.last()).toHaveText('下一环节未开放');
  await button('应用到当前课件').click();
  await expect(page.locator('.live-course')).toHaveCount(0);
  if(await button('关闭 HTML 转课件').isVisible())await button('关闭 HTML 转课件').click();
  const saved=(await unpackProject(await packProject(await savedProject(page)))).project;
  const file=info.outputPath('navigation.html');
  writeFileSync(file,exportHTML(saved));
  await page.goto(pathToFileURL(file).href);
  const out=page.frameLocator('.teaching-widget iframe:visible').locator('#tabs button');
  await expect(out.last()).toBeDisabled();
  await expect(out.last()).toHaveText('新环节未开放');
  await out.first().click();
  await expect(out.first()).toHaveText('修改标题已提交');
});

test('共享 HTML 按阶段编辑，切换保留草稿，共用样式与阶段文字可在离线放映叠加',async({page},info)=>{
  const p=createProject();
  const entry=parseComponentSource(JSON.stringify({
    name:'阶段预览',ai:{version:1,summary:'阶段预览',usage:'切换环节',examples:[]},
    size:{width:480,height:220},
    html:'<!doctype html><html><body><h1 id="label">共用标题</h1><p id="current"></p><script>OpenClass.request("context").then(c=>document.querySelector("#current").textContent=c.parameters.stage)</script></body></html>',
  }),p);
  entry.definition.parameters.push({key:'stage',label:'教学环节',type:'enum',default:'start',options:['start','end']});
  const result=instantiate(p,entry.definition,{stage:'start'},entry.assets);
  const project=result.project;
  project.slides[0].elements.push(result.element);
  const second=structuredClone(project.slides[0]);
  second.id='second';second.elements[0].id='other';
  (second.elements[0].props.component as any).overrides.stage='end';
  project.slides.push(second);
  await loadProject(page,project);
  const button=(name:string)=>page.getByRole('button',{name,exact:true});
  async function open(){
    if(!await button('HTML 保真转换').isVisible())await button('文件').click();
    await button('HTML 保真转换').click();
    await button('编辑当前课件中的网页').click();
  }
  await open();
  const stage=page.getByLabel('预览阶段',{exact:true});
  const scope=page.getByLabel('修改范围',{exact:true});
  const preview=page.frameLocator('.oci-stage iframe').frameLocator('#oci-frame');
  const title=preview.locator('#label');
  await expect(stage.locator('option')).toHaveCount(2);
  await stage.selectOption('1');
  await expect(preview.locator('#current')).toHaveText('end');
  await title.click();
  await page.getByLabel('所选元素文字',{exact:true}).fill('结束标题');
  await expect(title).toHaveText('结束标题');
  await stage.selectOption('0');
  await expect(title).toHaveText('共用标题');
  await scope.selectOption('all');
  await title.click();
  await page.locator('.oci-inspector summary').filter({hasText:'文字外观'}).first().click();
  await page.getByLabel('文字字号',{exact:true}).fill('45');
  await expect(title).toHaveCSS('font-size','45px');
  await scope.selectOption('stage');
  await stage.selectOption('1');
  await expect(title).toHaveText('结束标题');
  await expect(title).toHaveCSS('font-size','45px');
  await button('应用到当前课件').click();
  await expect(page.locator('.live-course')).toHaveCount(0);
  if(await button('关闭 HTML 转课件').isVisible())await button('关闭 HTML 转课件').click();
  const saved=(await unpackProject(await packProject(await savedProject(page)))).project;
  expect(saved.slides).toEqual(project.slides);
  const file=info.outputPath('staged.html');
  writeFileSync(file,exportHTML(saved));
  await page.goto(pathToFileURL(file).href);
  const active=page.frameLocator('.teaching-widget iframe:visible');
  await expect(active.locator('#current')).toHaveText('start');
  await expect(active.locator('#label')).toHaveText('共用标题');
  await expect(active.locator('#label')).toHaveCSS('font-size','45px');
  await button('下一页').click();
  await expect(active.locator('#current')).toHaveText('end');
  await expect(active.locator('#label')).toHaveText('结束标题');
  await expect(active.locator('#label')).toHaveCSS('font-size','45px');
});
