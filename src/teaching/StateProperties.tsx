import { PopupTargetFields } from '../PopupTargetFields';
import type { CanvasElement, Project } from '../model';
import type { Patch } from '../store';
import { objectLabel } from '../displayNames';
import type { TeachingState, TeachingAction } from './stateModel';

export function StateProperties({
  element,
  project,
  patch,
}: {
  element: CanvasElement;
  project: Project;
  patch: (p: Patch[]) => void;
}) {
  const state = element.teachingState;
  const slide = project.slides.find((s) => s.elements.some((e) => e.id === element.id))!;
  const update = (value: Partial<TeachingState>) =>
    patch([
      {
        id: element.id,
        teachingState: {
          version: 1,
          initiallyHidden: false,
          event: 'none',
          once: true,
          actions: [],
          ...state,
          ...value,
        },
      },
    ]);
  const updateAction = (index: number, value: TeachingAction) =>
    update({ actions: state!.actions.map((a, i) => (i === index ? value : a)) });
  const variables = [
    ...new Set(
      slide.elements
        .flatMap((e) => [
          e.teachingState?.condition?.variable,
          ...(e.teachingState?.actions.flatMap((a) => (a.type === 'set' ? [a.variable] : [])) ??
            []),
        ])
        .filter(Boolean),
    ),
  ];
  return (
    <details>
      <summary>旧版条件兼容设置</summary>
      <label>
        <input
          type="checkbox"
          checked={!!state}
          onChange={(e) =>
            e.target.checked ? update({}) : patch([{ id: element.id, teachingState: undefined }])
          }
        />
        启用教学状态
      </label>
      {state && (
        <>
          <p className="hint">
            本页变量初值均为0。同名变量共享，离开后重新进入或执行重置时归零，拖放位置也恢复。编辑画布始终显示对象；初始隐藏仅在放映生效。
          </p>
          <label>
            <input
              type="checkbox"
              checked={state.initiallyHidden}
              onChange={(e) => update({ initiallyHidden: e.target.checked })}
            />
            放映初始隐藏
          </label>
          <label>
            教学触发方式
            <select
              aria-label="教学触发方式"
              value={state.event}
              onChange={(e) => update({ event: e.target.value as TeachingState['event'] })}
            >
              <option value="none">仅设置初始状态</option>
              <option value="click">点击此对象</option>
              <option value="drop">此对象投放成功</option>
            </select>
          </label>
          {state.event !== 'none' && (
            <>
              <label>
                <input
                  type="checkbox"
                  checked={state.once}
                  onChange={(e) => update({ once: e.target.checked })}
                />
                教学动作仅执行一次
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={!!state.condition}
                  onChange={(e) =>
                    update({
                      condition: e.target.checked
                        ? { variable: '步骤', operator: 'eq', value: 0 }
                        : undefined,
                    })
                  }
                />
                要求变量条件
              </label>
              {state.condition && (
                <>
                  <label>
                    条件变量
                    <input
                      maxLength={128}
                      value={state.condition.variable}
                      onChange={(e) =>
                        update({ condition: { ...state.condition!, variable: e.target.value } })
                      }
                    />
                  </label>
                  <label>
                    比较
                    <select
                      aria-label="比较"
                      value={state.condition.operator}
                      onChange={(e) =>
                        update({
                          condition: {
                            ...state.condition!,
                            operator: e.target.value as 'eq' | 'gte' | 'lte',
                          },
                        })
                      }
                    >
                      <option value="eq">等于</option>
                      <option value="gte">大于等于</option>
                      <option value="lte">小于等于</option>
                    </select>
                  </label>
                  <label>
                    条件数值
                    <input
                      type="number"
                      min={-1000000}
                      max={1000000}
                      value={state.condition.value}
                      onChange={(e) =>
                        update({
                          condition: { ...state.condition!, value: Number(e.target.value) },
                        })
                      }
                    />
                  </label>
                </>
              )}
              {state.actions.map((a, i) => (
                <details key={i} open>
                  <summary>
                    动作 {i + 1} ·{' '}
                    {a.type === 'set'
                      ? '设置变量'
                      : a.type === 'show'
                        ? '显示对象'
                        : a.type === 'hide'
                          ? '隐藏对象'
                          : a.type === 'media'
                            ? '弹窗媒体'
                            : a.type === 'pagePopup'
                              ? '弹窗页面'
                              : '重置本页'}
                  </summary>
                  <label>
                    动作类型
                    <select
                      aria-label="动作类型"
                      value={a.type}
                      onChange={(e) => {
                        const type = e.target.value as TeachingAction['type'];
                        updateAction(
                          i,
                          type === 'media'
                            ? {
                                type,
                                assetId:
                                  Object.keys(project.assets).find((id) =>
                                    /^data:(image|audio|video)\//.test(project.assets[id]),
                                  ) ?? '',
                              }
                            : type === 'pagePopup'
                              ? { type, pageId: project.slides[0].id }
                              : type === 'set'
                                ? { type, variable: '步骤', value: 1 }
                                : type === 'reset'
                                  ? { type }
                                  : { type, targetId: element.id },
                        );
                      }}
                    >
                      <option value="media">弹窗媒体</option>
                      <option value="pagePopup">弹窗页面</option>
                      <option value="set">设置变量</option>
                      <option value="show">显示对象</option>
                      <option value="hide">隐藏对象</option>
                      <option value="reset">重置本页（需单独使用）</option>
                    </select>
                  </label>
                  {(a.type === 'media' || a.type === 'pagePopup') && (
                    <PopupTargetFields
                      project={project}
                      {...a}
                      onChange={(v) => updateAction(i, { ...a, ...v })}
                    />
                  )}
                  {a.type === 'set' ? (
                    <>
                      <label>
                        赋值变量
                        <input
                          maxLength={128}
                          value={a.variable}
                          onChange={(e) => updateAction(i, { ...a, variable: e.target.value })}
                        />
                      </label>
                      <label>
                        赋值数值
                        <input
                          type="number"
                          min={-1000000}
                          max={1000000}
                          value={a.value}
                          onChange={(e) => updateAction(i, { ...a, value: Number(e.target.value) })}
                        />
                      </label>
                    </>
                  ) : 'targetId' in a ? (
                    <label>
                      动作目标
                      <select
                        aria-label="动作目标"
                        value={a.targetId}
                        onChange={(e) => updateAction(i, { ...a, targetId: e.target.value })}
                      >
                        {!slide.elements.some((e) => e.id === a.targetId) && (
                          <option value={a.targetId}>目标已失效，请重新选择</option>
                        )}
                        {slide.elements
                          .filter((e) => e.visible)
                          .map((e, index) => (
                            <option value={e.id} key={e.id}>
                              {objectLabel(e, slide.elements)}
                            </option>
                          ))}
                      </select>
                    </label>
                  ) : null}
                  <button
                    onClick={() =>
                      update({ actions: state.actions.filter((_, index) => index !== i) })
                    }
                  >
                    删除动作 {i + 1}
                  </button>
                </details>
              ))}
              <button
                disabled={
                  state.actions.length >= 32 || state.actions.some((a) => a.type === 'reset')
                }
                onClick={() =>
                  update({
                    actions: [...state.actions, { type: 'set', variable: '步骤', value: 1 }],
                  })
                }
              >
                添加教学动作
              </button>
              <p className="hint">
                动作按顺序执行。条件不满足时拖放回位，点击不执行。变量：
                {variables.join('、') || '尚未使用'}
                。重置恢复整页，包括普通动画；上一页按钮仍先回退普通动画，教学步骤请用重置按钮重演。
              </p>
            </>
          )}
        </>
      )}
    </details>
  );
}
