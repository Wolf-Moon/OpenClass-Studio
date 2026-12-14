import { openEventEditor } from '../eventEditor';
import { PopupTargetFields } from '../PopupTargetFields';
import type { CanvasElement, Project } from '../model';
import type { Patch } from '../store';
import { objectLabel } from '../displayNames';
import { useState } from 'react';
import { regionsOf, dropIssues } from './dropRegions';
export function DragProperties({
  element,
  project,
  patch,
}: {
  element: CanvasElement;
  project: Project;
  patch: (p: Patch[]) => void;
}) {
  const slide = project.slides.find((s) => s.elements.some((e) => e.id === element.id))!;
  const original = element.playbackDrag;
  const regions = regionsOf(element),
    [selected, setSelected] = useState(0);
  const index = Math.min(selected, Math.max(0, regions.length - 1));
  const d = original?.version === 2 ? { ...original, ...regions[index] } : original;
  const issues = dropIssues(project).filter((p) => p.objectIds[0] === element.id);
  const update = (v: Partial<NonNullable<CanvasElement['playbackDrag']>>) => {
    if (original?.version === 2 && !('pathId' in v) && !('successRule' in v)) {
      const oldTarget = regions[index]?.targetId;
      patch([
        {
          id: element.id,
          playbackDrag: {
            ...original,
            regions: regions.map((r, i) => (i === index ? { ...r, ...v } : r)),
          },
          ...(v.targetId && oldTarget && v.targetId !== oldTarget
            ? {
                eventBindings: element.eventBindings?.map((b) =>
                  b.trigger === 'drop' && b.sourceId === oldTarget
                    ? { ...b, sourceId: v.targetId }
                    : b,
                ),
                dropActions:
                  element.dropActions?.sourceId === oldTarget
                    ? { ...element.dropActions, sourceId: v.targetId }
                    : element.dropActions,
                eventActions:
                  element.eventActions?.trigger === 'drop' &&
                  element.eventActions.sourceId === oldTarget
                    ? { ...element.eventActions, sourceId: v.targetId }
                    : element.eventActions,
              }
            : {}),
        },
      ]);
      return;
    }
    patch([
      {
        id: element.id,
        playbackDrag: { version: 1, snap: true, once: true, action: 'none', ...original, ...v },
      },
    ]);
  };
  return (
    <details>
      <summary>放映拖放</summary>
      <label>
        <input
          type="checkbox"
          checked={!!d}
          onChange={(e) =>
            e.target.checked ? update({}) : patch([{ id: element.id, playbackDrag: undefined }])
          }
        />
        允许放映时拖动
      </label>
      {d && (
        <>
          <label>
            正在编辑投放区域
            <select
              aria-label="正在编辑投放区域"
              value={index}
              onChange={(e) => setSelected(Number(e.target.value))}
            >
              {regions.map((r, i) => (
                <option key={i} value={i}>
                  {i + 1}.{' '}
                  {slide.elements.find((t) => t.id === r.targetId)
                    ? objectLabel(
                        slide.elements.find((t) => t.id === r.targetId)!,
                        slide.elements,
                      )
                    : '请选择区域'}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={
              regions.length >= 32 ||
              !slide.elements.some(
                (t) =>
                  t.id !== element.id && t.visible && !regions.some((r) => r.targetId === t.id),
              )
            }
            onClick={() => {
              const target = slide.elements.find(
                (t) =>
                  t.id !== element.id && t.visible && !regions.some((r) => r.targetId === t.id),
              )!;
              const clean = regions.map(
                ({ targetId, snap, once, success, action, pageId, assetId, popup }) => ({
                  targetId,
                  snap,
                  once,
                  success,
                  action,
                  pageId,
                  assetId,
                  popup,
                }),
              );
              const scoped = (b: import('../mediaEnd').MediaEnd) =>
                b.trigger === 'drop' && !b.sourceId && original?.version === 1
                  ? { ...b, sourceId: original.targetId }
                  : b;
              patch([
                {
                  id: element.id,
                  playbackDrag: {
                    ...original!,
                    version: 2,
                    successRule: 'region',
                    regions: [
                      ...clean,
                      {
                        targetId: target.id,
                        snap: true,
                        once: false,
                        success: 'stay',
                        action: 'none',
                      },
                    ],
                  },
                  eventBindings: element.eventBindings?.map(scoped),
                  eventActions: element.eventActions ? scoped(element.eventActions) : undefined,
                  dropActions:
                    element.dropActions && original?.version === 1
                      ? { ...element.dropActions, trigger: 'drop', sourceId: original.targetId }
                      : element.dropActions,
                },
              ]);
              setSelected(regions.length);
            }}
          >
            添加投放区域
          </button>
          {original?.version === 2 && (
            <button
              onClick={() => {
                const targetId = regions[index]?.targetId;
                patch([
                  {
                    id: element.id,
                    playbackDrag: { ...original, regions: regions.filter((_, i) => i !== index) },
                    eventBindings: element.eventBindings?.filter(
                      (b) => !(b.trigger === 'drop' && b.sourceId === targetId),
                    ),
                    dropActions:
                      element.dropActions?.sourceId === targetId ? undefined : element.dropActions,
                    eventActions:
                      element.eventActions?.trigger === 'drop' &&
                      element.eventActions.sourceId === targetId
                        ? undefined
                        : element.eventActions,
                  },
                ]);
                setSelected(0);
              }}
            >
              删除此投放区域
            </button>
          )}
          {issues.map((p, i) => (
            <p role="alert" key={i}>
              {p.message}。可保存，修复前不能预览或导出。
            </p>
          ))}
          {original?.version === 2 && (
            <button
              disabled={!regions[index]?.targetId || (element.eventBindings?.length ?? 0) >= 128}
              onClick={() =>
                patch([
                  {
                    id: element.id,
                    eventBindings: [
                      ...(element.eventBindings ?? []),
                      {
                        version: 1,
                        trigger: 'drop',
                        sourceId: regions[index].targetId,
                        completion: 'restart',
                        actions: [],
                      },
                    ],
                  },
                ])
              }
            >
              添加本区域事件
            </button>
          )}
          {original?.version === 2 && (
            <p>
              每个区域的触发次数独立。在“事件与多次触发”中选择区域，配置各次投放的序列、链接或弹窗动作。
            </p>
          )}
          {regions.length > 0 && (
            <>
              <label>
                成功后角色状态
                <select
                  aria-label="投放成功状态"
                  value={d.success ?? 'stay'}
                  onChange={(e) =>
                    update({ success: e.target.value as 'stay' | 'return' | 'hide' })
                  }
                >
                  <option value="stay">保持投放位置</option>
                  <option value="return">回到初始位置</option>
                  <option value="hide">隐藏角色</option>
                </select>
              </label>
              <label>
                限制拖动轨迹
                <select
                  aria-label="拖动轨迹"
                  value={d.pathId ?? ''}
                  onChange={(e) => update({ pathId: e.target.value || undefined })}
                >
                  <option value="">自由拖动</option>
                  {slide.elements
                    .filter((e) => e.id !== element.id && e.props.outline?.points)
                    .map((e) => (
                      <option key={e.id} value={e.id}>
                        {objectLabel(e, slide.elements)}
                      </option>
                    ))}
                </select>
              </label>
              {d.pathId && (
                <label>
                  成功判定
                  <select
                    value={d.successRule ?? 'region'}
                    onChange={(e) =>
                      update({ successRule: e.target.value as 'region' | 'endpoint' })
                    }
                  >
                    <option value="region">进入投放区域</option>
                    <option value="endpoint" disabled={regions.length > 1}>
                      到达轨迹末端
                    </option>
                  </select>
                </label>
              )}
              <label>
                投放区域
                <select
                  aria-label="投放区域"
                  value={d.targetId ?? ''}
                  onChange={(e) => update({ targetId: e.target.value })}
                >
                  <option value="">请选择本页对象</option>
                  {slide.elements
                    .filter((e) => e.id !== element.id && e.visible)
                    .map((e, i) => (
                      <option
                        key={e.id}
                        value={e.id}
                        disabled={regions.some((r, i) => i !== index && r.targetId === e.id)}
                      >
                        {objectLabel(e, slide.elements)}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={d.snap}
                  onChange={(e) => update({ snap: e.target.checked })}
                />
                成功后吸附到目标中心
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={d.once}
                  onChange={(e) => update({ once: e.target.checked })}
                />
                {original?.version === 2 ? '此区域只接受一次投放' : '成功后不再拖动'}
              </label>
              <label>
                投放成功动作
                <select
                  aria-label="投放成功动作"
                  value={d.action}
                  onChange={(e) =>
                    update({ action: e.target.value as 'none' | 'page' | 'media' | 'pagePopup' })
                  }
                >
                  <option value="none">保持位置</option>
                  <option value="page">跳到指定页</option>
                  <option value="media">弹窗媒体</option>
                  <option value="pagePopup">弹窗页面</option>
                </select>
              </label>
              {(d.action === 'media' || d.action === 'pagePopup') && (
                <PopupTargetFields
                  project={project}
                  type={d.action}
                  pageId={d.pageId}
                  assetId={d.assetId}
                  popup={d.popup}
                  onChange={update}
                />
              )}
              {d.action === 'page' && (
                <label>
                  投放跳转页面
                  <select
                    aria-label="投放跳转页面"
                    value={d.pageId ?? ''}
                    onChange={(e) => update({ pageId: e.target.value || undefined })}
                  >
                    <option value="">请选择</option>
                    {project.slides.map((s, i) => (
                      <option value={s.id} key={s.id}>
                        {i + 1}. {s.name}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <button onClick={() => openEventEditor({elementId:element.id,trigger:'drop'})}>编辑拖放触发动作</button>
            </>
          )}
          <p className="hint">
            将对象中心放入目标的矩形区域（随目标旋转，不按图形透明轮廓）后松手。区域不能重叠，边界接触允许；放错或按Esc取消回到拖动前位置。重新进入页面重置次数。拖放源暂用未分组、未旋转的文字、图片或形状，可带动画和点击交互。
          </p>
        </>
      )}
    </details>
  );
}
