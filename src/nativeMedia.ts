import type { Project } from './model';
/** Editor-only API for host component tools. Exported lessons cannot execute native jobs. */
export async function mediaCapabilities() {
  return (
    window.openclass?.nativeMedia?.('capabilities') ?? {
      version: 1,
      available: false,
      operations: [],
      reason: '仅桌面编辑阶段可用',
    }
  );
}
export async function processMediaAsset(
  project: Project,
  assetId: string,
  operation: 'probe' | 'compress',
  options: {
    level?: 'light' | 'balanced' | 'small';
    hardware?: 'auto' | 'off';
    signal?: AbortSignal;
    progress?: (n: number) => void;
  } = {},
) {
  const service = window.openclass?.nativeMedia;
  if (!service) throw Error('本地媒体处理仅在桌面编辑阶段可用');
  const src = project.assets[assetId];
  if (!src || !/^data:(audio|video)\//.test(src)) throw Error('只允许引用工程内的音视频素材');
  if (options.signal?.aborted) throw Error('已取消媒体处理');
  const id = crypto.randomUUID();
  const off = window.openclass?.onMediaProgress?.((p) => {
    if (p.id === id) options.progress?.(p.progress);
  });
  const cancel = () => {
    void service('cancel', { id }).catch(() => {});
  };
  options.signal?.addEventListener('abort', cancel, { once: true });
  try {
    const result = await service(operation, { id, src, level: options.level ?? 'balanced',hardware:options.hardware });
    if (options.signal?.aborted) throw Error('已取消媒体处理');
    return result;
  } finally {
    off?.();
    options.signal?.removeEventListener('abort', cancel);
  }
}
