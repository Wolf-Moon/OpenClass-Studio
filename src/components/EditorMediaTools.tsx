import { useEffect, useRef, useState, type Dispatch } from 'react';
import type { Project } from '../model';
import type { Action } from '../store';
import type { ComponentDefinition } from './model';
import { mediaCapabilities, processMediaAsset } from '../nativeMedia';
import { resourceLabel } from '../displayNames';

/** Host renders these controls; packages cannot supply executable editor code. */
export function EditorMediaTools({
  definition,
  project,
  dispatch,
}: {
  definition: ComponentDefinition;
  project: Project;
  dispatch: Dispatch<Action>;
}) {
  const [asset, setAsset] = useState(''),
    [level, setLevel] = useState<'light' | 'balanced' | 'small'>('balanced');
  const [available, setAvailable] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState('正在检测媒体服务…');
  const controller = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    void mediaCapabilities()
      .then((c) => {
        if (active) {
          setAvailable(c.available);
          setMessage(
            c.available
              ? '选择工程素材，点击工具后开始处理；原素材保留。'
              : (c.reason ?? '仅安装FFmpeg的Electron编辑器可用'),
          );
        }
      })
      .catch((e) => active && setMessage(String(e)));
    return () => {
      active = false;
      controller.current?.abort();
    };
  }, []);
  const run = async (operation: 'probe' | 'compress') => {
    const abort = new AbortController();
    controller.current = abort;
    setBusy(true);
    try {
      const result = await processMediaAsset(project, asset, operation, {
        level,
        signal: abort.signal,
        progress: (n) => setMessage(`处理中 ${Math.round(n * 100)}%`),
      });
      if (abort.signal.aborted) return;
      if (operation === 'compress') {
        dispatch({
          type: 'resource.change',
          operation: {
            kind: 'import',
            src: result.src,
            name: resourceLabel(project, asset) + '（压缩副本）',
          },
        });
        setMessage('压缩副本已加入素材库，可在组件素材选择器中使用。原素材保留。');
      } else setMessage(JSON.stringify(result, null, 2));
    } catch (e) {
      if (!abort.signal.aborted) setMessage(String(e));
    } finally {
      if (controller.current === abort) {
        controller.current = null;
        setBusy(false);
      }
    }
  };
  return (
    <fieldset>
      <legend>组件媒体工具（编辑阶段）</legend>
      <label>
        处理素材
        <select value={asset} disabled={busy} onChange={(e) => setAsset(e.target.value)}>
          <option value="">请选择音视频</option>
          {Object.keys(project.assets)
            .filter((id) => /^data:(audio|video)\//.test(project.assets[id]))
            .map((id) => (
              <option key={id} value={id}>
                {resourceLabel(project, id)}
              </option>
            ))}
        </select>
      </label>
      <label>
        压缩等级
        <select
          value={level}
          disabled={busy}
          onChange={(e) => setLevel(e.target.value as typeof level)}
        >
          <option value="light">轻度</option>
          <option value="balanced">均衡</option>
          <option value="small">较小体积</option>
        </select>
      </label>
      {definition.editorMediaTools?.map((t) => (
        <button
          key={t.id}
          disabled={!available || !asset || busy}
          onClick={() => void run(t.operation)}
        >
          {t.label}
        </button>
      ))}
      {busy && (
        <button
          onClick={() => {
            controller.current?.abort();
            setMessage('已取消媒体处理');
          }}
        >
          取消处理
        </button>
      )}
      <pre role="status" style={{ whiteSpace: 'pre-wrap', maxHeight: 180, overflow: 'auto' }}>
        {message}
      </pre>
    </fieldset>
  );
}
