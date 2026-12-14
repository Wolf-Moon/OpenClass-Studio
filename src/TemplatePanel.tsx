import { useState, type Dispatch } from 'react';
import { builtInTemplate, templateNames, templateProject } from './templates';
import { currentSlide, type Action, type EditorState } from './store';
import { verifyImageResources } from './desktop';
import { assertProject } from './projectValidation';
export function TemplatePanel({
  state,
  dispatch,
  onClose,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const [name, setName] = useState(''),
    [message, setMessage] = useState(''),
    [items, setItems] = useState<{ id: string; name: string; width: number; height?: number }[]>(
      [],
    ),
    [busy, setBusy] = useState(false);
  const api = window.openclass?.templates;
  async function refresh() {
    if (!api) return;
    const result = await api('list');
    if (result.status === 'ok') {
      setItems(result.templates ?? []);
      setMessage(result.warnings?.join('；') ?? '');
    } else if (result.status === 'error') setMessage(result.message);
  }
  async function perform(fn: () => Promise<void>) {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      setMessage(String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <div className="template-backdrop" />
      <div
        className="template-panel"
        role="dialog"
        aria-modal="true"
        aria-label="页面模板"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (event.key === 'Escape' && !busy) onClose();
        }}
      >
        <div className="preview-heading">
          <h3>页面模板</h3>
          <button
            autoFocus
            disabled={busy}
            onClick={onClose}
            aria-label="关闭模板"
            title="关闭模板"
          >
            ×
          </button>
        </div>
        <div className="panel-scroll-body">
          <fieldset disabled={busy} className="property-fields">
            <p>在当前页后插入，可独立编辑。</p>
            {templateNames.map((kind) => (
              <button
                key={kind}
                onClick={() => {
                  dispatch({
                    type: 'template.insert',
                    project: builtInTemplate(
                      kind,
                      state.project.canvas.width,
                      state.project.canvas.height,
                    ),
                  });
                  onClose();
                }}
              >
                {kind}
              </button>
            ))}
            <h4>本机模板</h4>
            {!api ? (
              <p>本机模板保存功能请在 Electron 桌面版使用。</p>
            ) : (
              <>
                <label>
                  模板名称
                  <input maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <button
                  disabled={!name.trim()}
                  onClick={() =>
                    void perform(async () => {
                      const result = await api(
                        'save',
                        templateProject(state.project, currentSlide(state), name.trim()),
                      );
                      if (result.status === 'error') throw Error(result.message);
                      await refresh();
                      setMessage('模板已保存到本机应用数据目录；指定页面跳转已清除，外链保留');
                    })
                  }
                >
                  保存当前页为模板
                </button>
                <button onClick={() => void perform(refresh)}>刷新本机模板</button>
                {items.map((item) => (
                  <div key={item.id}>
                    <span>
                      {item.name} · {item.width} × {item.height ?? 1080}
                    </span>
                    <button
                      onClick={() =>
                        void perform(async () => {
                          const result = await api('read', item.id);
                          if (result.status === 'error') throw Error(result.message);
                          if (result.status === 'ok' && result.project) {
                            if (
                              result.project.canvas.width !== state.project.canvas.width ||
                              result.project.canvas.height !== state.project.canvas.height
                            )
                              throw Error('模板尺寸与工程不匹配，请选择宽高一致的模板');
                            assertProject(result.project);
                            await verifyImageResources(result.project);
                            dispatch({ type: 'template.insert', project: result.project });
                            onClose();
                          }
                        })
                      }
                    >
                      插入 {item.name}
                    </button>
                    <button
                      onClick={() =>
                        void perform(async () => {
                          if (!window.confirm(`删除本机模板「${item.name}」？已有页面不会受影响。`))
                            return;
                          const result = await api('remove', item.id);
                          if (result.status === 'error') throw Error(result.message);
                          await refresh();
                        })
                      }
                    >
                      删除 {item.name}
                    </button>
                  </div>
                ))}
              </>
            )}
          </fieldset>
          <p role="status">{message}</p>
        </div>
      </div>
    </>
  );
}
