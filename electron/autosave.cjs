const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { safeWriteFile } = require('./safe-write.cjs');
function createAutosave({ directory, codec, recoveryKey = id => id, report = () => {} }) {
  let latest, saved, writing, seconds = 60;
  async function flush() {
    if (writing) { await writing; if (latest !== saved) return flush(); return; }
    if (!latest || latest === saved) return;
    const snapshot = latest;
    writing = (async () => {
      await fs.mkdir(directory, { recursive: true });
      const id = createHash('sha256').update(recoveryKey(snapshot.project.projectId)).digest('hex');
      const bytes = await codec.packProject(snapshot.project);
      await safeWriteFile(path.join(directory, id + '.ocproj'), bytes);
      saved = snapshot;
      report({ ok: true, time: new Date().toISOString() });
    })();
    try { await writing; } finally { writing = undefined; }
  }
  const attempt = () => flush().catch((e) => report({ ok: false, message: String(e) }));
  let timer = setInterval(attempt, seconds * 1000);
  timer.unref();
  return {
    async checkpoint(value) {
      if (!value?.project || typeof value.project.projectId !== 'string') throw Error('自动保存工程无效');
      if (latest && latest.project.projectId !== value.project.projectId) await flush();
      latest = value;
      if (!saved) return flush();
    },
    configure(value) {
      if (![30, 60, 120, 300].includes(value)) throw Error('自动保存间隔无效');
      seconds = value; clearInterval(timer); timer = setInterval(attempt, seconds * 1000); timer.unref();
    },
    flush,
    async list() {
      await fs.mkdir(directory, { recursive: true });
      const entries = [];
      for (const name of await fs.readdir(directory)) {
        if (!/^[a-f0-9]{64}\.ocproj$/.test(name)) continue;
        const stat = await fs.stat(path.join(directory, name));
        entries.push({ id: name, time: stat.mtime.toISOString() });
      }
      return entries.sort((a,b) => b.time.localeCompare(a.time));
    },
    async read(id) {
      if (!/^[a-f0-9]{64}\.ocproj$/.test(id)) throw Error('恢复文件标识无效');
      return (await codec.unpackProject(await fs.readFile(path.join(directory, id)))).project;
    },
    dispose() { clearInterval(timer); },
  };
}
module.exports = { createAutosave };
