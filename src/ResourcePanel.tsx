import { exportResource } from './resourceExport';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { resourceInventory, resourceKind } from './resources';
import { readLocalAsset } from './media';
import { chooseLocalFiles } from './localFiles';
import type { EditorState, Action } from './store';
const accept = '.png,.jpg,.jpeg,.webp,.mp3,.wav,.ogg,.mp4,.webm,.woff,.woff2,.ttf,.otf';
export function ResourcePanel({
  state,
  dispatch,
  onClose,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    active = useRef(true);
  const [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [filter, setFilter] = useState('');
  useEffect(() => {
    active.current = true;
    dialog.current?.showModal();
    return () => {
      active.current = false;
    };
  }, []);
  const rows = resourceInventory(state.project, state.clipboard),
    visible = rows.filter((r) => r.name.toLowerCase().includes(filter.trim().toLowerCase()));
  const importFile = (mode: 'import' | 'insert', replace?: string) =>
    chooseLocalFiles(accept, async (files) => {
      setBusy(true);
      let count=0;const errors:string[]=[];
      for(const file of files){
      if(!active.current)break;
      try {
        const asset = await readLocalAsset(file);
        if (!active.current) return;
        if (replace) {
          if (resourceKind(replace) !== resourceKind(asset.src))
            throw Error('替换素材必须是同一类型');
          dispatch({
            type: 'resource.change',
            operation: {
              kind: 'replace',
              src: replace,
              replacement: asset.src,
              ...('width' in asset ? { width: asset.width, height: asset.height } : {}),
            },
          });
        } else
          dispatch({
            type: 'resource.change',
            operation: { kind: mode, ...asset, slideId: state.slideId },
          });
        count++;
      } catch (e) {
        errors.push(file.name+'：'+String(e));
      }
      }
      if(active.current){setMessage(`已导入 ${count} 个文件。${errors.join('；')}`);setBusy(false);}
    }, !replace);
  return (
    <dialog
      ref={dialog}
      className="resource-panel"
      aria-label="素材管理"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
    >
      <div className="preview-heading">
        <strong>素材管理</strong>
        <button onClick={onClose} aria-label="关闭素材管理" title="关闭素材管理">
          ×
        </button>
      </div>
      <div className="panel-scroll-body">
        <p>
          共 {rows.length} 项，
          {(rows.reduce((sum, r) => sum + r.bytes, 0) / 1024 / 1024).toFixed(2)}{' '}
          MB；复用同一资源不复制内容。
        </p>
        <label>
          搜索素材
          <input aria-label="搜索素材" value={filter} onChange={(e) => setFilter(e.target.value)} />
        </label>
        <fieldset disabled={busy}>
          <button onClick={() => importFile('import')}>导入素材</button>
          <button onClick={() => importFile('insert')}>导入并插入当前页</button>
          <button
            disabled={!rows.some((r) => !r.refs.length)}
            onClick={() => dispatch({ type: 'resource.change', operation: { kind: 'clean' } })}
          >
            清理未用素材
          </button>
        </fieldset>
        <p role="status">{busy ? '正在读取与验证素材…' : message}</p>
        <p className="hint">
          字体导入后可在字体菜单选用；媒体不自动播放。清理会移除未使用的组件定义及素材，保护剪贴板、未知对象，且可撤销。全局替换影响所有引用；图片保留视窗并重置为等比适应。
        </p>
        <div className="resource-list">
          {visible.map((row) => (
            <section className="resource-row" key={row.src}>
              <strong>{row.name}</strong> · {row.kind} · {(row.bytes / 1024).toFixed(1)} KB ·{' '}
              {row.refs.length} 处引用{row.kind === 'image' && <img src={row.src} alt="素材预览" />}
              <label>
                素材名称
                <input
                  aria-label={`素材名称 ${row.name}`}
                  defaultValue={row.name}
                  maxLength={100}
                  onBlur={(e) => {
                    const name = e.target.value.trim();
                    if (name && name !== row.name)
                      dispatch({
                        type: 'resource.change',
                        operation: { kind: 'rename', src: row.src, name },
                      });
                  }}
                />
              </label>
              <fieldset disabled={busy}>
                <button onClick={async()=>{setBusy(true);try{await exportResource(row.src,row.name);if(active.current)setMessage('已交给下载窗口：'+row.name);}catch(e){if(active.current)setMessage('导出失败：'+String(e));}finally{if(active.current)setBusy(false);}}}>导出素材</button>
                <button onClick={() => importFile('import', row.src)}>替换此素材的全部引用</button>
                {['image', 'audio', 'video'].includes(row.kind) && (
                  <button
                    onClick={() => {
                      const insert = async () => {
                        if (row.kind === 'image') {
                          const img = new Image();
                          img.src = row.src;
                          await img.decode();
                          if (!active.current) return;
                          dispatch({
                            type: 'resource.change',
                            operation: {
                              kind: 'insert',
                              src: row.src,
                              name: row.name,
                              width: img.naturalWidth,
                              height: img.naturalHeight,
                              slideId: state.slideId,
                            },
                          });
                        } else
                          dispatch({
                            type: 'resource.change',
                            operation: {
                              kind: 'insert',
                              src: row.src,
                              name: row.name,
                              slideId: state.slideId,
                            },
                          });
                      };
                      void insert().catch((e) => setMessage(String(e)));
                    }}
                  >
                    插入当前页
                  </button>
                )}
              </fieldset>
              <ul>
                {row.refs.map((ref, i) => (
                  <li key={i}>
                    {ref.slideId ? (
                      <button
                        onClick={() => {
                          dispatch({ type: 'slide.select', id: ref.slideId! });
                          if (ref.elementId)
                            dispatch({ type: 'selection.manage', ids: [ref.elementId] });
                          onClose();
                        }}
                      >
                        {ref.label}
                      </button>
                    ) : (
                      ref.label
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      </div>
    </dialog>
  );
}
