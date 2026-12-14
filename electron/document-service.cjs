const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { safeWriteFile, fingerprint, digest, MAX_FILE } = require('./safe-write.cjs');
// The native editor can have several document services targeting the same file.
const pendingWrites = new Set();
async function writeDocument(target, bytes, known, fileSystem) {
  const normalized = path.resolve(target);
  const key = process.platform === 'win32' ? normalized.toLowerCase() : normalized;
  if (pendingWrites.has(key)) throw Error('另一窗口正在保存此文件，请稍后重试');
  pendingWrites.add(key);
  try {
    const sameFile = known && (process.platform === 'win32' ? path.resolve(known.target).toLowerCase() === key : path.resolve(known.target) === key);
    const expected = sameFile ? known.hash : await fingerprint(target, fileSystem);
    return await safeWriteFile(target, bytes, { expected, fileSystem });
  } finally { pendingWrites.delete(key); }
}
function createDocumentService({ codec, pickOpen, pickSave, fileSystem = fs }) {
  const documents = new Map();
  let busy = false;
  const extension = (target) => {
    if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== '.ocproj')
      throw Error('请选择扩展名为 .ocproj 的工程文件');
  };
  const token = (target, hash, existing, migrated = false, schemaVersion = 3) => {
    const documentId = existing ?? randomUUID();
    documents.set(documentId, { target, hash, migrated, schemaVersion });
    return { documentId, name: path.basename(target) };
  };
  async function operation(label, callback) {
    if (busy) return { status: 'error', message: '正在处理工程文件，请稍候' };
    busy = true;
    try {
      return await callback();
    } catch (error) {
      return {
        status: 'error',
        message: `${label}失败：${error.message}${error.code ? `（${error.code}）` : ''}`,
      };
    } finally {
      busy = false;
    }
  }
  return {
    open: () =>
      operation('打开', async () => {
        const target = await pickOpen();
        if (!target) return { status: 'cancel' };
        extension(target);
        const stat = await fileSystem.stat(target);
        if (!stat.isFile() || stat.size > MAX_FILE) throw Error('工程不是普通文件或超过 1024 MB');
        const bytes = await fileSystem.readFile(target),
          result = await codec.unpackProject(bytes);
        return {
          status: 'ok',
          ...token(
            target,
            digest(bytes),
            undefined,
            !!result.migratedFrom,
            result.project.schemaVersion,
          ),
          ...result,
        };
      }),
    save: (request) =>
      operation('保存', async () => {
        if (!request || typeof request !== 'object' || typeof request.saveAs !== 'boolean')
          throw Error('保存请求无效');
        const known = request.documentId ? documents.get(request.documentId) : undefined;
        if (request.documentId && !known) throw Error('工程文件标识已失效，请重新打开或另存为');
        // Validate and prepare concrete bytes before selecting a destination or touching the old file.
        const bytes = await codec.packProject(request.project);
        const upgraded = known && request.project.schemaVersion > known.schemaVersion;
        const suggested =
          known?.migrated || upgraded
            ? path.join(
                path.dirname(known.target),
                path.basename(known.target, '.ocproj') +
                  (upgraded
                    ? request.project.schemaVersion >= 11
                      ? '-teaching.ocproj'
                      : request.project.schemaVersion >= 5
                        ? '-v0.5.ocproj'
                        : '-v0.4.ocproj'
                    : '-v0.2.ocproj'),
              )
            : known?.target;
        const target =
          !request.saveAs && known && !known.migrated && !upgraded
            ? known.target
            : await pickSave(suggested);
        if (!target) return { status: 'cancel' };
        extension(target);
        if (upgraded && target === known.target)
          throw Error('首次升级组件工程请另存新文件，保护旧版本课件');
        const hash = await writeDocument(target, bytes, known, fileSystem);
        return {
          status: 'ok',
          ...token(
            target,
            hash,
            !request.saveAs ? request.documentId : undefined,
            false,
            request.project.schemaVersion,
          ),
        };
      }),
  };
}
module.exports = { createDocumentService };
