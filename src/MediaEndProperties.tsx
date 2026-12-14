import { dataDefaults } from './DataValueEditor';
import { VariableActionEditor } from './VariableActionEditor';
import { PopupFields } from './PopupFields';
import { useState } from 'react';
import type { CanvasElement, Project } from './model';
import type { MediaEndAction } from './mediaEnd';
import { resourceLabel, objectLabel, animationLabel } from './displayNames';
import { modelViewsFor, modelActionsFor } from './components/modelViews';
export function MediaEndProperties({
  element,
  project,
  onChange,
  clickTrigger = false,
  triggerLabel,
}: {
  clickTrigger?: boolean;
  triggerLabel?: string;
  element: CanvasElement;
  project: Project;
  onChange: (actions: MediaEndAction[]) => void;
}) {
  const actions = element.mediaEnd?.actions ?? [],
    slide =
      project.slides.find((s) => s.elements.some((e) => e.id === element.id)) ?? project.slides[0];
  const [kind, setKind] = useState<MediaEndAction['type']>('animation');
  const media = Object.keys(project.assets).filter((id) =>
    /^data:(audio|video|image)\//.test(project.assets[id]),
  );
  const update = (i: number, a: MediaEndAction) =>
    onChange(actions.map((v, n) => (n === i ? a : v)));
  const names = {
    modelView: '控制 3D 观察台',
    animation: '动画序列',
    sequence: '跨对象子序列',
    updateData: '修改变量/列表/字典',
    resetPage: '重置当前页',
    previous:'上一页', next:'下一页', back:'返回跳转来源',
    show: '显示对象',
    hide: '隐藏对象',
    toggle: '切换显隐',
    media: '媒体弹窗',
    page: '跳转页面',
    pagePopup: '弹窗展示页面',
    url: '打开外部网页',
  };
  return (
    <details>
      <summary>{triggerLabel ?? (clickTrigger ? '点击数据后的动作' : '播放完成后的动作')}</summary>
      <p>
        {triggerLabel
          ? triggerLabel === '本次触发动作'
            ? '本次事件依次执行以下动作。'
            : '投放成功后按顺序执行，不改变拖放位置设置。'
          : clickTrigger
            ? '点击所选单元格或数据点后按顺序执行。'
            : '仅在音视频自然播放结束时执行。'}
        动画序列播放完再继续；弹窗关闭后继续。
      </p>
      {actions.map((a, i) => (
        <fieldset key={i}>
          <legend>
            {i + 1}. {names[a.type]}
          </legend>
          {['media', 'pagePopup'].includes(a.type) && (
            <PopupFields mediaVolumeEnabled={a.type === 'media'} value={a.popup} onChange={(popup) => update(i, { ...a, popup })} />
          )}
          {'targetId' in a && (
            <label>
              目标
              <select
                aria-label={'结束动作目标 ' + (i + 1)}
                value={a.targetId}
                onChange={(e) =>
                  update(i, {
                    ...a,
                    targetId: e.target.value,
                    ...(a.type === 'modelView' ? { viewId:'home' } : {}),
                    ...(a.type === 'animation' ? { animationIds: [] } : {}),
                  })
                }
              >
                <option value="">请选择</option>
                {(a.type === 'page' || a.type === 'pagePopup'
                  ? project.slides
                  : slide.elements.filter((e) => a.type === 'modelView' ? modelViewsFor(project,e).length : a.type !== 'animation' || e.animations?.length)
                ).map((e) => (
                  <option key={e.id} value={e.id}>
                    {'elements' in e ? e.name : objectLabel(e, slide.elements)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {a.type === 'modelView' && <label>观察点或运动
            <select value={a.viewId} onChange={e=>update(i,{...a,viewId:e.target.value})}>
              {Object.entries(modelActionsFor(project,slide.elements.find(e=>e.id===a.targetId)).reduce<Record<string,{id:string;name:string}[]>>((groups,v)=>{
                const group=v.id.startsWith('scene:clip-')?'部件运动':v.id.startsWith('scene:')?'场景控制':'观察点';
                (groups[group]??=[]).push(v);return groups;
              },{})).map(([label,items])=><optgroup key={label} label={label}>{items?.map(v=><option key={v.id} value={v.id}>{v.name}</option>)}</optgroup>)}
            </select></label>}
          {a.type === 'updateData' && (
            <VariableActionEditor
              action={a}
              onChange={(v) => update(i, v)}
              variables={[
                ...(project.variables ?? []).map((v) => ({
                  ...v,
                  name: 'global.' + v.name,
                  label: '全局 · ' + v.name,
                })),
                ...(slide.variables ?? []).map((v) => ({
                  ...v,
                  name: 'page.' + v.name,
                  label: '本页 · ' + v.name,
                })),
              ]}
            />
          )}
          {a.type === 'sequence' && (
            <label>
              子序列
              <select
                value={a.sequenceId}
                onChange={(e) => update(i, { ...a, sequenceId: e.target.value })}
              >
                <option value="">请选择</option>
                {slide.sequences?.sub.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
          )}
          {a.type === 'animation' && (
            <>
              <p>按勾选顺序播放；取消后重新勾选可调整顺序。</p>
              {slide.elements
                .find((e) => e.id === a.targetId)
                ?.animations?.map((n) => (
                  <label key={n.id}>
                    <input
                      type="checkbox"
                      checked={a.animationIds.includes(n.id)}
                      onChange={(e) =>
                        update(i, {
                          ...a,
                          animationIds: e.target.checked
                            ? [...a.animationIds, n.id]
                            : a.animationIds.filter((id) => id !== n.id),
                        })
                      }
                    />
                    {animationLabel(
                      n,
                      slide.elements.find((e) => e.id === a.targetId)!.animations!,
                    )}
                    {a.animationIds.includes(n.id)
                      ? '（' + (a.animationIds.indexOf(n.id) + 1) + '）'
                      : ''}
                  </label>
                ))}
            </>
          )}
          {a.type === 'media' && (
            <label>
              弹窗素材
              <select
                aria-label={'结束弹窗素材 ' + (i + 1)}
                value={a.assetId}
                onChange={(e) => update(i, { ...a, assetId: e.target.value })}
              >
                <option value="">请选择素材</option>
                {media.map((id) => (
                  <option key={id} value={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
              </select>
            </label>
          )}
          {a.type === 'url' && (
            <label>
              网页地址
              <input
                aria-label={'结束网页地址 ' + (i + 1)}
                defaultValue={a.url}
                onBlur={(e) => {
                  if (/^https?:\/\//i.test(e.target.value))
                    update(i, { ...a, url: e.target.value });
                  else e.target.value = a.url;
                }}
              />
            </label>
          )}
          <button
            disabled={i === 0}
            onClick={() => {
              const next = [...actions];
              [next[i - 1], next[i]] = [next[i], next[i - 1]];
              onChange(next);
            }}
          >
            上移
          </button>
          <button onClick={() => onChange(actions.filter((_, n) => n !== i))}>
            删除动作 {i + 1}
          </button>
        </fieldset>
      ))}
      <label>
        {triggerLabel === '本次触发动作' ? '新增动作' : '新增结束动作'}
        <select
          aria-label={triggerLabel === '本次触发动作' ? '新增动作' : '新增结束动作'}
          value={kind}
          onChange={(e) => setKind(e.target.value as typeof kind)}
        >
          {Object.entries(names).map(([k, n]) => (
            <option key={k} value={k}>
              {n}
            </option>
          ))}
        </select>
      </label>
      {kind === 'updateData' && !project.variables?.length && !slide.variables?.length && (
        <p>请先在“全局与页面变量”中添加变量。</p>
      )}
      <button
        disabled={
          actions.length >= 32 ||
          (kind === 'modelView' && !slide.elements.some(e=>modelViewsFor(project,e).length)) ||
          (kind === 'updateData' && !project.variables?.length && !slide.variables?.length)
        }
        onClick={() => {
          let a: MediaEndAction;
          if (kind === 'animation')
            a = {
              type: kind,
              targetId: slide.elements.find((e) => e.animations?.length)?.id ?? '',
              animationIds: [],
            };
          else if (kind === 'resetPage'||kind==='previous'||kind==='next'||kind==='back') a = { type: kind };
          else if (kind === 'updateData')
            a = {
              type: kind,
              variable: slide.variables?.length
                ? 'page.' + slide.variables[0].name
                : project.variables?.length
                  ? 'global.' + project.variables[0].name
                  : '',
              operation: 'set',
              value: { literal: 0 },
            };
          else if (kind === 'sequence')
            a = { type: kind, sequenceId: slide.sequences?.sub[0]?.id ?? '' };
          else if (kind === 'modelView') a = {type:kind, targetId:slide.elements.find(e=>modelViewsFor(project,e).length)!.id, viewId:'home'};
          else if (kind === 'media') a = { type: kind, assetId: media[0] ?? '' };
          else if (kind === 'url') a = { type: kind, url: 'https://example.com' };
          else
            a = {
              type: kind,
              targetId:
                kind === 'page' || kind === 'pagePopup'
                  ? project.slides[0].id
                  : (slide.elements.find((e) => e.id !== element.id)?.id ?? ''),
            };
          onChange([...actions, a]);
        }}
      >
        {triggerLabel === '本次触发动作' ? '添加动作' : '添加结束动作'}
      </button>
    </details>
  );
}
