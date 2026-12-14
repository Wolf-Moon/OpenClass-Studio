const { Worker } = require('node:worker_threads');
const path = require('node:path');
const { safeWriteFile, fingerprint } = require('./safe-write.cjs');
function createExportService({ pickSave, onProgress = () => {}, fileSystem, generate }) {
  let active, lastPath;
  const stage = (text, cancellable = true) => {
    if (active) active.committing = !cancellable;
    onProgress({ stage: text, cancellable });
  };
  return {
    get lastPath() {
      return lastPath;
    },
    cancel() {
      if (active && !active.committing) {
        active.cancelled = true;
        active.stop?.();
      }
    },
    async run(project, mode = 'single') {
      if(!['single','folder','legacy-single','legacy-folder'].includes(mode)) return {status:'error',message:'未知导出方式'};
      if (active) return { status: 'error', message: '已有导出正在进行' };
      const operation = { cancelled: false, committing: false };
      active = operation;
      try {
        stage('预检');
        const html = generate
          ? await generate(project)
          : await new Promise((resolve, reject) => {
              const worker = new Worker(path.join(__dirname, 'export-worker.cjs'), {
                workerData: {project, exportMode:mode},
              });
              operation.stop = () => {
                void worker.terminate();
                reject(Error('导出已取消'));
              };
              worker.on('message', (message) => {
                if (message.stage) stage(message.stage);
                if (message.error) {
                  void worker.terminate();
                  reject(Error(message.error));
                }
                if (message.html || message.bytes) {
                  void worker.terminate();
                  resolve(message.bytes ?? message.html);
                }
              });
              worker.on('error', reject);
              worker.on('exit', (code) => {
                if (code !== 0) reject(Error('导出任务中断'));
              });
            });
        if (operation.cancelled) return { status: 'cancel' };
        stage('选择输出位置');
        const target = await pickSave(mode);
        if (!target || operation.cancelled) return { status: 'cancel' };
        if (!path.isAbsolute(target) || path.extname(target).toLowerCase() !== (mode.endsWith('folder')?'.zip':'.html'))
          throw Error(mode.endsWith('folder')?'请选择 .zip 文件':'请选择 .html 文件');
        const expected = await fingerprint(target, fileSystem);
        if (operation.cancelled) return { status: 'cancel' };
        stage('写入文件');
        await safeWriteFile(target, Buffer.from(html, 'utf8'), {
          expected,
          fileSystem,
          shouldCancel: () => operation.cancelled,
          onCommitting: () => stage('正在完成', false),
        });
        lastPath = target;
        return { status: 'ok', path: target };
      } catch (e) {
        return operation.cancelled
          ? { status: 'cancel' }
          : { status: 'error', message: `导出失败：${e.message}` };
      } finally {
        active = undefined;
      }
    },
  };
}
module.exports = { createExportService };
