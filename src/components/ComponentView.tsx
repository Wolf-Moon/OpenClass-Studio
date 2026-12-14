import {HtmlPreviewParameters} from '../teaching/HtmlFirstFrame';
import { elementStyle } from '../render';
import { skinStyle } from '../appearanceSkin';
import { ProjectionPreview } from '../network/ProjectionPreview';
import { componentTypography } from '../componentTypography';
import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { Project, CanvasElement } from '../model';
import { ElementView } from '../ElementView';
import { resolveComponent } from './resolve';
import type { Hotspot } from './model';
export const ComponentProjectContext = createContext<Project | undefined>(undefined);
export function ComponentView({
  element,
  thumbnail = false,
}: {
  element: CanvasElement;
  thumbnail?: boolean;
}) {
  const project = useContext(ComponentProjectContext);
  const [natural, setNatural] = useState({ width: 1, height: 1 });
  const resolved = useMemo(() => {
    if (!project) return { error: '组件工程上下文缺失' };
    try {
      return { result: resolveComponent(project, element) };
    } catch (error) {
      return { error: String(error) };
    }
  }, [
    project?.componentDefinitions,
    project?.assets,
    element.props.component,
    element.props.componentAppearance,
    element.props.componentTextStyles,
  ]);
  const pictureSource = resolved.result?.elements.find(
    (e) => e.id === resolved.result?.definition.hotspot?.imageElementId,
  )?.props.src;
  useEffect(() => {
    if (!pictureSource) return;
    const img = new Image();
    let active = true;
    img.onload = () => {
      if (active)
        setNatural((old) =>
          old.width === img.naturalWidth && old.height === img.naturalHeight
            ? old
            : { width: img.naturalWidth, height: img.naturalHeight },
        );
    };
    img.src = pictureSource;
    return () => {
      active = false;
      img.onload = null;
    };
  }, [pictureSource]);
  if (!resolved.result)
    return <div className="unknown-object">组件无法预览，原始数据保留：{resolved.error}</div>;
  try {
    const { definition: d, elements, values } = resolved.result;
    if (isPanorama(d) && thumbnail) {
      const t = values.tour as Tour;
      const background = project!.assets[t.scenes.find((s) => s.id === t.initialSceneId)?.assetId ?? ''];
      if (!background)
        return (
          <div style={{ padding: 18, color: '#315fcb' }}>
            360° 全景
            <br />
            添加全景背景
          </div>
        );
      if(background.startsWith('data:video/')) return <video src={background} muted playsInline preload="metadata" aria-label="360°全景视频" style={{width:'100%',height:'100%',objectFit:'cover'}}/>;
      return (
        <img
          alt="360°全景"
          src={background}
          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
        />
      );
    }
    if (isPanorama(d))
      return (
        <div style={{ width: element.width, height: element.height, pointerEvents: 'none' }}>
          <PanoramaSurface
            tour={values.tour as Tour}
            assets={project!.assets}
            hooks={{ interactive: false }}
          />
        </div>
      );
    if (elements.length === 1 && elements[0].type === 'teaching')
      return (
        <HtmlPreviewParameters.Provider value={values}><ElementView
          element={{ ...elements[0], x: 0, y: 0, width: element.width, height: element.height }}
          preview
        /></HtmlPreviewParameters.Provider>
      );
    const contentScale = Math.min(element.width / d.size.width, element.height / d.size.height);
    const picture = d.hotspot && elements.find((e) => e.id === d.hotspot!.imageElementId);
    const scale = picture
      ? (picture.props.fit === 'cover' ? Math.max : Math.min)(
          picture.width / natural.width,
          picture.height / natural.height,
        )
      : 1;
    const rect = picture
      ? {
          x: picture.x + (picture.width - natural.width * scale) / 2,
          y: picture.y + (picture.height - natural.height * scale) / 2,
          width: natural.width * scale,
          height: natural.height * scale,
        }
      : { x: 0, y: 0, width: d.size.width, height: d.size.height };
    return (
      <HtmlPreviewParameters.Provider value={values}><div
        style={{
          position: 'relative',
          width: d.size.width,
          height: d.size.height,
          transform: `translate(${(element.width - d.size.width * contentScale) / 2}px,${(element.height - d.size.height * contentScale) / 2}px) scale(${contentScale})`,
          transformOrigin: '0 0',
          pointerEvents: 'none',
        }}
      >
        {elements.map((e) => (
          d.requiredCapabilities?.includes('network.htmlProjection.v1') && e.id==='messages' ?
          <div key={e.id} style={{...elementStyle(e),...skinStyle(e.props.appearanceSkin),position:'absolute',overflow:'hidden'}}>
            <div style={{height:'100%'}}><ProjectionPreview src={project!.assets[(values.widget as any)?.assetId]} width={e.width} height={e.height}/></div>
          </div> : <ElementView key={e.id} element={e} preview />
        ))}
        {d.hotspot &&
          (values[d.hotspot.parameter] as Hotspot[]).map((h) => (
            <span
              key={h.id}
              style={{
                position: 'absolute',
                left: rect.x + h.x * rect.width,
                top: rect.y + h.y * rect.height,
                borderRadius: '50%',
                background: '#315fcb',
                color: 'white',
                fontSize: 20,
                ...componentTypography(element.props.componentTextStyles?.$hotspot),
                padding: 8,
                transform: 'translate(-50%,-50%)',
              }}
            >
              {h.label}
            </span>
          ))}
      </div></HtmlPreviewParameters.Provider>
    );
  } catch (e) {
    return <div className="unknown-object">组件无法预览，原始数据保留：{String(e)}</div>;
  }
}
import { PanoramaSurface } from '../panorama/PanoramaSurface';
import { isPanorama, type Tour } from '../panorama/model';
