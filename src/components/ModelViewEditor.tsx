import { useEffect, useRef, useState } from 'react';
import { withPlaybackCommands, type ModelViewLabel } from './modelViews';
import folderImport from './modelFolderImport.js?raw';
import { modelViewerBuiltin } from './modelViewerBuiltin.generated';
const sceneTag = /(<script id="model3d-scene" type="application\/json">)[\s\S]*?(<\/script>)/;

async function upgradeStockPlayer(html: string) {
  const scene = sceneTag.exec(html);
  if (!scene) throw Error('模型文件缺少观察点数据。');
  const end = scene.index + scene[0].length;
  const runtime = html.slice(end);
  if (!crypto.subtle) return html;
  const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(runtime)));
  const hash = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  // Upgrade only a known runtime. Custom styles, markup and authored scenes belong to the course.
  if (!['388178d265bdc7435383f5a2949f5bc717b47460a498bd5c2928c376dc1feed1','34aaf718986f916cebf2b5384cc652fcf68ab0ecb7d04ecb1ab53f6143875a77','a4de6ad70a9bf0625c50d1663576cec237ae00302344e8542332956727068ec0','9f22a742b67ee2b28cf8a17b441994a3ec24238a16216fc9fc8393cc5c33972b','8f0367339e50165d45216f6e470d8e4223b4e8d15b821ec4edcf7932a13894ae','5a4487c899058852ab147c68f9371df15e6fc71bf40fb3b35f571fc22eaf3453'].includes(hash)) return html;
  const current = await (await fetch(Object.values(modelViewerBuiltin().assets!)[0])).text();
  const next = sceneTag.exec(current)!;
  const parser = new DOMParser();
  // Parse only the small shell. Embedded models and textures can be hundreds of MB.
  const shell = parser.parseFromString(html.slice(0, scene.index), 'text/html');
  const stock = parser.parseFromString(current.slice(0, next.index), 'text/html');
  for (const [id, tag, anchor] of [
    ['appendModel', 'label', '#file'],
    ['viewParent', 'details', '#pickable'],
    ['viewTrail', 'nav', '#views'],
  ]) {
    if (shell.getElementById(id)) continue;
    const control = stock.getElementById(id)?.closest(tag);
    const target = shell.querySelector(anchor);
    if (control && target) (target.closest('label') ?? target).before(control);
  }
  const prefix = '<!doctype html>' + shell.documentElement.outerHTML.replace(/<\/body>\s*<\/html>\s*$/i, '');
  return prefix + scene[0] + current.slice(next.index + next[0].length);
}

interface Props {
  source: string;
  disabled: boolean;
  onApply: (asset: string, views: ModelViewLabel[]) => string | undefined;
}
export function ModelViewEditor({ source, disabled, onApply }: Props) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button disabled={disabled} onClick={() => setOpen(true)}>
        编辑 3D 模型与观察点
      </button>
      {open && <ModelDialog source={source} onApply={onApply} close={() => setOpen(false)} />}
    </>
  );
}
function ModelDialog({ source, onApply, close }: Omit<Props, 'disabled'> & { close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null),
    frame = useRef<HTMLIFrameElement>(null);
  const [html, setHtml] = useState(''),
    [message, setMessage] = useState(''),
    [saving, setSaving] = useState(false);
  const request = useRef(false);
  useEffect(() => {
    dialog.current?.showModal();
    let active = true;
    if (!/^data:text\/html[;,]/i.test(source)) {
      setMessage('找不到组件中的模型文件。');
      return;
    }
    void fetch(source)
      .then((r) => r.text())
      .then(upgradeStockPlayer)
      .then((text) => {
        if (active) setHtml(text);
      })
      .catch((e) => {
        if (active) setMessage(String(e));
      });
    return () => {
      active = false;
    };
  }, [source]);
  useEffect(() => {
    const receive = async (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !request.current) return;
      if (e.data?.channel === 'openclass.model3d.busy') {
        request.current = false;
        setSaving(false);
        setMessage('请等待模型载入后重试。');
        return;
      }
      if (e.data?.channel !== 'openclass.model3d.saved') return;
      request.current = false;
      try {
        const scene = e.data.scene;
        if (!Array.isArray(scene?.views) || !scene.views.length || scene.views[0].id !== 'home')
          throw Error('缺少初始观察点。');
        const ids = new Set<string>();
        const views = scene.views.map((v: any) => {
          if (
            !v ||
            typeof v.id !== 'string' ||
            !v.id ||
            v.id.length > 128 ||
            ids.has(v.id) ||
            typeof v.name !== 'string' ||
            !v.name.trim() ||
            v.name.length > 60 ||
            ![v.pos, v.target].every(
              (a) => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite),
            )
          )
            throw Error('观察点数据无效。');
          ids.add(v.id);
          return { id: v.id, name: v.name };
        });
        for (const command of e.data.commands ?? []) {
          if (typeof command?.id !== 'string' || !command.id.startsWith('scene:') || command.id.length > 128 || ids.has(command.id) || typeof command.name !== 'string' || !command.name.trim() || command.name.length > 60) throw Error('场景动作名称或标识无效。');
          ids.add(command.id);
          views.push({ id: command.id, name: command.name });
        }
        const updated = html.replace(
          sceneTag,
          (_all, start, end) => start + JSON.stringify(scene).replace(/</g, '\\u003c') + end,
        );
        const asset = await new Promise<string>((resolve, reject) => {
          const r = new FileReader();
          r.onload = () => resolve(String(r.result));
          r.onerror = () => reject(r.error);
          r.readAsDataURL(new Blob([updated], { type: 'text/html' }));
        });
        const problem = onApply(asset, Array.isArray(e.data.commands) ? withPlaybackCommands(views) : views);
        if (problem) throw Error(problem);
        close();
      } catch (err) {
        setMessage(String(err));
        setSaving(false);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [html, onApply, close]);
  return (
    <dialog
      ref={dialog}
      aria-label="编辑 3D 模型与观察点"
      onCancel={close}
      style={{ width: 'min(1100px,94vw)', maxWidth: '96vw', padding: 12 }}
    >
      <header>
        <strong>3D 模型与观察点</strong>
      </header>
      {html && (
        <iframe
          ref={frame}
          title="3D 模型制作"
          sandbox="allow-scripts"
          style={{ width: '100%', height: 'min(68vh,720px)', border: 0 }}
          srcDoc={html
            .replace('<html lang="zh-CN">', '<html lang="zh-CN" data-model-author>')
            .replace(/<\/body>\s*<\/html>\s*$/i, () => `<script>${folderImport}</script></body></html>`)}
        />
      )}
      <footer>
        {message && <span role="status">{message}</span>} <button onClick={close}>取消</button>{' '}
        <button
          disabled={!html || saving}
          onClick={() => {
            request.current = true;
            setSaving(true);
            frame.current?.contentWindow?.postMessage({ channel: 'openclass.model3d.save' }, '*');
          }}
        >
          应用到课件
        </button>
      </footer>
    </dialog>
  );
}
