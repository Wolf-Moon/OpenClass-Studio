import {FontSelect} from './LocalFonts';
import {ColorInput} from './ColorInput';
import { VariableEditor } from './VariableEditor';
import {BatchEventProperties} from './BatchEventProperties';
import { EventProperties } from './EventProperties';
import { ImageFillFields } from './ImageFillFields';
import { useLocalFonts } from './LocalFonts';
import { DragProperties } from './teaching/DragProperties';

import { WidgetProperties } from './teaching/WidgetProperties';
import { CanvasSizeControls } from './CanvasSizeControls';
import { ComponentPanel } from './components/ComponentPanel';
import { AnimationPanel, TransitionControls } from './AnimationPanel';
import { previousVisibleSlide, uniqueMorphObjects } from './morph';
import { BatchAnimationPanel } from './BatchAnimationPanel';
import { GuideControls } from './GuideControls';
import { BulkStyleControls } from './BulkStyleControls';
import { TextLayoutProperties } from './TextLayoutControls';
import { OutlineProperties } from './OutlineProperties';
import { VisualProperties } from './VisualProperties';
import { ImageProperties } from './ImageProperties';
import { ParagraphProperties } from './ParagraphProperties';
import { InspectorSearch } from './InspectorSearch';
import './inspector.css';
import { useEffect, useLayoutEffect, useState, useRef, type Dispatch } from 'react';
import { textOverflows } from './textOverflow';
import { NumberField } from './NumberField';
export { NumberField } from './NumberField';
import type { CanvasElement } from './model';
import { currentSlide, type Action, type EditorState, type Patch } from './store';
import { MIN_OBJECT_SIZE, MAX_OBJECT_SIZE, resizeSelection, selectionBounds } from './geometry';
import { ShapeProperties } from './ShapeProperties';
export function PropertyInspector({
  state,
  dispatch,
  onCrop = () => {},
  onBackground = () => {},
}: {
  state: EditorState;
  dispatch: Dispatch<Action>;
  onCrop?: () => void;
  onBackground?: () => void;
}) {
  const content=useRef<HTMLDivElement>(null);
  const localFonts = useLocalFonts();
  const slide = currentSlide(state),
    items = slide.elements.filter((e) => state.selection.includes(e.id)),
    current = items.length === 1 ? items[0] : undefined;
  const component = current?.type === 'component' || current?.type === 'teaching';
  useLayoutEffect(() => {
    if (component && content.current) content.current.scrollTop = 0;
  }, [component, current?.id, slide.id, state.project.projectId]);
  function showComponentPanel(target: 'settings' | 'animation') {
    const root = content.current;
    if (!root) return;
    if (target === 'settings') {
      const settings = root.querySelector<HTMLDetailsElement>('.component-settings');
      if (settings) settings.open = true;
      const widget = root.querySelector<HTMLDetailsElement>('.widget-settings');
      if (widget) widget.open = true;
      root.scrollTop = 0;
    } else {
      const panel = root.querySelector<HTMLDetailsElement>('.animation-panel');
      if (!panel) return;
      panel.open = true;
      panel.scrollIntoView({ block: 'start' });
    }
  }
  const patch = (patches: Patch[]) => dispatch({ type: 'elements.patch', patches });
  const previous = current && slide.transition?.type === 'morph' ? previousVisibleSlide(state.project, slide.id) : undefined;
  const choices = uniqueMorphObjects(previous);
  const used = previous ? uniqueMorphObjects(slide) : new Map();
  const props = (values: Partial<CanvasElement['props']>) => {
    if (current) patch([{ id: current.id, props: values }]);
  };
  const commonEvents=(e:CanvasElement)=>JSON.stringify([e.eventBindings,e.eventActions,e.dropActions,e.mediaEnd,e.action,e.groupAction]);
  const sharedGroupEvents=items.length>1 && !!items[0].groupId && items.every(e=>e.groupId===items[0].groupId && commonEvents(e)===commonEvents(items[0]));
  const batchTexts=items.filter(e=>e.type==='text'&&!e.locked);
  const batchStyle=(values:Partial<CanvasElement['props']>)=>patch(batchTexts.map(e=>({id:e.id,props:{...values,...(e.props.paragraphs?{paragraphs:e.props.paragraphs.map(p=>({...p,runs:p.runs?.map(r=>({...r,style:{...r.style,...values}}))}))}:{})}})));
  const box = current ?? selectionBounds(items);
  const [textOverflow, setTextOverflow] = useState(false);
  useEffect(() => {
    setTextOverflow(current ? textOverflows(current) : false);
  }, [current]);
  const typeNames = {
    text: '文本',
    image: '图片',
    audio: '音频',
    video: '视频',
    rectangle: '矩形',
    ellipse: '椭圆',
    line: '直线',
    arrow: '箭头',
    component: '组件',
  };
  const typeName =
    current &&
    (Object.hasOwn(typeNames, current.type)
      ? typeNames[current.type as keyof typeof typeNames]
      : `未知类型：${current.type}`);
  function geometry(key: 'x' | 'y' | 'width' | 'height', value: number) {
    if (current) patch([{ id: current.id, [key]: value }]);
    else if (key === 'x' || key === 'y')
      patch(items.map((e) => ({ id: e.id, [key]: e[key] + value - box[key] })));
    else
      patch(
        resizeSelection(
          items,
          box,
          key === 'width' ? value - box.width : 0,
          key === 'height' ? value - box.height : 0,
          key === 'width' ? 'e' : 's',
        ),
      );
  }
  return (
    <aside
      className="inspector"
      onKeyDownCapture={(event) => {
        if (event.key === 'Escape' && (event.target as HTMLElement).matches('input[type=number]')) {
          event.preventDefault();
          event.stopPropagation();
          (event.target as HTMLElement).dataset.cancelled = 'true';
          dispatch({ type: 'history.cancel' });
          (event.target as HTMLElement).blur();
        }
      }}
      onFocusCapture={(event) => {
        if (!(event.target as HTMLElement).closest('[data-inspector-search]')&&(event.target as HTMLElement).matches('input,textarea,select'))
          dispatch({ type: 'history.begin', key: 'property-input' });
      }}
      onBlurCapture={(event) => {
        if (!(event.target as HTMLElement).closest('[data-inspector-search]')&&(event.target as HTMLElement).matches('input,textarea,select'))
          dispatch({ type: 'history.commit' });
      }}
    >
      <header className="inspector-header">
        <h3>{items.length ? '对象属性' : '页面属性'}</h3>
        {component ? (
          <div className="component-shortcuts">
            <button onClick={() => showComponentPanel('settings')}>返回组件设置</button>
            {!current.locked && <button onClick={() => showComponentPanel('animation')}>编辑对象动画</button>}
          </div>
        ) : <span>{items.length?`已选择 ${items.length} 个对象`:'设计当前幻灯片'}</span>}
        <InspectorSearch root={content} identity={slide.id+state.selection.join(',')}/>
      </header>
      <div className="inspector-content" ref={content}>
      {current?.type === 'component' && (
        <details key={current.id} open className="component-settings">
          <summary>组件设置</summary>
          <ComponentPanel parametersOnly state={state} dispatch={dispatch} />
        </details>
      )}
      {current?.type === 'teaching' && (
        <fieldset key={current.id} disabled={current.locked} className="property-fields">
          <WidgetProperties element={current} project={state.project} patch={patch} dispatch={dispatch} />
        </fieldset>
      )}
      {component && !current.locked && <AnimationPanel state={state} dispatch={dispatch} />}
      <VariableEditor state={state} dispatch={dispatch} />
      {current?.type === 'text' && (
        <label>
          显示变量值
          <select
            value={current.props.variableText ?? ''}
            onChange={(e) => props({ variableText: e.target.value || undefined })}
          >
            <option value="">使用固定文字</option>
            {[
              ...(state.project.variables ?? []).map((v) => 'global.' + v.name),
              ...(slide.variables ?? []).map((v) => 'page.' + v.name),
            ].map((n) => (
              <option key={n} value={n}>
                {n.replace(/^global\./,'全局 · ').replace(/^page\./,'本页 · ')}
              </option>
            ))}
          </select>
        </label>
      )}
      {current?.type === 'audio' && <details open><summary>跨页背景音乐</summary>
        <label><input type="checkbox" checked={!!current.props.backgroundAudio} onChange={e => props({backgroundAudio:e.target.checked ? {version:1,autoStart:true} : undefined})} />翻页后继续播放</label>
        {current.props.backgroundAudio && <><label><input type="checkbox" checked={current.props.backgroundAudio.autoStart} onChange={e => props({backgroundAudio:{version:1,autoStart:e.target.checked}})} />首次进入本页时开始播放</label><small>使用下方片段循环可持续循环。放映时有独立播放、暂停与停止按钮；新的背景音乐开始时停止旧音乐。有声自动播放可能需要先点击播放。</small></>}
      </details>}
      {current && ['audio','video'].includes(current.type) && <details open><summary>音量与倍速</summary>
        <NumberField commitOnBlur label="音量（%，0 为静音）" value={Math.round((current.props.mediaVolume??1)*100)} min={0} max={500} onChange={v=>props({mediaVolume:v/100})}/>
        <NumberField commitOnBlur label="播放倍速" value={current.props.mediaPlaybackRate??1} min={0.25} max={4} step={0.25} onChange={v=>props({mediaPlaybackRate:v})}/>
      </details>}
      {current && ['audio', 'video'].includes(current.type) && (
        <details>
          <summary>媒体片段（保留原文件）</summary>
          <NumberField
            label="片段开始（秒）"
            value={current.props.mediaSegment?.start ?? 0}
            min={0}
            max={86400}
            onChange={(start) =>
              props({
                mediaSegment: {
                  ...current.props.mediaSegment,
                  start,
                  end:
                    current.props.mediaSegment?.end && current.props.mediaSegment.end > start
                      ? current.props.mediaSegment.end
                      : undefined,
                },
              })
            }
          />
          <NumberField
            label="片段结束（秒，0为原片末尾）"
            value={current.props.mediaSegment?.end ?? 0}
            min={0}
            max={86400}
            onChange={(end) => {
              if (end === 0 || end > (current.props.mediaSegment?.start ?? 0))
                props({
                  mediaSegment: {
                    ...current.props.mediaSegment,
                    start: current.props.mediaSegment?.start ?? 0,
                    end: end || undefined,
                  },
                });
            }}
          />
          <label><input type="checkbox" checked={!!current.props.mediaSegment?.loop} onChange={e=>props({mediaSegment:{...current.props.mediaSegment,start:current.props.mediaSegment?.start??0,loop:e.target.checked}})}/>循环播放片段</label>
        </details>
      )}
      {current?.type === 'video' && (
        <><label>视频显示方式<select value={current.props.fit ?? 'contain'} onChange={e=>props({fit:e.target.value as 'stretch'|'contain'|'cover'})}><option value="contain">完整显示（保持比例）</option><option value="stretch">拉伸铺满（不保持比例）</option><option value="cover">裁剪铺满（保持比例）</option></select></label><label><input type="checkbox" checked={current.props.showVideoCaption !== false} onChange={event => props({showVideoCaption: event.target.checked})} />显示视频名称栏</label></>
      )}
      {current && ['audio','video'].includes(current.type) && (
        <label>
          放映时媒体控制栏
          <select value={current.props.mediaControls ?? 'hover'} onChange={e=>props({mediaControls:e.target.value as 'hover'|'always'|'pointer'|'hidden'})}>
            <option value="hover">鼠标移入或暂停时显示（原有方式）</option>
            <option value="pointer">仅鼠标移入显示（结束后也隐藏）</option>
            <option value="hidden">始终隐藏</option>
            <option value="always">始终显示</option>
          </select>
          {current.props.mediaControls==='hidden' && <span className="hint">可通过播放动画或已有交互控制媒体播放。</span>}
        </label>
      )}
      {!component && items.length === 1 && !items[0].locked && (
        <AnimationPanel state={state} dispatch={dispatch} />
      )}
      {items.length > 1 && <BatchEventProperties key={JSON.stringify([slide.id,state.selection])} items={items} project={state.project} dispatch={dispatch}/>}
      {items.length > 1 && <BatchAnimationPanel state={state} dispatch={dispatch} />}
      {items.some((e) => e.locked) && (
        <p role="status">选择中包含锁定对象，请在选择窗格解锁后修改。</p>
      )}
      <fieldset disabled={items.some((e) => e.locked)} className="property-fields">
        {!items.length ? (
          <>
            <details open className="property-section"><summary>页面与背景</summary>
            <label>
              页面名称
              <input
                value={slide.name}
                maxLength={100}
                onChange={(event) =>
                  dispatch({ type: 'slide.patch', patch: { name: event.target.value } })
                }
              />
            </label>
            <label>
              页面背景
              <ColorInput
                type="color"
                value={slide.background}
                onChange={(event) =>
                  dispatch({ type: 'slide.patch', patch: { background: event.target.value } })
                }
              />
            </label>
            <label>
              画布比例
              <select
                value={
                  state.project.canvas.height === 1080 && state.project.canvas.width === 1920
                    ? '16:9'
                    : state.project.canvas.height === 1080 && state.project.canvas.width === 1440
                      ? '4:3'
                      : 'custom'
                }
                onChange={(event) =>
                  dispatch({ type: 'project.aspect', aspect: event.target.value as '16:9' | '4:3' })
                }
              >
                <option value="16:9">16:9 · 1920 × 1080</option>
                <option value="4:3">4:3 · 1440 × 1080</option>
                <option value="custom" disabled>
                  自定义尺寸
                </option>
              </select>
            </label>
            <CanvasSizeControls canvas={state.project.canvas} dispatch={dispatch} />
            <label>
              <input
                type="checkbox"
                checked={slide.hidden ?? false}
                onChange={(e) =>
                  dispatch({ type: 'slide.patch', patch: { hidden: e.target.checked } })
                }
              />
              隐藏幻灯片（跳过顺序播放）
            </label>
            </details>
            <GuideControls slide={slide} dispatch={dispatch} />
            <BulkStyleControls project={state.project} dispatch={dispatch} />
            <button onClick={onBackground}>导入背景图片</button>
            <TransitionControls state={state} dispatch={dispatch} />
            <button
              onClick={() => {
                if (window.confirm(`将切换设置应用到全部 ${state.project.slides.length} 页？`))
                  dispatch({ type: 'transition.all' });
              }}
            >
              切换应用到全部页面
            </button>
            {slide.backgroundImage && (
              <>
                <label>
                  背景图片模式
                  <select
                    value={slide.backgroundImage.fit}
                    onChange={(e) =>
                      dispatch({
                        type: 'slide.patch',
                        patch: {
                          backgroundImage: {
                            ...slide.backgroundImage!,
                            fit: e.target.value as 'cover' | 'contain',
                          },
                        },
                      })
                    }
                  >
                    <option value="cover">居中填充</option>
                    <option value="contain">完整适应</option>
                  </select>
                </label>
                <button
                  onClick={() =>
                    dispatch({ type: 'slide.patch', patch: { backgroundImage: undefined } })
                  }
                >
                  删除背景图片
                </button>
              </>
            )}
            <button
              onClick={() => {
                if (
                  window.confirm(
                    `将当前背景应用到全部 ${state.project.slides.length} 页？页面对象不变。`,
                  )
                )
                  dispatch({ type: 'background.all' });
              }}
            >
              背景应用到全部页面
            </button>
            <p className="hint">
              更改比例会保留对象坐标。
              <br />
              双击文字编辑；Shift + 单击多选；拖动空白处框选。
            </p>
          </>
        ) : (
          <>
            <details open className="property-section"><summary>位置与尺寸</summary>
            <p className="selection-summary">
              {items.length > 1
                ? `已选 ${items.length} 个对象${items.every((e) => e.groupId && e.groupId === items[0].groupId) ? ' · 组合' : ''}`
                : typeName}
            </p>
            {current && previous && <label>平滑切换 · 关联上一页对象
              <select aria-label="关联上一页对象" disabled={current.locked}
                value={choices.get(current.morphId ?? current.id)?.type === current.type ? current.morphId ?? current.id : ''}
                onChange={event => patch([{ id: current.id, morphId: event.target.value || crypto.randomUUID() }])}>
                <option value="">不关联（淡入）</option>
                {Array.from(choices).map(([key, item]) => {
                  if (!item || item.type !== current.type) return null;
                  const taken = used.has(key) && used.get(key) !== current;
                  return <option key={key} value={key} disabled={taken}>
                    {item.zIndex + 1}. {item.name || item.props.text?.slice(0, 24) || typeName}（{Math.round(item.x)}, {Math.round(item.y)}）{taken ? ' · 已关联' : ''}
                  </option>;
                })}
              </select>
            </label>}
            <div className="field-grid">
              {(['x', 'y', 'width', 'height'] as const).map((key) => (
                <NumberField
                  key={key}
                  label={{ x: 'X', y: 'Y', width: '宽', height: '高' }[key]}
                  value={box[key]}
                  min={key === 'width' || key === 'height' ? MIN_OBJECT_SIZE : -100000}
                  max={key === 'width' || key === 'height' ? MAX_OBJECT_SIZE : 100000}
                  onChange={(value) => geometry(key, value)}
                />
              ))}
            </div>
            {current && (
              <NumberField
                label="旋转角度"
                value={current.rotation}
                min={-3600}
                max={3600}
                onChange={(rotation) => patch([{ id: current.id, rotation }])}
              />
            )}
            <NumberField
              label="不透明度"
              value={items[0].opacity}
              min={0}
              max={1}
              step={0.1}
              onChange={(opacity) => patch(items.map((e) => ({ id: e.id, opacity })))}
            />
            {!current && <p className="hint">多选和组合统一等比缩放。旋转请拖动上方圆形手柄。</p>}
            </details>
            {items.length>1&&batchTexts.length>0&&<details open><summary>批量文字样式（{batchTexts.length} 项）</summary>
              <p className="hint">仅修改选中的未锁定文本。控件显示第一个文本的值，修改后统一应用；文字内容保持不变。</p>
              <label>字体<FontSelect label="批量字体" value={batchTexts[0].props.fontFamily} extra={state.project.fonts?.map(f=>f.family)} onChange={v=>batchStyle({fontFamily:v})}/></label>
              <NumberField label="批量字号" value={batchTexts[0].props.fontSize} min={8} max={240} onChange={fontSize=>batchStyle({fontSize})}/>
              <label>文字颜色<ColorInput aria-label="批量文字颜色" type="color" value={batchTexts[0].props.color} onChange={e=>batchStyle({color:e.target.value})}/></label>
              {(['bold','italic','underline'] as const).map((key,i)=><button key={key} aria-pressed={batchTexts.every(e=>e.props[key])} onClick={()=>batchStyle({[key]:!batchTexts.every(e=>e.props[key])})}>{['统一加粗','统一斜体','统一下划线'][i]}</button>)}
            </details>}
            {current?.type === 'text' && (
              <details open><summary>文字与排版</summary>
                {textOverflow && (
                  <p role="status">
                    文字溢出：请增大文本框或调整段落。新文本导出按边界裁切，不自动缩字。
                  </p>
                )}
                <p className="hint">
                  下方设置整框默认样式；双击画布文字并选中字词，可在“局部文字样式”工具条单独设置。
                </p>
                <label>
                  文字内容
                  <textarea
                    value={current.props.text}
                    onChange={(event) => props({ text: event.target.value })}
                  />
                </label>
                <label>
                  字体
<FontSelect label="字体" value={current.props.fontFamily} extra={state.project.fonts?.map(f=>f.family)} onChange={v=>props({fontFamily:v})}/>
                </label>
                <NumberField
                  label="字号"
                  value={current.props.fontSize}
                  min={8}
                  max={240}
                  onChange={(fontSize) => props({ fontSize })}
                />
                <label>
                  文字颜色
                  <ColorInput
                    type="color"
                    value={current.props.color}
                    onChange={(event) => props({ color: event.target.value })}
                  />
                </label>
                <div className="text-buttons">
                  <button
                    aria-pressed={current.props.bold}
                    onClick={() => props({ bold: !current.props.bold })}
                  >
                    加粗
                  </button>
                  <button
                    aria-pressed={current.props.italic}
                    onClick={() => props({ italic: !current.props.italic })}
                  >
                    斜体
                  </button>
                  <button
                    aria-pressed={current.props.underline}
                    onClick={() => props({ underline: !current.props.underline })}
                  >
                    下划线
                  </button>
                </div>
                <label>
                  文字对齐
                  <select
                    aria-label="对齐"
                    value={current.props.align}
                    onChange={(event) =>
                      props({ align: event.target.value as 'left' | 'center' | 'right' })
                    }
                  >
                    <option value="left">左对齐</option>
                    <option value="center">居中</option>
                    <option value="right">右对齐</option>
                  </select>
                </label>
                <p className="hint">
                  缺失字体回退至 Microsoft YaHei、PingFang SC 和系统 sans-serif。
                </p>
                <TextLayoutProperties element={current} patch={props} />
                <ParagraphProperties
                  element={current}
                  patch={props}
                  range={state.editingId === current.id ? state.textRange : undefined}
                />
              </details>
            )}
            {current && ['rectangle', 'ellipse'].includes(current.type) && (
              <ImageFillFields
                project={state.project}
                value={current.props.imageFill}
                onChange={(imageFill, assets, assetNames) =>
                  dispatch({
                    type: 'elements.patch',
                    assets,
                    assetNames,
                    patches: [{ id: current.id, props: { imageFill } }],
                  })
                }
              />
            )}
            {current && ['rectangle', 'ellipse', 'image','audio','video'].includes(current.type) && (
              <details><summary>{['image','audio','video'].includes(current.type)?'裁剪外形':'图形外形'}</summary>
                <OutlineProperties element={current} patch={props} />
                {['audio','video'].includes(current.type) && (!current.props.outline || current.props.outline.type==='rectangle') &&
                  <NumberField label="裁剪圆角" value={current.props.cornerRadius??0} min={0} onChange={cornerRadius=>props({cornerRadius})}/>}
              </details>
            )}
            {current?.connector && (
              <button onClick={() => patch([{ id: current.id, connector: undefined }])}>
                解除连接绑定
              </button>
            )}
            <details><summary>圆角与阴影</summary><VisualProperties items={items} patch={patch} /></details>
            {current && <DragProperties element={current} project={state.project} patch={patch} />}
            {sharedGroupEvents && <details><summary>编辑组合已有的相同触发</summary>
              <EventProperties element={items[0]} sources={items} project={state.project} patch={changes=>patch(changes.length>1?changes:items.map(item=>({...changes[0],id:item.id})))}/>
            </details>}
            {current && <EventProperties element={current} project={state.project} patch={patch} />}

            {current?.type === 'image' && (
              <ImageProperties
                element={current}
                patch={props}
                onCrop={onCrop}
                onReplace={(values, name) => {
                  const id =
                    Object.keys(state.project.assets).find(
                      (id) => state.project.assets[id] === values.src,
                    ) ?? crypto.randomUUID();
                  dispatch({
                    type: 'elements.patch',
                    patches: [{ id: current.id, props: { ...values, assetId: id } }],
                    assets: { [id]: values.src! },
                    assetNames: { [id]: name },
                  });
                }}
              />
            )}
            {current?.type === 'text' && <details><summary>文本框外观</summary>
              <label>形状<select value={current.props.outline?.type ?? 'rectangle'} onChange={e=>props({nativeTextPanel:true,outline:{type:e.target.value as 'rectangle'|'ellipse'}})}><option value="rectangle">矩形</option><option value="ellipse">椭圆</option></select></label>
              <NumberField label="文本框圆角" min={0} value={current.props.cornerRadius ?? 0} onChange={cornerRadius=>props({nativeTextPanel:true,cornerRadius})}/>
              <ShapeProperties element={current} onChange={v=>props({...v,nativeTextPanel:true})}/></details>}
            {current && ['rectangle', 'ellipse', 'line', 'arrow'].includes(current.type) && (
              <details open><summary>填充与线条</summary><ShapeProperties element={current} onChange={(values) => props(values)} /></details>
            )}
            {current &&
              ![
                'text',
                'image',
                'rectangle',
                'ellipse',
                'line',
                'arrow',
                'audio',
                'video',
                'component',
                'teaching',
              ].includes(current.type) && (
                <p className="hint">
                  此类型尚不支持内容编辑；保存时保留原数据与资源。包含此对象的页面暂不能导出。
                </p>
              )}
          </>
        )}
      </fieldset>
      </div>
    </aside>
  );
}
