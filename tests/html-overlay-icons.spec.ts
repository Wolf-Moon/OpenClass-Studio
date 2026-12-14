import { test, expect, type Page } from '@playwright/test';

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

async function edit(page: Page, text: string) {
  const field = page.getByLabel('编辑局部文字');
  await expect(field).toBeVisible();
  await page.keyboard.insertText(text);
  await page.getByRole('button', { name: '应用文字', exact: true }).click();
}
test('穿透层小字可双击，星空交互仍可用，混排标题保留原有强调和换行', async ({ page }) => {
  const f = await open(
    page,
    '<canvas width="440" height="240" onclick="this.dataset.hit=1"></canvas><div style="position:absolute;top:20px;pointer-events:none"><div id="chapter" style="font-size:10px;line-height:12px">观星手记</div><h1>夜空里，<br>藏着一把<em>勺子</em>。</h1></div>',
  );
  await f.locator('#chapter').dblclick();
  await edit(page, '章节一');
  await expect(f.locator('#chapter')).toHaveText('章节一');
  const title = f.locator('h1');
  await title.dblclick({ position: { x: 12, y: 18 } });
  await edit(page, '北方夜空，');
  await expect(title).toContainText('北方夜空，');
  await expect(title.locator('br')).toHaveCount(1);
  await expect(title.locator('em')).toHaveText('勺子');
  await page.locator('.oci-mode').getByRole('button', { name: '页面操作', exact: true }).click();
  await expect(title).toHaveCSS('pointer-events', 'none');
  await f.locator('canvas').click({ position: { x: 40, y: 50 } });
  await expect(f.locator('canvas')).toHaveAttribute('data-hit', '1');
});
test('动态小标签、输入框提示和路径按钮图标，撤销后保留原按钮功能', async ({ page }) => {
  const f = await open(
    page,
    '<button id="start" onclick="this.dataset.hit=1"><svg width="18" height="18"><path d="M1 1 L16 9 L1 17Z"/></svg></button><textarea placeholder="原提示">试填内容</textarea><div id="overlay" style="pointer-events:none"></div><script>setTimeout(()=>{document.getElementById("overlay").innerHTML="<span>点击这里</span>"},150)</script>',
  );
  await f.locator('#overlay span').dblclick();
  await edit(page, '新内容');
  await expect(f.locator('#overlay span')).toHaveText('新内容');
  await f.locator('textarea').dblclick();
  await edit(page, '新提示');
  await expect(f.locator('textarea')).toHaveAttribute('placeholder', '新提示');
  await expect(f.locator('textarea')).toHaveValue('试填内容');
  const icon = f.locator('#start svg');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser', { timeout: 5000 }),
    icon.dblclick(),
  ]);
  await chooser.setFiles({
    name: 'new.svg',
    mimeType: 'image/svg+xml',
    buffer: Buffer.from(
      '<svg xmlns="http://www.w3.org/2000/svg"><circle cx="10" cy="10" r="8"/></svg>',
    ),
  });
  await expect(icon).toHaveCSS('background-image', /svg\+xml/);
  await expect(icon.locator('path')).toHaveCSS('opacity', '0');
  await page.getByRole('button', { name: /^撤销（/ }).click();
  await expect(icon.locator('path')).toHaveCSS('opacity', '1');
  await page.getByRole('button', { name: /^重做（/ }).click();
  await expect(icon.locator('path')).toHaveCSS('opacity', '0');
  await page.locator('.oci-mode').getByRole('button', { name: '页面操作', exact: true }).click();
  await f.locator('#start').click();
  await expect(f.locator('#start')).toHaveAttribute('data-hit', '1');
});
