import { useRef, useState, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from './model';
import { resourceInventory } from './resources';
import { matchResourceNames } from './resourceSelection';
import {
  compressionLevels,
  compressedExportCopy,
  type CompressionLevel,
} from './exportCompression';
export function CompressionExport({
  project,
  onExport,
  onClose,
}: {
  project: Project;
  onExport: (p: Project) => void;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null),
    abort = useRef<AbortController | null>(null),
    matching = useRef<AbortController | null>(null);
  const [selected, setSelected] = useState<string[]>([]),
    [level, setLevel] = useState<CompressionLevel>('balanced'),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState(''),
    [result, setResult] = useState<Awaited<ReturnType<typeof compressedExportCopy>>>();
  const [pattern, setPattern] = useState(''),
    [matchingBusy, setMatchingBusy] = useState(false),
    [matches, setMatches] = useState<string[] | null>(null),
    [selectionError, setSelectionError] = useState('');
  const select = (sources: string[]) => {
    setSelected(sources);
    setResult(undefined);
    setMessage('');
  };
  const rows = resourceInventory(project).filter((r) =>
    ['image', 'audio', 'video'].includes(r.kind),
  );
  const size = (n: number) => (n / 1048576).toFixed(2) + ' MB';
  useEffect(() => {
    dialog.current?.showModal();
    return () => {
      abort.current?.abort();
      matching.current?.abort();
    };
  }, []);
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="选择性压缩导出"
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        if (busy) abort.current?.abort();
        else onClose();
      }}
      style={{ width: 900, maxWidth: '95vw', maxHeight: '90vh', overflow: 'hidden' }}
    >
      <header>
        <h2>压缩导出副本</h2>
        <button disabled={busy} onClick={onClose} aria-label="关闭" title="关闭">
          ×
        </button>
      </header>
      <div className="panel-scroll-body">
        <p>
          工程原素材保持不变。Electron 使用离线 FFmpeg
          后台压缩音视频并缓存结果；网页环境使用实时录制。预估为粗略参考，最终以实际结果为准。失败时原工程及已有导出文件不变。
        </p>
        <select
          disabled={busy}
          value={level}
          onChange={(e) => {
            setLevel(e.target.value as CompressionLevel);
            setResult(undefined);
          }}
        >
          <option value="light">轻度 · 优先清晰</option>
          <option value="balanced">均衡</option>
          <option value="small">高压缩 · 优先体积</option>
        </select>
        <fieldset disabled={busy || matchingBusy}>
          <legend>批量选择素材</legend>
          <div className="toolbar">
            <button onClick={() => select(rows.map((r) => r.src))}>全选</button>
            <button onClick={() => select([])}>全不选</button>
            <button
              onClick={() =>
                select(rows.filter((r) => !selected.includes(r.src)).map((r) => r.src))
              }
            >
              反选
            </button>
          </div>
          <label>
            文件名正则表达式
            <input
              value={pattern}
              placeholder="例如：\\.(mp4|webm)$"
              onChange={(e) => {
                setPattern(e.target.value);
                setMatches(null);
                setSelectionError('');
              }}
            />
          </label>
          <p>按显示文件名匹配，不区分大小写。先查看匹配数量，再应用以替换当前选择。</p>
          <button
            onClick={async () => {
              matching.current = new AbortController();
              setMatchingBusy(true);
              setSelectionError('');
              setMatches(null);
              try {
                const indices = await matchResourceNames(
                  rows.map((r) => r.name),
                  pattern,
                  matching.current.signal,
                );
                setMatches(indices.map((i) => rows[i].src));
              } catch (e) {
                setSelectionError(e instanceof Error ? e.message : String(e));
              } finally {
                setMatchingBusy(false);
              }
            }}
          >
            查看匹配
          </button>
          <button disabled={matches === null} onClick={() => select(matches!)}>
            应用匹配选择
          </button>
        </fieldset>
        <p aria-live="polite">
          已选择 {selected.length} / {rows.length} 项
          {matchingBusy ? ' · 正在匹配…' : matches !== null ? ` · 匹配 ${matches.length} 项` : ''}
        </p>
        {selectionError && <p role="alert">{selectionError}</p>}
        <table>
          <thead>
            <tr>
              <th>压缩</th>
              <th>素材</th>
              <th>原大小</th>
              <th>预估</th>
              <th>实际结果</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.src}>
                <td>
                  <input
                    type="checkbox"
                    aria-label={'压缩 ' + r.name}
                    disabled={busy || matchingBusy}
                    checked={selected.includes(r.src)}
                    onChange={(e) => {
                      setSelected(
                        e.target.checked
                          ? [...selected, r.src]
                          : selected.filter((s) => s !== r.src),
                      );
                      setResult(undefined);
                    }}
                  />
                </td>
                <td>{r.name}</td>
                <td>{size(r.bytes)}</td>
                <td>约 {size(r.bytes * compressionLevels[level].ratio)}</td>
                <td>
                  {result?.results.find((x) => x.name === r.name)
                    ? size(result.results.find((x) => x.name === r.name)!.after)
                    : '尚未处理'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p role="status">{message}</p>
      </div>
      <footer>
        <button
          disabled={busy || matchingBusy || !selected.length}
          onClick={async () => {
            setBusy(true);
            abort.current = new AbortController();
            try {
              const r = await compressedExportCopy(
                project,
                selected,
                level,
                abort.current.signal,
                (n, p) => setMessage(n + ' ' + Math.round(p * 100) + '%'),
              );
              setResult(r);
              setMessage(r.results.map((x) => x.name + '：' + x.status).join('；'));
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          开始压缩并查看实际大小
        </button>
        {busy && <button onClick={() => abort.current?.abort()}>取消压缩</button>}
        <button
          disabled={busy || matchingBusy || !result}
          onClick={() => {
            onExport(result!.project);
            onClose();
          }}
        >
          导出压缩副本 HTML
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
