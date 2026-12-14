const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');
const MAX_FILE = 1024 * 1024 * 1024;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
async function fingerprint(target, fileSystem = fs) {
  try {
    const stat = await fileSystem.lstat(target);
    if (!stat.isFile() || stat.isSymbolicLink()) throw Error('目标不是普通工程文件');
    if (stat.size > MAX_FILE) throw Error('工程文件超过 1024 MB');
    return digest(await fileSystem.readFile(target));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}
async function safeWriteFile(
  target,
  bytes,
  { expected, fileSystem = fs, shouldCancel, onCommitting } = {},
) {
  if (!path.isAbsolute(target)) throw Error('保存目标必须是绝对路径');
  if (bytes.byteLength > MAX_FILE) throw Error('工程文件超过 1024 MB');
  const temporary = path.join(
    path.dirname(target),
    `.${path.basename(target)}.${randomUUID()}.tmp`,
  );
  let handle,
    replaced = false;
  try {
    handle = await fileSystem.open(temporary, 'wx', 0o600);
    if (shouldCancel) {
      for (let start = 0; start < bytes.byteLength; start += 1024 * 1024) {
        if (shouldCancel()) throw Error('导出已取消');
        await handle.writeFile(bytes.subarray(start, start + 1024 * 1024));
      }
    } else await handle.writeFile(bytes);
    await handle.sync();
    await handle.close();
    handle = undefined;
    if (expected !== undefined && (await fingerprint(target, fileSystem)) !== expected)
      throw Error('磁盘文件在打开后已被其他程序修改或删除，请另存为以避免覆盖');
    if (shouldCancel?.()) throw Error('导出已取消');
    onCommitting?.();
    // Same-directory rename replaces the destination. Never delete the original as a fallback.
    await fileSystem.rename(temporary, target);
    replaced = true;
    return digest(bytes);
  } finally {
    if (handle) await handle.close().catch(() => {});
    if (!replaced) await fileSystem.unlink(temporary).catch(() => {});
  }
}
module.exports = { safeWriteFile, fingerprint, digest, MAX_FILE };
