import { useState, useRef, useEffect } from 'react';
import type { Project } from './model';
import { importPptx, type ImportResult } from './pptx/import';
import { exportPptx } from './pptx/export';
import type { Issue } from './pptx/xml';
import { selectedShape, type ShapePackage } from './libraries/shapes';
export function PptxDialog({
  project,
  onImport,
  onShape,
  onClose,
}: {
  project: Project;
  onImport: (p: Project) => Promise<boolean>;
  onShape: (p: ShapePackage) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [issues, setIssues] = useState<Issue[]>([]),
    [loaded, setLoaded] = useState<ImportResult>(),
    [recovery, setRecovery] = useState(false),
    [restore, setRestore] = useState(true);
  function download(bytes: Uint8Array | string, name: string, type: string) {
    const url = URL.createObjectURL(
        new Blob([typeof bytes === 'string' ? bytes : new Uint8Array(bytes)], { type }),
      ),
      a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  async function run(fn: () => Promise<void>) {
    setBusy(true);
    setMessage('正在转换，请稍候…');
    try {
      await fn();
    } catch (error) {
      setMessage(String(error));
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      ref={dialog}
      aria-label="PPTX 转换"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (!busy) onClose();
      }}
      onKeyDown={(e) => e.stopPropagation()}
      style={{ padding: 0, border: '1px solid #bcc9da', borderRadius: 12, maxWidth: '96vw' }}
    >
      <section
        style={{
          background: 'white',
          width: 'min(900px,95vw)',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          borderRadius: 12,
          padding: 20,
        }}
      >
        <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <h2>PPTX 转换</h2>
          <button aria-label="关闭 PPTX 转换" disabled={busy} onClick={onClose}>
            ×
          </button>
        </header>
        <div style={{ overflow: 'auto', padding: 8 }}>
          <p>
            导入为可编辑工程，或将当前工程导出为
            PPTX。转换报告会列出近似效果和未支持内容；请保留原文件。
          </p>
          <fieldset disabled={busy}>
            <legend>导入 PPTX</legend>
            <label>
              <input
                type="checkbox"
                checked={restore}
                onChange={(e) => setRestore(e.target.checked)}
              />{' '}
              若附带工程且标准内容未被修改，恢复完整 OpenClass 功能
            </label>
            <input
              aria-label="选择 PPTX 文件"
              type="file"
              accept=".pptx"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                void run(async () => {
                  setLoaded(undefined);
                  const result = await importPptx(new Uint8Array(await f.arrayBuffer()), restore);
                  setLoaded(result);
                  setIssues(result.issues);
                  setMessage(`已解析 ${result.project.slides.length} 页。请查看报告后导入。`);
                });
                e.target.value = '';
              }}
            />
            {loaded && (
              <>
                <button
                  onClick={() =>
                    void run(async () => {
                      if (await onImport(loaded.project)) {
                        setLoaded(undefined);
                        setMessage('已导入。请保存为 OpenClass 工程。');
                      }
                    })
                  }
                >
                  导入为工程
                </button>
                {loaded.project.slides.length === 1 && (
                  <button
                    onClick={() =>
                      void run(async () => {
                        const elements = loaded.project.slides[0].elements;
                        if (
                          elements.some(
                            (e) =>
                              !['text', 'image', 'rectangle', 'ellipse', 'line', 'arrow'].includes(
                                e.type,
                              ),
                          )
                        )
                          throw Error(
                            '该页含媒体或组件，请导入为工程。图形组合仅支持文字、图片和图形。',
                          );
                        onShape(selectedShape(loaded.project, elements, 'PPTX单页图形'));
                        setMessage('已插入静态可编辑图形组合，动画和交互未包含。');
                      })
                    }
                  >
                    作为图形组合插入当前页（仅静态外观）
                  </button>
                )}
              </>
            )}
          </fieldset>
          <fieldset disabled={busy}>
            <legend>导出当前工程</legend>
            <label>
              <input
                type="checkbox"
                checked={recovery}
                onChange={(e) => setRecovery(e.target.checked)}
              />{' '}
              附带完整 OpenClass 工程（文件更大，未修改时可恢复专有功能）
            </label>
            <button
              onClick={() =>
                void run(async () => {
                  const result = await exportPptx(project, { includeRecovery: recovery });
                  setIssues(result.issues);
                  download(
                    result.bytes,
                    'OpenClass课件.pptx',
                    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
                  );
                  setMessage('PPTX已生成。请检查下方报告，并在PowerPoint或WPS中验收。');
                })
              }
            >
              导出 PPTX
            </button>
          </fieldset>
          <p role="status">{message}</p>
          {!!issues.length && (
            <>
              <h3>转换报告（{issues.length} 项）</h3>
              <button
                onClick={() =>
                  download(JSON.stringify(issues, null, 2), 'PPTX转换报告.json', 'application/json')
                }
              >
                保存转换报告
              </button>
              <ul>
                {issues.map((i, j) => (
                  <li key={j}>
                    [
                    {i.level === 'unsupported'
                      ? '未等价转换'
                      : i.level === 'approximation'
                        ? '近似'
                        : '说明'}
                    ] {i.page ? `第${i.page}页 ` : ''}
                    {i.object ? `${i.object}：` : ''}
                    {i.message}
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      </section>
    </dialog>
  );
}
