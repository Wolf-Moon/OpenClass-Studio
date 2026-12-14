/** Run user patterns away from the editor thread; pathological patterns are cancellable. */
export function matchResourceNames(
  names: string[],
  pattern: string,
  signal?: AbortSignal,
): Promise<number[]> {
  if (!pattern.trim()) return Promise.reject(Error('请输入正则表达式'));
  try {
    new RegExp(pattern, 'i');
  } catch {
    return Promise.reject(Error('正则表达式无效，请检查括号和转义符'));
  }
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(Error('已取消匹配'));
      return;
    }
    const url = URL.createObjectURL(
      new Blob(
        [
          `onmessage = ({data}) => { try { const re = new RegExp(data.pattern, 'i'); postMessage({indices: data.names.flatMap((name, index) => re.test(name) ? [index] : [])}); } catch { postMessage({error: '正则表达式无效'}); } };`,
        ],
        { type: 'text/javascript' },
      ),
    );
    let worker: Worker;
    try {
      worker = new Worker(url);
    } catch {
      URL.revokeObjectURL(url);
      reject(Error('无法启动匹配任务'));
      return;
    }
    const finish = (error?: string, indices: number[] = []) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      worker.terminate();
      URL.revokeObjectURL(url);
      if (error) reject(Error(error));
      else resolve(indices);
    };
    const cancel = () => finish('已取消匹配');
    const timer = setTimeout(() => finish('匹配超时，请简化正则表达式；原选择保持不变'), 1500);
    worker.onmessage = ({ data }) => finish(data.error, data.indices);
    worker.onerror = () => finish('匹配失败；原选择保持不变');
    signal?.addEventListener('abort', cancel, { once: true });
    worker.postMessage({ names, pattern });
  });
}
