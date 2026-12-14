import { HtmlResourceRepair } from './HtmlResourceRepair';
import { bilibiliPlayerURL } from './webLinks';
import { DataEditor } from '../dataWidgets/DataEditor';
import { PopupFields } from '../PopupFields';
import type { ComponentAppearance } from '../componentAppearance';
import { ComponentAppearanceEditor } from '../ComponentAppearanceEditor';
import { useEffect, useState, type Dispatch } from 'react';
import type { CanvasElement, Project } from '../model';
import type { Action, Patch } from '../store';
import { widgetNames, validateWidget, type TeachingWidget } from './widgets';
import { dataURL } from '../projectValidation';
import { resourceLabel } from '../displayNames';
import { importWebPackage } from './webPackage';
import { webFrameLayout } from './webFrame';
import { NumberField } from '../NumberField';
export function WidgetProperties({
  element,
  project,
  patch,
  dispatch,
  onAppearance,
}: {
  element: CanvasElement;
  project: Project;
  patch: (p: Patch[]) => void;
  dispatch: Dispatch<Action>;
  onAppearance?: (appearance: ComponentAppearance | undefined, widget: TeachingWidget) => Promise<void>;
}) {
  const w = element.props.teachingWidget!;
  const webFrame = w.kind === 'web' ? webFrameLayout(w) : undefined;
  const [error, setError] = useState('');
  const [webEntry, setWebEntry] = useState('');
  const [appearanceOpen, setAppearanceOpen] = useState(false);
  const [urlDraft, setUrlDraft] = useState(w.url ?? '');
  useEffect(() => setUrlDraft(w.url ?? ''), [w.url, element.id]);
  const commitURL = () => {
    try {
      const url = urlDraft.trim();
      if (url === (w.url ?? '')) return;
      validateWidget({ ...w, url });
      update({ url, assetId: undefined });
      setError('');
    } catch (e) {
      setError(String(e));
    }
  };
  const [presetName, setPresetName] = useState(w.title);
  const update = (v: Partial<TeachingWidget>) =>
    patch([{ id: element.id, props: { teachingWidget: { ...w, ...v } } }]);
  const saveAppearance = async (appearance: ComponentAppearance | undefined, editedWidget: TeachingWidget) => {
    const rows = await readLibrary(),
      mine = rows.find(
        (r) => r.id === element.props.myComponentLibraryId && r.entry.source === 'mine',
      );
    const next = {
      ...editedWidget,
      appearance,
      ...(appearance
        ? {
            showTitle: appearance.parts.title?.visible !== false,
            showDescription: appearance.parts.description?.visible !== false,
          }
        : {}),
    };
    const definition = structuredClone(
      mine?.entry.definition ??
        teachingDefinitions().find(
          (d) => (d.parameters[0].default as TeachingWidget).kind === w.kind,
        )!,
    );
    if (!mine) {
      definition.componentId = 'user.' + crypto.randomUUID();
      definition.name = w.title + '（自定义）';
    } else {
      const v = definition.componentVersion.split('.').map(Number);
      definition.componentVersion = `${v[0] || 1}.${v[1] || 0}.${(v[2] || 0) + 1}`;
    }
    definition.parameters[0].default = next;
    definition.size = appearance?.size ?? { width: element.width, height: element.height };
    const id = mine?.id ?? crypto.randomUUID();
    await writeLibrary(id, {
      definition,
      source: 'mine',
      assets: Object.fromEntries(
        [w.assetId, w.speechModelAssetId]
          .filter((id): id is string => !!id)
          .map((id) => [id, project.assets[id]]),
      ),
    });
    patch([
      {
        id: element.id,
        ...(appearance?.size ?? {}),
        props: { teachingWidget: next, myComponentLibraryId: id },
      },
    ]);
    setError('已保存到我的控件，原默认设置保持不变');
  };
  if (w.kind === 'table' || w.kind === 'chart')
    return <DataEditor element={element} project={project} onApply={(v) => update(v)} />;
  return (
    <details open className="widget-settings">
      <summary>{widgetNames[w.kind]}设置</summary>
      <button disabled={element.locked} onClick={() => setAppearanceOpen(true)}>编辑组件外观与布局</button>
      {appearanceOpen && (
        <ComponentAppearanceEditor
          project={project}
          element={element}
          widget={w}
          onClose={() => setAppearanceOpen(false)}
          onApply={(appearance, _resources, _text, editedWidget) =>
            (onAppearance ?? saveAppearance)(appearance, editedWidget ?? w)}
        />
      )}

      {webFrame && (
        <fieldset disabled={element.locked}>
          <legend>网页外框</legend>
          <label>
            <input
              type="checkbox"
              checked={webFrame.hidden}
              onChange={e => update({ hideWebFrame: e.target.checked })}
            />
            隐藏网页外框
          </label>
          {webFrame.hidden ? (
            <small>网页铺满组件，暂时隐藏外框、标题和说明。取消勾选可恢复。</small>
          ) : (
            <>
              <NumberField label="四周留白（像素）" min={0} max={1000}
                value={webFrame.padding} onChange={webFramePadding => update({ hideWebFrame: false, webFramePadding })} />
              <NumberField label="边线粗细（像素）" min={0} max={1000}
                value={webFrame.border} onChange={webFrameBorder => update({ hideWebFrame: false, webFrameBorder })} />
            </>
          )}
        </fieldset>
      )}
      <label>
        <input
          type="checkbox"
          checked={w.showTitle !== false}
          disabled={webFrame?.hidden}
          onChange={(e) => update({ showTitle: e.target.checked })}
        />
        显示组件标题
      </label>
      <label>
        <input
          type="checkbox"
          checked={w.showDescription !== false}
          disabled={webFrame?.hidden}
          onChange={(e) => update({ showDescription: e.target.checked })}
        />
        显示控件说明
      </label>
      <label>
        组件标题
        <input
          value={w.title}
          maxLength={120}
          onChange={(e) => update({ title: e.target.value })}
        />
      </label>
      {['dialogue', 'tasks'].includes(w.kind) && (
        <>
          <label>
            逐条内容（每行一条）
            <textarea
              value={w.lines.join('\n')}
              rows={6}
              onChange={(e) => update({ lines: e.target.value.split('\n').slice(0, 100) })}
            />
          </label>
          <label>
            <input
              type="checkbox"
              checked={w.typewriter}
              onChange={(e) => update({ typewriter: e.target.checked })}
            />
            逐字显示
          </label>
          <label>
            <input
              type="checkbox"
              checked={w.loop}
              onChange={(e) => update({ loop: e.target.checked })}
            />
            结束后循环
          </label>
        </>
      )}
      {['dialogue', 'tasks', 'media'].includes(w.kind) && (
        <label>
          按钮文字
          <input
            value={w.button}
            maxLength={80}
            onChange={(e) => update({ button: e.target.value })}
          />
        </label>
      )}
      {w.kind === 'eliza' && (
        <>
          <p className="hint">
            从上到下匹配首个关键词，{'{rest}'}表示关键词后面的内容。不使用大模型或网络。
          </p>
          {w.rules.map((r, i) => (
            <details key={i}>
              <summary>
                规则 {i + 1}：{r.keyword}
              </summary>
              <label>
                关键词
                <input
                  value={r.keyword}
                  maxLength={100}
                  onChange={(e) =>
                    update({
                      rules: w.rules.map((r, n) =>
                        n === i ? { ...r, keyword: e.target.value } : r,
                      ),
                    })
                  }
                />
              </label>
              <label>
                回答模板
                <textarea
                  value={r.reply}
                  onChange={(e) =>
                    update({
                      rules: w.rules.map((r, n) => (n === i ? { ...r, reply: e.target.value } : r)),
                    })
                  }
                />
              </label>
              <button onClick={() => update({ rules: w.rules.filter((_, n) => n !== i) })}>
                删除规则
              </button>
            </details>
          ))}
          <button
            disabled={w.rules.length >= 100}
            onClick={() =>
              update({ rules: [...w.rules, { keyword: '新关键词', reply: '请告诉我更多。' }] })
            }
          >
            增加规则
          </button>
          <label>
            默认回答
            <textarea value={w.fallback} onChange={(e) => update({ fallback: e.target.value })} />
          </label>
          <label>
            中文离线模型
            <select
              aria-label="中文离线模型"
              value={w.speechModelAssetId ?? ''}
              onChange={(e) => update({ speechModelAssetId: e.target.value || undefined })}
            >
              <option value="">使用浏览器本机识别</option>
              {Object.entries(project.assets)
                .filter(([, src]) => src.startsWith('data:application/gzip;'))
                .map(([id]) => (
                  <option value={id} key={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
            </select>
          </label>
          <label>
            导入中文模型
            <input
              type="file"
              accept=".gz"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const src = dataURL(new Uint8Array(await file.arrayBuffer()), 'application/gzip');
                  dispatch({
                    type: 'teaching.asset',
                    id: element.id,
                    projectId: project.projectId,
                    src,
                    name: file.name,
                    speech: true,
                  });
                } catch (e) {
                  setError(String(e));
                }
              }}
            />
          </label>
          <p className="hint">
            可选内嵌Vosk中文模型（outputs/lesson-assets/chinese-model.tar.gz）。离线处理，不上传音频。未绑定时使用浏览器本机识别，不支持则保留键盘。
          </p>
        </>
      )}
      {w.kind === 'media' && (
        <PopupFields mediaVolumeEnabled value={w.popup} onChange={(popup) => update({ popup })} />
      )}
      {w.kind === 'media' && (
        <label>
          弹窗素材
          <select
            aria-label="弹窗素材"
            value={w.assetId ?? ''}
            onChange={(e) => update({ assetId: e.target.value || undefined })}
          >
            <option value="">视频占位符</option>
            {Object.entries(project.assets)
              .filter(([, src]) => /^data:(audio|video|image)\//.test(src))
              .map(([id]) => (
                <option value={id} key={id}>
                  {resourceLabel(project, id)}
                </option>
              ))}
          </select>
        </label>
      )}
      {w.kind === 'web' && (
        <>
          <label><input type="checkbox" checked={!!w.autoFitWeb} onChange={e=>update({autoFitWeb:e.target.checked})}/>网页自适应大小</label>
          <small>本地固定尺寸网页按可用空间等比缩小，外部网站按可用窗口排版。</small>
          <label><input type="checkbox" checked={!!w.hideScrollbars} onChange={e=>update({hideScrollbars:e.target.checked})}/>隐藏滚动条（保留滚动）</label>
          <small>本地 HTML 保留滚轮、触摸和键盘滚动。跨域外部网页在普通浏览器中受安全限制；Electron 内浏览模式支持隐藏。</small>
          <label>
            <input
              type="checkbox"
              checked={!!w.allowNavigation}
              onChange={(e) => update({ allowNavigation: e.target.checked })}
            />
            允许控件内浏览
          </label>
          <p className="hint">
            默认关闭。开启后链接在当前控件内打开，本地HTML的新窗口链接也会转为内部跳转。访问外部网站需要网络；不启动系统浏览器。Electron放映中外部网页的新窗口链接及搜索表单也会转为内部跳转；浏览器打开导出HTML时，外部网页的新窗口链接仍可能被沙箱阻止。Electron始终使用隔离的内嵌浏览器，支持地址栏、前进后退与刷新；普通浏览器中的导出HTML仍受网站嵌入限制。
          </p>
          <label>
            离线HTML资源
            <select
              aria-label="离线HTML资源"
              value={w.assetId ?? ''}
              onChange={(e) => update({ assetId: e.target.value || undefined, url: '' })}
            >
              <option value="">未选择</option>
              {Object.entries(project.assets)
                .filter(([, src]) => src.startsWith('data:text/html;'))
                .map(([id]) => (
                  <option value={id} key={id}>
                    {resourceLabel(project, id)}
                  </option>
                ))}
            </select>
          </label>
          <HtmlResourceRepair src={project.assets[w.assetId||'']} onApply={src=>dispatch({type:'teaching.asset',id:element.id,projectId:project.projectId,src,name:project.assetNames?.[w.assetId||'']||'补齐后的网页.html'})}/>
          <label>
            导入HTML或网页ZIP
            <input
              type="file"
              accept=".html,.htm,.zip,text/html,application/zip"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  setError('');
                  if (file.size > 1024 * 1024 * 1024) throw Error('文件超过1024MB');
                  const src = /\.zip$/i.test(file.name)
                    ? (await importWebPackage(file, webEntry.trim() || undefined)).src
                    : dataURL(new Uint8Array(await file.arrayBuffer()), 'text/html');
                  dispatch({
                    type: 'teaching.asset',
                    id: element.id,
                    projectId: project.projectId,
                    src,
                    name: file.name,
                  });
                } catch (error) {
                  setError(String(error));
                }
              }}
            />
          </label>
          <p className="hint">
            HTML在隔离沙箱运行，不能读取课件或API
            Key。支持自含HTML，或带index.html入口及相对图片、样式、脚本和页面链接的ZIP。远程资源会被阻止。网页包不提供服务器后端或Service
            Worker；模块导入、脚本动态生成的相对地址应先由网页作者打包为自含资源。
          </p>
          {bilibiliPlayerURL(urlDraft) && (
            <button
              type="button"
              onClick={() => {
                const url = bilibiliPlayerURL(urlDraft)!;
                setUrlDraft(url);
                update({ url, assetId: undefined, allowNavigation: true });
              }}
            >
              改用B站官方外链播放器（适合HTML导出）
            </button>
          )}
          <label>
            外部网址（需要网络）
            <input
              value={urlDraft}
              onChange={(e) => setUrlDraft(e.target.value)}
              onBlur={commitURL}
              onKeyDown={(e) => {
                if (e.key === 'Enter') commitURL();
              }}
            />
          </label>
        </>
      )}
      {element.type === 'teaching' && (
        <>
          <label>
            预设名称
            <input value={presetName} onChange={(e) => setPresetName(e.target.value)} />
          </label>
          <button
            onClick={async () => {
              try {
                if (!presetName.trim()) throw Error('请输入预设名称');
                const definition = teachingDefinitions().find(
                  (d) => (d.parameters[0].default as TeachingWidget).kind === w.kind,
                )!;
                definition.componentId = 'user.' + crypto.randomUUID();
                definition.name = presetName.trim();
                definition.parameters[0].default = structuredClone(w);
                await writeLibrary(crypto.randomUUID(), {
                  definition,
                  source: 'mine',
                  assets: Object.fromEntries(
                    [w.assetId, w.speechModelAssetId]
                      .filter((id): id is string => !!id)
                      .map((id) => [id, project.assets[id]]),
                  ),
                });
                setError('已保存到我的组件');
              } catch (e) {
                setError(String(e));
              }
            }}
          >
            保存实例为我的组件
          </button>
        </>
      )}
      {error && <p role="status">{error}</p>}
    </details>
  );
}

import { teachingDefinitions } from './componentDefinitions';
import { readLibrary, writeLibrary } from '../components/library';
