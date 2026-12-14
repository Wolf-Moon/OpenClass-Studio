import { createProject, createElement } from '../src/model';
import { defaultWidget } from '../src/teaching/widgets';
import { loadProject, savedProject } from './iteration-helpers';
import { packProject, unpackProject } from '../src/projectIO';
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

const svg = Buffer.from(
  '<svg xmlns="http://www.w3.org/2000/svg" width="66" height="64"><circle cx="32" cy="32" r="32" fill="blue"/></svg>',
);
const replace = { name: 'new.svg', mimeType: 'image/svg+xml', buffer: svg };
test('双击 SVG 局部文字，撤销重做、二次编辑和原页面事件', async ({ page }) => {
  const frame = await open(
    page,
    '<svg width="600" height="220"><text x="50" y="70" fill="#123456" font-size="28" onclick="this.dataset.done=1" style="pointer-events:none"><tspan id="label">标题</tspan><tspan x="320" id="other">数量</tspan></text></svg>',
  );
  const label = frame.locator('#label');
  await label.dblclick();
  const quick = page.getByRole('dialog', { name: '编辑文字与段落' });
  await expect(quick).toBeVisible();
  await expect(quick.getByLabel('局部文字颜色')).toHaveValue('#123456');
  await page.keyboard.insertText('文字内容');
  await page.keyboard.press('Shift+ArrowLeft');
  await quick.getByLabel('字号', { exact: true }).fill('40');
  await quick.getByLabel('局部文字颜色').fill('#ff4400');
  await quick.getByRole('button', { name: '应用文字' }).click();
  const end = label.locator('[data-oci-rich] > tspan > tspan').last();
  await expect(end).toHaveText('容');
  await expect(end).toHaveCSS('font-size', '40px');
  await expect(end).toHaveCSS('fill', 'rgb(255, 68, 0)');
  await expect(label.locator('span')).toHaveCount(0);
  await page.getByRole('button', { name: /^撤销（/ }).click();
  await expect(label).toHaveText('标题');
  await page.getByRole('button', { name: /^重做（/ }).click();
  await end.dblclick();
  await expect(quick.getByLabel('编辑局部文字')).toHaveText('文字内容');
  await page.keyboard.insertText('一行');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('二行');
  await quick.getByLabel('行距倍率').fill('2');
  await quick.getByRole('button', { name: '应用文字' }).click();
  const rows = label.locator('[data-oci-rich] > tspan');
  await expect(rows).toHaveCount(2);
  await expect(rows.last()).toHaveAttribute('x', '50');
  expect((await rows.last().boundingBox())!.y - (await rows.first().boundingBox())!.y).toBeCloseTo(
    56,
    0,
  );
  await expect(frame.locator('#other')).toHaveText('数量');
  await page.locator('.oci-mode').getByRole('button', { name: '页面操作' }).click();
  await expect(label).toHaveCSS('pointer-events', 'none');
});

test('课件内 SVG 图文和普通图片双击替换，写回工程后仍可播放', async ({ page }) => {
  const p = createProject();
  p.schemaVersion = 13;
  const original =
    '<html><body><svg width="450" height="200"><text id="title" x="10" y="45" fill="blue" font-size="26" onclick="this.dataset.done=1">文字</text><image id="pic" x="160" y="10" width="120" height="90" xlink:href="data:image/png;base64,' +
    png +
    '"/></svg><img width="180" height="110" id="plain" src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw=="></body></html>';
  p.assets.site = 'data:text/html;base64,' + Buffer.from(original).toString('base64');
  const el = createElement('teaching', 0);
  el.props.teachingWidget = { ...defaultWidget('web'), assetId: 'site' };
  p.slides[0].elements = [el];
  await loadProject(page, p);
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  await btn('文件').click();
  await btn('HTML 保真转换').click();
  await btn('编辑当前课件中的网页').click();
  const frame = page.frameLocator('.ocpkg .oci-stage iframe').frameLocator('#oci-frame');
  await frame.locator('#title').dblclick();
  const quick = page.getByRole('dialog', { name: '编辑文字与段落' });
  await expect(quick).toBeVisible();
  await page.keyboard.insertText('改后');
  await quick.getByLabel('字号', { exact: true }).fill('35');
  await btn('应用文字').click();
  await expect(frame.locator('#title')).toHaveText('改后');
  for (const [id, attr] of [
    ['#pic', 'xlink:href'],
    ['#plain', 'src'],
  ]) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 5000 }),
      frame.locator(id).dblclick(),
    ]);
    expect(await chooser.element().getAttribute('accept')).toContain('image/svg+xml');
    await chooser.setFiles(replace);
    await expect(frame.locator(id)).toHaveAttribute(attr, /^data:image\/svg\+xml/);
  }
  await btn('应用到当前课件').click();
  await expect(page.locator('.live-course')).toHaveCount(0);
  if (await btn('关闭 HTML 转课件').isVisible()) await btn('关闭 HTML 转课件').click();
  const saved = (await unpackProject(await packProject(await savedProject(page)))).project;
  const html = Buffer.from(saved.assets.site.split(',')[1], 'base64').toString();
  await page.setContent(html);
  await expect(page.locator('#title')).toHaveText('改后');
  await expect(page.locator('#title tspan tspan tspan')).toHaveCSS('font-size', '35px');
  await page.locator('#title').click();
  await expect(page.locator('#title')).toHaveAttribute('data-done', '1');
  await expect(page.locator('#pic')).toHaveAttribute(
    'xlink:href',
    'data:image/svg+xml;base64,' + svg.toString('base64'),
  );
  await expect
    .poll(() => page.locator('#plain').evaluate((n: HTMLImageElement) => n.naturalWidth))
    .toBe(66);
});

test('有 viewBox 的 SVG 图片平移和八向缩放保持鼠标位置，文字缩放保留定位', async ({ page }) => {
  const frame = await open(
    page,
    '<svg width="560" height="300" viewBox="0 0 280 150"><g transform="translate(20 5)"><image id="a" href="data:image/png;base64,' +
      png +
      '" x="10" y="20" width="72" height="48"/><text x="160" y="85" id="b" font-size="17" text-anchor="middle">标题</text></g></svg>',
  );
  async function drag(selector: string, dx: number, dy: number, shift = false) {
    const box = (await frame.locator(selector).boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 5 });
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  }
  const image = frame.locator('#a');
  await image.click();
  await expect(frame.locator('[data-oci-resize]')).toHaveCount(8);
  const before = (await image.boundingBox())!;
  await drag('#a', 40, 20);
  await expect.poll(async () => Math.round((await image.boundingBox())!.x - before.x)).toBe(40);
  const moved = (await image.boundingBox())!;
  await drag('[data-oci-resize="nw"]', -30, -5, true);
  await expect
    .poll(async () => Math.round((await image.boundingBox())!.width - moved.width))
    .toBe(30);
  const scaled = (await image.boundingBox())!;
  expect(scaled.width / scaled.height).toBeCloseTo(1.5, 1);
  expect(scaled.x + scaled.width).toBeCloseTo(moved.x + moved.width, 0);
  const t = frame.locator('#b');
  await t.click();
  const box = (await t.boundingBox())!;
  await drag('[data-oci-resize="se"]', 23, 20);
  await expect.poll(async () => (await t.boundingBox())!.height).toBeGreaterThan(box.height + 8);
  const after = (await t.boundingBox())!;
  expect(Math.abs(after.x - box.x)).toBeLessThan(2);
  expect(Math.abs(after.y - box.y)).toBeLessThan(2);
  await page.locator('.oci-inspector').getByText('文字外观', { exact: true }).click();
  await page.getByLabel('文字取色', { exact: true }).fill('#a01122');
  await expect(t).toHaveCSS('fill', 'rgb(160, 17, 34)');
});
