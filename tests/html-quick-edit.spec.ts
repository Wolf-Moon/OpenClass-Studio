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
test('双击改局部文字和段落，撤销后保留同级图标与点击行为', async ({ page }) => {
  const frame = await open(
    page,
    '<button id="b" onclick="this.dataset.pressed=1">任务标题<i>✓</i></button>',
  );
  const b = frame.locator('#b');
  await b.dblclick({ position: { x: 20, y: 10 } });
  const field = page.getByRole('textbox', { name: '编辑局部文字' });
  await expect(field).toBeVisible();
  await page.keyboard.insertText('第一段内容');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('第二段内容');
  await page.keyboard.press('Home');
  await page.keyboard.press('Shift+ArrowRight');
  await page.keyboard.press('Shift+ArrowRight');
  const quick = page.getByRole('dialog', { name: '编辑文字与段落' });
  await quick.getByRole('button', { name: '加粗' }).click();
  await quick.getByLabel('字号', { exact: true }).fill('28');
  await quick.getByLabel('段落对齐').selectOption('center');
  await quick.getByLabel('行距倍率').fill('2');
  await quick.getByRole('button', { name: '应用文字' }).click();
  await expect(b).toHaveText('第一段内容\n第二段内容✓');
  await expect(b.locator('[data-oci-rich] > span').last()).toHaveCSS('text-align', 'center');
  const piece = b.locator('[data-oci-rich] > span').last().locator('span').first();
  await expect(piece).toHaveText('第二');
  await expect(piece).toHaveCSS('font-size', '28px');
  await expect(piece).toHaveCSS('font-weight', '700');
  await page.getByRole('button', { name: /^撤销（/ }).click();
  await expect(b).toHaveText('任务标题✓');
  await page.getByRole('button', { name: /^重做（/ }).click();
  await expect(piece).toHaveText('第二');
  await b.dblclick();
  await expect(field).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(field).toHaveCount(0);
  await page.locator('.oci-mode').getByRole('button', { name: '页面操作', exact: true }).click();
  await b.dblclick();
  await expect(b).toHaveAttribute('data-pressed', '1');
  await expect(field).toHaveCount(0);
});
test('双击图片与带封面和 source 的视频进入对应的文件选择', async ({ page }) => {
  const frame = await open(
    page,
    `<img width="120" height="90" src="data:image/png;base64,${png}"><video controls width="200" height="160" poster="data:image/png;base64,${png}"><source src="data:video/mp4;base64,AAABAA=="></video>`,
  );
  for (const type of ['img', 'video']) {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser', { timeout: 7000 }),
      frame.locator(type).dblclick(),
    ]);
    await expect(chooser.element().getAttribute('aria-label')).resolves.toBe(
      type === 'img' ? '替换选中图片' : '替换选中视频',
    );
    if (type === 'img') {
      await chooser.setFiles({
        name: 'new.gif',
        mimeType: 'image/gif',
        buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
      });
      await expect(frame.locator('img')).toHaveAttribute('src', /^data:image\/gif/);
    } else {
      await chooser.setFiles({
        name: 'new.webm',
        mimeType: 'video/webm',
        buffer: Buffer.from([26, 69, 223, 163]),
      });
      await expect(frame.locator('video source')).toHaveAttribute('src', /^data:video\/webm/);
    }
  }
});

test('禁用按钮的多行标题也能双击修改，撤销还原换行和禁用状态', async ({ page }) => {
  const frame = await open(
    page,
    '<button disabled style="width:200px;height:80px;">第三关<br>未开放</button>',
  );
  const b = frame.locator('body button');
  await b.dblclick({ force: true });
  const field = page.getByRole('textbox', { name: '编辑局部文字' });
  await expect(field).toBeVisible();
  await expect(field.locator('div')).toHaveCount(2);
  await page.keyboard.insertText('即将开放');
  await page.keyboard.press('Control+Enter');
  await expect(b).toHaveText('即将开放');
  await page.getByRole('button', { name: /^撤销（/ }).click();
  await expect(b.locator('br')).toHaveCount(1);
  await expect(b).toBeDisabled();
});

test('课件内网页组件局部文字样式保存重开后生效', async ({ page }) => {
  page.setDefaultTimeout(4000);
  const project = createProject();
  project.schemaVersion = 13;
  const original = '<!doctype html><html><body><h1 id="label">环节一</h1></body></html>';
  project.assets.site = 'data:text/html;base64,' + Buffer.from(original).toString('base64');
  const el = createElement('teaching', 0);
  el.props.teachingWidget = { ...defaultWidget('web'), assetId: 'site' };
  project.slides[0].elements = [el];
  await loadProject(page, project);
  const btn = (name: string) => page.getByRole('button', { name, exact: true });
  await btn('文件').click();
  await btn('HTML 保真转换').click();
  await btn('编辑当前课件中的网页').click();
  const frame = page.frameLocator('.ocpkg .oci-stage iframe').frameLocator('#oci-frame');
  await frame.locator('#label').dblclick();
  const quick = page.getByRole('dialog', { name: '编辑文字与段落' });
  await expect(quick).toBeVisible();
  await page.keyboard.insertText('环节二');
  await page.keyboard.press('Shift+ArrowLeft');
  await quick.getByLabel('字号', { exact: true }).fill('41');
  await quick.getByLabel('首行缩进').fill('-20');
  await quick.getByRole('button', { name: '应用文字' }).click();
  await expect(frame.locator('#label')).toHaveText('环节二');
  await btn('应用到当前课件').click();
  await expect(page.locator('.live-course')).toHaveCount(0);
  if (await btn('关闭 HTML 转课件').isVisible()) await btn('关闭 HTML 转课件').click();
  const saved = (await unpackProject(await packProject(await savedProject(page)))).project;
  const html = Buffer.from(saved.assets.site.split(',')[1], 'base64').toString();
  await page.setContent(html);
  await expect(page.locator('#label')).toHaveText('环节二');
  await expect(page.locator('[data-oci-rich] > span')).toHaveCSS('text-indent', '-20px');
  await expect(page.locator('[data-oci-rich] > span > span').last()).toHaveCSS('font-size', '41px');
});
