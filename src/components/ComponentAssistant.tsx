import { CopyableMessage } from '../CopyableMessage';
import { resourceLabel } from '../displayNames.js';
import { dataURL, validateDataURL } from '../projectValidation';
import { ComponentModelSettings } from './ComponentModelSettings';
import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from '../model';
import {
  componentAssistantPrompt,
  verifiedComponentSource,
  decodeComponentJSON,
} from './componentAssistantProtocol';
import { writeLibrary } from './library';
import { instantiate } from './resolve';
import { exportHTML } from '../exporter';
import { MaterialList, parseMaterials, type MaterialNeed } from '../ai/MaterialList';
export function ComponentAssistant({
  project: sourceProject,
  onClose,
}: {
  project: Project;
  onClose: () => void;
}) {
  const [importedAssets, setImportedAssets] = useState<Record<string, string>>({});
  const [importedNames, setImportedNames] = useState<Record<string, string>>({});
  const project = {
    ...sourceProject,
    assets: { ...sourceProject.assets, ...importedAssets },
    assetNames: { ...sourceProject.assetNames, ...importedNames },
  };
  const [need, setNeed] = useState(''),
    [input, setInput] = useState(''),
    [prompt, setPrompt] = useState(''),
    [message, setMessage] = useState(''),
    [busy, setBusy] = useState(false),
    [waitMinutes, setWaitMinutes] = useState(10),
    [elapsed, setElapsed] = useState(0),
    [materials, setMaterials] = useState<MaterialNeed[]>([]),
    [verified, setVerified] = useState<Awaited<ReturnType<typeof verifiedComponentSource>>>();
  const ref = useRef<HTMLDialogElement>(null),
    alive = useRef(true);
  useEffect(() => {
    if (!busy) return;
    const started = Date.now();
    setElapsed(0);
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - started) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [busy]);
  useEffect(() => {
    alive.current = true;
    ref.current?.showModal();
    return () => {
      alive.current = false;
    };
  }, []);
  const [assetBindings, setAssetBindings] = useState<Record<string, string>>({});
  const [html, setHtml] = useState('');
  useEffect(() => {
    setVerified(undefined);
    setHtml('');
  }, [assetBindings]);
  const verify = async (text = input) => {
    setVerified(undefined);
    setHtml('');
    const obj = decodeComponentJSON(text);
    if (obj.notice) {
      setMaterials(parseMaterials(obj.materials));
      const missing = Array.isArray(obj.missingCapabilities)
        ? obj.missingCapabilities.filter((v: unknown) => typeof v === 'string').slice(0, 20)
        : [];
      setMessage(String(obj.notice) + (missing.length ? '\n缺少能力：' + missing.join('；') : ''));
      return;
    }
    const result = await verifiedComponentSource(text, project);
    if (!alive.current) return;
    const refs = new Set(Object.keys(result.entry.assets));
    for (const id of Object.keys(assetBindings))
      if (!refs.has(id)) throw Error('组件未使用绑定素材：' + resourceLabel(project, id));
    setVerified(result);
    const r = instantiate(project, result.entry.definition, {}, result.entry.assets);
    r.project.slides = [{ ...r.project.slides[0], elements: [r.element] }];
    setHtml(exportHTML(r.project));
    setMessage('结构、参数、资源及组件包往返校验通过。请在预览中点击测试，再安装。');
  };
  return createPortal(
    <dialog
      ref={ref}
      className="component-assistant-dialog"
      aria-label="组件制作助手"
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      style={{ width: 1100, maxWidth: '95vw', maxHeight: '92vh', overflow: 'auto' }}
    >
      <header>
        <h2>组件制作助手</h2>
        <button onClick={onClose} aria-label="关闭组件制作助手" title="关闭组件制作助手">
          ×
        </button>
      </header>
      <div className="panel-scroll-body">
        <p>
          连接已配置的模型或复制提示词到外部模型。生成的组件采用现有规范，可编辑部件布局并自动向AI暴露参数；不执行模型提供的安装脚本。
        </p>
        <ComponentModelSettings />
        <details>
          <summary>绑定素材（已选素材必须使用）</summary>
          <label>
            导入并绑定素材
            <input
              type="file"
              multiple
              accept="image/*,audio/*,video/*,text/html,.html,.woff,.woff2,.ttf,.otf"
              onChange={async (e) => {
                const files = Array.from(e.target.files ?? []);
                e.target.value = '';
                try {
                  const assets: Record<string, string> = {},
                    names: Record<string, string> = {},
                    bindings: Record<string, string> = {};
                  for (const f of files) {
                    if (f.size > 1024 * 1024 * 1024) throw Error('单文件超过1024MB');
                    const id = 'component-material-' + crypto.randomUUID(),
                      src = dataURL(
                        new Uint8Array(await f.arrayBuffer()),
                        f.type ||
                          (/\.html?$/i.test(f.name) ? 'text/html' : 'application/octet-stream'),
                      );
                    validateDataURL(src);
                    assets[id] = src;
                    names[id] = f.name;
                    bindings[id] = '用于组件';
                  }
                  setImportedAssets((old) => ({ ...old, ...assets }));
                  setImportedNames((old) => ({ ...old, ...names }));
                  setAssetBindings((old) => ({ ...old, ...bindings }));
                  setMessage('已导入并绑定；安装组件时随组件保存');
                } catch (error) {
                  setMessage(String(error));
                }
              }}
            />
          </label>
          {Object.keys(project.assets).map((id) => (
            <div key={id} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              <label>
                <input
                  type="checkbox"
                  checked={id in assetBindings}
                  onChange={(e) =>
                    setAssetBindings((old) => {
                      const n = { ...old };
                      if (e.target.checked) n[id] = '用于组件';
                      else delete n[id];
                      return n;
                    })
                  }
                />
                {resourceLabel(project, id)}
              </label>
              {id in assetBindings && (
                <input
                  aria-label={'素材用途 ' + resourceLabel(project, id)}
                  value={assetBindings[id]}
                  onChange={(e) => setAssetBindings({ ...assetBindings, [id]: e.target.value })}
                />
              )}
            </div>
          ))}
          {!Object.keys(project.assets).length && <p>可在此导入素材，或选择工程中已有的素材。</p>}
        </details>
        <label>
          组件需求
          <textarea aria-label="组件需求" value={need} onChange={(e) => setNeed(e.target.value)} />
        </label>
        <button
          onClick={() => {
            setPrompt(componentAssistantPrompt(need, project, assetBindings));
            setMessage('提示词已生成，可复制到外部模型。');
          }}
        >
          生成组件提示词
        </button>
        <label>
          生成等待时限
          <select aria-label="生成等待时限" disabled={busy} value={waitMinutes} onChange={e=>setWaitMinutes(Number(e.target.value))}>
            {[2,5,10,20,30].map(minutes=><option key={minutes} value={minutes}>{minutes} 分钟</option>)}
          </select>
        </label>
        {busy && <p role="status">正在等待模型生成完整组件，已等待 {elapsed} 秒（最多 {waitMinutes} 分钟）。这不代表模型的实际生成进度。</p>}
        <button
          disabled={busy || !need.trim()}
          onClick={async () => {
            setBusy(true);
            setMessage('');
            try {
              const r = await window.openclass?.ai?.('component', {
                prompt: componentAssistantPrompt(need, project, assetBindings),
                timeoutSeconds: waitMinutes * 60,
              });
              if (!alive.current) return;
              if (!r?.ok)
                throw Error(r?.error?.message ?? '请在模型连接设置中配置桌面模型，或使用复制粘贴方式');
              const source = JSON.stringify(r.data.bundle, null, 2);
              setInput(source);
              await verify(source);
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          连接模型制作组件
        </button>
        {prompt && (
          <>
            <textarea aria-label="组件完整提示词" readOnly value={prompt} rows={8} />
            <button onClick={() => navigator.clipboard.writeText(prompt)}>复制组件提示词</button>
          </>
        )}
        <label>
          粘贴组件JSON或文件代码
          <textarea
            aria-label="组件源码输入"
            rows={12}
            value={input}
            onChange={(e) => {
              setInput(e.target.value);
              setVerified(undefined);
              setHtml('');
            }}
          />
        </label>
        <CopyableMessage message={message}/>
        <MaterialList items={materials} />
        {html && (
          <iframe
            title="生成组件交互预览"
            sandbox="allow-scripts"
            srcDoc={html}
            style={{ width: '100%', height: 450, border: '1px solid #999' }}
          />
        )}
      </div>
      <footer className="panel-actions">
        <button
          disabled={busy || !input.trim()}
          onClick={async () => {
            setBusy(true);
            try {
              await verify();
            } catch (e) {
              setMessage(String(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          校验并预览组件
        </button>
        <button
          disabled={!verified || busy}
          onClick={async () => {
            try {
              if (!verified) return;
              await writeLibrary(crypto.randomUUID(), verified.entry);
              setMessage('已安装到组件库 → 外部导入组件。插入后可编辑参数及外观。');
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          安装到组件库
        </button>
        <button
          disabled={!verified}
          onClick={async () => {
            if (!verified) return;
            try {
              if (window.openclass?.exportComponent) {
                const r = await window.openclass.exportComponent(verified.entry);
                setMessage(
                  r.status === 'ok'
                    ? '组件包已导出'
                    : r.status === 'error'
                      ? r.message
                      : '已取消导出',
                );
              } else {
                const url = URL.createObjectURL(
                  new Blob([new Uint8Array(verified.bytes)], { type: 'application/zip' }),
                );
                const a = document.createElement('a');
                a.href = url;
                a.download = verified.entry.definition.name + '.occomp';
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          导出可导入组件包
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
