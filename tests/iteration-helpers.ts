import { expect, type Page } from '@playwright/test';
import type { Project } from '../src/model';
export async function loadProject(page: Page, project: Project) {
  await page.addInitScript((project) => {
    window.openclass = {
      openProject: async () => ({
        status: 'ok',
        project,
        documentId: 'test',
        name: 'test.ocproj',
        warnings: [],
      }),
      saveProject: async ({ project }) => {
        (window as any).saved = project;
        return { status: 'ok', documentId: 'test', name: 'test.ocproj' };
      },
      confirmChanges: async () => 'discard',
      setDocumentState: () => {},
      onCloseRequested: () => () => {},
      replyClose: () => {},
    };
  }, project);
  await page.goto('/');
  if (
    (await page
      .getByRole('button', { name: '文件', exact: true })
      .getAttribute('aria-expanded')) !== 'true'
  )
    await page.getByRole('button', { name: '文件', exact: true }).click();
  await page.getByRole('button', { name: '打开', exact: true }).click();
  await expect(page.locator('.slide-row')).toHaveCount(project.slides.length);
}
export async function savedProject(page: Page): Promise<Project> {
  if (!(await page.getByRole('button', { name: '保存', exact: true }).isVisible())) await page.getByRole('button', { name: '文件', exact: true }).click();
  await page.getByRole('button', { name: '保存', exact: true }).click();
  return page.evaluate(() => (window as any).saved);
}
