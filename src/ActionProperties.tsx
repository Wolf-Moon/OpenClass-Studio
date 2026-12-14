import { PopupFields } from './PopupFields';
import { resourceLabel } from './displayNames';
import { useState } from 'react';
import type { CanvasElement, Project } from './model';
import { effectiveAction, validURL, type ObjectAction } from './actions';
import type { Patch } from './store';
import { ClickInteractionProperties } from './ClickInteractionProperties';
import { textInteractionsOf } from './interactions';
export function ActionProperties({
  items,
  project,
  patch,
}: {
  items: CanvasElement[];
  project: Project;
  patch: (p: Patch[]) => void;
}) {
  const [error, setError] = useState(''),
    [url, setURL] = useState('');
  const group =
    items.length > 1 && items[0].groupId && items.every((e) => e.groupId === items[0].groupId);
  if (items.length !== 1 && !group) return null;
  const action = effectiveAction(items[0]) ?? { type: 'none' };
  const change = (a: ObjectAction) =>
    patch(items.map((e) => ({ id: e.id, ...(group ? { groupAction: a } : { action: a }) })));
  return (
    <div>
      <h4>对象动作</h4>
      <label>
        点击动作
        <select
          value={action.type}
          onChange={(e) => {
            const t = e.target.value;
            change(
              t === 'page' || t === 'pagePopup'
                ? { type: t, target: project.slides[0].id }
                : t === 'media'
                  ? {
                      type: t,
                      assetId:
                        Object.keys(project.assets).find((id) =>
                          /^data:(image|audio|video)\//.test(project.assets[id]),
                        ) ?? '',
                    }
                  : t === 'url'
                    ? { type: t, url: 'https://example.com' }
                    : { type: t as 'none' | 'previous' | 'next' | 'back' },
            );
          }}
        >
          <option value="none">无</option>
          <option value="page">跳到指定页</option>
          <option value="pagePopup">弹窗显示其他页面</option>
          <option value="media">弹窗显示媒体</option>
          <option value="previous">上一页</option>
          <option value="next">下一页</option>
          <option value="back">返回跳转来源</option>
          <option value="url">打开外部网页</option>
        </select>
      </label>
      {(action.type === 'page' || action.type === 'pagePopup') && (
        <label>
          目标页面
          <select
            value={action.target}
            onChange={(e) => change({ ...action, target: e.target.value })}
          >
            {!project.slides.some((s) => s.id === action.target) && (
              <option value={action.target}>目标已删除，请修复</option>
            )}
            {project.slides.map((s, i) => (
              <option key={s.id} value={s.id}>
                {i + 1}. {s.name}
              </option>
            ))}
          </select>
        </label>
      )}
      {action.type === 'media' && (
        <label>
          弹窗媒体
          <select
            value={action.assetId}
            onChange={(e) => change({ ...action, assetId: e.target.value })}
          >
            <option value="">请选择</option>
            {Object.keys(project.assets)
              .filter((id) => /^data:(image|audio|video)\//.test(project.assets[id]))
              .map((id) => (
                <option key={id} value={id}>
                  {resourceLabel(project, id)}
                </option>
              ))}
          </select>
        </label>
      )}
      {(action.type === 'media' || action.type === 'pagePopup') && (
        <PopupFields mediaVolumeEnabled={action.type === 'media'} value={action.popup} onChange={(popup) => change({ ...action, popup })} />
      )}
      {action.type === 'url' && (
        <>
          <label>
            网页地址
            <input
              key={items[0].id + action.url}
              defaultValue={action.url}
              onChange={(e) => setURL(e.target.value)}
              onBlur={(e) => {
                try {
                  change({ type: 'url', url: validURL(e.target.value) });
                  setError('');
                } catch (err) {
                  setError(String(err));
                }
              }}
            />
          </label>
          <button
            onClick={() => {
              try {
                const target = validURL(url || action.url);
                if (window.openclass?.openURL) void window.openclass.openURL(target);
                else window.open(target, '_blank', 'noopener,noreferrer');
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            测试链接
          </button>
        </>
      )}
      {error && <p role="alert">{error}</p>}
      {items.length === 1 &&
        textInteractionsOf(items[0]).length > 0 &&
        !['audio', 'video'].includes(items[0].type) && (
          <ClickInteractionProperties
            key={items[0].id}
            element={items[0]}
            project={project}
            patch={patch}
          />
        )}
    </div>
  );
}
