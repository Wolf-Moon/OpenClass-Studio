import {FontSelect} from '../LocalFonts';
import {PopupFields} from '../PopupFields';
import {parseSubtitleFile} from './subtitleImport';
import {ColorInput} from '../ColorInput';
import { ChatStylePreview } from '../network/ChatStylePreview';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from '../model';
import type { ComponentDefinition } from './model';
import {
  editorFields,
  editorAssetIds,
  editorNewItem,
  editorValueErrors,
  type EditorField,
} from './editorSchema';
import { resourceLabel } from '../displayNames';
import './declarativeEditor.css';
export function DeclarativeEditor({
  definition,
  values,
  project,
  instanceId,
  disabled,
  onSave,
}: {
  definition: ComponentDefinition;
  values: Record<string, unknown>;
  project: Project;
  instanceId?:string;
  disabled?: boolean;
  onSave: (
    values: Record<string, unknown>,
    resources?: { assets: Record<string, string>; assetNames: Record<string, string> },
  ) => string | undefined;
}) {
  const [open, setOpen] = useState(false);
  if (!definition.editor) return null;
  return (
    <>
      <button disabled={disabled} onClick={() => setOpen(true)}>
        {definition.editor.title}
      </button>
      {open && (
        <EditorDialog
          definition={definition}
          values={values}
          project={project}
          instanceId={instanceId}
          onSave={onSave}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}
function EditorDialog({
  definition,
  values,
  project,
  instanceId,
  onSave,
  onClose,
}: {
  definition: ComponentDefinition;
  values: Record<string, unknown>;
  project: Project;
  instanceId?:string;
  onSave: (
    values: Record<string, unknown>,
    resources?: { assets: Record<string, string>; assetNames: Record<string, string> },
  ) => string | undefined;
  onClose: () => void;
}) {
  const schema = definition.editor!;
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState(() => structuredClone(values)),
    [tab, setTab] = useState(schema.tabs[0].id),
    [errors, setErrors] = useState<string[]>([]);
  const [pendingAssets, setPendingAssets] = useState<Record<string, string>>({}),
    [pendingNames, setPendingNames] = useState<Record<string, string>>({});
  const availableProject = {
    ...project,
    assets: { ...project.assets, ...pendingAssets },
    assetNames: { ...project.assetNames, ...pendingNames },
  };
  const original = useRef(JSON.stringify(values)),
    dialog = useRef<HTMLDialogElement>(null),
    drag = useRef<{ path: string; index: number } | null>(null);
  const close = () => {
    if (JSON.stringify(draft) !== original.current && !confirm('放弃尚未保存的修改？')) return;
    onClose();
  };
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => previous?.focus();
  }, []);
  const renderFields = (
    fields: EditorField[],
    data: Record<string, any>,
    change: (v: Record<string, any>) => void,
    path: string,
  ): React.ReactNode =>
    fields.map((f) => {
      if (f.autoId || (f.when && data[f.when.key] !== f.when.equals)) return null;
      const value = data[f.key],
        update = (v: unknown) => change({ ...data, [f.key]: v }),
        key = path + '/' + f.key;
      if(f.kind==='popup')return <fieldset key={f.key}><legend>{f.label}</legend><PopupFields value={value??undefined} mediaVolumeEnabled onChange={v=>update(v??null)}/></fieldset>;
      if (f.kind === 'object')
        return (
          <fieldset key={f.key}>
            <legend>{f.label}</legend>
            {renderFields(f.fields!, value ?? {}, update, key)}
          </fieldset>
        );
      if (f.kind === 'list') {
        const list = Array.isArray(value) ? value : [];
        const move = (from: number, to: number) => {
          if (to < 0 || to >= list.length) return;
          const next = [...list];
          next.splice(to, 0, next.splice(from, 1)[0]);
          update(next);
        };
        const duplicate = (item: any) => {
          const copy = structuredClone(item);
          const reset = (fs: EditorField[], v: any) => {
            for (const child of fs) {
              if (child.autoId) v[child.key] = 'item-' + crypto.randomUUID();
              if (child.kind === 'object' && v[child.key]) reset(child.fields!, v[child.key]);
              if (child.kind === 'list' && Array.isArray(v[child.key]))
                v[child.key].forEach((x: any) => reset(child.fields!, x));
            }
          };
          reset(f.fields!, copy);
          return copy;
        };
        return (
          <fieldset key={f.key} data-editor-list={key}>
            <legend>
              {f.label}（{list.length}）
            </legend>
            {f.help && <p className="ce-help">{f.help}</p>}
            {f.key==='cues' && (definition.requiredCapabilities?.includes('subtitles.v1')||definition.componentId==='user.captioned-video') && <label>导入字幕文件（替换当前列表，保存后生效）<input type="file" accept=".srt,.vtt,text/vtt" onChange={async e=>{const file=e.target.files?.[0];e.target.value='';if(!file)return;try{if(file.size>2*1024*1024)throw Error('字幕文件不能超过2 MiB');const cues=parseSubtitleFile(await file.text());update(cues);setErrors([]);}catch(error){setErrors([String(error)]);}}}/></label>}
            {f.bulkImport &&
              ['多选文件', '选择文件夹'].map((caption, mode) => (
                <label key={caption}>
                  {caption}
                  <input
                    type="file"
                    multiple
                    {...(mode ? { webkitdirectory: '' } : {})}
                    accept={
                      f.bulkImport!.accept === 'media'
                        ? 'image/*,audio/*,video/*'
                        : f.bulkImport!.accept + '/*'
                    }
                    aria-label={f.label + caption}
                    onChange={async (event) => {
                      const files = Array.from(event.target.files ?? []);
                      event.target.value = '';
                      if (!files.length || importing) return;
                      setImporting(true);
                      try {
                        const accepted = files.filter((file) =>
                          f.bulkImport!.accept === 'media'
                            ? /^(image|audio|video)\//.test(file.type)
                            : f.bulkImport!.accept === 'image'
                              ? /^image\/(png|jpeg|webp|gif)$/.test(file.type)
                              : file.type.startsWith(f.bulkImport!.accept + '/'),
                        );
                        if (!accepted.length) throw Error('没有支持的素材文件');
                        if (list.length + accepted.length > (f.maxItems ?? 100))
                          throw Error('导入数量超过列表上限');
                        if (accepted.reduce((n, f) => n + f.size, 0) > 128 * 1024 * 1024)
                          throw Error('单次导入上限128MiB，请分批导入');
                        const assets: Record<string, string> = {},
                          names: Record<string, string> = {},
                          items = [];
                        for (const file of accepted) {
                          const src = await new Promise<string>((res, rej) => {
                            const r = new FileReader();
                            r.onload = () => res(String(r.result));
                            r.onerror = () => rej(Error('读取失败：' + file.name));
                            r.readAsDataURL(file);
                          });
                          const id =
                            Object.entries({ ...availableProject.assets, ...assets }).find(
                              ([, value]) => value === src,
                            )?.[0] ?? 'asset-' + crypto.randomUUID();
                          assets[id] = src;
                          names[id] = file.name;
                          items.push({
                            ...editorNewItem(f.fields!),
                            [f.bulkImport!.assetKey]: id,
                            [f.bulkImport!.nameKey]: file.name,
                          });
                        }
                        setPendingAssets((v) => ({ ...v, ...assets }));
                        setPendingNames((v) => ({ ...v, ...names }));
                        update([...list, ...items]);
                        setErrors([]);
                      } catch (e) {
                        setErrors([(e as Error).message]);
                      } finally {
                        setImporting(false);
                      }
                    }}
                  />
                </label>
              ))}

            {list.map((item, index) => (
              <section
                className="ce-item"
                key={
                  f.fields?.find((x) => x.autoId)
                    ? item[f.fields.find((x) => x.autoId)!.key]
                    : index
                }
                onDragOver={(e) => {
                  if (drag.current?.path === key) e.preventDefault();
                }}
                onDrop={(e) => {
                  if (drag.current?.path !== key) return;
                  e.preventDefault();
                  e.stopPropagation();
                  move(drag.current.index, index);
                  drag.current = null;
                }}
              >
                <header>
                  <strong>
                    {index + 1}. {String(item[f.itemLabel ?? 'label'] || f.label)}
                  </strong>
                  <div className="ce-item-actions">
                    <button
                      type="button"
                      draggable
                      onDragStart={(e) => {
                        e.stopPropagation();
                        drag.current = { path: key, index };
                        e.dataTransfer.setData('text/plain', String(index));
                      }}
                      onDragEnd={() => (drag.current = null)}
                      aria-label={`拖动${f.label}第${index + 1}项`}
                    >
                      ⠿
                    </button>
                    <button
                      type="button"
                      disabled={!index}
                      onClick={() => move(index, index - 1)}
                      aria-label={`上移${f.label}第${index + 1}项`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      disabled={index === list.length - 1}
                      onClick={() => move(index, index + 1)}
                      aria-label={`下移${f.label}第${index + 1}项`}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      disabled={list.length >= (f.maxItems ?? 100)}
                      onClick={() => {
                        const next = [...list];
                        next.splice(index + 1, 0, duplicate(item));
                        update(next);
                      }}
                    >
                      复制
                    </button>
                    <button
                      type="button"
                      disabled={list.length <= (f.minItems ?? 0)}
                      onClick={() => update(list.filter((_, i) => i !== index))}
                    >
                      删除
                    </button>
                  </div>
                </header>
                {renderFields(
                  f.fields!,
                  item,
                  (next) => update(list.map((x, i) => (i === index ? next : x))),
                  key + '/' + index,
                )}
              </section>
            ))}
            <button
              type="button"
              disabled={list.length >= (f.maxItems ?? 100)}
              onClick={() => update([...list, editorNewItem(f.fields!)])}
            >
              添加{f.label}
            </button>
          </fieldset>
        );
      }
      const common = { id: 'ce-' + key, 'aria-label': f.label };
      let control: React.ReactNode;
      if (f.kind === 'boolean')
        control = (
          <input
            {...common}
            type="checkbox"
            checked={!!value}
            onChange={(e) => update(e.target.checked)}
          />
        );
      else if(f.key==='fontFamily'&&(definition.requiredCapabilities?.includes('subtitles.v1')||definition.componentId==='user.captioned-video')) control=<FontSelect label={f.label} value={value??'Microsoft YaHei'} extra={project.fonts?.map(f=>f.family)} onChange={update}/>;
      else if (f.kind === 'textarea')
        control = (
          <textarea
            {...common}
            value={value ?? ''}
            maxLength={f.maxLength}
            onChange={(e) => update(e.target.value)}
          />
        );
      else if (['select', 'asset', 'slide','videoObject'].includes(f.kind)) {
        const rootParameter = !path.includes('/', path.indexOf('/') + 1)
          ? definition.parameters.find((p) => p.key === f.key)
          : undefined;
        const mediaPattern =
          rootParameter?.type === 'scratchProject'
            ? /^data:application\/x\.scratch\.sb[23];/
            : rootParameter?.type === 'image'
              ? /^data:image\//
              : String(rootParameter?.type) === 'media'
                ? /^data:(image|video)\//
                : /^data:(image|audio|video)\//;
        const options =
          f.kind === 'select'
            ? f.options!
            : f.kind==='videoObject'
              ? (project.slides.find(s=>s.elements.some(e=>e.id===instanceId))?.elements??[]).filter(e=>e.type==='video').map(e=>({value:e.id,label:e.name||project.assetNames?.[e.props.assetId??'']||'视频'}))
              : f.kind === 'slide'
              ? project.slides.map((s, i) => ({ value: s.id, label: `${i + 1}. ${s.name}` }))
              : Object.keys(availableProject.assets)
                  .filter((id) => mediaPattern.test(availableProject.assets[id]))
                  .map((id) => ({ value: id, label: resourceLabel(availableProject, id) }));
        control = (
          <select {...common} value={value ?? ''} onChange={(e) => update(e.target.value)}>
            {f.kind !== 'select' && <option value="">{f.kind==='videoObject'?'自动使用本页第一个视频':'请选择'}</option>}
            {options.map((o) => (
              <option key={o.value} value={o.value}>
                {o.label}
              </option>
            ))}
          </select>
        );
        if (f.kind === 'asset' && rootParameter?.type === 'scratchProject')
          control = (
            <>
              {control}
              <input
                type="file"
                aria-label={f.label + '文件'}
                accept=".sb3,.sb2"
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (!file) return;
                  try {
                    if (!/\.sb[23]$/i.test(file.name) || file.size > 64 * 1024 * 1024)
                      throw Error('请选择64MB以内sb2/sb3文件');
                    const src = await new Promise<string>((resolve, reject) => {
                      const r = new FileReader();
                      r.onload = () => resolve(String(r.result));
                      r.onerror = () => reject(Error('文件读取失败'));
                      r.readAsDataURL(
                        new Blob([file], {
                          type: /\.sb2$/i.test(file.name)
                            ? 'application/x.scratch.sb2'
                            : 'application/x.scratch.sb3',
                        }),
                      );
                    });
                    const id =
                      Object.keys(availableProject.assets).find(
                        (id) => availableProject.assets[id] === src,
                      ) || 'scratch-' + crypto.randomUUID();
                    setPendingAssets((v) => ({ ...v, [id]: src }));
                    setPendingNames((v) => ({
                      ...v,
                      [id]: project.assetNames?.[id] || file.name.slice(0, 100),
                    }));
                    update(id);
                    setErrors([]);
                  } catch (error) {
                    setErrors([String(error)]);
                  }
                }}
              />
            </>
          );
      } else
        control = (
          <ColorInput
            {...common}
            type={f.kind === 'number' ? 'number' : f.kind === 'color' ? 'color' : 'text'}
            value={value ?? ''}
            min={f.min}
            max={f.max}
            step={f.kind === 'number' ? 'any' : undefined}
            maxLength={f.maxLength}
            onChange={(e) =>
              update(
                f.kind === 'number'
                  ? e.target.value === ''
                    ? ''
                    : Number(e.target.value)
                  : e.target.value,
              )
            }
          />
        );
      return (
        <div className={'ce-field ' + (f.kind === 'boolean' ? 'ce-check' : '')} key={f.key}>
          <label htmlFor={common.id}>
            {f.label}
            {f.required ? ' *' : ''}
          </label>
          {control}
          {f.help && <small className="ce-help">{f.help}</small>}
        </div>
      );
    });
  return createPortal(
    <dialog
      className="component-declarative-editor"
      ref={dialog}
      aria-label={schema.title}
      onCancel={(e) => {
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{schema.title}</h2>
        <button type="button" aria-label="关闭组件配置面板" onClick={close}>
          ×
        </button>
      </header>
      <nav role="tablist">
        {schema.tabs.map((t) => (
          <button role="tab" key={t.id} aria-selected={tab === t.id} onClick={() => setTab(t.id)}>
            {t.label}
          </button>
        ))}
      </nav>
      <div
        className={
          tab === 'message-style' && definition.requiredCapabilities?.includes('network.aiChat.v1')
            ? 'ce-content chat-message-style'
            : 'ce-content'
        }
        role="tabpanel"
      >
        {tab === 'message-style' &&
          definition.requiredCapabilities?.includes('network.aiChat.v1') && (
            <ChatStylePreview values={draft} onChange={setDraft} />
          )}
        <fieldset disabled={importing} style={{ border: 0, padding: 0, margin: 0 }}>
          {schema.tabs
            .find((t) => t.id === tab)!
            .groups.map((g, i) => (
              <details key={tab + '/' + i} open={!g.collapsed}>
                <summary>{g.label}</summary>
                {renderFields(g.fields, draft, setDraft, tab + '/' + i)}
              </details>
            ))}
        </fieldset>
      </div>
      <footer>
        {importing && <p role="status">正在导入素材，请稍候…</p>}
        {errors.length > 0 && (
          <div role="alert">
            {errors.slice(0, 5).map((e, i) => (
              <p key={i}>{e}</p>
            ))}
          </div>
        )}
        <div>
          <button onClick={close}>取消</button>
          <button
            disabled={importing}
            onClick={() => {
              const issues = editorValueErrors(schema, draft);
              if(definition.requiredCapabilities?.includes('subtitles.v1') && Array.isArray(draft.cues)){
                draft.cues.forEach((cue,i)=>{if(cue.end<=cue.start)issues.push('第 '+(i+1)+' 条字幕的结束时间须晚于开始时间');});
              }
              if (issues.length) {
                setErrors(issues);
                return;
              }
              try {
                const result = onSave(
                  Object.fromEntries(editorFields(schema).map((f) => [f.key, draft[f.key]])),
                  {
                    assets: Object.fromEntries(
                      Object.entries(pendingAssets).filter(([id]) =>
                        editorAssetIds(schema, draft).has(id),
                      ),
                    ),
                    assetNames: Object.fromEntries(
                      Object.entries(pendingNames).filter(([id]) =>
                        editorAssetIds(schema, draft).has(id),
                      ),
                    ),
                  },
                );
                if (result) setErrors([result]);
                else onClose();
              } catch (e) {
                setErrors([String(e)]);
              }
            }}
          >
            保存配置
          </button>
        </div>
      </footer>
    </dialog>,
    document.body,
  );
}

