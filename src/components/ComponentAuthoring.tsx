import { objectLabel } from '../displayNames';
import { PopupTargetFields } from '../PopupTargetFields';
import type { PopupOptions } from '../popup';
import { bindingTypes } from './model';
import { definitionFor } from './resolve';
import { instanceData, parameters } from './validation';
import { referencedAssets } from './packageIO';
import { useState, type Dispatch } from 'react';
import type { Action, EditorState } from '../store';
import { currentSlide } from '../store';
import type { ComponentDefinition, ComponentAction, ComponentEntry } from './model';
import { validateDefinition } from './validation';
import { writeLibrary } from './library';
import { executeComponentCommand } from './commands';
export function ComponentAuthoring({
  state,
  dispatch,
  onSaved,
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onSaved: () => void;
}) {
  const [draft, setDraft] = useState<ComponentDefinition>(),
    [assets, setAssets] = useState<Record<string, string>>({}),
    [selectedIds, setSelectedIds] = useState<string[]>([]),
    [error, setError] = useState('');
  const [popupSettings, setPopupSettings] = useState<{
    pageId?: string;
    assetId?: string;
    popup?: PopupOptions;
  }>({ pageId: state.slideId });
  const [source, setSource] = useState(''),
    [target, setTarget] = useState(''),
    [action, setAction] = useState('toggleVisibility');
  const [event, setEvent] = useState<'click' | 'init'>('click'),
    [slideTarget, setSlideTarget] = useState(state.slideId);
  const labels: Record<string, string> = {
    'props.text': '文字',
    'props.color': '文字颜色',
    'props.fill': '填充色',
    'props.assetId': '图片',
    'props.fit': '图片适配',
    'props.fontSize': '字号',
    x: '横向位置',
    y: '纵向位置',
    width: '宽度',
    height: '高度',
    rotation: '旋转',
    opacity: '透明度',
    visible: '显示',
  };
  const begin = () => {
    try {
      const items = currentSlide(state).elements.filter((e) => state.selection.includes(e.id));
      if (!items.length || items.some((e) => e.locked)) throw Error('请选择未锁定的普通对象或组合');
      if (items.length === 1 && items[0].type === 'component') {
        const d = structuredClone(definitionFor(state.project, items[0]));
        const values = parameters(d, instanceData(items[0]).overrides, state.project);
        for (const p of d.parameters) p.default = structuredClone(values[p.key]);
        d.componentId = 'user.' + crypto.randomUUID();
        d.name += ' 副本';
        setDraft(d);
        setAssets(
          Object.fromEntries([...referencedAssets(d)].map((id) => [id, state.project.assets[id]])),
        );
        setSelectedIds([items[0].id]);
        setSource(d.elements[0]?.id ?? '');
        setTarget(d.elements[0]?.id ?? '');
        setError('编辑定义副本；保存只替换当前实例。');
        return;
      }
      if (
        items.some(
          (e) =>
            !['text', 'image', 'rectangle', 'ellipse', 'line', 'arrow', 'component'].includes(
              e.type,
            ),
        )
      )
        throw Error('当前创建器仅接受基础对象；嵌套组件尚未开放');
      const x = Math.min(...items.map((e) => e.x)),
        y = Math.min(...items.map((e) => e.y)),
        elements = structuredClone(items),
        images: Record<string, string> = {};
      for (const [i, e] of elements.entries()) {
        e.x -= x;
        e.y -= y;
        e.zIndex = i;
        delete e.groupId;
        if (e.type === 'image') {
          const id = e.props.assetId ?? 'image-' + crypto.randomUUID();
          images[id] = e.props.src!;
          e.props.assetId = id;
          delete e.props.src;
        }
        if (
          (e.action && e.action.type !== 'none') ||
          (e.groupAction && e.groupAction.type !== 'none')
        )
          throw Error('此选择含页面动作，请先清除并在组件事件表重新指定');
      }
      setDraft({
        componentSchemaVersion: '1.0.0',
        componentId: 'user.' + crypto.randomUUID(),
        componentVersion: '1.0.0',
        componentKind: 'composite',
        name: '我的组合组件',
        description: '',
        tags: [],
        size: {
          width: Math.max(...items.map((e) => e.x + e.width)) - x,
          height: Math.max(...items.map((e) => e.y + e.height)) - y,
        },
        elements,
        parameters: [],
        bindings: [],
        states: [],
        interactions: [],
        definitions: Object.fromEntries(
          items
            .filter((e) => e.type === 'component')
            .map((e) => [
              instanceData(e).definitionId,
              structuredClone(definitionFor(state.project, e)),
            ]),
        ),
      });
      for (const e of items.filter((e) => e.type === 'component'))
        for (const id of referencedAssets(definitionFor(state.project, e)))
          images[id] = state.project.assets[id];
      setAssets(images);
      setSelectedIds(items.map((e) => e.id));
      setSource(elements[0].id);
      setTarget(elements[0].id);
      setError('');
    } catch (e) {
      setError(String(e));
    }
  };
  const save = async () => {
    if (!draft) return;
    try {
      const p = { ...state.project, assets: { ...state.project.assets, ...assets } };
      validateDefinition(draft, p);
      const c = {
        id: 'component.instantiate',
        definition: draft,
        assets,
        slideId: state.slideId,
        replaceIds: selectedIds,
      };
      const result = executeComponentCommand(c, {
        project: state.project,
        permissions: ['edit'],
        revision: 0,
      });
      if (!result.ok) throw Error(result.error.message);
      await writeLibrary(crypto.randomUUID(), { definition: draft, assets, source: 'mine' });
      dispatch({ type: 'component.command', command: c });
      setDraft(undefined);
      onSaved();
    } catch (e) {
      setError(String(e));
    }
  };
  return (
    <>
      <button disabled={!state.selection.length} onClick={begin}>
        创建组件 / 编辑定义副本
      </button>
      {draft && (
        <fieldset>
          <legend>创建可配置组件</legend>
          <label>
            组件名称
            <input
              aria-label="新组件名称"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
          </label>
          <label>
            说明
            <textarea
              value={draft.description}
              onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            />
          </label>
          <label>
            标签
            <input
              value={draft.tags.join(',')}
              onChange={(e) =>
                setDraft({ ...draft, tags: e.target.value.split(',').filter(Boolean) })
              }
            />
          </label>
          <p>选择对教师开放的属性。参数名称可修改；同一主题色可绑定多个对象。</p>
          {draft.elements.map((e) => (
            <fieldset key={e.id}>
              <legend>{objectLabel(e, draft.elements)}</legend>
              {[
                ...(e.type === 'text'
                  ? ['props.text', 'props.color', 'props.fontSize']
                  : e.type === 'image'
                    ? ['props.assetId', 'props.fit']
                    : e.type === 'component'
                      ? []
                      : ['props.fill']),
                'x',
                'y',
                'width',
                'height',
                'rotation',
                'opacity',
                'visible',
              ].map((path) => {
                const b = draft.bindings.find(
                  (b) => b.target.elementId === e.id && b.target.path === path,
                );
                const key = b?.parameter ?? 'parameter-' + e.id;
                const parameter = draft.parameters.find((p) => p.key === key);
                return (
                  <div key={path}>
                    <label>
                      <input
                        type="checkbox"
                        checked={!!b}
                        onChange={(event) => {
                          if (event.target.checked) {
                            const type = path === 'props.text' ? 'longText' : bindingTypes[path][0];
                            const key = 'parameter-' + crypto.randomUUID();
                            setDraft({
                              ...draft,
                              parameters: [
                                ...draft.parameters,
                                {
                                  key,
                                  label: labels[path],
                                  type,
                                  default:
                                    path === 'props.fit'
                                      ? (e.props.fit ?? 'contain')
                                      : path.startsWith('props.')
                                        ? e.props[path.slice(6)]
                                        : (e as unknown as Record<string, unknown>)[path],
                                  ...(type === 'enum' ? { options: ['contain', 'cover'] } : {}),
                                  ...(type === 'number'
                                    ? {
                                        min:
                                          path === 'opacity'
                                            ? 0
                                            : path === 'props.fontSize'
                                              ? 8
                                              : ['width', 'height'].includes(path)
                                                ? 1
                                                : -100000,
                                        max:
                                          path === 'opacity'
                                            ? 1
                                            : path === 'props.fontSize'
                                              ? 240
                                              : 10000,
                                      }
                                    : {}),
                                },
                              ],
                              bindings: [
                                ...draft.bindings,
                                { parameter: key, target: { elementId: e.id, path } },
                              ],
                            });
                          } else
                            setDraft({
                              ...draft,
                              bindings: draft.bindings.filter((x) => x !== b),
                              parameters: draft.parameters.filter(
                                (p) =>
                                  p.key !== b!.parameter ||
                                  draft.bindings.some((x) => x !== b && x.parameter === p.key),
                              ),
                            });
                        }}
                      />
                      {labels[path]}
                    </label>
                    {parameter && (
                      <>
                        <input
                          aria-label={'参数名称 ' + parameter.key}
                          value={parameter.label}
                          onChange={(ev) =>
                            setDraft({
                              ...draft,
                              parameters: draft.parameters.map((p) =>
                                p === parameter ? { ...p, label: ev.target.value } : p,
                              ),
                            })
                          }
                        />
                        {['shortText', 'longText'].includes(parameter.type) && (
                          <select
                            aria-label="文字参数类型"
                            value={parameter.type}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                parameters: draft.parameters.map((p) =>
                                  p === parameter
                                    ? { ...p, type: e.target.value as 'shortText' | 'longText' }
                                    : p,
                                ),
                              })
                            }
                          >
                            <option value="shortText">短文本</option>
                            <option value="longText">多行文本</option>
                          </select>
                        )}
                        {parameter.type === 'color' && (
                          <button
                            onClick={() =>
                              setDraft({
                                ...draft,
                                bindings: [
                                  ...draft.bindings.filter((x) => x.parameter !== key),
                                  ...draft.elements
                                    .filter((e) =>
                                      ['rectangle', 'ellipse', 'text'].includes(e.type),
                                    )
                                    .map((e) => ({
                                      parameter: key,
                                      target: {
                                        elementId: e.id,
                                        path: e.type === 'text' ? 'props.color' : 'props.fill',
                                      },
                                    })),
                                ],
                              })
                            }
                          >
                            绑定为全组件主题色
                          </button>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </fieldset>
          ))}
          <h4>事件 → 动作</h4>
          <label>
            事件
            <select value={event} onChange={(e) => setEvent(e.target.value as 'click' | 'init')}>
              <option value="click">点击</option>
              <option value="init">组件初始化</option>
            </select>
          </label>
          <label>
            点击对象
            <select value={source} onChange={(e) => setSource(e.target.value)}>
              {draft.elements.map((e) => (
                <option key={e.id} value={e.id}>
                  {objectLabel(e, draft.elements)}
                </option>
              ))}
            </select>
          </label>
          <select aria-label="组件动作" value={action} onChange={(e) => setAction(e.target.value)}>
            <option value="toggleVisibility">切换显示</option>
            <option value="show">显示</option>
            <option value="hide">隐藏</option>
            <option value="playAnimation">播放动画</option>
            <option value="navigateSlide">跳转页面</option>
            <option value="showMedia">弹窗显示媒体</option>
            <option value="showPage">弹窗显示页面</option>
            <option value="toggleState">切换隐藏/显示状态</option>
          </select>
          <select
            aria-label="组件动作目标"
            value={target}
            onChange={(e) => setTarget(e.target.value)}
          >
            {draft.elements.map((e) => (
              <option key={e.id} value={e.id}>
                {objectLabel(e, draft.elements)}
              </option>
            ))}
          </select>
          {(action === 'showMedia' || action === 'showPage') && (
            <PopupTargetFields
              project={state.project}
              type={action === 'showMedia' ? 'media' : 'pagePopup'}
              {...popupSettings}
              onChange={(v) => setPopupSettings({ ...popupSettings, ...v })}
            />
          )}
          {action === 'navigateSlide' && (
            <select
              aria-label="交互跳转页面"
              value={slideTarget}
              onChange={(e) => setSlideTarget(e.target.value)}
            >
              {state.project.slides.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          )}
          <button
            onClick={() => {
              let a: ComponentAction;
              let states = draft.states,
                initialState = draft.initialState;
              if (action === 'navigateSlide') {
                if (event === 'init') {
                  setError('初始化事件禁止跳转');
                  return;
                }
                const key = 'page-' + crypto.randomUUID();
                setDraft({
                  ...draft,
                  parameters: [
                    ...draft.parameters,
                    { key, label: '跳转目标', type: 'slideTarget', default: slideTarget },
                  ],
                  interactions: [
                    ...draft.interactions,
                    {
                      id: 'event-' + crypto.randomUUID(),
                      source: { event, elementId: source },
                      actions: [{ type: 'navigateSlide', parameter: key }],
                    },
                  ],
                });
                return;
              }
              if (action === 'showMedia' || action === 'showPage') {
                if (action === 'showMedia' && !state.project.assets[popupSettings.assetId ?? '']) {
                  setError('请选择媒体');
                  return;
                }
                a =
                  action === 'showMedia'
                    ? {
                        type: 'showMedia',
                        assetId: popupSettings.assetId!,
                        popup: popupSettings.popup,
                      }
                    : {
                        type: 'showPage',
                        targetSlideId: popupSettings.pageId ?? state.slideId,
                        popup: popupSettings.popup,
                      };
                if (action === 'showMedia')
                  setAssets({
                    ...assets,
                    [popupSettings.assetId!]: state.project.assets[popupSettings.assetId!],
                  });
              } else if (action === 'toggleState') {
                const hide = 'hidden-' + target,
                  show = 'shown-' + target;
                states = [
                  ...states.filter((s) => ![hide, show].includes(s.id)),
                  { id: hide, overrides: [{ elementId: target, path: 'visible', value: false }] },
                  { id: show, overrides: [{ elementId: target, path: 'visible', value: true }] },
                ];
                initialState = hide;
                a = { type: 'toggleState', states: [hide, show] };
              } else if (action === 'playAnimation') {
                const id = draft.elements.find((e) => e.id === target)?.animations?.[0]?.id;
                if (!id) {
                  setError('目标对象没有动画');
                  return;
                }
                a = { type: 'playAnimation', animationId: id };
              } else
                a = {
                  type: action as 'show' | 'hide' | 'toggleVisibility',
                  targetElementId: target,
                };
              setDraft({
                ...draft,
                states,
                initialState,
                interactions: [
                  ...draft.interactions,
                  {
                    id: 'event-' + crypto.randomUUID(),
                    source: { event, elementId: source },
                    actions: [a],
                  },
                ],
              });
            }}
          >
            添加交互
          </button>
          {draft.interactions.map((r) => (
            <div key={r.id}>
              {draft.elements.find((e) => e.id === r.source.elementId)
                ? objectLabel(
                    draft.elements.find((e) => e.id === r.source.elementId)!,
                    draft.elements,
                  )
                : '组件初始化'}{' '}
              →{' '}
              {r.actions
                .map(
                  (a) =>
                    (
                      ({
                        show: '显示',
                        hide: '隐藏',
                        toggleVisibility: '切换显示',
                        playAnimation: '播放动画',
                        navigateSlide: '跳转页面',
                        showMedia: '媒体弹窗',
                        showPage: '页面弹窗',
                        toggleState: '切换状态',
                        setState: '设置状态',
                        updateData: '修改变量',
                        timerStart: '开始计时',
                        timerPause: '暂停计时',
                        timerReset: '重置计时',
                        playAudio: '播放音频',
                      }) as Record<string, string>
                    )[a.type] ?? '组件动作',
                )
                .join('、')}
              <button
                onClick={() =>
                  setDraft({
                    ...draft,
                    interactions: draft.interactions.filter((x) => x.id !== r.id),
                  })
                }
              >
                删除交互
              </button>
            </div>
          ))}
          <button onClick={() => void save()}>保存组件并替换所选对象</button>
          <button onClick={() => setDraft(undefined)}>取消创建组件</button>
        </fieldset>
      )}
      <p role="status">{error}</p>
    </>
  );
}
