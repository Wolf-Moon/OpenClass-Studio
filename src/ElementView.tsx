import { WebWidgetPreview } from './teaching/WebWidgetPreview';
import { partDecoration } from './partDecoration';
import { skinMediaMarkup, skinStyle } from './appearanceSkin';
import { imageFeatherStyle } from './imageEffects';
import { dataMarkup } from './dataWidgets/render';
import { ComponentProjectContext } from './components/ComponentView';
import { ComponentView } from './components/ComponentView';
import { MediaView } from './MediaView';
import { TextLayout } from './TextLayoutControls';
import { outlineStyle, isPolygonShape, polygonShapeMarkup } from './outline';
import { memo, useMemo, useContext, type CSSProperties, type PointerEvent } from 'react';
import type { CanvasElement } from './model';
import { elementStyle, linearShapeMarkup } from './render';
import { TextElement } from './TextElement';
import { imageStyle } from './imageCrop';
import { ParagraphText } from './ParagraphText';
import { paragraphMarkup, paragraphsOf } from './paragraphs';
export const ElementView = memo(function ElementView({
  element,
  selected = false,
  editing = false,
  onPointerDown,
  onEdit,
  onText,
  onFinish,
  onProps,
  onRange,
  onTextAnimation,
  onUndo,
  preview = false,
  fonts,
}: {
  element: CanvasElement;
  selected?: boolean;
  editing?: boolean;
  onPointerDown?: (event: PointerEvent) => void;
  onEdit?: () => void;
  onText?: (text: string) => void;
  onFinish?: () => void;
  onProps?: (props: Partial<CanvasElement['props']>) => void;
  onRange?: (start: number, end: number) => void;
  onTextAnimation?: (kind:import('./textAnimation').TextEffectKind,range:{start:number;text:string})=>void;
  onUndo?: (redo: boolean) => void;
  preview?: boolean;
  fonts?: string[];
}) {
  const project = useContext(ComponentProjectContext);
  const surface = element.props.componentAppearance?.surface ?? (element.type === 'component' ? (project?.componentDefinitions as Record<string, import('./components/model').ComponentDefinition> | undefined)?.[(element.props.component as any)?.definitionId]?.defaultAppearance?.surface : undefined);
  const e: CanvasElement = surface ? { ...element, props: { ...element.props, appearanceSkin: surface } } : element;
  const skin = e.props.appearanceSkin;
  const skinSource = skin?.media ? project?.assets[skin.media.assetId] : undefined;
  const widgetStyle = (part: string): CSSProperties => {
    const box = e.props.teachingWidget?.appearance?.parts[part];
    const s = { ...e.props.teachingWidget?.textStyles?.[part as 'title' | 'body' | 'button' | 'description'], ...box?.text };
    return {
      ...(box
        ? ({
            position: 'absolute',
            boxSizing: 'border-box',
            left: box.x + '%',
            top: box.y + '%',
            width: box.width + '%',
            height: box.height + '%',
            overflow: 'auto',
            display: box.visible === false ? 'none' : box.vertical ? 'flex' : undefined,
            textAlign: box.align,
            flexDirection: 'column',
            justifyContent:
              box.vertical === 'middle'
                ? 'center'
                : box.vertical === 'bottom'
                  ? 'flex-end'
                  : 'flex-start',
            background: box.background,
            border:
              box.borderWidth !== undefined
                ? `${box.borderWidth}px solid ${box.borderColor ?? '#729ec0'}`
                : undefined,
            borderRadius: box.radius,
            ...partDecoration(box),
            opacity: box.opacity,
            transform: `rotate(${box.rotation ?? 0}deg)`, zIndex: box.zIndex,
            ...skinStyle(box),
          } as CSSProperties)
        : {}),
      fontFamily: s?.fontFamily ? JSON.stringify(s.fontFamily) : undefined,
      fontSize: s?.fontSize ?? (part === 'title' ? 30 : part === 'description' ? 18 : 24),
      color: s?.color,
      fontWeight: s?.bold ? 'bold' : undefined,
      fontStyle: s?.italic ? 'italic' : undefined,
      textDecoration: s?.underline ? 'underline' : undefined,
    };
  };
  const widgetMedia = (id: string) => { const p = e.props.teachingWidget?.appearance?.parts[id]; return p?.media ? <span style={{display:'contents'}} dangerouslySetInnerHTML={{__html:skinMediaMarkup(p,project?.assets[p.media.assetId])}} /> : null; };
  const paragraphs = useMemo(() => paragraphsOf(e), [e.props.paragraphs, e.props.text]);
  return (
    <div
      className={`object ${selected ? 'selected' : ''}`}
      data-type={e.type}
      data-id={preview ? undefined : e.id}
      data-group={preview ? undefined : e.groupId}
      style={elementStyle(e) as CSSProperties}
      onPointerDown={onPointerDown}
      onDoubleClick={(event) => {
        if (e.type === 'text') {
          event.stopPropagation();
          onEdit?.();
        }
      }}
    >
      {skinSource && <span style={{ display: 'contents' }} dangerouslySetInnerHTML={{ __html: skinMediaMarkup(skin, skinSource) }} />}
      {e.props.imageFill && project?.assets[e.props.imageFill.assetId] && (
        <div
          style={{
            position: 'absolute',
            inset: 0,
            pointerEvents: 'none',
            overflow: 'hidden',
            ...outlineStyle(e),
          }}
        >
          <img
            alt="图片填充"
            src={project.assets[e.props.imageFill.assetId]}
            style={{
              width: '100%',
              height: '100%',
              objectFit: e.props.imageFill.fit === 'stretch' ? 'fill' : e.props.imageFill.fit,
            }}
          />
        </div>
      )}
      {e.type === 'teaching' && ['table', 'chart'].includes(e.props.teachingWidget!.kind) ? (
        <div
          style={{ width: '100%', height: '100%', pointerEvents: 'none' }}
          dangerouslySetInnerHTML={{ __html: dataMarkup(e.props.teachingWidget!, project) }}
        />
      ) : e.type === 'teaching' && e.props.teachingWidget?.kind==='web' ? (
        <WebWidgetPreview widget={e.props.teachingWidget} assets={project?.assets} width={e.width} height={e.height} />
      ) : e.type === 'teaching' ? (
        <div
          style={{
            width: '100%',
            height: '100%',
            boxSizing: 'border-box',
            position: 'relative',
            padding: e.props.teachingWidget?.appearance ? 0 : 24,
            border: '2px solid #78a6c8',
            borderRadius: 18,
            background: '#f7fbff',
            color: '#183047',
            overflow: 'hidden',
            ...skinStyle(e.props.teachingWidget?.appearance?.surface),
          }}
        >
          <span style={{display:'contents'}} dangerouslySetInnerHTML={{__html:skinMediaMarkup(e.props.teachingWidget?.appearance?.surface,project?.assets[e.props.teachingWidget?.appearance?.surface?.media?.assetId ?? ''])}} />
          {e.props.teachingWidget?.showTitle !== false && (
            <>
              <strong style={widgetStyle('title')}>{widgetMedia('title')}{e.props.teachingWidget?.title}</strong>
              {!e.props.teachingWidget?.appearance && <hr />}
            </>
          )}
          <div style={widgetStyle('body')}>{widgetMedia('body')}
            {e.props.teachingWidget?.kind === 'web'
              ? '嵌入网页 · 放映时运行'
              : e.props.teachingWidget?.kind === 'eliza'
                ? '关键词匹配 → 回答模板\n放映时可对话和查看规则'
                : e.props.teachingWidget?.lines[0]}
          </div>
          {e.props.teachingWidget?.showDescription !== false && (
            <small style={widgetStyle('description')}>{widgetMedia('description')}在对象属性中配置 · 放映中操作</small>
          )}
          {!Object.keys(e.props.teachingWidget?.appearance?.parts ?? {}).some(id=>['next','send','openMedia'].includes(id)) && <div style={widgetStyle('button')}>{widgetMedia('button')}{e.props.teachingWidget?.button}</div>}
          {Object.keys(e.props.teachingWidget?.appearance?.parts ?? {}).filter(id=>!['title','body','button','description'].includes(id)).map(id=><div key={id} style={widgetStyle(id)}>{widgetMedia(id)}{({next:e.props.teachingWidget?.button,restart:'重新开始',send:'发送',input:'输入一句话',voice:'语音输入',stopRecording:'停止录音',openMedia:'播放媒体',frame:'嵌入网页'} as Record<string,string|undefined>)[id]}</div>)}
        </div>
      ) : e.type === 'component' ? (
        <ComponentView element={e} thumbnail={preview} />
      ) : e.type === 'text' ? (
        <TextLayout element={e}>
          {e.props.paragraphs || e.props.legacyTextLayout === false || editing ? (
            preview ? (
              <div
                dangerouslySetInnerHTML={{
                  __html: paragraphMarkup(paragraphsOf(e), e.props.underline),
                }}
              />
            ) : (
              <ParagraphText
                element={{ ...e, props: { ...e.props, paragraphs } }}
                editing={editing}
                fonts={fonts}
                onChange={(p) => onProps?.(p)}
                onFinish={() => onFinish?.()}
                onRange={onRange}
                onTextAnimation={onTextAnimation}
                onUndo={onUndo}
              />
            )
          ) : preview ? (
            <div style={{ minHeight: '100%' }}>{e.props.text}</div>
          ) : (
            <TextElement
              text={e.props.text ?? ''}
              editing={editing}
              onChange={(text) => onText?.(text)}
              onFinish={() => onFinish?.()}
            />
          )}
        </TextLayout>
      ) : e.type === 'audio' || e.type === 'video' ? (
        <MediaView element={e} thumbnail={preview} />
      ) : e.type === 'image' ? (
        <div className="image-window" style={{ ...outlineStyle(e), ...imageFeatherStyle(e.props.imageEffects) }}>
          <img style={imageStyle(e)} src={e.props.src} alt={preview ? '' : '导入图片'} />
        </div>
      ) : isPolygonShape(e) ? (
        <span className="shape-art" dangerouslySetInnerHTML={{ __html: polygonShapeMarkup(e) }} />
      ) : e.type === 'line' || e.type === 'arrow' ? (
        <span className="shape-art" dangerouslySetInnerHTML={{ __html: linearShapeMarkup(e) }} />
      ) : !['rectangle', 'ellipse'].includes(e.type) ? (
        <div className="unknown-object">
          未知对象：{e.type}
          <br />
          保存会保留原数据
        </div>
      ) : null}
    </div>
  );
});
