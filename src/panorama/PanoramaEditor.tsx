import {exportStandalonePanorama,standalonePanoramaWarnings} from './standaloneExport';
import {PanoSequenceFields,PanoEventFields} from './PanoSequenceFields';
import {PanoTimelines,TimelineSelect} from './PanoTimelines';
import {ColorInput} from '../ColorInput';
import { openEventEditor, type EventEditorRequest } from '../eventEditor';
import { VREffectPicker } from './VREffectPicker';
import { defaultEffect } from './advancedModel';
import { VRAdvancedFields, VRVisualFields, VRNumber, VRHotspotBasics, hotspotVisual } from './AdvancedFields';
import { HotspotHandles } from './HotspotHandles';
import { defaultVisual, type PanoVisual } from './advancedModel';
import { namedItemLabel } from '../displayNames';
import { PopupFields } from '../PopupFields';
import { FontSelect } from '../LocalFonts';
import { resourceLabel, objectLabel, animationLabel } from '../displayNames';
import { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import type { Project } from '../model';
import { editTour, validateTour, tourAssets, type Tour, type PanoEdit, type View } from './model';
import { PanoramaSurface } from './PanoramaSurface';
import type { mountPanorama } from './runtime';
import { readLocalAsset } from '../media';
export const panoMarkEvent = 'openclass-panorama-mark';
export type PanoMark = {
  projectId: string;
  elementId: string;
  sceneId: string;
  yaw: number;
  pitch: number;
};
export let lastPanoMark: PanoMark | undefined;
function Field({
  label,
  value,
  onChange,
  type = 'text',
  multiline = false,
  min,
  max,
}: {
  label: string;
  value: string | number;
  onChange: (v: string) => void;
  type?: string;
  multiline?: boolean;
  min?: number;
  max?: number;
}) {
  const Input = multiline ? 'textarea' : 'input';
  const [v, set] = useState(String(value));
  useEffect(() => set(String(value)), [value]);
  return (
    <label>
      {label}
      <Input
        aria-label={label}
        type={type}
        min={min}
        max={max}
        value={v}
        onChange={(e) => set(e.target.value)}
        onBlur={() => {
          let next = v;
          if (type === 'number' && (min !== undefined || max !== undefined)) {
            if (!v.trim() || !Number.isFinite(Number(v))) {
              set(String(value));
              return;
            }
            next = String(Math.max(min ?? -Infinity, Math.min(max ?? Infinity, Number(v))));
            set(next);
          }
          if (next !== String(value)) onChange(next);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && (!multiline || e.ctrlKey)) e.currentTarget.blur();
        }}
      />
    </label>
  );
}
export function PanoramaEditor({
  tour,
  project,
  elementId,
  onChange,
  disabled,
}: {
  tour: Tour;
  project: Project;
  elementId: string;
  onChange: (v: Tour, assets?: Record<string, string>, assetNames?: Record<string, string>) => void;
  disabled?: boolean;
}) {
  const [previewing, setPreviewing] = useState(false);
  const editEvent = (trigger: EventEditorRequest['trigger'], sourceId?: string) => {
    setOpen(false);
    openEventEditor({elementId,trigger,sourceId});
  };
  const [open, setOpen] = useState(false),
    [sceneId, setSceneId] = useState(tour.initialSceneId),
    [hotspotId, setHotspotId] = useState(''),
    [placing, setPlacing] = useState(false),
    [mark, setMark] = useState<View>(),
    [message, setMessage] = useState(''),
    [importing, setImporting] = useState(false),
    [compress, setCompress] = useState(false),
    [resolution, setResolution] = useState(4096),
    [jpegQuality,setJpegQuality] = useState(85);
  const exportStandalone=()=>{
    try{
      const {tour,project}=latest.current;
      const warnings=standalonePanoramaWarnings(tour,project,elementId);
      if(warnings.length&&!window.confirm('独立 HTML 包含本组件的全部场景。以下功能依赖 OpenClass：\n\n'+warnings.join('\n')+'\n\n是否继续导出？'))return;
      const title=project.slides.flatMap(s=>s.elements).find(e=>e.id===elementId)?.name||tour.scenes[0]?.name||'VR全景';
      const html=exportStandalonePanorama(tour,project,title),url=URL.createObjectURL(new Blob([html],{type:'text/html;charset=utf-8'}));
      const link=document.createElement('a');link.href=url;link.download=title.replace(/[<>:"/\\|?*]/g,'_')+'-独立VR.html';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);setMessage('已导出独立 VR HTML，包含全部场景及所需素材。');
    }catch(error){setMessage(String(error));}
  };
  const controller = useRef<ReturnType<typeof mountPanorama> | undefined>(undefined);
  const latest = useRef({ tour, project, onChange });
  latest.current = { tour, project, onChange };
  const scene = tour.scenes.find((s) => s.id === sceneId) ?? tour.scenes[0],
    hotspot = scene.hotspots.find((h) => h.id === hotspotId);
  useEffect(() => {
    if (!tour.scenes.some((s) => s.id === sceneId)) setSceneId(tour.scenes[0].id);
  }, [tour, sceneId]);
  const run = (op: PanoEdit) => {
    try {
      onChange(editTour(tour, op, project));
      setMessage(
        op.action === 'scene.delete'
          ? '场景已删除；请检查指向它的热点并重新选择目标。'
          : '已更新，可撤销',
      );
    } catch (e) {
      setMessage(String(e));
    }
  };
  const update = (patch: Record<string, unknown>) =>
    run({ action: 'scene.update', sceneId: scene.id, patch });
  const hupdate = (patch: Record<string, unknown>) =>
    run({ action: 'hotspot.update', sceneId: scene.id, hotspotId, patch });
  const updateVisual = (patch: Partial<PanoVisual>) => {
    if (!hotspot) return;
    const visual = { ...hotspotVisual(hotspot), ...patch };
    // A zero legacy size hid the entire target. Its dimensions now carry this state.
    hupdate({visual, ...(!hotspot.visual ? {scaleWithZoom: hotspot.scaleWithZoom ?? false} : {}), ...(hotspot.size === 0 && visual.width && visual.height ? {size: 32} : {})});
  };
  const textStyle = hotspot?.textStyle ?? {
    shape: 'rounded',
    opacity: 1,
    color: '#ffffff',
    fontSize: 32 * 0.65,
    bold: false,
    borderWidth: 2,
    borderColor: '#ffffff',
  };
  const styleUpdate = (patch: Record<string, unknown>) =>
    hupdate({ textStyle: { ...textStyle, ...patch } });
  const assets = Object.entries(project.assets).filter(([, src]) =>
    /^data:(image|audio|video)\//.test(src),
  );
  const assetSelect = (
    value: string,
    onSelect: (s: string) => void,
    imageOnly = false,
    label?: string,
    audioOnly = false,
    background = false,
  ) => (
    <select
      aria-label={label ?? (imageOnly ? '全景图片资源' : '热点媒体资源')}
      value={value}
      onChange={(e) => onSelect(e.target.value)}
    >
      <option value="">未绑定</option>
      {assets
        .filter(
          ([, src]) =>
            (!imageOnly || src.startsWith('data:image/')) &&
            (!background || /^data:(image|video)\//.test(src)) &&
            (!audioOnly || src.startsWith('data:audio/')),
        )
        .map(([id]) => (
          <option key={id} value={id}>
            {resourceLabel(project, id)}
          </option>
        ))}
    </select>
  );
  async function importEvent(file:File,eventId:string,field:'assetId'|'narrationAssetId'='assetId'){
    const sid=scene.id,hid=hotspotId;
    try{const data=await readLocalAsset(file);const {project,tour,onChange}=latest.current;const id='asset-'+crypto.randomUUID();const h=tour.scenes.find(s=>s.id===sid)?.hotspots.find(h=>h.id===hid);if(!h)return;
    const next=editTour(tour,{action:'hotspot.update',sceneId:sid,hotspotId:hid,patch:{events:h.events?.map(e=>e.id===eventId?{...e,[field]:id}:e)}},{...project,assets:{...project.assets,[id]:data.src}});onChange(next,{[id]:data.src},{[id]:file.name});}catch(e){setMessage(String(e));}
  }
  async function importFile(
    file: File | undefined,
    forScene: boolean,
    forIcon = false,
    forNarration = false,
  ) {
    if (!file) return;
    const targetScene = scene.id;
    const targetHotspot = hotspotId;
    setImporting(true);
    setMessage('正在导入 ' + file.name + '…');
    try {
      let data;
      const compressImage = forScene && compress && ['image/png','image/jpeg','image/webp'].includes(file.type);
      if (compressImage) {
        if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size > 100 * 1024 * 1024)
          throw Error('压缩输入须为100MB以内JPG/PNG/WebP');
        const url = URL.createObjectURL(file);
        try {
          const img = new Image();
          await new Promise<void>((res, rej) => {
            img.onload = () => res();
            img.onerror = () => rej(Error('图片无法解码'));
            img.src = url;
          });
          const c = document.createElement('canvas');
          c.width = Math.min(resolution, img.width);
          c.height = Math.max(1, Math.round((c.width * img.height) / img.width));
          c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
          data = { src: c.toDataURL('image/jpeg', jpegQuality / 100) };
        } finally {
          URL.revokeObjectURL(url);
        }
      } else {
        data = await readLocalAsset(file);
        if (
          ((forScene && !data.src.startsWith('data:video/')) || (forIcon && !hotspot?.visual)) &&
          (!data.src.startsWith('data:image/') || !('width' in data))
        )
          throw Error('请选择 PNG、JPEG 或 WebP 图片');
      }
      if (forNarration && !data.src.startsWith('data:audio/')) throw Error('请选择音频文件');
      const { project, tour, onChange } = latest.current;
      const id =
          Object.keys(project.assets).find((id) => project.assets[id] === data.src) ??
          'asset-' + crypto.randomUUID(),
        nextProject = { ...project, assets: { ...project.assets, [id]: data.src } };
      const next = editTour(
        tour,
        forScene
          ? { action: 'scene.update', sceneId: targetScene, patch: { assetId: id } }
          : {
              action: 'hotspot.update',
              sceneId: targetScene,
              hotspotId: targetHotspot,
              patch: forNarration
                ? { narrationAssetId: id }
                : forIcon
                  ? { iconAssetId: id, appearance: 'image' }
                  : { assetId: id },
            },
        nextProject,
      );
      const filename =
        compressImage ? file.name.replace(/\.[^.]+$/, '') + '.jpg' : file.name;
      onChange(
        next,
        { [id]: data.src },
        {
          [id]:
            project.assetNames?.[id] && project.assetNames[id] !== id
              ? project.assetNames[id]
              : filename.slice(0, 100),
        },
      );
      setSceneId(targetScene);
      setMessage('素材已绑定，其他场景配置与热点保留');
    } catch (e) {
      setMessage(String(e));
    } finally {
      setImporting(false);
    }
  }
  let issue = '';
  try {
    validateTour(tour, project, true);
  } catch (e) {
    issue = String(e);
  }
  const body = (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="全景内部编辑"
      style={{
        position: 'fixed',
        inset: 20,
        zIndex: 12000,
        background: 'white',
        color: '#17233d',
        padding: 16,
        display: 'grid',
        gridTemplateColumns: 'minmax(0,1fr)',
        gridTemplateRows: 'auto minmax(0,1fr)',
        gap: 16,
        overflow: 'hidden',
      }}
      onPointerDown={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape' && !importing) {
          (document.activeElement as HTMLElement)?.blur();
          setOpen(false);
        }
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <h2 style={{ margin: 0, flex: 1 }}>全景内部编辑</h2>
        <button disabled={importing} onClick={exportStandalone}>导出独立 HTML</button>
        <button disabled={importing} onClick={() => setPreviewing(true)}>
          预览全景与切换
        </button>
        <button disabled={importing} onClick={() => setOpen(false)}>
          完成全景编辑
        </button>
        <button
          aria-label="关闭全景编辑器"
          title="关闭全景编辑器（Esc）"
          disabled={importing}
          onClick={() => setOpen(false)}
        >
          关闭 ×
        </button>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'minmax(300px,1fr) 340px',
          gap: 16,
          minHeight: 0,
          overflow: 'auto',
        }}
      >
        <div style={{ overflow: 'auto', minWidth: 0 }}>
          <p>拖动环顾，滚轮缩放；开启标记后点击画面放置。拖动热点可移动位置，选中后拖左右边调宽、上下边调高、四角调宽高；拖圆柄旋转。</p>
          <p>
            支持任意图片比例；普通图片按球面展开显示，可能产生拉伸。2:1 全景图片可获得更自然的效果。
          </p>
          <div style={{ height: '65vh', minHeight: 300, position: 'relative' }}>
            <PanoramaSurface
              tour={tour}
              assets={project.assets}
              hooks={{
                sceneId: scene.id,
                placing,
                interactive: true,
                onScene: (id) => {
                  if (id !== scene.id) {
                    setSceneId(id);
                    setHotspotId('');
                  }
                },
                onSelectHotspot: setHotspotId,
                onMark: (sid, v) => {
                  setMark(v);
                  lastPanoMark = {
                    projectId: project.projectId,
                    elementId,
                    sceneId: sid,
                    yaw: v.yaw,
                    pitch: v.pitch,
                  };
                  window.dispatchEvent(new Event(panoMarkEvent));
                  setMessage(`已标记 yaw=${v.yaw.toFixed(2)}° pitch=${v.pitch.toFixed(2)}°`);
                },
                onMove: (sid, id, yaw, pitch) =>
                  run({
                    action: 'hotspot.update',
                    sceneId: sid,
                    hotspotId: id,
                    patch: { yaw, pitch },
                  }),
              }}
              control={(v) => (controller.current = v)}
            />
            {hotspot && !placing && <HotspotHandles key={scene.id + '/' + hotspot.id} hotspot={hotspot}
              preview={geometry => controller.current?.previewGeometry(hotspot.id, geometry)}
              commit={updateVisual}/>} 
          </div>
          <label>
            <input
              type="checkbox"
              checked={placing}
              onChange={(e) => setPlacing(e.target.checked)}
            />
            点击标记位置（同时提供给AI）
          </label>
          <button
            disabled={!mark}
            onClick={() => {
              const id = crypto.randomUUID();
              run({
                action: 'hotspot.add',
                sceneId: scene.id,
                hotspotId: id,
                patch: { yaw: mark!.yaw, pitch: mark!.pitch },
              });
              setHotspotId(id);
            }}
          >
            在标记位置添加热点
          </button>
          <button
            onClick={() => {
              const v = controller.current?.view();
              if (v) update({ view: v });
            }}
          >
            保存当前初始视角
          </button>
          {issue && <p role="alert">{issue}</p>}
          <p>
            关联资源约{' '}
            {(
              tourAssets(tour).reduce((n, id) => n + (project.assets[id]?.length ?? 0), 0) /
              1024 /
              1024
            ).toFixed(1)}{' '}
            MB（HTML内嵌文本估算）；超过50MB建议压缩或减少媒体。
          </p>
        </div>
        <div style={{ overflow: 'auto' }}>
          <p role="status" aria-live="polite">
            {message}
          </p>
          <fieldset disabled={importing} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            <label>
              场景
              <select
                aria-label="全景场景"
                value={scene.id}
                onChange={(e) => {
                  setSceneId(e.target.value);
                  setHotspotId('');
                  setMark(undefined);
                }}
              >
                {tour.scenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {namedItemLabel(s, tour.scenes, '场景')}
                  </option>
                ))}
              </select>
            </label>
            <button
              onClick={() => {
                const id = crypto.randomUUID();
                run({ action: 'scene.add', sceneId: id });
                setSceneId(id);
              }}
            >
              新增全景场景
            </button>
            <button onClick={() => run({ action: 'scene.copy', sceneId: scene.id })}>
              复制全景场景
            </button>
            <button
              disabled={tour.scenes.length === 1}
              onClick={() => run({ action: 'scene.delete', sceneId: scene.id })}
            >
              删除全景场景
            </button>
            <button
              disabled={tour.scenes.indexOf(scene) === 0}
              onClick={() =>
                run({
                  action: 'scene.move',
                  sceneId: scene.id,
                  index: tour.scenes.indexOf(scene) - 1,
                })
              }
            >
              场景上移
            </button>
            <button
              disabled={tour.scenes.indexOf(scene) === tour.scenes.length - 1}
              onClick={() =>
                run({
                  action: 'scene.move',
                  sceneId: scene.id,
                  index: tour.scenes.indexOf(scene) + 1,
                })
              }
            >
              场景下移
            </button>
            <Field label="全景场景名称" value={scene.name} onChange={(name) => update({ name })} />
            <PanoTimelines key={scene.id} scene={scene} change={timelines=>update({timelines})} preview={id=>controller.current?.previewTimeline(id)}/>
            <Field
              label="场景说明"
              value={scene.description}
              onChange={(description) => update({ description })}
            />
            <button
              onClick={() => run({ action: 'settings', patch: { initialSceneId: scene.id } })}
            >
              设为初始场景
            </button>
            {assetSelect(scene.assetId, (id) => update({ assetId: id }), false,'全景背景资源',false,true)}
            <label>
              导入/替换全景背景（图片、GIF、视频）
              <input
                aria-label="导入全景图片"
                type="file"
                accept="image/png,image/jpeg,image/webp,image/gif,video/mp4,video/webm"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  void importFile(file, true);
                }}
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={compress}
                onChange={(e) => setCompress(e.target.checked)}
              />
              导入时压缩为 JPEG（仅静态图片）
            </label>
            <label><input type="checkbox" checked={scene.backgroundSound??false} onChange={e=>update({backgroundSound:e.target.checked})}/>播放视频背景声音</label>
            <label>视频背景音量（%）<input type="number" min={0} max={500} disabled={!scene.backgroundSound} value={Math.round((scene.backgroundVolume??1)*100)} onChange={e=>update({backgroundVolume:Math.min(500,Math.max(0,Number(e.target.value)))/100})}/></label>
            <details><summary>高级选项：导入压缩参数</summary>
              <label>最大宽度（像素）<input type="number" min={512} max={16384} step={1} value={resolution} onChange={e=>setResolution(Math.max(512,Math.min(16384,Math.round(Number(e.target.value)||4096))))}/></label>
              <label>JPEG 质量（1–100%）<input type="number" min={1} max={100} step={1} value={jpegQuality} onChange={e=>setJpegQuality(Math.max(1,Math.min(100,Math.round(Number(e.target.value)||85))))}/></label>
              <p>仅在勾选“导入时压缩”后对新导入图片生效。不勾选则保留原文件；提高参数不会恢复已压缩图片的细节。</p>
            </details>
            {(['yaw', 'pitch', 'hfov'] as const).map((k) => (
              <Field
                key={k}
                label={'初始' + k}
                type="number"
                value={scene.view[k]}
                onChange={(v) => update({ view: { ...scene.view, [k]: Number(v) } })}
              />
            ))}
            <h3>热点列表</h3>
            {scene.hotspots.map((h) => (
              <button
                key={h.id}
                aria-pressed={h.id === hotspotId}
                onClick={() => {
                  setHotspotId(h.id);
                  controller.current?.look({ yaw: h.yaw, pitch: h.pitch, hfov: 90 });
                }}
              >
                {namedItemLabel(h, scene.hotspots, '热点')}
              </button>
            ))}
            {hotspot && (
              <fieldset>
                <legend>选中热点</legend>
                <Field
                  label="热点名称"
                  value={hotspot.name}
                  onChange={(name) => hupdate({ name })}
                />
                <Field
                  label="热点说明"
                  multiline
                  value={hotspot.text}
                  onChange={(text) => hupdate({ text })}
                />
                <label>
                  <input
                    type="checkbox"
                    checked={hotspot.scaleWithZoom ?? !!hotspot.visual}
                    disabled={hotspot.visual?.placement === 'screen'}
                    onChange={(e) => hupdate({ scaleWithZoom: e.target.checked })}
                  />
                  随Zoom缩放热点（关闭时保持固定大小）
                </label>
                <VRHotspotBasics hotspot={hotspot} onChange={updateVisual}/>
                {(['yaw', 'pitch'] as const).map((k) => (
                  <Field
                    key={k}
                    label={'热点' + k}
                    type="number"
                    value={hotspot[k]}
                    onChange={(v) => hupdate({ [k]: Number(v) })}
                  />
                ))}
                <label>
                  热点外观
                  <select
                    aria-label="热点外观"
                    value={hotspot.appearance ?? 'icon'}
                    onChange={(e) => hupdate({ appearance: e.target.value })}
                  >
                    <option value="icon">图标</option>
                    <option value="text">文字</option>
                    <option value="image">图片</option><option value="placeholder">图片占位符（放映时替换）</option>
                  </select>
                </label>
                {hotspot.appearance === 'text' && (
                  <>
                    <label>
                      文字热点外形
                      <select
                        aria-label="文字热点外形"
                        value={textStyle.shape}
                        onChange={(e) => styleUpdate({ shape: e.target.value })}
                      >
                        <option value="rectangle">矩形</option>
                        <option value="rounded">圆角矩形</option>
                        <option value="pill">胶囊</option>
                        <option value="ellipse">椭圆</option>
                      </select>
                    </label>
                    <Field
                      label="底色不透明度（0–100%）"
                      type="number"
                      value={Math.round(textStyle.opacity * 100)}
                      onChange={(v) => styleUpdate({ opacity: Number(v) / 100 })}
                    />
                    <label>
                      热点字体
                      <FontSelect
                        label="热点字体"
                        value={hotspot.textStyle?.fontFamily ?? 'Arial'}
                        extra={project.fonts?.map((f) => f.family)}
                        onChange={(fontFamily) => styleUpdate({ fontFamily })}
                      />
                    </label>
                    <Field
                      label="热点字号"
                      type="number"
                      value={textStyle.fontSize}
                      onChange={(v) => styleUpdate({ fontSize: Number(v) })}
                    />
                    <Field
                      label="热点文字颜色"
                      type="color"
                      value={textStyle.color}
                      onChange={(v) => styleUpdate({ color: v })}
                    />
                    <Field
                      label="热点边框宽度"
                      type="number"
                      value={textStyle.borderWidth}
                      onChange={(v) => styleUpdate({ borderWidth: Number(v) })}
                    />
                    <Field
                      label="热点边框颜色"
                      type="color"
                      value={textStyle.borderColor}
                      onChange={(v) => styleUpdate({ borderColor: v })}
                    />
                    <label>
                      <input
                        type="checkbox"
                        checked={textStyle.bold}
                        onChange={(e) => styleUpdate({ bold: e.target.checked })}
                      />
                      热点文字加粗
                    </label>
                    <Field
                      label="热点显示文字"
                      value={hotspot.label ?? hotspot.name}
                      onChange={(label) => hupdate({ label })}
                    />
                  </>
                )}
                {hotspot.appearance === 'image' && (
                  <>
                    {assetSelect(
                      hotspot.iconAssetId ?? '',
                      (id) => hupdate({ iconAssetId: id || undefined }),
                      true,
                      '热点图片资源',
                    )}
                    <label>
                      导入热点图片
                      <input
                        aria-label="导入热点图片"
                        type="file"
                        accept="image/png,image/jpeg,image/webp,image/gif"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void importFile(file, false, true);
                        }}
                      />
                    </label>
                  </>
                )}
                <label>
                  热点图标
                  <select value={hotspot.icon} onChange={(e) => hupdate({ icon: e.target.value })}>
                    {['info', 'arrow', 'media'].map((v) => (
                      <option key={v} value={v}>
                        {{ info: '信息', arrow: '箭头', media: '播放' }[v]}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  热点颜色
                  <ColorInput
                    type="color"
                    value={hotspot.color}
                    onChange={(e) => hupdate({ color: e.target.value })}
                  />
                </label>
                <button onClick={() => editEvent('hotspot', hotspot.id)}>编辑此热点的触发动作</button>
                <PanoSequenceFields hotspot={hotspot} onChange={hupdate} project={project} tour={tour} sceneId={scene.id} elementId={elementId} onImport={importEvent}/>
                {!hotspot.events?.length && <>

                <label>
                  热点动作
                  <select
                    aria-label="全景热点动作"
                    value={hotspot.action}
                    onChange={(e) =>
                      hupdate({
                        action: e.target.value,
                        assetId: undefined,
                        url: undefined,
                        animationId: undefined,
                        hotspotIds: undefined,
                        visibility: undefined,
                        targetId: undefined,
                        view: undefined,
                      })
                    }
                  >
                    {[
                      ['info', '信息'],
                      ['scene', '场景跳转'],
                      ['media', '媒体'],
                      ['slide', '幻灯片跳转'],
                      ['url', '打开外部链接'],
                      ['animation', '触发对象动画'],
                      ['timeline','播放场景时间轴'],
                      ['pagePopup', '弹窗显示页面'],
                      ['hotspots', '显示/隐藏热点'],
                      ['background', '替换当前场景背景'],
                    ].map(([v, label]) => (
                      <option key={v} value={v}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {hotspot.action==='background'&&<PanoEventFields value={{...hotspot,id:hotspot.id,start:'with',delayMs:0}} onChange={v=>hupdate({assetId:v.assetId,backgroundEffect:v.backgroundEffect,backgroundDuration:v.backgroundDuration})} project={project} tour={tour} sceneId={scene.id} elementId={elementId} onImport={file=>void importFile(file,false)}/>}
                {hotspot.action==='timeline'&&<TimelineSelect scene={scene} value={hotspot.targetId} change={targetId=>hupdate({targetId})}/>}
                {hotspot.action === 'info' && (
                  <>
                    <label>
                      <input
                        type="checkbox"
                        checked={hotspot.typewriter ?? false}
                        onChange={(e) => hupdate({ typewriter: e.target.checked })}
                      />
                      信息逐字出现
                    </label>
                    {hotspot.typewriter && (
                      <Field
                        label="逐字间隔（毫秒）"
                        type="number"
                        value={hotspot.characterDelay ?? 50}
                        onChange={(v) => hupdate({ characterDelay: Number(v) })}
                      />
                    )}
                    <p>显示时自动播放配音；收起或切换场景时停止。逐字显示可点击“显示全部”跳过。</p>
                    {assetSelect(
                      hotspot.narrationAssetId ?? '',
                      (id) => hupdate({ narrationAssetId: id || undefined }),
                      false,
                      '信息配音',
                      true,
                    )}
                    <label>
                      导入配音
                      <input
                        aria-label="导入配音"
                        type="file"
                        accept="audio/*"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          e.target.value = '';
                          void importFile(file, false, false, true);
                        }}
                      />
                    </label>
                  </>
                )}
                {hotspot.action === 'url' && (
                  <Field
                    label="外部链接"
                    value={hotspot.url ?? ''}
                    onChange={(url) => hupdate({ url: url || undefined })}
                  />
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={hotspot.hidden ?? false}
                    onChange={(e) => hupdate({ hidden: e.target.checked })}
                  />
                  初始隐藏热点（编辑时仍可选择）
                </label>
                {hotspot.action === 'animation' && (
                  <>
                    <label>
                      目标对象
                      <select
                        aria-label="热点动画对象"
                        value={hotspot.targetId ?? ''}
                        onChange={(e) =>
                          hupdate({ targetId: e.target.value || undefined, animationId: undefined })
                        }
                      >
                        <option value="">请选择对象</option>
                        {project.slides
                          .find((s) => s.elements.some((e) => e.id === elementId))
                          ?.elements.filter((e) => e.animations?.length)
                          .map((e) => (
                            <option key={e.id} value={e.id}>
                              {objectLabel(
                                e,
                                project.slides.find((s) =>
                                  s.elements.some((x) => x.id === elementId),
                                )!.elements,
                              )}
                            </option>
                          ))}
                      </select>
                    </label>
                    <label>
                      目标动画
                      <select
                        aria-label="热点目标动画"
                        value={hotspot.animationId ?? ''}
                        onChange={(e) => hupdate({ animationId: e.target.value || undefined })}
                      >
                        <option value="">请选择动画</option>
                        {project.slides
                          .flatMap((s) => s.elements)
                          .find((e) => e.id === hotspot.targetId)
                          ?.animations?.map((a) => (
                            <option key={a.id} value={a.id}>
                              {animationLabel(
                                a,
                                project.slides
                                  .flatMap((s) => s.elements)
                                  .find((e) => e.id === hotspot.targetId)?.animations ?? [],
                              )}
                            </option>
                          ))}
                      </select>
                    </label>
                    <p>绑定动画由热点点击触发，其他动画保留原播放方式；请在课件预览中测试。</p>
                  </>
                )}
                {hotspot.action === 'hotspots' && (
                  <>
                    <label>
                      显示方式
                      <select
                        aria-label="热点显示方式"
                        value={hotspot.visibility ?? 'toggle'}
                        onChange={(e) => hupdate({ visibility: e.target.value })}
                      >
                        <option value="show">显示</option>
                        <option value="hide">隐藏</option>
                        <option value="toggle">切换显示/隐藏</option>
                      </select>
                    </label>
                    {scene.hotspots
                      .filter((h) => h.id !== hotspot.id)
                      .map((h) => (
                        <label key={h.id}>
                          <input
                            type="checkbox"
                            checked={hotspot.hotspotIds?.includes(h.id) ?? false}
                            onChange={(e) =>
                              hupdate({
                                hotspotIds: e.target.checked
                                  ? [...(hotspot.hotspotIds ?? []), h.id]
                                  : (hotspot.hotspotIds ?? []).filter((id) => id !== h.id),
                              })
                            }
                          />
                          控制热点：{namedItemLabel(h, scene.hotspots, '热点')}
                        </label>
                      ))}
                  </>
                )}
                {(hotspot.action === 'scene' ||
                  hotspot.action === 'slide' ||
                  hotspot.action === 'pagePopup') && (
                  <label>
                    跳转目标
                    <select
                      aria-label="全景热点跳转目标"
                      value={hotspot.targetId ?? ''}
                      onChange={(e) => hupdate({ targetId: e.target.value || undefined })}
                    >
                      <option value="">请选择目标</option>
                      {(hotspot.action === 'scene' ? tour.scenes : project.slides).map((s) => (
                        <option key={s.id} value={s.id}>
                          {namedItemLabel(s, tour.scenes, '场景')}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {hotspot.action==='scene'&&<Field label="场景过渡时长（毫秒）" type="number" min={0} max={10000} value={hotspot.sceneTransitionMs??hotspot.effect?.duration??tour.advanced?.effect?.duration??(tour.transition==='fade'?300:0)} onChange={v=>hupdate({sceneTransitionMs:Number(v)})}/>}
                {hotspot.action === 'scene' && (
                  <>
                    <button
                      onClick={() =>
                        hupdate({
                          view: tour.scenes.find((s) => s.id === hotspot.targetId)?.view ?? {
                            yaw: 0,
                            pitch: 0,
                            hfov: 90,
                          },
                        })
                      }
                    >
                      设置目标进入视角
                    </button>
                    {hotspot.view &&
                      (['yaw', 'pitch', 'hfov'] as const).map((k) => (
                        <Field
                          key={k}
                          label={'进入' + k}
                          type="number"
                          value={hotspot.view![k]}
                          onChange={(v) => hupdate({ view: { ...hotspot.view, [k]: Number(v) } })}
                        />
                      ))}
                  </>
                )}
                {['media', 'pagePopup'].includes(hotspot.action) && (
                  <PopupFields mediaVolumeEnabled={hotspot.action==='media'} value={hotspot.popup} onChange={(popup) => hupdate({ popup })} />
                )}
                {hotspot.action === 'media' && (
                  <label>
                    <input
                      type="checkbox"
                      checked={hotspot.autoplay ?? false}
                      onChange={(e) => hupdate({ autoplay: e.target.checked })}
                    />
                    弹窗媒体自动播放
                  </label>
                )}
                {(hotspot.action === 'info' || hotspot.action === 'media') && (
                  <>
                    {hotspot.action === 'info' && (
                      <>
                        <Field
                          label="头像宽度"
                          type="number"
                          value={hotspot.portraitWidth ?? 120}
                          onChange={(v) => hupdate({ portraitWidth: Number(v) })}
                        />
                        <Field
                          label="头像高度"
                          type="number"
                          value={hotspot.portraitHeight ?? 120}
                          onChange={(v) => hupdate({ portraitHeight: Number(v) })}
                        />
                      </>
                    )}
                    {assetSelect(
                      hotspot.assetId ?? '',
                      (id) => hupdate({ assetId: id || undefined }),
                      hotspot.action === 'info',
                      hotspot.action === 'info' ? '热点信息图片资源' : '热点媒体资源',
                    )}
                    <input
                      aria-label="导入热点媒体"
                      type="file"
                      accept={hotspot.action === 'info' ? 'image/*' : 'image/*,audio/*,video/*'}
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        e.target.value = '';
                        void importFile(file, false);
                      }}
                    />
                  </>
                )}
                </>}
                <VRVisualFields
                  hotspot={hotspot}
                  variables={[
                    ...(project.variables ?? []).map((v) => ({
                      name: 'global.' + v.name,
                      label: '全局 · ' + v.name,
                    })),
                    ...(
                      project.slides.find((s) => s.elements.some((e) => e.id === elementId))
                        ?.variables ?? []
                    ).map((v) => ({ name: 'page.' + v.name, label: '本页 · ' + v.name })),
                  ]}
                  project={project}
                  onChange={hupdate}
                  onImport={(file) => void importFile(file, false, true)}
                />
                <button
                  onClick={() => run({ action: 'hotspot.delete', sceneId: scene.id, hotspotId })}
                >
                  删除全景热点
                </button>
              </fieldset>
            )}
            <VRAdvancedFields
              tour={tour}
              sceneId={scene.id}
              mark={mark}
              onChange={(advanced) => run({ action: 'settings', patch: { advanced } })}
            />
            <button
              onClick={() => {
                const id = crypto.randomUUID();
                run({
                  action: 'hotspot.add',
                  sceneId: scene.id,
                  hotspotId: id,
                  patch: {
                    name: '场景内容',
                    yaw: mark?.yaw ?? scene.view.yaw,
                    pitch: mark?.pitch ?? scene.view.pitch,
                    appearance: 'text',
                    label: '在属性中编辑文字',
                    text: '',
                    visual: { ...defaultVisual(), decorative: true },
                  },
                });
                setHotspotId(id);
              }}
            >
              插入非交互场景内容
            </button>
            <label>
              <input
                type="checkbox"
                checked={tour.showTitle !== false}
                onChange={(e) =>
                  run({ action: 'settings', patch: { showTitle: e.target.checked } })
                }
              />
              显示场景标题
            </label>
            <details>
              <summary>场景导航、任务与自动环视</summary>
              <label>
                <input
                  type="checkbox"
                  checked={tour.guide?.autoStart ?? !!tour.guide?.autoRotate}
                  onChange={(e) =>
                    run({
                      action: 'settings',
                      patch: {
                        guide: {
                          navigation: false,
                          progress: false,
                          autoRotate: 2,
                          tasks: '',
                          panelWidth: 240,
                          fontSize: 16,
                          ...tour.guide,
                          autoStart: e.target.checked,
                        },
                      },
                    })
                  }
                />
                进入放映时自动开始环视
              </label>
              <label>
                环视方向
                <select
                  value={(tour.guide?.autoRotate ?? 2) < 0 ? 'reverse' : 'forward'}
                  onChange={(e) =>
                    run({
                      action: 'settings',
                      patch: {
                        guide: {
                          navigation: false,
                          progress: false,
                          tasks: '',
                          panelWidth: 240,
                          fontSize: 16,
                          ...tour.guide,
                          autoStart: tour.guide?.autoStart ?? !!tour.guide?.autoRotate,
                          autoRotate:
                            (Math.abs(tour.guide?.autoRotate ?? 2) || 2) *
                            (e.target.value === 'reverse' ? -1 : 1),
                        },
                      },
                    })
                  }
                >
                  <option value="forward">正向</option>
                  <option value="reverse">反向</option>
                </select>
              </label>
              <VRNumber
                label="环视速度（度/秒）"
                value={Math.abs(tour.guide?.autoRotate ?? 2) || 2}
                min={0.1}
                max={20}
                onChange={(n) =>
                  run({
                    action: 'settings',
                    patch: {
                      guide: {
                        navigation: false,
                        progress: false,
                        tasks: '',
                        panelWidth: 240,
                        fontSize: 16,
                        ...tour.guide,
                        autoStart: tour.guide?.autoStart ?? !!tour.guide?.autoRotate,
                        autoRotate: n * ((tour.guide?.autoRotate ?? 2) < 0 ? -1 : 1),
                      },
                    },
                  })
                }
              />

              <label>
                面板位置
                <select
                  value={tour.guide?.position ?? 'bottom-left'}
                  onChange={(e) =>
                    run({
                      action: 'settings',
                      patch: {
                        guide: {
                          navigation: false,
                          progress: false,
                          autoRotate: 0,
                          tasks: '',
                          panelWidth: 240,
                          fontSize: 16,
                          ...tour.guide,
                          position: e.target.value,
                        },
                      },
                    })
                  }
                >
                  <option value="bottom-left">左下</option>
                  <option value="bottom-right">右下</option>
                  <option value="top-left">左上</option>
                  <option value="top-right">右上</option>
                </select>
              </label>
              {(['background', 'color'] as const).map((k) => (
                <label key={k}>
                  {k === 'background' ? '面板底色' : '面板文字颜色'}
                  <ColorInput
                    type="color"
                    value={tour.guide?.[k] ?? (k === 'background' ? '#ffffff' : '#17233d')}
                    onChange={(e) =>
                      run({
                        action: 'settings',
                        patch: {
                          guide: {
                            navigation: false,
                            progress: false,
                            autoRotate: 0,
                            tasks: '',
                            panelWidth: 240,
                            fontSize: 16,
                            ...tour.guide,
                            [k]: e.target.value,
                          },
                        },
                      })
                    }
                  />
                </label>
              ))}

              {(['navigation', 'progress'] as const).map((k) => (
                <label key={k}>
                  <input
                    type="checkbox"
                    checked={tour.guide?.[k] ?? false}
                    onChange={(e) =>
                      run({
                        action: 'settings',
                        patch: {
                          guide: {
                            navigation: false,
                            progress: false,
                            autoRotate: 0,
                            tasks: '',
                            panelWidth: 240,
                            fontSize: 16,
                            ...tour.guide,
                            [k]: e.target.checked,
                          },
                        },
                      })
                    }
                  />
                  {k === 'navigation' ? '显示场景导航' : '显示已访问热点进度'}
                </label>
              ))}
              {(
                [
                  ['panelWidth', '任务面板宽度', 160, 600],
                  ['fontSize', '面板字号', 12, 48],
                ] as const
              ).map(([k, label, min, max]) => (
                <label key={k}>
                  {label}
                  <input
                    type="number"
                    min={min}
                    max={max}
                    defaultValue={tour.guide?.[k] ?? (k === 'panelWidth' ? 240 : 16)}
                    onBlur={(e) => {
                      const n = e.target.valueAsNumber;
                      if (Number.isFinite(n) && n >= min && n <= max)
                        run({
                          action: 'settings',
                          patch: {
                            guide: {
                              navigation: false,
                              progress: false,
                              autoRotate: 0,
                              tasks: '',
                              panelWidth: 240,
                              fontSize: 16,
                              ...tour.guide,
                              [k]: n,
                            },
                          },
                        });
                    }}
                  />
                </label>
              ))}
              <label>
                任务清单（每行一项，放映时可勾选）
                <textarea
                  key={tour.guide?.tasks}
                  defaultValue={tour.guide?.tasks ?? ''}
                  maxLength={4000}
                  onBlur={(e) =>
                    run({
                      action: 'settings',
                      patch: {
                        guide: {
                          navigation: false,
                          progress: false,
                          autoRotate: 0,
                          panelWidth: 240,
                          fontSize: 16,
                          ...tour.guide,
                          tasks: e.target.value,
                        },
                      },
                    })
                  }
                />
              </label>
            </details>
            <h3>交互范围（度）</h3>
            {(['minYaw', 'maxYaw', 'minPitch', 'maxPitch', 'minHfov', 'maxHfov'] as const).map(
              (k) => (
                <Field
                  key={k}
                  label={k}
                  type="number"
                  value={tour[k]}
                  onChange={(v) => run({ action: 'settings', patch: { [k]: Number(v) } })}
                />
              ),
            )}
            <label>
              <input
                type="checkbox"
                checked={tour.drag}
                onChange={(e) => run({ action: 'settings', patch: { drag: e.target.checked } })}
              />
              允许视角拖动
            </label>
            <label>
              <input
                type="checkbox"
                checked={tour.zoom}
                onChange={(e) => run({ action: 'settings', patch: { zoom: e.target.checked } })}
              />
              允许缩放
            </label>
            <label><input type="checkbox" checked={tour.restoreLastView??false} onChange={e=>run({action:'settings',patch:{restoreLastView:e.target.checked}})}/>回到进入前视角</label>
            <small>返回访问过的场景时，恢复上次离开时的方向与缩放；首次进入仍使用预设视角。仅记忆本次放映。</small>
            <VREffectPicker
              label="场景过渡"
              allowNone
              value={
                tour.advanced?.effect ??
                (tour.transition === 'fade'
                  ? { ...defaultEffect(), style: 'fade', duration: 300 }
                  : undefined)
              }
              onChange={(effect) => {
                const advanced = { ...tour.advanced };
                if (effect) advanced.effect = effect;
                else delete advanced.effect;
                run({ action: 'settings', patch: { transition: 'none', advanced } });
              }}
            />
          </fieldset>
        </div>
      </div>
    </div>
  );
  return (
    <>
      <details><summary>全景事件</summary>
        <p>统一在“交互与触发”配置子序列、变量和其他动作。</p>
        <button disabled={disabled} onClick={() => editEvent('sceneEnter')}>场景进入动作</button>
        <button disabled={disabled} onClick={() => editEvent('sceneLeave')}>场景离开动作</button>
        <button disabled={disabled} onClick={() => editEvent('viewComplete')}>指定视角移动完成动作</button>
      </details>
      <button disabled={disabled} onClick={() => setOpen(true)}>
        进入全景内部编辑
      </button>
      <button disabled={disabled||importing} onClick={exportStandalone}>导出独立 VR HTML</button>
      {!open&&message&&<p role="status">{message}</p>}
      {issue && <p>{issue}</p>}
      {open && createPortal(body, document.body)}
      {open &&
        previewing &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label="全景放映预览"
            style={{
              position: 'fixed',
              inset: 24,
              zIndex: 12010,
              background: '#101b2b',
              display: 'flex',
              flexDirection: 'column',
              padding: 12,
            }}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Escape') setPreviewing(false);
            }}
          >
            <header
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                color: 'white',
                paddingBottom: 10,
              }}
            >
              <strong>全景放映预览 · 关闭后继续编辑</strong>
              <button
                aria-label="关闭全景放映预览"
                style={{ minWidth: 44, minHeight: 44 }}
                onClick={() => setPreviewing(false)}
              >
                ×
              </button>
            </header>
            <div style={{ flex: 1, minHeight: 0 }}>
              <PanoramaSurface tour={tour} assets={project.assets} hooks={{ interactive: true }} />
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
