import { EffectControls } from '../transitions/EffectControls';
import { ShapeThumbnail } from './ShapeThumbnail';
import { VREffectFields } from '../panorama/AdvancedFields';
import { defaultTour, panoramaDefinition, editTour, type Tour } from '../panorama/model';
import { instantiate, definitionFor } from '../components/resolve';
import { instanceData, parameters } from '../components/validation';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { createPortal } from 'react-dom';
import { builtInShapes, selectedShape, validateShapePackage, type ShapePackage } from './shapes';
import {
  builtInAnimations,
  validateAnimationPackage,
  customTransition,
  type AnimationPackage,
} from './animations';
import { libraryRead, libraryWrite, downloadJSON, type LibraryEntry } from './storage';
import { createProject, createElement, type Project } from '../model';
import { currentSlide, type Action, type EditorState } from '../store';
import { makeAnimation } from '../animationPresets';
import { loadAnimationPresets } from '../animationLibrary';
import { AnimationEditor } from '../AnimationEditor';
import { AnimationPreview } from '../AnimationPreview';
import { exportHTML } from '../exporter';
import { ComponentModelSettings } from '../components/ComponentModelSettings';
import { resourceLabel } from '../displayNames';
import { libraryPrompt, parseLibraryJSON } from './assistant';
import { declaredAssetIds } from '../components/resourceReferences';
type Item = ShapePackage | AnimationPackage;
export function LibraryDialog({
  kind,
  state,
  dispatch,
  onClose,
  assistant = false,
}: {
  kind: 'shapes' | 'animations';
  state: EditorState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
  assistant?: boolean;
}) {
  const title = kind === 'shapes' ? '图形库' : '动画库',
    ref = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState<'built-in' | 'imported' | 'mine'>('built-in'),
    [rows, setRows] = useState<LibraryEntry<Item>[]>([]),
    [draft, setDraft] = useState<Item>(),
    [selected, setSelected] = useState(''),
    [message, setMessage] = useState(''),
    [need, setNeed] = useState(''),
    [input, setInput] = useState(''),
    [prompt, setPrompt] = useState(''),
    [busy, setBusy] = useState(false),
    [html, setHTML] = useState(''),
    [previewKey, setPreviewKey] = useState(0),
    [editing, setEditing] = useState<number | 'incoming' | 'outgoing'>(),
    [bindings, setBindings] = useState<string[]>([]);
  const [purpose, setPurpose] = useState('all');
  const [query, setQuery] = useState('');
  const slide = currentSlide(state),
    items = slide.elements.filter((e) => state.selection.includes(e.id));
  const builtins = kind === 'shapes' ? builtInShapes() : builtInAnimations();
  const validate = (item: unknown) =>
    kind === 'shapes' ? validateShapePackage(item) : validateAnimationPackage(item);
  const reload = async () => setRows(await libraryRead<Item>(kind));
  useEffect(() => {
    ref.current?.showModal();
    void (async () => {
      if (
        kind === 'animations' &&
        !localStorage.getItem('openclass.animation-library-migrated.v1')
      ) {
        for (const p of loadAnimationPresets()) {
          const item: AnimationPackage = {
            format: 'openclass.animation',
            version: 1,
            id: p.id,
            name: p.name,
            kind: 'object',
            animations: [p.animation],
          };
          await libraryWrite(kind, { id: p.id, source: 'mine', item });
        }
        localStorage.setItem('openclass.animation-library-migrated.v1', 'true');
      }
      await reload();
    })().catch((e) => setMessage(String(e)));
  }, []);
  const choices: Item[] = (
    tab === 'built-in' ? builtins : rows.filter((r) => r.source === tab).map((r) => r.item)
  ).filter((i) => purpose === 'all' || i.format === 'openclass.shape' || i.kind === purpose);
  const choose = (item: Item) => {
    setSelected(item.id);
    setDraft(structuredClone(item));
    setHTML(kind === 'shapes' ? exportHTML(previewProject(item)) : '');
    setMessage('');
  };
  function previewProject(item: Item): Project {
    validate(item);
    const p = createProject();
    p.schemaVersion = 16;
    const s = p.slides[0];
    if (item.format === 'openclass.shape') {
      p.assets = item.assets;
      s.elements = structuredClone(item.elements);
      const w = Math.max(...s.elements.map((e) => e.x + e.width)) + 80,
        h = Math.max(...s.elements.map((e) => e.y + e.height)) + 80;
      p.canvas = { width: Math.max(320, w), height: Math.max(180, h) };
    } else if (item.kind === 'panorama') {
      const image =
        'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
      let tour = defaultTour();
      tour.scenes[0].assetId = 'preview';
      tour = editTour(tour, {
        action: 'scene.add',
        sceneId: 'next',
        patch: { name: '目标场景', assetId: 'preview' },
      });
      tour = editTour(tour, {
        action: 'hotspot.add',
        sceneId: tour.initialSceneId,
        patch: { name: '点击预览切换', action: 'scene', targetId: 'next', size: 70 },
      });
      tour = editTour(tour, {
        action: 'settings',
        patch: {
          advanced: { effect: item.panorama },
          guide: {
            navigation: true,
            progress: false,
            autoRotate: 0,
            tasks: '',
            panelWidth: 200,
            fontSize: 16,
          },
        },
      });
      const r = instantiate(p, panoramaDefinition(), { tour }, { preview: image });
      r.project.slides[0].elements = [r.element];
      return r.project;
    } else {
      const media = item.animations?.some((a) => a.mediaAction);
      const source = items.find((e) => ['audio', 'video'].includes(e.type) || (e.type==='image' && item.animations?.every(a=>!a.mediaAction||a.mediaAction==='popup')));
      if (media && !source) throw Error('请先选择音视频对象来预览媒体动画');
      const e = media ? structuredClone(source!) : createElement('rectangle', 0);
      Object.assign(e, { x: 650, y: 320, width: 400, height: 300 });
      delete e.eventBindings;
      delete e.mediaEnd;
      delete e.playbackDrag;
      p.assets = state.project.assets;
      s.elements = [e];
      if (item.kind === 'transition') s.transition = item.transition;
      else
        e.animations = item.animations!.map((a, i) => ({
          ...a,
          id: crypto.randomUUID(),
          targetId: e.id,
          order: i,
        }));
    }
    return p;
  }
  useEffect(() => {
    if (kind === 'shapes' && !draft) choose(builtInShapes()[0]);
  }, [kind]);
  useEffect(() => {
    if (kind !== 'shapes' || !draft) return;
    try {
      setHTML(exportHTML(previewProject(draft)));
    } catch (error) {
      setHTML('');
      setMessage(String(error));
    }
  }, [draft, kind]);
  const inspect = (item: Item) => {
    validate(item);
    setDraft(structuredClone(item));
    setSelected('');
    setMessage('格式校验通过。请预览后应用或保存到我的库。');
    setHTML(kind === 'shapes' ? exportHTML(previewProject(item)) : '');
    setPreviewKey((k) => k + 1);
  };
  const install = async (source: 'imported' | 'mine', item: Item) => {
    validate(item);
    const id =
      source === 'mine' && rows.some((r) => r.id === selected && r.source === 'mine')
        ? selected
        : crypto.randomUUID();
    const next = { ...item, id };
    await libraryWrite(kind, { id, source, item: next });
    await reload();
    setTab(source);
    setSelected(id);
    setDraft(next);
    setMessage('已保存到' + (source === 'mine' ? '我的库' : '导入库'));
  };
  const apply = () => {
    if (!draft) return;
    validate(draft);
    if (draft.format === 'openclass.shape') dispatch({ type: 'shape.insert', item: draft });
    else if (draft.kind === 'panorama') {
      if (items.length !== 1 || items[0].locked) throw Error('请选择一个未锁定的全景组件');
      const e = items[0],
        d = definitionFor(state.project, e);
      if (!d.requiredCapabilities?.includes('panorama.v1')) throw Error('此效果只适用于全景组件');
      const values = parameters(d, instanceData(e).overrides, state.project),
        tour = values.tour as Tour;
      dispatch({
        type: 'component.command',
        command: {
          id: 'component.updateParameters',
          slideId: slide.id,
          instanceId: e.id,
          overrides: {
            tour: editTour(
              tour,
              {
                action: 'settings',
                patch: { advanced: { ...tour.advanced, effect: draft.panorama } },
              },
              state.project,
            ),
          },
        },
      });
    } else if (draft.kind === 'transition')
      dispatch({ type: 'slide.patch', patch: { transition: structuredClone(draft.transition) } });
    else {
      if (!items.length || items.some((e) => e.locked)) throw Error('先选择未锁定的对象');
      let order =
        Math.max(-1, ...slide.elements.flatMap((e) => e.animations ?? []).map((a) => a.order)) + 1;
      const patches = items.map((e) => {
        if (draft.animations!.some((a) => a.mediaAction && !(a.mediaAction==='popup' && e.type==='image')) && !['audio', 'video'].includes(e.type))
          throw Error('媒体动画只能应用于音视频');
        if ((e.animations?.length ?? 0) + draft.animations!.length > 100)
          throw Error('每个对象最多100段动画');
        return {
          id: e.id,
          animations: [
            ...(e.animations ?? []),
            ...draft.animations!.map((a) => ({
              ...structuredClone(a),
              id: crypto.randomUUID(),
              targetId: e.id,
              order: order++,
            })),
          ],
        };
      });
      dispatch({ type: 'elements.patch', patches });
    }
    onClose();
  };
  const verifyText = () => {
    const item = parseLibraryJSON(input);
    if (item.notice) throw Error(String(item.notice));
    if (kind === 'shapes') {
      const used = declaredAssetIds(item.elements);
      item.assets = {
        ...item.assets,
        ...Object.fromEntries(
          bindings.filter((id) => used.has(id)).map((id) => [id, state.project.assets[id]]),
        ),
      };
      for (const e of item.elements ?? [])
        if (e.type === 'image' && item.assets[e.props.assetId])
          e.props.src = item.assets[e.props.assetId];
      for (const id of bindings)
        if (!used.has(id)) throw Error('未使用绑定图片：' + resourceLabel(state.project, id));
    }
    inspect(item);
    return item;
  };
  const safe = (fn: () => void | Promise<void>) =>
    void Promise.resolve()
      .then(fn)
      .catch((e) => setMessage(String(e)));
  let preview: Project | undefined,
    previewError = '';
  try {
    if (draft?.format === 'openclass.animation') preview = previewProject(draft);
  } catch (e) {
    previewError = String(e);
  }
  const editAnimation =
    preview && draft?.format === 'openclass.animation' && editing !== undefined
      ? typeof editing === 'number'
        ? draft.animations?.[editing]
        : {
            ...makeAnimation('custom', preview.slides[0].elements[0].id),
            tracks: draft.transition?.custom?.[editing] ?? [],
          }
      : undefined;
  return createPortal(
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => { if (e.target !== e.currentTarget) return; e.preventDefault(); onClose(); }}
      onKeyDown={(e) => e.stopPropagation()}
      className="resource-library-dialog"
    >
      <header>
        <h2>{title}</h2>
        <button aria-label={'关闭' + title} onClick={onClose}>
          ×
        </button>
      </header>
      <nav role="tablist">
        {(['built-in', 'imported', 'mine'] as const).map((id, i) => (
          <button key={id} role="tab" aria-selected={tab === id} onClick={() => setTab(id)}>
            {['内置', '导入', '我的'][i]}
            {kind === 'shapes' ? '图形' : '动画'}
          </button>
        ))}
      </nav>
      <label>
        搜索{title}
        <input
          type="search"
          aria-label={'搜索' + title}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <div className="resource-library-body">
        <section>
          <label>
            导入{kind === 'shapes' ? '图形包' : '动画包'}
            <input
              type="file"
              accept={kind === 'shapes' ? '.ocshape,.json' : '.ocanimation,.json'}
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = '';
                if (f)
                  safe(async () => {
                    if (f.size > 50 * 1024 * 1024) throw Error('资源包超过50MB');
                    await install('imported', parseLibraryJSON(await f.text()));
                  });
              }}
            />
          </label>
          {kind === 'animations' && (
            <label>
              动画用途
              <select value={purpose} onChange={(e) => setPurpose(e.target.value)}>
                <option value="all">全部</option>
                <option value="object">对象动画</option>
                <option value="transition">幻灯片切换</option>
                <option value="panorama">全景场景切换</option>
              </select>
            </label>
          )}
          <div className="resource-library-list">
            {choices
              .filter((item) =>
                item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
              )
              .map((item) => (
                <button
                  key={item.id}
                  aria-pressed={draft?.id === item.id}
                  aria-label={item.format === 'openclass.shape' ? item.name : undefined}
                  onClick={() => choose(item)}
                >
                  {item.format === 'openclass.shape' && <ShapeThumbnail item={item} />} {item.name}
                  {item.format === 'openclass.animation'
                    ? ' · ' +
                      (item.kind === 'object' ? '对象' : item.kind === 'panorama' ? '全景' : '翻页')
                    : ''}
                </button>
              ))}
          </div>
          {!choices.filter((item) =>
            item.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
          ).length && <p>此分类还没有内容。可以导入文件，或把当前选择保存到我的库。</p>}
          <button
            onClick={() =>
              safe(() => {
                if (kind === 'shapes') inspect(selectedShape(state.project, items, '我的图形'));
                else {
                  const animations = items.flatMap((e) => e.animations ?? []);
                  if (!animations.length) throw Error('请先选中有动画的对象');
                  inspect({
                    format: 'openclass.animation',
                    version: 1,
                    id: crypto.randomUUID(),
                    name: '我的对象动画',
                    kind: 'object',
                    animations: structuredClone(animations),
                  });
                }
              })
            }
          >
            读取当前选择
          </button>
          {kind === 'animations' && (
            <>
              <button
                onClick={() =>
                  safe(() =>
                    inspect({
                      format: 'openclass.animation',
                      version: 1,
                      id: crypto.randomUUID(),
                      name: '我的翻页动画',
                      kind: 'transition',
                      transition: slide.transition ?? customTransition(),
                    }),
                  )
                }
              >
                读取本页切换
              </button>
              <button
                onClick={() =>
                  inspect({
                    format: 'openclass.animation',
                    version: 1,
                    id: crypto.randomUUID(),
                    name: '自定义翻页',
                    kind: 'transition',
                    transition: customTransition(),
                  })
                }
              >
                新建翻页动画
              </button>
            </>
          )}
        </section>
        <section>
          {draft && (
            <>
              <label>
                资源名称
                <input
                  maxLength={60}
                  value={draft.name}
                  onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                />
              </label>
              {draft.format === 'openclass.animation' && draft.kind === 'panorama' && (
                <VREffectFields
                  value={draft.panorama!}
                  onChange={(panorama) => setDraft({ ...draft, panorama })}
                />
              )}
              {draft.format === 'openclass.animation' && draft.kind !== 'panorama' && (
                <>
                  <label>
                    时长（毫秒）
                    <input
                      type="number"
                      min={draft.kind === 'transition' ? 100 : 1}
                      max={draft.kind === 'transition' ? 10000 : 60000}
                      value={draft.transition?.duration ?? draft.animations?.[0].duration ?? 500}
                      onChange={(e) => {
                        const duration = Number(e.target.value);
                        setDraft(
                          draft.kind === 'transition'
                            ? { ...draft, transition: { ...draft.transition!, duration } }
                            : {
                                ...draft,
                                animations: draft.animations!.map((a) => ({ ...a, duration })),
                              },
                        );
                      }}
                    />
                  </label>
                  {draft.kind === 'object' ? (
                    draft.animations!.map((a, i) => (
                      <fieldset key={i}>
                        <legend>{a.name}</legend>
                        <label>
                          触发方式
                          <select
                            value={a.trigger}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                animations: draft.animations!.map((old, j) =>
                                  j === i
                                    ? { ...old, trigger: e.target.value as typeof a.trigger }
                                    : old,
                                ),
                              })
                            }
                          >
                            <option value="click">单击</option>
                            <option value="with">与上一动画同时</option>
                            <option value="after">上一动画之后</option>
                          </select>
                        </label>
                        <label>
                          延时（毫秒）
                          <input
                            type="number"
                            min={0}
                            max={60000}
                            value={a.delay}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                animations: draft.animations!.map((old, j) =>
                                  j === i ? { ...old, delay: Number(e.target.value) } : old,
                                ),
                              })
                            }
                          />
                        </label>
                        <button disabled={!!a.mediaAction} onClick={() => setEditing(i)}>
                          编辑关键帧：{a.name}
                        </button>
                      </fieldset>
                    ))
                  ) : draft.transition?.type === 'effect' && draft.transition.effect ? (
                    <EffectControls
                      allowKind
                      value={draft.transition.effect}
                      onChange={(effect) =>
                        setDraft({ ...draft, transition: { ...draft.transition!, effect } })
                      }
                    />
                  ) : (
                    draft.transition?.type === 'custom' && (
                      <>
                        <p>翻页x/y轨道单位为页面百分比；此处全页预览为最终效果。</p>
                        <button onClick={() => setEditing('incoming')}>编辑进入轨道</button>
                        <button onClick={() => setEditing('outgoing')}>编辑退出轨道</button>
                      </>
                    )
                  )}
                </>
              )}
              <button
                onClick={() =>
                  safe(() => {
                    if (kind === 'shapes') setHTML(exportHTML(previewProject(draft)));
                    else {
                      validate(draft);
                      setPreviewKey((k) => k + 1);
                    }
                  })
                }
              >
                预览资源
              </button>
              {draft.format === 'openclass.shape' && html && (
                <iframe title="图形包预览" sandbox="allow-scripts" srcDoc={html} />
              )}
              {previewError && <p role="alert">{previewError}</p>}
              {draft.format === 'openclass.animation' && preview && (
                <AnimationPreview
                  key={previewKey}
                  project={preview}
                  slideId={preview.slides[0].id}
                  transition={draft.kind === 'transition'}
                />
              )}
            </>
          )}
          <details open={assistant || undefined}>
            <summary>{kind === 'shapes' ? '图形绘制助手' : '动画开发助手'}</summary>
            <ComponentModelSettings />
            <label>
              制作要求
              <textarea value={need} onChange={(e) => setNeed(e.target.value)} />
            </label>
            {kind === 'shapes' && (
              <details>
                <summary>绑定工程图片</summary>
                {Object.entries(state.project.assets)
                  .filter(([, src]) => src.startsWith('data:image/'))
                  .map(([id]) => (
                    <label key={id}>
                      <input
                        type="checkbox"
                        checked={bindings.includes(id)}
                        onChange={(e) =>
                          setBindings(
                            e.target.checked ? [...bindings, id] : bindings.filter((x) => x !== id),
                          )
                        }
                      />
                      {resourceLabel(state.project, id)}
                    </label>
                  ))}
              </details>
            )}
            <button
              onClick={() =>
                safe(async () => {
                  const text = libraryPrompt(kind, need, state.project, bindings);
                  setPrompt(text);
                  try {
                    await navigator.clipboard.writeText(text);
                    setMessage('提示词已复制');
                  } catch {
                    setMessage('请从下方提示词框复制');
                  }
                })
              }
            >
              生成并复制提示词
            </button>
            <button
              disabled={busy || !need.trim()}
              onClick={() =>
                safe(async () => {
                  setBusy(true);
                  try {
                    const r = await window.openclass?.ai?.('library', {
                      kind,
                      prompt: libraryPrompt(kind, need, state.project, bindings),
                    });
                    if (!r?.ok) throw Error(r?.error.message ?? '请配置桌面模型或使用半自动粘贴');
                    setInput(JSON.stringify(r.data.bundle, null, 2));
                    setMessage('已返回JSON，请校验后预览');
                  } finally {
                    setBusy(false);
                  }
                })
              }
            >
              {busy ? '生成中…' : '连接模型生成'}
            </button>
            {prompt && (
              <label>
                给外部模型的提示词
                <textarea readOnly value={prompt} />
              </label>
            )}
            <label>
              粘贴模型返回的JSON代码块
              <textarea value={input} onChange={(e) => setInput(e.target.value)} />
            </label>
            <button
              onClick={() =>
                safe(() => {
                  verifyText();
                })
              }
            >
              校验并预览草稿
            </button>
          </details>
        </section>
      </div>
      <footer>
        <p role="status">{message}</p>
        <button disabled={!draft} onClick={() => safe(apply)}>
          {kind === 'shapes' ? '插入图形' : '应用到当前选择 / 页面'}
        </button>
        <button disabled={!draft} onClick={() => safe(() => install('mine', draft!))}>
          保存到我的库
        </button>
        <button
          disabled={!draft}
          onClick={() =>
            safe(() => {
              validate(draft);
              downloadJSON(draft, draft!.name, kind === 'shapes' ? '.ocshape' : '.ocanimation');
            })
          }
        >
          导出资源包
        </button>
        <button
          disabled={!rows.some((r) => r.id === selected)}
          onClick={() =>
            safe(async () => {
              await libraryWrite(kind, { id: selected });
              await reload();
              setDraft(undefined);
            })
          }
        >
          删除所选库项
        </button>
      </footer>
      {editAnimation && preview && (
        <AnimationEditor
          transitionTracks={typeof editing === 'string'}
          animation={{ ...editAnimation, targetId: preview.slides[0].elements[0].id }}
          project={preview}
          slideId={preview.slides[0].id}
          onClose={() => setEditing(undefined)}
          onApply={(a) => {
            const p = draft as AnimationPackage;
            setDraft(
              typeof editing === 'number'
                ? { ...p, animations: p.animations!.map((old, i) => (i === editing ? a : old)) }
                : {
                    ...p,
                    transition: {
                      ...p.transition!,
                      custom: { ...p.transition!.custom!, [editing!]: a.tracks },
                    },
                  },
            );
            setEditing(undefined);
          }}
        />
      )}
    </dialog>,
    document.body,
  );
}
