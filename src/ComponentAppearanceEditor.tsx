import {ColorInput} from './ColorInput';
import { partDecoration } from './partDecoration';
import { AppearancePresetPicker } from './AppearancePresetPicker';
import { applyAppearancePreset } from './appearancePresets';
import { PartDecorationFields } from './PartDecorationFields';
import { skinStyle, skinMediaMarkup } from './appearanceSkin';
import { objectLabel } from './displayNames';
import { ImageFillFields } from './ImageFillFields';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import type { Project, CanvasElement } from './model';
import { resolveComponent } from './components/resolve';
import { instanceData } from './components/validation';
import { TextStyleFields } from './TextStyleFields';
import { NumberField } from './NumberField';
import { componentTypography } from './componentTypography';
import {
  widgetAppearance,
  validateAppearance,
  type ComponentAppearance,
  type PartAppearance,
} from './componentAppearance';
import { validateWidget, type TeachingWidget } from './teaching/widgets';
import { ElementView } from './ElementView';
import { ComponentProjectContext } from './components/ComponentView';

export type PartTextEdits = {
  contents: Record<string, string>;
  parameters: Record<string, string>;
};

export function ComponentAppearanceEditor({
  project,
  element,
  widget,
  onApply,
  onClose,
}: {
  project: Project;
  element: CanvasElement;
  widget?: TeachingWidget;
  onApply: (
    appearance: ComponentAppearance | undefined,
    resources?: { assets: Record<string, string>; assetNames: Record<string, string> },
    textEdits?: PartTextEdits,
    editedWidget?: TeachingWidget,
  ) => void | Promise<void>;
  onClose: () => void;
}) {
  const [localAssets, setLocalAssets] = useState<Record<string, string>>({});
  const [localNames, setLocalNames] = useState<Record<string, string>>({});
  const previewProject = {
    ...project,
    assets: { ...project.assets, ...localAssets },
    assetNames: { ...project.assetNames, ...localNames },
  };
  const [original] = useState(() => widget ? undefined : resolveComponent(project, element));

  const parts = useRef(
    widget
      ? Object.keys(widgetAppearance(widget.kind).parts).map((id) => ({
          id,
          name:
            (
              {
                title: '标题',
                body: '正文/内容',
                button: '按钮组',
                description: '说明',
                next: '继续 / 发布任务按钮',
                restart: '重新开始按钮',
                openMedia: '播放媒体按钮',
                input: '文字输入框',
                send: '发送按钮',
                voice: '语音输入按钮',
                stopRecording: '停止录音按钮',
                frame: '网页显示区域',
              } as Record<string, string>
            )[id] ?? id,
        }))
      : original!.elements.map((e) => ({
          id: e.id,
          name: objectLabel(e, original!.elements),
        })),
  );
  const initial = (): ComponentAppearance => {
    if (widget) {
      const a = widgetAppearance(widget.kind);
      for (const [id, p] of Object.entries(a.parts)) {
        p.text = ['title', 'body', 'button', 'description'].includes(id)
          ? {
              fontSize: id === 'title' ? 30 : id === 'description' ? 18 : 24,
              bold: id === 'title',
              ...widget.textStyles?.[id as keyof NonNullable<TeachingWidget['textStyles']>],
            }
          : undefined;
        p.visible =
          id === 'title'
            ? widget.showTitle !== false
            : id === 'description'
              ? widget.showDescription !== false
              : true;
      }
      return a;
    }
    const size = original!.definition.size;
    return {
      version: 1,
      parts: Object.fromEntries(
        original!.elements.map((e) => [
          e.id,
          {
            x: Math.max(0, Math.min(100, (e.x / size.width) * 100)),
            y: Math.max(0, Math.min(100, (e.y / size.height) * 100)),
            width: Math.max(1, Math.min(100, (e.width / size.width) * 100)),
            height: Math.max(1, Math.min(100, (e.height / size.height) * 100)),
            visible: e.visible,
            borderColor: e.props.controlStyle?.borderColor,
            borderWidth: e.props.controlStyle?.borderWidth,
            radius: e.props.controlStyle?.radius,
            rotation: e.rotation,
            zIndex: e.zIndex,
            background:
              e.props.controlStyle?.background ??
              (['rectangle', 'ellipse'].includes(e.type) && /^#[0-9a-f]{6}$/i.test(e.props.fill)
                ? e.props.fill
                : undefined),
            opacity: e.opacity,
            imageFill: e.props.imageFill,
            text:
              e.type === 'text'
                ? JSON.parse(
                    JSON.stringify({
                      fontFamily: e.props.fontFamily,
                      fontSize: e.props.fontSize,
                      color: e.props.color,
                      bold: e.props.bold,
                      italic: e.props.italic,
                      underline: e.props.underline,
                    }),
                  )
                : undefined,
          },
        ]),
      ),
    };
  };
  const [draft, setDraft] = useState<ComponentAppearance>(() =>
    structuredClone(
      widget?.appearance ??
        element.props.componentAppearance ??
        original?.definition.defaultAppearance ??
        initial(),
    ),
  );
  const [selected, setSelected] = useState(parts.current[0]?.id ?? '');
  const [contents, setContents] = useState(element.props.componentTextContents ?? {});
  const [textParameters, setTextParameters] = useState<Record<string, string>>({});
  const [editedWidget, setEditedWidget] = useState(widget);
  const widgetField = selected === 'title' ? 'title'
    : ['tasks', 'dialogue'].includes(widget?.kind ?? '') && selected === 'body' ? 'lines'
    : (['tasks', 'dialogue'].includes(widget?.kind ?? '') && ['button', 'next'].includes(selected))
      || (widget?.kind === 'media' && ['button', 'openMedia'].includes(selected)) ? 'button' : undefined;
  const definition = original?.definition;
  const textExpression = definition?.dataBindings?.find(b => b.elementId === selected && b.path === 'props.text')?.value;
  const textParameterKey = textExpression && 'parameter' in textExpression ? textExpression.parameter
    : definition?.bindings.filter(b => b.target.elementId === selected && b.target.path === 'props.text').at(-1)?.parameter;
  const textParameter = definition?.parameters.find(p => p.key === textParameterKey && ['shortText','longText'].includes(p.type));
  const liveText = (textExpression && (!('parameter' in textExpression) || !textParameter))
    || definition?.timers?.some(t => t.displayElementId === selected || t.inputElementId === selected);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const apply = async (value: ComponentAppearance | undefined) => {
    if (saving) return;
    setSaving(true);
    try {
      if (value) validateAppearance(value);
      if (editedWidget) validateWidget(editedWidget);
      if (previewIssue) throw Error(previewIssue);
      await onApply(value, { assets: localAssets, assetNames: localNames },
        definition ? { contents, parameters: textParameters } : undefined, editedWidget);
      onClose();
    } catch (e) {
      setError(String(e));
    } finally {
      setSaving(false);
    }
  };
  const dialog = useRef<HTMLDialogElement>(null),
    canvas = useRef<HTMLDivElement>(null);
  const drag = useRef<
    { id: string; x: number; y: number; box: PartAppearance; resize: boolean } | undefined
  >(undefined);
  useEffect(() => {
    dialog.current?.showModal();
    return () => dialog.current?.close();
  }, []);
  const part =
    selected === '$surface'
      ? (draft.surface ?? { x: 0, y: 0, width: 100, height: 100 })
      : (draft.parts[selected] ?? initial().parts[selected]);
  const patch = (value: Partial<PartAppearance>) =>
    setDraft((d) => ({
      ...d,
      ...(selected === '$surface'
        ? { surface: { ...part, ...value } }
        : { parts: { ...d.parts, [selected]: { ...part, ...value } } }),
    }));
  const size =
    draft.size ??
    (widget ? { width: element.width, height: element.height } : original!.definition.size);
  const scale = 560 / size.width;
  const previewElement = widget
    ? undefined
    : { ...element, props: { ...element.props, componentAppearance: draft, componentTextContents: contents,
        component: { ...instanceData(element), overrides: { ...instanceData(element).overrides, ...textParameters } } } };
  let previewParts = original?.elements ?? [];
  let previewIssue = '';
  if (previewElement) {
    try {
      previewParts = resolveComponent(previewProject, previewElement).elements;
    } catch (e) {
      previewIssue = String(e);
    }
  }
  const close = () => onClose();
  const selectedText = previewParts.find(e => e.id === selected && e.type === 'text');
  return createPortal(
    <dialog
      ref={dialog}
      aria-label="组件外观与布局编辑器"
      onCancel={(e) => {
        // File inputs emit a bubbling cancel event when their native chooser is dismissed.
        // Only a cancellation of this dialog itself should discard its draft.
        e.stopPropagation();
        if (e.target !== e.currentTarget) return;
        e.preventDefault();
        close();
      }}
      style={{
        width: 1050,
        maxWidth: '95vw',
        maxHeight: '92vh',
        overflow: 'auto',
        border: '1px solid #8aa',
        borderRadius: 12,
        padding: 20,
      }}
    >
      <header style={{ display: 'flex', justifyContent: 'space-between' }}>
        <h2>组件外观与布局</h2>
        <button onClick={close} aria-label="关闭组件外观编辑器" title="关闭">
          ×
        </button>
      </header>
      <div className="panel-scroll-body">
        <AppearancePresetPicker
          onSelect={(design, palette) =>
            setDraft((current) =>
              applyAppearancePreset(
                { ...initial(), ...current, parts: { ...initial().parts, ...current.parts } },
                design,
                palette,
                {
                  surface: true,
                  mediaIds: original?.elements
                    .filter((e) => ['image', 'video', 'audio', 'panorama'].includes(e.type))
                    .map((e) => e.id),
                },
              ),
            )
          }
        />
        <p>
          点击部件或左侧名称，拖动调整位置，拖动右下角调整大小。位置与尺寸按组件百分比保存；文字不会随组件拉伸。
        </p>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'minmax(180px,1fr) minmax(300px,3fr)',
            gap: 18,
          }}
        >
          <section style={{ maxHeight: '60vh', overflowY: 'auto', paddingRight: 8 }}>
            <div>
              <span>整体尺寸</span>
              <NumberField
                label="组件整体宽度"
                min={20}
                max={16384}
                value={draft.size?.width ?? element.width}
                onChange={(width) =>
                  setDraft((d) => ({
                    ...d,
                    size: { width, height: d.size?.height ?? element.height },
                  }))
                }
              />
              <NumberField
                label="组件整体高度"
                min={20}
                max={16384}
                value={draft.size?.height ?? element.height}
                onChange={(height) =>
                  setDraft((d) => ({
                    ...d,
                    size: { height, width: d.size?.width ?? element.width },
                  }))
                }
              />
              <label>
                选择部件
                <select
                  aria-label="选择部件"
                  value={selected}
                  onChange={(e) => setSelected(e.target.value)}
                >
                  <option value="$surface">整体容器 / 背景</option>
                  {parts.current.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            {part && (
              <>
                {selectedText && (liveText ? (
                  <p>此部件显示数据或计时结果，文字随放映更新。</p>
                ) : (
                  <label>
                    部件文字内容
                    <textarea key={selected} aria-label="部件文字内容" rows={3} style={{ width: '100%', boxSizing: 'border-box' }}
                      maxLength={textParameter ? textParameter.maxLength ?? 10000 : 2000000}
                      value={(textParameter ? textParameters[textParameter.key] : contents[selected]) ?? selectedText.props.text ?? ''}
                      onChange={event => {
                        const text = event.target.value;
                        if (textParameter) setTextParameters(previous => ({ ...previous, [textParameter.key]: text }));
                        else setContents(previous => ({ ...previous, [selected]: text }));
                      }} />
                    {textParameter && <small>关联参数「{textParameter.label}」，共用它的部件会同步更新。</small>}
                  </label>
                ))}
                {editedWidget && widgetField && (
                  <label>{widgetField === 'lines' ? '逐条内容（每行一条）' : '部件文字内容'}
                    <textarea aria-label={widgetField === 'lines' ? '逐条内容（每行一条）' : '部件文字内容'}
                      rows={3} style={{width:'100%',boxSizing:'border-box'}}
                      maxLength={widgetField === 'title' ? 120 : widgetField === 'button' ? 80 : undefined}
                      value={widgetField === 'lines' ? editedWidget.lines.join('\n') : editedWidget[widgetField]}
                      onChange={event => setEditedWidget({ ...editedWidget, [widgetField]:
                        widgetField === 'lines' ? event.target.value.split('\n') : event.target.value })}/>
                  </label>
                )}
                <label>
                  <input
                    type="checkbox"
                    checked={part.visible !== false}
                    onChange={(e) => patch({ visible: e.target.checked })}
                  />
                  显示所选部件
                </label>
                {selected !== '$surface' &&
                  (['x', 'y', 'width', 'height'] as const).map((k, i) => (
                    <NumberField
                      key={k}
                      label={['水平位置 %', '垂直位置 %', '部件宽度 %', '部件高度 %'][i]}
                      value={part[k]}
                      min={i < 2 ? 0 : 1}
                      max={100}
                      onChange={(n) => patch({ [k]: n })}
                    />
                  ))}
                <label>
                  水平对齐
                  <select
                    aria-label="部件水平对齐"
                    value={part.align ?? 'left'}
                    onChange={(e) => patch({ align: e.target.value as PartAppearance['align'] })}
                  >
                    <option value="left">左对齐</option>
                    <option value="center">居中</option>
                    <option value="right">右对齐</option>
                  </select>
                </label>
                <label>
                  垂直对齐
                  <select
                    aria-label="部件垂直对齐"
                    value={part.vertical ?? 'top'}
                    onChange={(e) =>
                      patch({ vertical: e.target.value as PartAppearance['vertical'] })
                    }
                  >
                    <option value="top">顶部</option>
                    <option value="middle">居中</option>
                    <option value="bottom">底部</option>
                  </select>
                </label>
                <PartDecorationFields
                  project={previewProject}
                  part={part}
                  patch={patch}
                  addResource={(id, src, name) => {
                    setLocalAssets((a) => ({ ...a, [id]: src }));
                    setLocalNames((a) => ({ ...a, [id]: name }));
                  }}
                />
                <details open>
                  <summary>背景与边框</summary>
                  {(['background', 'borderColor'] as const).map((k, i) => (
                    <label key={k}>
                      {['部件底色', '部件边框色'][i]}
                      <ColorInput
                        aria-label={['部件底色', '部件边框色'][i]}
                        type="color"
                        value={
                          part[k] ?? (i ? '#729ec0' : '#e7f1fa')
                        }
                        onChange={(e) => patch({ [k]: e.target.value })}
                      />
                    </label>
                  ))}
                  {(['background', 'borderColor'] as const).map((k) => (
                    <label key={k}>
                      <input
                        type="checkbox"
                        checked={part[k] === 'transparent'}
                        onChange={(e) =>
                          patch({ [k]: e.target.checked ? 'transparent' : '#ffffff' })
                        }
                      />
                      {k === 'background' ? '部件底色透明' : '部件边框透明'}
                    </label>
                  ))}
                  <fieldset>
                    <legend>部件内边距（像素）</legend>
                    {(['top', 'right', 'bottom', 'left'] as const).map((side, i) => (
                      <NumberField
                        key={side}
                        label={['上内边距', '右内边距', '下内边距', '左内边距'][i]}
                        min={0}
                        max={200}
                        value={part.padding?.[side] ?? 0}
                        onChange={(value) =>
                          patch({
                            padding: {
                              top: 0,
                              right: 0,
                              bottom: 0,
                              left: 0,
                              ...part.padding,
                              [side]: value,
                            },
                          })
                        }
                      />
                    ))}
                    <p>留白占用部件内部空间。文字较多时，可增大部件或减小字号。</p>
                  </fieldset>
                  <label>
                    边框线型
                    <select
                      aria-label="边框线型"
                      value={part.borderStyle ?? 'solid'}
                      onChange={(e) =>
                        patch({ borderStyle: e.target.value as PartAppearance['borderStyle'] })
                      }
                    >
                      <option value="solid">实线</option>
                      <option value="dashed">虚线</option>
                      <option value="double">双线</option>
                    </select>
                  </label>
                  <label>
                    部件阴影
                    <select
                      aria-label="部件阴影"
                      value={part.shadow ?? 'none'}
                      onChange={(e) =>
                        patch({ shadow: e.target.value as PartAppearance['shadow'] })
                      }
                    >
                      <option value="none">无阴影</option>
                      <option value="soft">柔和浮起</option>
                      <option value="offset">硬边纸层</option>
                    </select>
                  </label>
                  <NumberField
                    label="部件圆角"
                    value={part.radius ?? 0}
                    min={0}
                    max={240}
                    onChange={(radius) => patch({ radius })}
                  />
                  <NumberField
                    label="部件边框宽度"
                    value={part.borderWidth ?? 0}
                    min={0}
                    max={30}
                    onChange={(borderWidth) => patch({ borderWidth })}
                  />
                  <NumberField
                    label="部件不透明度"
                    value={part.opacity ?? 1}
                    min={0}
                    max={1}
                    step={0.05}
                    onChange={(opacity) => patch({ opacity })}
                  />
                </details>
                {['rectangle', 'ellipse'].includes(
                  previewParts.find((e) => e.id === selected)?.type ?? '',
                ) && (
                  <ImageFillFields
                    project={previewProject}
                    value={part.imageFill ?? undefined}
                    onChange={(imageFill, assets, names) => {
                      setLocalAssets((a) => ({ ...a, ...assets }));
                      setLocalNames((a) => ({ ...a, ...names }));
                      patch({ imageFill: imageFill ?? null });
                    }}
                  />
                )}
                {(widget || previewParts.find((e) => e.id === selected)?.type === 'text') && (
                  <TextStyleFields
                    label="所选文字"
                    fonts={project.fonts?.map((f) => f.family)}
                    value={part.text ?? {}}
                    onChange={(text) => patch({ text: { ...part.text, ...text } })}
                  />
                )}
              </>
            )}
          </section>
          <section style={{ overflow: 'auto', maxHeight: '60vh' }}>
            <div
              ref={canvas}
              aria-label="组件布局画布"
              style={{
                width: 560,
                height: size.height * scale,
                position: 'relative',
                background: '#f7fbff',
                border: '1px solid #729ec0',
                touchAction: 'none',
                ...(widget ? skinStyle(draft.surface) : {}),
                overflow: 'hidden',
              }}
              onPointerMove={(event) => {
                const d = drag.current;
                if (!d) return;
                const r = canvas.current!.getBoundingClientRect();
                const dx = ((event.clientX - d.x) / r.width) * 100,
                  dy = ((event.clientY - d.y) / r.height) * 100;
                const clamp = (n: number, min: number, max: number) =>
                  Math.max(min, Math.min(max, n));
                setDraft((a) => ({
                  ...a,
                  parts: {
                    ...a.parts,
                    [d.id]: {
                      ...d.box,
                      ...(d.resize
                        ? {
                            width: clamp(d.box.width + dx, 1, 100 - d.box.x),
                            height: clamp(d.box.height + dy, 1, 100 - d.box.y),
                          }
                        : {
                            x: clamp(d.box.x + dx, 0, 100 - d.box.width),
                            y: clamp(d.box.y + dy, 0, 100 - d.box.height),
                          }),
                    },
                  },
                }));
              }}
              onPointerUp={() => {
                drag.current = undefined;
              }}
              onLostPointerCapture={() => {
                drag.current = undefined;
              }}
            >
              {widget && draft.surface?.media && (
                <span
                  style={{ display: 'contents' }}
                  dangerouslySetInnerHTML={{
                    __html: skinMediaMarkup(
                      draft.surface,
                      previewProject.assets[draft.surface.media.assetId],
                    ),
                  }}
                />
              )}
              {!widget && (
                <ComponentProjectContext.Provider value={previewProject}>
                  <div
                    style={{
                      transform: `scale(${scale})`,
                      transformOrigin: 'top left',
                      pointerEvents: 'none',
                      position: 'relative',
                      width: size.width,
                      height: size.height,
                      ...skinStyle(draft.surface),
                    }}
                  >
                    <span
                      style={{ display: 'contents' }}
                      dangerouslySetInnerHTML={{
                        __html: skinMediaMarkup(
                          draft.surface,
                          draft.surface?.media
                            ? previewProject.assets[draft.surface.media.assetId]
                            : undefined,
                        ),
                      }}
                    />
                    {previewParts.map((e) => (
                      <ElementView key={e.id} element={e} preview />
                    ))}
                  </div>
                </ComponentProjectContext.Provider>
              )}
              {parts.current.map(({ id, name }) => {
                const b = draft.parts[id] ?? initial().parts[id];
                if (!b) return null;
                return (
                  <div
                    key={id}
                    role="button"
                    tabIndex={0}
                    aria-label={'布局部件 ' + name}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        setSelected(id);
                      }
                    }}
                    onPointerDown={(event) => {
                      event.preventDefault();
                      setSelected(id);
                      drag.current = {
                        id,
                        x: event.clientX,
                        y: event.clientY,
                        box: structuredClone(b),
                        resize: (event.target as HTMLElement).dataset.resize === 'true',
                      };
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    style={
                      {
                        position: 'absolute',
                        left: b.x + '%',
                        top: b.y + '%',
                        width: b.width + '%',
                        height: b.height + '%',
                        boxSizing: 'border-box',
                        outline: id === selected ? '2px solid #1768d0' : '1px dashed #8aa',
                        cursor: 'move',
                        opacity: b.visible === false ? 0.3 : 1,
                        overflow: 'hidden',
                        transform: `rotate(${b.rotation ?? 0}deg)`,
                        zIndex: b.zIndex,
                        ...(widget
                          ? {
                              background:
                                b.background ?? (id === 'button' ? '#e7f1fa' : 'transparent'),
                              border: b.borderWidth
                                ? `${b.borderWidth}px solid ${b.borderColor ?? '#729ec0'}`
                                : undefined,
                              borderRadius: b.radius,
                              ...partDecoration(b),
                              ...componentTypography(b.text),
                              fontSize: (b.text?.fontSize ?? 24) * scale,
                              textAlign: b.align,
                              ...skinStyle(b),
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent:
                                b.vertical === 'middle'
                                  ? 'center'
                                  : b.vertical === 'bottom'
                                    ? 'flex-end'
                                    : 'flex-start',
                            }
                          : {}),
                      } as CSSProperties
                    }
                  >
                    {widget && b.media && (
                      <span
                        style={{ display: 'contents' }}
                        dangerouslySetInnerHTML={{
                          __html: skinMediaMarkup(b, previewProject.assets[b.media.assetId]),
                        }}
                      />
                    )}
                    {widget && (
                      <span>
                        {id === 'title'
                          ? editedWidget?.title
                          : ['button','next','openMedia'].includes(id) && ['tasks','dialogue','media'].includes(widget.kind)
                            ? editedWidget?.button
                            : id === 'description'
                              ? '控件说明'
                              : ['body'].includes(id)
                                ? editedWidget?.lines[0] || '内容区域'
                                : name}
                      </span>
                    )}
                    <span
                      data-resize="true"
                      aria-label={'调整大小 ' + name}
                      style={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        width: 14,
                        height: 14,
                        background: '#1768d0',
                        cursor: 'nwse-resize',
                      }}
                    />
                  </div>
                );
              })}
            </div>
            <p>灰色部件在放映中隐藏。交互和媒体请在放映预览中测试。</p>
          </section>
        </div>
        {(previewIssue || error) && <p role="alert">{previewIssue || error}</p>}
      </div>
      <footer style={{ display: 'flex', gap: 10, marginTop: 16 }}>
        <button onClick={() => setDraft(initial())}>恢复默认外观布局</button>
        <button disabled={saving} onClick={() => void apply(undefined)}>
          移除自定义外观
        </button>
        <button onClick={close}>取消</button>
        <button disabled={saving} onClick={() => void apply(draft)}>
          应用外观布局
        </button>
      </footer>
    </dialog>,
    document.body,
  );
}
