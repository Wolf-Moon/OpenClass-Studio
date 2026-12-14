import { test, expect, type Page, type Locator } from '@playwright/test';
import { createProject, createElement } from '../src/model';
import { defaultWidget } from '../src/teaching/widgets';
import { loadProject, savedProject } from './iteration-helpers';
import { packProject, unpackProject } from '../src/projectIO';

const sample = `<!doctype html><html><body><canvas id="graph" width="800" height="400" style="width:400px;height:200px"></canvas>
<script>
const c=document.querySelector('canvas'),ctx=c.getContext('2d');ctx.scale(2,2);
function paint(n){
 ctx.clearRect(0,0,400,200);
 ctx.font='24px Arial';ctx.fillStyle='#000000';
 ctx.fillText('Title',20,40);ctx.fillText('Title',220,40);
 ctx.strokeText('Score: '+n,20,110);
 ctx.fillText('X',20,154);
}
paint(85);c.onclick=()=>paint(92)
</script></body></html>`;
const button = (page: Page, name: string) =>
  page.getByRole('button', { name, exact: true }).first();
async function open(page: Page, html = sample) {
  page.setDefaultTimeout(5000);
  await page.goto('/');
  await button(page, '文件').click();
  await button(page, 'HTML 保真转换').click();
  await page
    .getByLabel('选择 HTML 或网页 ZIP', { exact: true })
    .setInputFiles({ name: 'drawing.html', mimeType: 'text/html', buffer: Buffer.from(html) });
  return page.frameLocator('.oci-stage iframe').frameLocator('#oci-frame');
}
async function ink(c: Locator) {
  return c.evaluate((el: HTMLCanvasElement) => {
    const ctx = el.getContext('2d')!,
      bytes = ctx.getImageData(0, 0, el.width, el.height).data;
    let red = 0,
      min = el.width;
    for (let i = 0; i < bytes.length; i += 4)
      if (bytes[i] > 210 && bytes[i + 1] < 30 && bytes[i + 3] > 128) {
        red++;
        min = Math.min(min, (i / 4) % el.width);
      }
    return { red, min };
  });
}
async function title(page: Page, c: Locator) {
  await c.dblclick({ position: { x: 36, y: 31 } });
  const editor = page.getByRole('dialog', { name: '编辑画布文字' });
  await expect(editor.getByLabel('画布文字内容')).toHaveValue('Title');
  await editor.getByLabel('画布文字内容').fill('New');
  await editor.getByLabel('画布字号').fill('29');
  await editor.getByLabel('画布文字颜色').fill('#ff0000');
  await editor.getByRole('button', { name: '加粗' }).click();
  await editor.getByRole('button', { name: '应用文字' }).click();
  await expect.poll(async () => (await ink(c)).red).toBeGreaterThan(50);
}
test('双击画布改字，缩放画布拖动、重做、撤销与同名区分', async ({ page }) => {
  const f = await open(page),
    c = f.locator('#graph');
  await title(page, c);
  const before = await ink(c);
  await page.locator('.oci-canvas-list summary').click();
  await expect(page.locator('.oci-canvas-list button')).toHaveCount(4);
  await expect(page.locator('.oci-canvas-list button').filter({ hasText: 'New' })).toHaveCount(1);
  const box = (await c.boundingBox())!;
  await page.mouse.move(box.x + 35, box.y + 31);
  await page.mouse.down();
  await page.mouse.move(box.x + 85, box.y + 31, { steps: 5 });
  await page.mouse.up();
  await expect.poll(async () => (await ink(c)).min).toBe(before.min + 100);
  await page.locator('.oci-history button').first().click();
  await expect.poll(async () => (await ink(c)).min).toBe(before.min);
  await page.locator('.oci-history button').first().click();
  await expect.poll(async () => (await ink(c)).red).toBe(0);
  await page.locator('.oci-history button').nth(1).click();
  await expect.poll(async () => (await ink(c)).red).toBe(before.red);
});
test('嵌套页描边文字保留动态分数，页面操作模式正常交互', async ({ page }) => {
  const html =
    '<html><body><script>const f=document.createElement("iframe");f.width=500;f.height=300;f.srcdoc=' +
    JSON.stringify(sample).replaceAll('</script>', '<\\/script>') +
    ';document.body.appendChild(f)</script></body></html>';
  const f = (await open(page, html)).frameLocator('iframe');
  const c = f.locator('#graph');
  await c.dblclick({ position: { x: 42, y: 100 } });
  const input = page.getByLabel('画布文字内容');
  await expect(input).toHaveValue('Score: {1}');
  await input.fill('Points');
  await expect(button(page, '应用文字')).toBeDisabled();
  await input.fill('Points: {1}');
  await button(page, '应用文字').click();
  await page.locator('.oci-canvas-list summary').click();
  await expect(page.locator('.oci-canvas-list')).toContainText('Points: 85');
  await page.locator('.oci-mode').getByText('页面操作').click();
  await c.dblclick({ position: { x: 42, y: 100 } });
  await expect(page.locator('.oci-canvas-list')).toContainText('Points: 92');
  await expect(input).toHaveCount(0);
});
test('课件组件保存、重新加载后仍在原绘制调用上生效', async ({ page }) => {
  page.setDefaultTimeout(6000);
  const p = createProject();
  p.schemaVersion = 13;
  p.assets.site = 'data:text/html;base64,' + Buffer.from(sample).toString('base64');
  const el = createElement('teaching', 0);
  el.props.teachingWidget = { ...defaultWidget('web'), assetId: 'site' };
  p.slides[0].elements = [el];
  await loadProject(page, p);
  await button(page, '文件').click();
  await button(page, 'HTML 保真转换').click();
  await button(page, '编辑当前课件中的网页').click();
  const c = page
    .frameLocator('.ocpkg .oci-stage iframe')
    .frameLocator('#oci-frame')
    .locator('#graph');
  await title(page, c);
  await button(page, '应用到当前课件').click();
  await expect(page.locator('.live-course')).toHaveCount(0);
  if (await button(page, '关闭 HTML 转课件').isVisible())
    await button(page, '关闭 HTML 转课件').click();
  const saved = (await unpackProject(await packProject(await savedProject(page)))).project;
  await page.setContent(Buffer.from(saved.assets.site.split(',')[1], 'base64').toString());
  const canvas = page.locator('#graph');
  await expect.poll(async () => (await ink(canvas)).red).toBeGreaterThan(50);
  await canvas.click();
  expect((await ink(canvas)).red).toBeGreaterThan(50);
  expect(await canvas.evaluate((c: HTMLCanvasElement) => c.getContext('2d')!.fillStyle)).toBe(
    '#000000',
  );
});

test('循环重绘时跟随移动的数字，画布重设后样式不泄漏', async ({ page }) => {
  const frame = await open(
    page,
    '<canvas width="600" height="180"></canvas><script>const ctx=document.querySelector("canvas").getContext("2d");let x=20;setInterval(()=>{ctx.clearRect(0,0,600,180);ctx.font="20px Arial";ctx.fillText("Count "+x,x,80);x=x===20?180:20},120)</script>',
  );
  await page.locator('.oci-canvas-list summary').click();
  await page.locator('.oci-canvas-list button').first().click();
  await page.getByLabel('画布文字内容').fill('Total {1}');
  await page.getByLabel('画布文字颜色').fill('#ff0000');
  await button(page, '应用文字').click();
  const seen = new Set<number>();
  await expect
    .poll(
      async () => {
        const i = await ink(frame.locator('canvas'));
        if (i.red) seen.add(i.min);
        return seen.size;
      },
      { intervals: [60, 90, 120] },
    )
    .toBeGreaterThan(1);
  await expect(page.locator('.oci-canvas-list button')).toHaveCount(1);
  await expect(page.locator('.oci-canvas-list')).toContainText('Total');
});
