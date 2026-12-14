import { test, expect, type Page } from '@playwright/test';

const png =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
async function open(page: Page, contents: string) {
  page.setDefaultTimeout(4000);
  await page.goto('/');
  await page.getByRole('button', { name: '文件', exact: true }).click();
  await page.getByRole('button', { name: 'HTML 保真转换', exact: true }).click();
  await page.getByLabel('选择 HTML 或网页 ZIP', { exact: true }).setInputFiles({
    name: 'quick.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<!doctype html><html><body>' + contents + '</body></html>'),
  });
  return page.frameLocator('.oci-stage iframe').frameLocator('#oci-frame');
}

test('共用图片按热点分别替换，缩放同步遮罩，重建热点后仍能区分',async({page})=>{
  const frame=await open(page,`
    <style>[data-pano-hotspot]{display:inline-block;width:140px;height:180px;transform:scale(.8)}
    section{height:100%;overflow:hidden;clip-path:ellipse(50% 50%)}img{height:100%;width:100%;object-fit:contain}</style>
    <main></main><button onclick="render(['c','b','a'])">重建</button>
    <script>const photos=['data:image/png;base64,${png}'];
    function render(ids){document.querySelector('main').innerHTML=ids.map(id=>'<div role="button" data-pano-hotspot="'+id+'"><section><img src="'+photos[0]+'"></section></div>').join('')}
    render(['a','b','c']);</script>`);
  const pic=(id:string)=>frame.locator('[data-pano-hotspot="'+id+'"] img');
  const file=(w:number)=>({name:'test.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="48"></svg>')});
  const widths=()=>frame.locator('main img').evaluateAll(ns=>ns.map(n=>(n as HTMLImageElement).naturalWidth));
  await expect.poll(widths).toEqual([1,1,1]);
  const [picker]=await Promise.all([page.waitForEvent('filechooser'),pic('a').dblclick()]);
  await picker.setFiles(file(77));
  await expect.poll(widths).toEqual([77,1,1]);
  const handle=frame.locator('[data-oci-resize=se]');
  const box=(await handle.boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
  await page.mouse.move(box.x+30,box.y+45,{steps:5});
  await page.mouse.up();
  const sizes=()=>pic('a').evaluate(n=>[n,n.parentElement!,n.parentElement!.parentElement!].map(e=>[e.clientWidth,e.clientHeight]));
  const result=await sizes();
  expect(result[0][0]).toBeGreaterThan(140);
  expect(result[0][1]).toBeGreaterThan(180);
  expect(result[0]).toEqual(result[1]);
  expect(result[1]).toEqual(result[2]);
  await pic('b').click();
  await page.getByLabel(/同时替换共用原图/).check();
  await page.getByLabel('替换选中图片',{exact:true}).setInputFiles(file(95));
  await expect.poll(widths).toEqual([77,95,95]);
  await page.getByRole('button',{name:'页面操作',exact:true}).first().click();
  await frame.getByText('重建').click();
  await expect.poll(widths).toEqual([95,95,77]);
  expect(await sizes()).toEqual(result);
  await page.getByRole('button',{name:'选取元素',exact:true}).click();
  await pic('a').click();
  await page.getByRole('button',{name:'恢复原位置与大小'}).click();
  await expect.poll(sizes).toEqual([[140,180],[140,180],[140,180]]);
  await expect.poll(widths).toEqual([95,95,77]);
  await page.getByRole('button',{name:'恢复此处共用图片'}).click();
  await expect.poll(widths).toEqual([95,95,95]);
});
