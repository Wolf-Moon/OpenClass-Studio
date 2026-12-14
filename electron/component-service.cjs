const path = require('node:path');
const fs = require('node:fs/promises');
const { safeWriteFile, fingerprint } = require('./safe-write.cjs');
function createComponentFileService({ codec, pickSave }) {
  return {
    async export(entry) {
      try {
        const bytes = await codec.packComponent(entry);
        const target = await pickSave(
          String(entry.definition.name).replace(/[<>:"/\\|?*\x00-\x1f]/g, '_') + '.occomp',
        );
        if (!target) return { status: 'cancel' };
        if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.occomp')
          throw Error('请选择 .occomp 文件');
        const expected = await fingerprint(target, fs);
        await safeWriteFile(target, bytes, { expected, fileSystem: fs });
        return { status: 'ok', path: target };
      } catch (error) {
        return { status: 'error', message: '组件导出失败：' + error.message };
      }
    },
  };
}
module.exports = { createComponentFileService };
