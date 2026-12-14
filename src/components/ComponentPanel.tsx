import {ColorInput} from '../ColorInput';
import { ModelViewEditor } from './ModelViewEditor';
import { modelViewerId } from './modelViews';
import { allEventActions, dataClickActions } from '../mediaEnd';
import { DeclarativeEditor } from './DeclarativeEditor';
import { SharedActivityPanel } from './SharedActivityPanel';
import {HtmlProjectionSettings} from '../network/HtmlProjectionSettings';
import { editorFields } from './editorSchema';
import {collectionSpec} from './collection';
import { openEventEditor } from '../eventEditor';
import { DataValueEditor } from '../DataValueEditor';
import type { DataValue } from './data';
import { ComponentVariables } from './ComponentVariables';
import { namedItemLabel, resourceLabel } from '../displayNames';
import { EditorMediaTools } from './EditorMediaTools';
import { PopupTargetFields } from '../PopupTargetFields';
import { PopupFields } from '../PopupFields';
import type { ComponentAppearance } from '../componentAppearance';
import { ComponentAppearanceEditor, type PartTextEdits } from '../ComponentAppearanceEditor';
import { TextStyleFields } from '../TextStyleFields';
import { ComponentThumbnail } from './ComponentThumbnail';
import { PanoramaEditor } from '../panorama/PanoramaEditor';
import type { Tour } from '../panorama/model';
import { HotspotEditor } from './HotspotEditor';
import { ComponentAuthoring } from './ComponentAuthoring';
import { packComponent, unpackComponent, referencedAssets } from './packageIO';
import { useEffect, useMemo, useState, type Dispatch } from 'react';
import { currentSlide, type Action, type EditorState } from '../store';
import { builtInComponents, materializeBuiltin } from './builtins';
import { executeComponentCommand, type ComponentCommand } from './commands';
import { applyPartText, definitionFor } from './resolve';
import { instanceData, parameters } from './validation';
import { readLibrary, writeLibrary } from './library';
import type { ComponentEntry, Hotspot, Parameter } from './model';
export function ComponentPanel({
  state,
  dispatch,
  parametersOnly = false,
  onInserted,
}: {
  parametersOnly?: boolean;
  onInserted?: () => void;
  state: EditorState;
  dispatch: Dispatch<Action>;
}) {
  const [library, setLibrary] = useState<{ id: string; entry: ComponentEntry }[]>([]),
    [query, setQuery] = useState(''),
    [source, setSource] = useState('built-in'),
    [message, setMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [name, setName] = useState('我的组件');
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const reload = () =>
    readLibrary()
      .then(setLibrary)
      .catch((e) => setMessage(String(e)));
  useEffect(() => {
    void reload();
    const changed = () => {
      void reload();
    };
    window.addEventListener('openclass-component-library-changed', changed);
    return () => window.removeEventListener('openclass-component-library-changed', changed);
  }, []);
  const slide = currentSlide(state),
    selected = slide.elements.find(
      (e) => state.selection.length === 1 && state.selection[0] === e.id && e.type === 'component',
    );
  const command = (c: ComponentCommand) => {
    const result = executeComponentCommand(
      { ...c, slideId: slide.id },
      { project: state.project, permissions: ['read', 'edit', 'delete'], revision: 0 },
    );
    if (!result.ok) {
      setMessage(result.error.message);
      return result.error.message;
    }
    dispatch({
      type: 'component.command',
      command: { ...c, slideId: slide.id },
      prepared: { base: state.project, result },
    });
    setMessage('组件已更新');
    if (c.id === 'component.instantiate') onInserted?.();
  };
  const builtins = useMemo(
    () => builtInComponents().map((entry, i) => ({ id: 'builtin-' + i, entry })),
    [],
  );
  const entries =
    source === 'built-in' || source === 'network'
      ? builtins.filter(
          (x) =>
            !!x.entry.definition.requiredCapabilities?.some((c) => c.startsWith('network.')) ===
            (source === 'network'),
        )
      : library.filter((x) => x.entry.source === source);
  let editor = null;
  if (parametersOnly && selected)
    try {
      let d = definitionFor(state.project, selected);
      // Older Scratch definitions keep their parameters and layout; only relocate the editor field.
      if(d.requiredCapabilities?.includes('network.scratch.v1')&&d.parameters.some(p=>p.key==='starter'&&p.type==='scratchProject')&&d.editor&&!editorFields(d.editor).some(f=>f.key==='starter')){
        d=structuredClone(d);d.editor!.tabs[0].groups.unshift({label:'起始工程',fields:[{key:'starter',label:'起始Scratch工程',kind:'asset',help:'绑定sb3或sb2文件，保存配置后生效。'}]});
      }
      const values = parameters(d, instanceData(selected).overrides, state.project);
      const update = (key: string, value: unknown) =>
        command({
          id: 'component.updateParameters',
          instanceId: selected.id,
          overrides: { [key]: value },
        });
      const saveAppearance = async (
        appearance: ComponentAppearance | undefined,
        widget?: TeachingWidget,
        resources?: { assets: Record<string, string>; assetNames: Record<string, string> },
        textEdits?: PartTextEdits,
      ) => {
        const mine = library.find(
          (x) =>
            x.entry.source === 'mine' &&
            (x.id === selected.props.myComponentLibraryId ||
              x.entry.definition.componentId === d.componentId),
        );
        const copy = structuredClone(d);
        applyPartText(copy.elements, textEdits?.contents ?? selected.props.componentTextContents);
        const nextValues = { ...values, ...textEdits?.parameters };
        if (mine) {
          const v = mine.entry.definition.componentVersion.split('.').map(Number);
          copy.componentVersion = `${v[0] || 1}.${v[1] || 0}.${(v[2] || 0) + 1}`;
        }
        copy.componentId = mine?.entry.definition.componentId ?? 'user.' + crypto.randomUUID();
        copy.name = mine?.entry.definition.name ?? d.name + '（自定义）';
        const nextWidget = widget
          ? {
              ...widget,
              appearance,
              ...(appearance
                ? {
                    showTitle: appearance.parts.title?.visible !== false,
                    showDescription: appearance.parts.description?.visible !== false,
                  }
                : {}),
            }
          : undefined;
        for (const p of copy.parameters)
          p.default = structuredClone(
            p.key === 'widget' && nextWidget ? nextWidget : nextValues[p.key],
          );
        if (!widget) copy.defaultAppearance = appearance;
        if (appearance?.size) copy.size = { ...appearance.size };
        const id = mine?.id ?? crypto.randomUUID();
        await writeLibrary(id, {
          definition: copy,
          assets: Object.fromEntries(
            [...referencedAssets(copy)].map((id) => [
              id,
              resources?.assets[id] ?? state.project.assets[id],
            ]),
          ),
          source: 'mine',
        });
        dispatch({
          type: 'elements.patch',
          assets: resources?.assets,
          assetNames: resources?.assetNames,
          patches: [
            {
              id: selected.id,
              ...(appearance?.size ?? {}),
              props: {
                myComponentLibraryId: id,
                ...(widget
                  ? {
                      component: {
                        ...instanceData(selected),
                        overrides: { ...instanceData(selected).overrides, widget: nextWidget },
                      },
                    }
                  : { componentAppearance: appearance,
                      ...(textEdits && Object.keys(textEdits.contents).length && { componentTextContents: textEdits.contents }),
                      ...(textEdits && Object.keys(textEdits.parameters).length && {
                        component: { ...instanceData(selected), overrides: { ...instanceData(selected).overrides, ...textEdits.parameters } }
                      }) }),
              },
            },
          ],
        });
        setMessage('外观已应用并保存到我的控件：' + copy.name + '；原组件默认设置保持不变');
      };
      editor = (
        <section aria-label="组件参数">
          <h3>{d.name} · 组件参数</h3>
          {d.editor && <DeclarativeEditor instanceId={selected.id} key={selected.id} definition={d} values={values} project={state.project} disabled={selected.locked} onSave={(overrides,resources)=>command({id:'component.updateParameters',instanceId:selected.id,overrides,...resources})} />}
          {d.elements.length > 0 && (!d.requiredCapabilities?.includes('teaching.v1') || d.elements.some(e=>e.type==='text') || d.requiredCapabilities?.includes('network.htmlProjection.v1')) && (
            <>
              <button disabled={selected.locked} onClick={() => setAppearanceOpen(true)}>
                编辑组件外观与布局
              </button>
              {appearanceOpen && (
                <ComponentAppearanceEditor
                  project={state.project}
                  element={selected}
                  onClose={() => setAppearanceOpen(false)}
                  onApply={(appearance, resources, textEdits) =>
                    saveAppearance(appearance, undefined, resources, textEdits)
                  }
                />
              )}
            </>
          )}

          {d.componentId === modelViewerId && <ModelViewEditor key={selected.id} disabled={selected.locked}
            source={state.project.assets[(values.widget as TeachingWidget).assetId ?? ''] ?? ''}
            onApply={(source,modelViews)=>{
              const refs=slide.elements.flatMap(e=>[...allEventActions(e),...dataClickActions(e,state.project)]);
              if(refs.some(a=>a.type==='modelView' && a.targetId===selected.id && !modelViews.some(v=>v.id===a.viewId)) ||
                selected.eventBindings?.some(b=>b.trigger==='modelPoint' && b.sourceId && !modelViews.some(v=>v.id===b.sourceId)))
                return '课件中仍有按钮或事件引用了即将删除的观察点或运动。请先在触发设置中更换或移除对应动作。';
              const previous=(values.widget as TeachingWidget).assetId;
              if(previous && state.project.assets[previous]===source){
                if(JSON.stringify(values.modelViews)===JSON.stringify(modelViews))return;
                return command({id:'component.updateParameters',instanceId:selected.id,overrides:{modelViews}});
              }
              const assetId='model3d-edit-'+crypto.randomUUID();
              return command({id:'component.updateParameters',instanceId:selected.id,overrides:{widget:{...(values.widget as TeachingWidget),assetId},modelViews},
                assets:{[assetId]:source},assetNames:{[assetId]:'3D 模型展示.html'}});
            }}/>}
          {d.requiredCapabilities?.includes('network.htmlProjection.v1')&&<HtmlProjectionSettings project={state.project} value={values.widget as TeachingWidget} onChange={(widget,assets,assetNames)=>command({id:'component.updateParameters',instanceId:selected.id,overrides:{widget},assets,assetNames})}/>}
          {d.requiredCapabilities?.includes('panorama.v1') && (
            <PanoramaEditor
              tour={values.tour as Tour}
              project={state.project}
              elementId={selected.id}
              disabled={selected.locked}
              onChange={(tour, assets, assetNames) => {
                const error = command({
                  id: 'component.updateParameters',
                  instanceId: selected.id,
                  overrides: { tour },
                  assets,
                  assetNames,
                });
                if (error) throw Error(error);
              }}
            />
          )}
          {d.componentId !== modelViewerId && !!values.widget && d.requiredCapabilities?.includes('teaching.v1') && !d.requiredCapabilities?.includes('network.htmlProjection.v1') && (
            <WidgetProperties
              element={{
                ...selected,
                props: { ...selected.props, teachingWidget: values.widget as TeachingWidget },
              }}
              project={state.project}
              onAppearance={(appearance, widget) =>
                saveAppearance(appearance, widget)
              }
              patch={(patches) => update('widget', patches[0].props!.teachingWidget)}
              dispatch={(action) => {
                if (action.type === 'teaching.asset') {
                  const id =
                    Object.keys(state.project.assets).find(
                      (id) => state.project.assets[id] === action.src,
                    ) ?? 'teaching-' + crypto.randomUUID();
                  command({
                    id: 'component.updateParameters',
                    instanceId: selected.id,
                    overrides: {
                      widget: {
                        ...(values.widget as TeachingWidget),
                        [action.speech ? 'speechModelAssetId' : 'assetId']: id,
                      },
                    },
                    assets: { [id]: action.src },
                    assetNames: { [id]: action.name.slice(0, 100) },
                  });
                }
              }}
            />
          )}
          <SharedActivityPanel key={'shared-'+selected.id} project={state.project} element={selected} command={command}/>
          <ComponentVariables
            key={
              state.project.projectId +
              selected.id +
              instanceData(selected).definitionId +
              JSON.stringify(instanceData(selected).overrides)
            }
            project={state.project}
            element={selected}
            definition={d}
            values={values}
            dispatch={dispatch}
          />
          {!!d.editorMediaTools?.length && (
            <EditorMediaTools
              key={state.project.projectId + selected.id}
              definition={d}
              project={state.project}
              dispatch={dispatch}
            />
          )}
          {d.hotspot && (
            <HotspotEditor
              src={
                state.project.assets[
                  String(
                    values[
                      d.bindings.find(
                        (b) =>
                          b.target.elementId === d.hotspot!.imageElementId &&
                          b.target.path === 'props.assetId',
                      )?.parameter ?? 'image'
                    ],
                  )
                ]
              }
              fit={String(
                values[
                  d.bindings.find(
                    (b) =>
                      b.target.elementId === d.hotspot!.imageElementId &&
                      b.target.path === 'props.fit',
                  )?.parameter ?? 'fit'
                ] ?? 'contain',
              )}
              rows={values[d.hotspot.parameter] as Hotspot[]}
              onChange={(rows) => update(d.hotspot!.parameter, rows)}
            />
          )}
          <details hidden={!d.hotspot}>
            <summary>热点专用文字样式</summary>
            {d.hotspot &&
              (['$hotspot', '$popup'] as const).map((key, i) => (
                <TextStyleFields
                  key={key}
                  label={['热点标签', '热点说明'][i]}
                  fonts={state.project.fonts?.map((f) => f.family)}
                  value={{
                    fontSize: i === 0 ? 20 : 24,
                    ...selected.props.componentTextStyles?.[key],
                  }}
                  onChange={(style) =>
                    dispatch({
                      type: 'elements.patch',
                      patches: [
                        {
                          id: selected.id,
                          props: {
                            componentTextStyles: {
                              ...selected.props.componentTextStyles,
                              [key]: { ...selected.props.componentTextStyles?.[key], ...style },
                            },
                          },
                        },
                      ],
                    })
                  }
                />
              ))}
          </details>
          {d.requiredCapabilities?.includes('network.htmlProjection.v1') && <label><input type="checkbox" checked={!!(values.widget as TeachingWidget)?.hideScrollbars} disabled={selected.locked} onChange={e=>update('widget',{...(values.widget as TeachingWidget),hideScrollbars:e.target.checked})}/>隐藏滚动条（保留滚动）</label>}
          {collectionSpec(d) && <fieldset><legend>数据保存</legend><label style={{display:'flex',alignItems:'center',gap:8}}><input type="checkbox" aria-label="允许保存数据" checked={values.allowSaveData===true} disabled={selected.locked} onChange={e=>update('allowSaveData',e.target.checked)} style={{width:18,height:18,margin:0}}/>允许保存数据</label><p>保存内容：{collectionSpec(d)!.label}。开启后在本组件中单项或批量下载。</p></fieldset>}
          {d.parameters
            .filter((p) => !(d.componentId===modelViewerId && p.key==='modelViews') && !(p.key==='allowSaveData'&&collectionSpec(d)) && p.type !== 'panoramaTour' && p.type !== 'teachingWidget' && !editorFields(d.editor).some(f=>f.key===p.key))
            .map((p) => (
              <ParameterField
                key={p.key}
                p={p}
                value={values[p.key]}
                state={state}
                update={(v) => update(p.key, v)}
                importImage={async (file) => {
                  try {
                    const src = await new Promise<string>((resolve, reject) => {
                      const r = new FileReader();
                      r.onload = () => resolve(String(r.result));
                      r.onerror = reject;
                      if(p.type==='scratchProject'){if(!/\.sb[23]$/i.test(file.name)||file.size>64*1024*1024)throw Error('请选择64MB以内sb2/sb3文件');r.readAsDataURL(new Blob([file],{type:/\.sb2$/i.test(file.name)?'application/x.scratch.sb2':'application/x.scratch.sb3'}));}else r.readAsDataURL(file);
                    });
                    const id =
                      Object.keys(state.project.assets).find(
                        (id) => state.project.assets[id] === src,
                      ) ?? 'image-' + crypto.randomUUID();
                    // Import through the shared command so resource and override are one undoable operation.
                    command({
                      id: 'component.updateParameters',
                      instanceId: selected.id,
                      overrides: { [p.key]: id },
                      assets: { [id]: src },
                      assetNames: {
                        [id]:
                          state.project.assetNames?.[id] && state.project.assetNames[id] !== id
                            ? state.project.assetNames[id]
                            : file.name.slice(0, 100),
                      },
                    });
                  } catch (e) {
                    setMessage(String(e));
                  }
                }}
              />
            ))}
          <label>
            保存副本名称
            <input
              aria-label="保存副本名称"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </label>
          <button
            onClick={async () => {
              try {
                const copy = structuredClone(d);
                applyPartText(copy.elements, selected.props.componentTextContents);
                if (selected.props.componentAppearance)
                  copy.defaultAppearance = structuredClone(selected.props.componentAppearance);
                for (const e of copy.elements)
                  if (e.type === 'text')
                    Object.assign(e.props, selected.props.componentTextStyles?.[e.id]);
                copy.componentId = 'user.' + crypto.randomUUID();
                if (!name.trim()) throw Error('请输入预设名称');
                copy.name = name.trim();
                for (const p of copy.parameters) p.default = structuredClone(values[p.key]);
                await writeLibrary(crypto.randomUUID(), {
                  definition: copy,
                  assets: Object.fromEntries(
                    [...referencedAssets(copy)].map((id) => [id, state.project.assets[id]]),
                  ),
                  source: 'mine',
                });
                await reload();
                setMessage('已保存到我的组件，保留当前参数，其他实例不变');
              } catch (e) {
                setMessage(String(e));
              }
            }}
          >
            保存实例为我的组件
          </button>
        </section>
      );
    } catch (e) {
      editor = <p role="alert">{String(e)}；原始数据保留</p>;
    }
  if (parametersOnly)
    return (
      <>
        {editor}
        {message && <p role="status">{message}</p>}
      </>
    );
  const download = async (entry: ComponentEntry) => {
    try {
      entry = await materializeBuiltin(entry);
      if (window.openclass?.exportComponent) {
        const r = await window.openclass.exportComponent(entry);
        if (r.status === 'error') throw Error(r.message);
        setMessage(r.status === 'ok' ? '组件包已导出' : '已取消导出');
        return;
      }
      const bytes = await packComponent(entry);
      const url = URL.createObjectURL(new Blob([new Uint8Array(bytes)]));
      const a = document.createElement('a');
      a.href = url;
      a.download = entry.definition.name + '.occomp';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    } catch (e) {
      setMessage(String(e));
    }
  };
  return (
    <section className="component-panel" aria-label="组件库与配置">
      <details className="compact-actions" open={source === 'imported'}>
        <summary>组件库管理</summary>
        <ComponentAuthoring
          state={state}
          dispatch={dispatch}
          onSaved={() => {
            void reload();
            setSource('mine');
            onInserted?.();
          }}
        />
        <label>
          导入组件包
          <input
            aria-label="导入组件包"
            type="file"
            accept=".occomp"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                if (f.size > 1024 * 1024 * 1024) throw Error('组件包过大');
                const entry = await unpackComponent(new Uint8Array(await f.arrayBuffer()));
                const matches = library.filter(
                  (x) => x.entry.definition.componentId === entry.definition.componentId,
                );
                if (
                  matches.some(
                    (x) =>
                      x.entry.definition.componentVersion === entry.definition.componentVersion,
                  )
                ) {
                  if (!confirm('同 ID 同版本已存在，是否作为独立副本导入？取消则跳过。')) return;
                  entry.definition.componentId = 'user.' + crypto.randomUUID();
                } else if (
                  !confirm(
                    '导入 ' +
                      entry.definition.name +
                      ' ' +
                      entry.definition.componentVersion +
                      '？' +
                      (matches.length ? '将与旧版本并存。' : ''),
                  )
                )
                  return;
                await writeLibrary(crypto.randomUUID(), entry);
                await reload();
                setSource('imported');
                setMessage('组件已导入，未修改已有工程');
              } catch (err) {
                setMessage(String(err));
              }
              e.target.value = '';
            }}
          />
        </label>
      </details>
      <div role="tablist" aria-label="组件分类" className="component-library-tabs">
        {[
          ['built-in', '内置脱机组件'],
          ['network', '内置联网组件'],
          ['imported', '外部导入组件'],
          ['mine', '我的组件'],
        ].map(([id, label], index) => (
          <button
            key={id}
            id={'component-tab-' + id}
            role="tab"
            aria-selected={source === id}
            aria-controls="component-library-results"
            tabIndex={source === id ? 0 : -1}
            onClick={() => setSource(id)}
            onKeyDown={(event) => {
              if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) {
                event.preventDefault();
                const ids = ['built-in', 'network', 'imported', 'mine'];
                const next =
                  event.key === 'Home'
                    ? 0
                    : event.key === 'End'
                      ? ids.length - 1
                      : (index + (event.key === 'ArrowRight' ? 1 : ids.length - 1)) % ids.length;
                setSource(ids[next]);
                document.getElementById('component-tab-' + ids[next])?.focus();
              }
            }}
          >
            {label}
          </button>
        ))}
      </div>
      {source === 'mine' && (
        <p>选中一个内置或导入组件，在右侧参数面板修改参数后，点击“保存实例为我的组件”。</p>
      )}
      {source === 'imported' && <p>通过“组件库管理 → 导入组件包”导入 .occomp 文件。</p>}
      <input
        aria-label="搜索组件"
        placeholder="搜索组件"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
      />
      <div
        id="component-library-results"
        role="tabpanel"
        aria-labelledby={'component-tab-' + source}
        className="component-library-grid"
      >
        {!entries.some((x) =>
          (x.entry.definition.name + ' ' + x.entry.definition.tags.join(' '))
            .toLocaleLowerCase()
            .includes(query.trim().toLocaleLowerCase()),
        ) && <p>暂无匹配的组件。</p>}
        {entries
          .filter((x) =>
            (x.entry.definition.name + ' ' + x.entry.definition.tags.join(' '))
              .toLocaleLowerCase()
              .includes(query.trim().toLocaleLowerCase()),
          )
          .map(({ id, entry }) => (
            <div key={id} className="component-library-card">
              <ComponentThumbnail entry={entry} />
              <strong>{entry.definition.name}</strong>{' '}
              <small>
                {entry.definition.componentVersion} · {entry.definition.description}
              </small>
              <button
                disabled={loading}
                onClick={async () => {
                  setLoading(true);
                  try {
                    const ready = await materializeBuiltin(entry);
                    command({
                      id: 'component.instantiate',
                      definition: ready.definition,
                      assets: ready.assets,
                    });
                  } catch (e) {
                    setMessage(String(e));
                  } finally {
                    setLoading(false);
                  }
                }}
              >
                插入 {entry.definition.name}
              </button>
              <details className="compact-actions">
                <summary>{entry.definition.name} · 更多操作</summary>
                <button onClick={() => void download(entry)}>导出 {entry.definition.name}</button>
                {source !== 'built-in' && (
                  <>
                    <button
                      onClick={async () => {
                        const copy = structuredClone(entry);
                        copy.definition.name += ' 副本';
                        copy.definition.componentId = 'user.' + crypto.randomUUID();
                        await writeLibrary(crypto.randomUUID(), copy);
                        await reload();
                      }}
                    >
                      复制组件
                    </button>
                    <button
                      onClick={async () => {
                        const value = prompt('组件名称', entry.definition.name);
                        if (value) {
                          await writeLibrary(id, {
                            ...entry,
                            definition: { ...entry.definition, name: value },
                          });
                          await reload();
                        }
                      }}
                    >
                      重命名组件
                    </button>
                    <button
                      onClick={async () => {
                        if (confirm('删除此库模板？已保存工程不受影响。')) {
                          await writeLibrary(id);
                          await reload();
                        }
                      }}
                    >
                      删除组件
                    </button>
                  </>
                )}
              </details>
            </div>
          ))}
      </div>
      <p role="status">{message}</p>
    </section>
  );
}
function ParameterField({
  p,
  value,
  state,
  update,
  importImage,
}: {
  p: Parameter;
  value: unknown;
  state: EditorState;
  update: (value: unknown) => void;
  importImage: (file: File) => void;
}) {
  const label = p.label;
  if (p.type === 'hotspotList') {
    const rows = value as Hotspot[];
    const patch = (id: string, v: Partial<Hotspot>) =>
      update(rows.map((h) => (h.id === id ? { ...h, ...v } : h)));
    return (
      <fieldset>
        <legend>{label}</legend>
        <p>热点自身的显示说明、跳页等行为保持不变；额外动作统一在“交互与触发”中编辑。</p>
        {rows.map((h, i) => (
          <div key={h.id}>
            <button
              onClick={() =>
                openEventEditor({
                  elementId: state.selection[0],
                  trigger: 'click',
                  hotspotId: h.id,
                })
              }
            >
              编辑此热点的触发动作
            </button>
            {h.action === 'show' && (
              <PopupFields value={h.popup} onChange={(popup) => patch(h.id, { popup })} />
            )}
            <input
              aria-label={'热点名称 ' + (i + 1)}
              value={h.label}
              onChange={(e) => patch(h.id, { label: e.target.value })}
            />
            <textarea
              aria-label={'热点说明 ' + (i + 1)}
              value={h.text}
              onChange={(e) => patch(h.id, { text: e.target.value })}
            />
            {(['x', 'y'] as const).map((axis) => (
              <label key={axis}>
                {axis}
                <input
                  aria-label={'热点' + axis + ' ' + (i + 1)}
                  type="number"
                  min={0}
                  max={1}
                  step={0.01}
                  value={h[axis]}
                  onChange={(e) => patch(h.id, { [axis]: Number(e.target.value) })}
                />
              </label>
            ))}
            <select
              aria-label={'热点动作 ' + (i + 1)}
              value={h.action}
              onChange={(e) =>
                patch(h.id, {
                  action: e.target.value as Hotspot['action'],
                  targetSlideId: state.project.slides[0].id,
                })
              }
            >
              <option value="show">显示说明</option>
              <option value="navigateSlide">跳转页面</option>
              <option value="showMedia">弹窗显示媒体</option>
              <option value="showPage">弹窗显示页面</option>
            </select>
            {(h.action === 'showMedia' || h.action === 'showPage') && (
              <PopupTargetFields
                project={state.project}
                type={h.action === 'showMedia' ? 'media' : 'pagePopup'}
                pageId={h.targetSlideId}
                assetId={h.assetId}
                popup={h.popup}
                onChange={(v) => {
                  const { pageId, ...rest } = v;
                  patch(h.id, {
                    ...rest,
                    ...(pageId !== undefined ? { targetSlideId: pageId } : {}),
                  });
                }}
              />
            )}
            {h.action === 'navigateSlide' && (
              <select
                aria-label={'热点目标 ' + (i + 1)}
                value={h.targetSlideId}
                onChange={(e) => patch(h.id, { targetSlideId: e.target.value })}
              >
                {state.project.slides.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            )}
            <button onClick={() => update(rows.filter((x) => x.id !== h.id))}>
              删除热点 {i + 1}
            </button>
            <button
              disabled={!i}
              onClick={() => {
                const next = [...rows];
                [next[i - 1], next[i]] = [next[i], next[i - 1]];
                update(next);
              }}
            >
              上移热点 {i + 1}
            </button>
          </div>
        ))}
        <button
          onClick={() =>
            update([
              ...rows,
              {
                id: 'hotspot-' + crypto.randomUUID(),
                x: 0.5,
                y: 0.5,
                label: '新热点',
                text: '说明',
                action: 'show',
              },
            ])
          }
        >
          添加热点
        </button>
      </fieldset>
    );
  }
  if (p.type === 'image' || p.type === 'media' || p.type === 'scratchProject')
    return (
      <label>
        {label}
        <select
          aria-label={label + '素材'}
          value={String(value)}
          onChange={(e) => update(e.target.value)}
        >
          {!p.required && <option value="">无</option>}
          {Object.entries(state.project.assets)
            .filter(([, src]) =>
              (p.type === 'scratchProject' ? /^data:application\/x\.scratch\.sb[23]/ : p.type === 'media' ? /^data:(image|video|audio)\// : /^data:image\//).test(src),
            )
            .map(([id]) => (
              <option key={id} value={id}>
                {resourceLabel(state.project, id)}
              </option>
            ))}
        </select>
        <input
          aria-label={label}
          type="file"
          accept={
            p.type === 'scratchProject' ? '.sb3,.sb2' : p.type === 'media'
              ? 'image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm,audio/*'
              : 'image/png,image/jpeg,image/webp,image/gif'
          }
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void importImage(f);
          }}
        />
      </label>
    );
  if (p.type === 'list' || p.type === 'dictionary')
    return (
      <DataValueEditor
        label={label.replace(/（JSON）|\(JSON\)/gi, '')}
        fixedType={p.type}
        value={value as DataValue}
        onChange={update}
      />
    );
  if (p.type === 'longText')
    return (
      <label>
        {label}
        <textarea
          aria-label={label}
          value={String(value)}
          onChange={(e) => update(e.target.value)}
        />
      </label>
    );
  if (p.type === 'enum' || p.type === 'slideTarget' || p.type === 'animationRef') {
    const opts =
      p.type === 'enum'
        ? p.options!.map((v) => ({ id: v, name: v }))
        : p.type === 'slideTarget'
          ? state.project.slides
          : Object.values(
              (state.project.componentDefinitions ?? {}) as Record<
                string,
                { elements: { animations?: { id: string; name: string }[] }[] }
              >,
            ).flatMap((d) => d.elements.flatMap((e) => e.animations ?? []));
    return (
      <label>
        {label}
        <select aria-label={label} value={String(value)} onChange={(e) => update(e.target.value)}>
          {p.type !== 'enum' && <option value="">无</option>}
          {opts.map((o) => (
            <option key={o.id} value={o.id}>
              {p.type === 'enum'
                ? o.name
                : namedItemLabel(o, opts, p.type === 'animationRef' ? '动画' : '页面')}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <label>
      {label}
      <ColorInput
        aria-label={label}
        type={
          p.type === 'boolean'
            ? 'checkbox'
            : p.type === 'number'
              ? 'number'
              : p.type === 'color'
                ? 'color'
                : 'text'
        }
        value={p.type === 'boolean' ? undefined : String(value)}
        checked={p.type === 'boolean' ? Boolean(value) : undefined}
        min={p.min}
        max={p.max}
        step={p.step}
        onChange={(e) =>
          update(
            p.type === 'boolean'
              ? e.target.checked
              : p.type === 'number'
                ? Number(e.target.value)
                : e.target.value,
          )
        }
      />
      {p.description && <small>{p.description}</small>}
    </label>
  );
}

import { WidgetProperties } from '../teaching/WidgetProperties';
import type { TeachingWidget } from '../teaching/widgets';
