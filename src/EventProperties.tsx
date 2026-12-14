import { effectiveAction } from './actions';
import { legacyEvent } from './legacyEvent';
import { ClickInteractionProperties } from './ClickInteractionProperties';
import { textInteractionsOf } from './interactions';
import { eventTour, eventTriggerSupported, type EventEditorRequest } from './eventEditor';
import { modelViewsFor } from './components/modelViews';
import { ConditionEditor } from './ConditionEditor';
import { interactionHotspots } from './interactions';
import { namedItemLabel } from './displayNames';
import { useState, useEffect, useRef } from 'react';
import type { CanvasElement, Project } from './model';
import type { Patch } from './store';
import { MediaEndProperties } from './MediaEndProperties';
import type { MediaEnd } from './mediaEnd';
import { regionsOf } from './teaching/dropRegions';
import { objectLabel } from './displayNames';
export function EventProperties({
  element,
  project,
  patch,
  sources = [element],
}: {
  sources?: CanvasElement[];
  element: CanvasElement;
  project: Project;
  patch: (p: Patch[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const tour = eventTour(project, element);
  const panel = useRef<HTMLDetailsElement>(null);
  const [binding, setBinding] = useState(0),
    [round, setRound] = useState(0);
  const legacy=legacyEvent(effectiveAction(element));
  const groupMembers=element.groupAction&&element.groupId?project.slides.flatMap(s=>s.elements).filter(e=>e.groupId===element.groupId):[element];
  const bindings = element.eventBindings ?? [],
    entries = [
      ...(legacy?[{key:'legacy',index:0,config:legacy}]:[]),
      ...bindings.map((c, i) => ({ key: 'binding', index: i, config: c })),
      ...(element.eventActions
        ? [{ key: 'eventActions', index: 0, config: element.eventActions }]
        : []),
      ...(element.dropActions
        ? [
            {
              key: 'dropActions',
              index: 0,
              config: { ...element.dropActions, trigger: 'drop' as const },
            },
          ]
        : []),
      ...(element.mediaEnd
        ? [
            {
              key: 'mediaEnd',
              index: 0,
              config: { ...element.mediaEnd, trigger: 'ended' as const },
            },
          ]
        : []),
    ];
  const entry = entries[Math.min(binding, Math.max(0, entries.length - 1))],
    config: MediaEnd = entry?.config ?? {
      version: 1,
      actions: [],
      completion: 'restart',
      trigger: 'click',
    };
  const rounds = config.rounds?.length ? config.rounds : [config.actions],
    current = Math.min(round, rounds.length - 1);
  const update = (v: MediaEnd) => {
    if(entry?.key==='legacy'){patch(groupMembers.map(e=>({id:e.id,action:undefined,groupAction:undefined,eventBindings:[...(e.eventBindings??[]),v]})));setBinding(bindings.length);return;}
    if (!entry) patch([{ id: element.id, eventBindings: [v] }]);
    else if (entry.key === 'binding')
      patch([
        { id: element.id, eventBindings: bindings.map((c, i) => (i === entry.index ? v : c)) },
      ]);
    else if (v.trigger !== config.trigger)
      patch([{ id: element.id, [entry.key]: undefined, eventBindings: [...bindings, v] }]);
    else patch([{ id: element.id, [entry.key]: v }]);
  };
  const hotspots = interactionHotspots(project, element);
  const labels: Record<string, string> = {
    click: '单击对象',
    drop: '成功拖放',
    ended: '媒体结束',
    sceneEnter: '全景场景进入',
    sceneLeave: '全景场景离开',
    hotspot: '全景热点点击',
    viewComplete: '指定视角移动完成',
    modelPoint: '点选 3D 观察点或对应部件',
  };
  useEffect(() => {
    const edit = (event: Event) => {
      const r = (event as CustomEvent<EventEditorRequest>).detail;
      if(element.locked || r.elementId !== element.id || !eventTriggerSupported(project, element, r.trigger)) return;
      const index = entries.findIndex(e => (e.config.trigger ?? 'click') === r.trigger && e.config.sourceId === r.sourceId && e.config.hotspotId === r.hotspotId);
      if(index >= 0) setBinding(index);
      else {
        if(bindings.length >= 32) { setOpen(true); if(panel.current) panel.current.open=true; return; }
        patch([{id:element.id,eventBindings:[...bindings,{version:1,actions:[],completion:'restart',trigger:r.trigger,sourceId:r.sourceId,hotspotId:r.hotspotId}]}]);
        setBinding(bindings.length+(legacy?1:0));
      }
      setRound(0);setOpen(true);
      if(panel.current) { panel.current.open=true;panel.current.scrollIntoView({block:'center'}); }
    };
    window.addEventListener('openclass-edit-event',edit);
    return () => window.removeEventListener('openclass-edit-event',edit);
  });
  const supported = eventTriggerSupported(project, element, config.trigger ?? 'click');
  return (
    <details ref={panel} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>交互与触发</summary>
      {open && (
        <>
          {textInteractionsOf(element).length>0&&<ClickInteractionProperties element={element} project={project} patch={patch}/>}
          {entry?.key==='legacy'&&<p className="inspector-note">旧版单击动作已在此显示。修改后将转为事件绑定，原有动作不会重复执行。</p>}
          <p>在这里统一设置触发来源、多次触发、跨对象子序列和变量操作。</p>
          <label>
            <input
              type="checkbox"
              checked={!!element.props.initiallyHidden}
              onChange={(e) =>
                patch([{ id: element.id, props: { initiallyHidden: e.target.checked } }])
              }
            />
            放映开始时隐藏对象
          </label>
          <label>
            事件绑定
            <select
              value={Math.min(binding, Math.max(0, entries.length - 1))}
              onChange={(e) => {
                setBinding(Number(e.target.value));
                setRound(0);
              }}
            >
              {entries.length ? (
                entries.map((r, i) => (
                  <option key={i} value={i}>
                    {i + 1}. {r.key==='legacy'?'原有 · ':''}{r.config.word ?? labels[r.config.trigger ?? 'click']}
                    {r.config.trigger === 'drop' && r.config.sourceId
                      ? ' / ' +
                        objectLabel(
                          project.slides
                            .flatMap((s) => s.elements)
                            .find((e) => e.id === r.config.sourceId) ?? element,
                          project.slides.flatMap((s) => s.elements),
                        )
                      : ''}
                  </option>
                ))
              ) : (
                <option value={0}>新增绑定</option>
              )}
            </select>
          </label>
          <button
            disabled={bindings.length >= 32}
            onClick={() => {
              patch([
                {
                  id: element.id,
                  eventBindings: [
                    ...bindings,
                    { version: 1, actions: [], completion: 'restart', trigger: 'click' },
                  ],
                },
              ]);
              setBinding(bindings.length+(legacy?1:0));
              setRound(0);
            }}
          >
            添加事件绑定
          </button>
          {entry && (
            <button
              onClick={() => {
                if(entry.key==='legacy'){patch(groupMembers.map(e=>({id:e.id,action:undefined,groupAction:undefined})));setBinding(0);return;}
                patch([
                  {
                    id: element.id,
                    ...(entry.key === 'binding'
                      ? { eventBindings: bindings.filter((_, i) => i !== entry.index) }
                      : { [entry.key]: undefined }),
                  },
                ]);
                setBinding(0);
                setRound(0);
              }}
            >
              删除事件绑定
            </button>
          )}
          <label>
            触发来源
            <select
              value={config.trigger ?? 'click'}
              onChange={(e) =>
                update({
                  ...config,
                  trigger: e.target.value as MediaEnd['trigger'],
                  sourceId: undefined,
                  word: undefined,
                  hotspotId: undefined,
                })
              }
            >
              {!supported && <option value={config.trigger} disabled>旧绑定：当前对象不支持此事件</option>}
              {Object.entries(labels)
                .filter(([k]) => sources.every(source=>eventTriggerSupported(project, source, k)))
                .map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
            </select>
          </label>
          {!supported && <p role="alert">此对象不能产生该事件。请改选有效来源或删除此绑定；原动作暂保留，避免丢失配置。</p>}
          {tour && ['sceneEnter','sceneLeave','hotspot','viewComplete'].includes(config.trigger ?? '') && <p>来源限定为此全景组件。动作可以控制本页其他对象。“指定视角移动完成”仅指程序控制的视角移动。</p>}
          {config.trigger === 'drop' && (
            <label>
              事件投放区域
              <select
                aria-label="事件投放区域"
                value={config.sourceId ?? ''}
                onChange={(e) => update({ ...config, sourceId: e.target.value || undefined })}
              >
                <option value="">全部投放区域（共享计数）</option>
                {regionsOf(element).map((r, i) => {
                  const elements = project.slides.find((s) =>
                    s.elements.some((e) => e.id === element.id),
                  )!.elements;
                  const target = elements.find((e) => e.id === r.targetId);
                  return (
                    <option key={i} value={r.targetId}>
                      {target ? objectLabel(target, elements) : '区域已删除'}
                    </option>
                  );
                })}
              </select>
            </label>
          )}
          {element.type === 'text' && (config.trigger ?? 'click') === 'click' && (
            <label>
              指定词语（留空为整个文本框）
              <input
                key={binding + ':' + element.id}
                defaultValue={config.word ?? ''}
                onBlur={(e) => update({ ...config, word: e.target.value || undefined })}
              />
            </label>
          )}
          {hotspots.length > 0 && (config.trigger ?? 'click') === 'click' && (
            <label>
              平面组件热点
              <select
                value={config.hotspotId ?? ''}
                onChange={(e) => update({ ...config, hotspotId: e.target.value || undefined })}
              >
                <option value="">整个组件</option>
                {hotspots.map((h, i) => (
                  <option key={h.id} value={h.id}>
                    {h.label || '热点'}（{i + 1}）
                  </option>
                ))}
              </select>
            </label>
          )}
          {config.trigger === 'modelPoint' && <label>指定观察点
            <select value={config.sourceId ?? ''} onChange={e=>update({...config,sourceId:e.target.value||undefined})}>
              <option value="">任一观察点</option>
              {modelViewsFor(project,element).map(v=><option key={v.id} value={v.id}>{v.name}</option>)}
            </select></label>}
          {tour &&
            config.trigger &&
            ['hotspot', 'sceneEnter', 'sceneLeave', 'viewComplete'].includes(config.trigger) && (
              <label>
                指定来源
                <select
                  value={config.sourceId ?? ''}
                  onChange={(e) => update({ ...config, sourceId: e.target.value || undefined })}
                >
                  <option value="">全部</option>
                  {config.trigger === 'hotspot'
                    ? tour.scenes.flatMap((scene) =>
                        scene.hotspots.map((h) => (
                          <option key={h.id} value={h.id}>
                            {namedItemLabel(scene, tour!.scenes, '场景')} /{' '}
                            {namedItemLabel(h, scene.hotspots, '热点')}
                          </option>
                        )),
                      )
                    : tour.scenes.map((scene) => (
                        <option key={scene.id} value={scene.id}>
                          {namedItemLabel(scene, tour!.scenes, '场景')}
                        </option>
                      ))}
                </select>
              </label>
            )}
          {config.word && (
            <label>
              词语第几次出现
              <input
                type="number"
                min="1"
                max="10000"
                value={config.occurrence ?? 1}
                onChange={(e) =>
                  update({ ...config, occurrence: Math.max(1, Number(e.target.value)) })
                }
              />
            </label>
          )}
          <label>
            正在编辑
            <select value={current} onChange={(e) => setRound(Number(e.target.value))}>
              {rounds.map((_, i) => (
                <option key={i} value={i}>
                  第 {i + 1} 次触发
                </option>
              ))}
            </select>
          </label>
          <button
            onClick={() => {
              update({ ...config, rounds: [...rounds, []] });
              setRound(rounds.length);
            }}
          >
            添加下一次触发
          </button>
          <button
            disabled={rounds.length === 1}
            onClick={() => {
              update({ ...config, rounds: rounds.filter((_, i) => i !== current) });
              setRound(0);
            }}
          >
            删除此次触发
          </button>
          <label>
            全部轮次完成后
            <select
              value={config.completion ?? 'restart'}
              onChange={(e) =>
                update({ ...config, completion: e.target.value as 'stop' | 'restart' })
              }
            >
              <option value="restart">从第一次重新开始</option>
              <option value="stop">不再执行</option>
            </select>
          </label>
          <ConditionEditor
            value={config.condition}
            onChange={(condition) => update({ ...config, condition })}
            variables={[
              ...(project.variables ?? []).map((v) => ({
                name: 'global.' + v.name,
                label: '全局 · ' + v.name,
              })),
              ...(
                project.slides.find((s) => s.elements.some((e) => e.id === element.id))
                  ?.variables ?? []
              ).map((v) => ({ name: 'page.' + v.name, label: '本页 · ' + v.name })),
            ]}
          />
          <MediaEndProperties
            element={{ ...element, mediaEnd: { version: 1, actions: rounds[current] } }}
            project={project}
            triggerLabel="本次触发动作"
            clickTrigger
            onChange={(actions) =>
              update({
                ...config,
                actions: current === 0 ? actions : config.actions,
                rounds: rounds.map((r, i) => (i === current ? actions : r)),
              })
            }
          />
          <p>
            一次触发按顺序执行多个动作。子序列在动画窗格编辑“同时/之后”。关键词不会自动添加下划线。
          </p>
        </>
      )}
    </details>
  );
}
