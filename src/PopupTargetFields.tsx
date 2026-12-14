import type { Project } from './model';
import type { PopupOptions } from './popup';
import { PopupFields } from './PopupFields';
import { resourceLabel } from './displayNames';
export function PopupTargetFields({
  project,
  type,
  pageId,
  assetId,
  popup,
  onChange,
}: {
  project: Project;
  type: 'media' | 'pagePopup';
  pageId?: string;
  assetId?: string;
  popup?: PopupOptions;
  onChange: (v: { pageId?: string; assetId?: string; popup?: PopupOptions }) => void;
}) {
  return (
    <>
      {type === 'pagePopup' ? (
        <label>
          弹窗目标页
          <select value={pageId ?? ''} onChange={(e) => onChange({ pageId: e.target.value })}>
            <option value="">请选择</option>
            {project.slides.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <label>
          弹窗媒体
          <select value={assetId ?? ''} onChange={(e) => onChange({ assetId: e.target.value })}>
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
      <PopupFields mediaVolumeEnabled={type === 'media'} value={popup} onChange={(popup) => onChange({ popup })} />
    </>
  );
}
