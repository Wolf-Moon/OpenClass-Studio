const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { safeWriteFile } = require('./safe-write.cjs');
function createTemplateService({ directory, codec }) {
  const target = (id) => {
    if (typeof id !== 'string' || !/^[a-f0-9-]{36}$/.test(id)) throw Error('模板标识无效');
    return path.join(directory, id + '.ocproj');
  };
  const wrap = (fn) => async (request) => {
    try {
      return { status: 'ok', ...(await fn(request)) };
    } catch (e) {
      return { status: 'error', message: '模板操作失败：' + e.message };
    }
  };
  return {
    list: wrap(async () => {
      await fs.mkdir(directory, { recursive: true });
      const files = (await fs.readdir(directory)).filter((f) => /^[a-f0-9-]{36}\.ocproj$/.test(f));
      const templates = [],
        warnings = [];
      for (const f of files) {
        try {
          const stat = await fs.stat(path.join(directory, f));
          if (stat.size > 1024 * 1024 * 1024) throw Error('文件过大');
          const { project } = await codec.unpackProject(await fs.readFile(path.join(directory, f)));
          templates.push({
            id: f.slice(0, -7),
            name: project.slides[0].name,
            width: project.canvas.width,
            height: project.canvas.height,
          });
        } catch {
          warnings.push(f + ' 无法读取，请检查文件');
        }
      }
      return { templates, warnings };
    }),
    read: wrap(async (id) => {
      const file = target(id);
      const stat = await fs.stat(file);
      if (stat.size > 1024 * 1024 * 1024) throw Error('模板超过大小限制');
      const { project } = await codec.unpackProject(await fs.readFile(file));
      return { project };
    }),
    save: wrap(async (project) => {
      if (
        project.slides?.length !== 1 ||
        typeof project.slides[0].name !== 'string' ||
        !project.slides[0].name.trim() ||
        project.slides[0].name.length > 60
      )
        throw Error('模板须为一页，名称长度为 1–60 字');
      const bytes = await codec.packProject(project);
      await fs.mkdir(directory, { recursive: true });
      const id = randomUUID();
      await safeWriteFile(target(id), bytes, { expected: null });
      return { id };
    }),
    remove: wrap(async (id) => {
      await fs.unlink(target(id));
      return {};
    }),
  };
}
module.exports = { createTemplateService };
