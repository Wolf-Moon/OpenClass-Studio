import {gradientStops} from '../gradient';
import JSZip from 'jszip';
import * as XLSX from 'xlsx';
import type { Project, CanvasElement } from '../model';
import { assertProject, parseDataURL, sha256 } from '../projectValidation';
import { packProject } from '../projectIO';
import { paragraphsOf } from '../paragraphs';
import { styleAt } from '../textRuns';
import { widgetOf, dataRows } from '../dataWidgets/model';
import { outlinePoints } from '../outline';
import { xml, escape as x, namespaces, relationships, ns, type Issue } from './xml';
import { exportTiming } from './timing';
import { effectiveCrop } from '../imageCrop';
import { textInteractionsOf } from '../interactions';
const emu = (v: number) => Math.round(v * 9525);
const rgb = (v: unknown) =>
  typeof v === 'string' && /^#[\da-f]{6}$/i.test(v) ? v.slice(1) : '000000';
const fill = (v: unknown, opacity = 1) =>
  v === 'transparent' || v === 'none'
    ? '<a:noFill/>'
    : `<a:solidFill><a:srgbClr val="${rgb(v)}"><a:alpha val="${Math.round(opacity * 100000)}"/></a:srgbClr></a:solidFill>`;
const groupBase =
  '<p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr>';
export async function exportPptx(project: Project, options: { includeRecovery?: boolean } = {}) {
  assertProject(project);
  const zip = new JSZip(),
    issues: Issue[] = [],
    overrides: { path: string; type: string }[] = [],
    defaults = new Map<string, string>([
      ['rels', 'application/vnd.openxmlformats-package.relationships+xml'],
      ['xml', 'application/xml'],
    ]);
  const put = (path: string, value: string, type?: string) => {
    zip.file(path, xml(value));
    if (type)
      overrides.push({
        path,
        type: 'application/vnd.openxmlformats-officedocument.' + type + '+xml',
      });
  };
  const rel = (path: string, rs: Parameters<typeof relationships>[0]) =>
    zip.file(path, relationships(rs));
  const media = new Map<string, { path: string; mime: string }>();
  async function embed(src: string) {
    const { bytes, mimeType } = parseDataURL(src),
      hash = await sha256(bytes);
    if (media.has(hash)) return media.get(hash)!;
    const ext: Record<string, string> = {
      'image/png': 'png',
      'image/jpeg': 'jpg',
      'image/gif': 'gif',
      'image/webp': 'webp',
      'audio/mpeg': 'mp3',
      'audio/wav': 'wav',
      'audio/mp4': 'm4a',
      'video/mp4': 'mp4',
      'video/webm': 'webm',
      'audio/ogg': 'ogg',
    };
    if (!ext[mimeType]) throw Error('PPTX不支持该素材类型：' + mimeType);
    const path = 'ppt/media/' + hash + '.' + ext[mimeType];
    zip.file(path, bytes);
    defaults.set(ext[mimeType], mimeType);
    const result = { path, mime: mimeType };
    media.set(hash, result);
    return result;
  }
  rel('_rels/.rels', [{ id: 'rId1', type: 'officeDocument', target: 'ppt/presentation.xml' }]);
  put(
    'ppt/presentation.xml',
    `<p:presentation ${namespaces}><p:sldMasterIdLst><p:sldMasterId id="2147483648" r:id="rIdMaster"/></p:sldMasterIdLst><p:sldIdLst>${project.slides.map((_, i) => `<p:sldId id="${256 + i}" r:id="rId${i + 1}"/>`).join('')}</p:sldIdLst><p:sldSz cx="${emu(project.canvas.width)}" cy="${emu(project.canvas.height)}"/><p:notesSz cx="6858000" cy="9144000"/></p:presentation>`,
    'presentationml.presentation.main',
  );
  rel('ppt/_rels/presentation.xml.rels', [
    { id: 'rIdMaster', type: 'slideMaster', target: 'slideMasters/slideMaster1.xml' },
    ...project.slides.map((_, i) => ({
      id: 'rId' + (i + 1),
      type: 'slide',
      target: `slides/slide${i + 1}.xml`,
    })),
  ]);
  put(
    'ppt/slideMasters/slideMaster1.xml',
    `<p:sldMaster ${namespaces}><p:cSld><p:spTree>${groupBase}</p:spTree></p:cSld><p:clrMap accent1="accent1" accent2="accent2" accent3="accent3" accent4="accent4" accent5="accent5" accent6="accent6" bg1="lt1" bg2="lt2" folHlink="folHlink" hlink="hlink" tx1="dk1" tx2="dk2"/><p:sldLayoutIdLst><p:sldLayoutId id="2147483649" r:id="rId1"/></p:sldLayoutIdLst></p:sldMaster>`,
    'presentationml.slideMaster',
  );
  rel('ppt/slideMasters/_rels/slideMaster1.xml.rels', [
    { id: 'rId1', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' },
    { id: 'rId2', type: 'theme', target: '../theme/theme1.xml' },
  ]);
  put(
    'ppt/slideLayouts/slideLayout1.xml',
    `<p:sldLayout ${namespaces} type="blank" preserve="1"><p:cSld name="空白"><p:spTree>${groupBase}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sldLayout>`,
    'presentationml.slideLayout',
  );
  rel('ppt/slideLayouts/_rels/slideLayout1.xml.rels', [
    { id: 'rId1', type: 'slideMaster', target: '../slideMasters/slideMaster1.xml' },
  ]);
  put(
    'ppt/theme/theme1.xml',
    `<a:theme xmlns:a="${ns}/drawingml/2006/main" name="OpenClass"><a:themeElements><a:clrScheme name="OpenClass">${Object.entries(
      {
        dk1: '000000',
        lt1: 'FFFFFF',
        dk2: '17233D',
        lt2: 'EDF5FF',
        accent1: '367CC1',
        accent2: 'E39335',
        accent3: '57A579',
        accent4: '9368B7',
        accent5: 'DC6682',
        accent6: '4C9EA8',
        hlink: '0563C1',
        folHlink: '954F72',
      },
    )
      .map(([k, v]) => `<a:${k}><a:srgbClr val="${v}"/></a:${k}>`)
      .join(
        '',
      )}</a:clrScheme><a:fontScheme name="OpenClass">${['majorFont', 'minorFont'].map((k) => `<a:${k}><a:latin typeface="Arial"/><a:ea typeface="Microsoft YaHei"/><a:cs typeface="Arial"/></a:${k}>`).join('')}</a:fontScheme><a:fmtScheme name="OpenClass"><a:fillStyleLst>${Array(3).fill('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>').join('')}</a:fillStyleLst><a:lnStyleLst>${Array(3).fill('<a:ln w="9525"><a:solidFill><a:schemeClr val="phClr"/></a:solidFill><a:prstDash val="solid"/></a:ln>').join('')}</a:lnStyleLst><a:effectStyleLst>${Array(3).fill('<a:effectStyle><a:effectLst/></a:effectStyle>').join('')}</a:effectStyleLst><a:bgFillStyleLst>${Array(3).fill('<a:solidFill><a:schemeClr val="phClr"/></a:solidFill>').join('')}</a:bgFillStyleLst></a:fmtScheme></a:themeElements></a:theme>`,
    'theme',
  );
  let chartIndex = 0;
  for (let page = 0; page < project.slides.length; page++) {
    const s = project.slides[page],
      rs: Parameters<typeof relationships>[0] = [
        { id: 'rIdLayout', type: 'slideLayout', target: '../slideLayouts/slideLayout1.xml' },
      ],
      ids = new Map(s.elements.map((e, i) => [e.id, i + 2]));
    const report = (message: string, object?: string, level: Issue['level'] = 'approximation') =>
      issues.push({ page: page + 1, object, level, message });
    const addRel = (type: string, target: string, external = false) => {
      const id = 'rId' + rs.length;
      rs.push({ id, type, target, external });
      return id;
    };
    const xfrm = (e: CanvasElement, tag = 'a:xfrm') =>
      `<${tag} rot="${Math.round(e.rotation * 60000)}"${e.type === 'image' ? `${e.props.imageEffects?.flipX ? ' flipH="1"' : ''}${e.props.imageEffects?.flipY ? ' flipV="1"' : ''}` : ''}><a:off x="${emu(e.x)}" y="${emu(e.y)}"/><a:ext cx="${emu(e.width)}" cy="${emu(e.height)}"/></${tag}>`;
    function link(e: CanvasElement) {
      const a = e.action;
      if (!a) return '';
      if (a.type === 'url') return `<a:hlinkClick r:id="${addRel('hyperlink', a.url, true)}"/>`;
      if (a.type === 'page') {
        const i = project.slides.findIndex((s) => s.id === a.target);
        if (i >= 0)
          return `<a:hlinkClick r:id="${addRel('slide', `slide${i + 1}.xml`)}" action="ppaction://hlinksldjump"/>`;
      }
      if (a.type === 'next' || a.type === 'previous')
        return `<a:hlinkClick action="ppaction://hlinkshowjump?jump=${a.type === 'next' ? 'nextslide' : 'previousslide'}"/>`;
      report('点击动作 ' + a.type + ' 未映射到PPT', e.name, 'unsupported');
      return '';
    }
    function nv(e: CanvasElement) {
      return `<p:cNvPr id="${ids.get(e.id)}" name="${x(e.name ?? e.type)}"${!e.visible ? ' hidden="1"' : ''}>${link(e)}</p:cNvPr>`;
    }
    function text(e: CanvasElement) {
      const p = e.props,
        t = p.textLayout,
        style = (st: any) =>
          `spc="${Math.round((st.letterSpacing??0)*75)}" sz="${Math.round((st.fontSize ?? p.fontSize) * 75)}" b="${(st.bold ?? p.bold) ? 1 : 0}" i="${(st.italic ?? p.italic) ? 1 : 0}" u="${(st.underline ?? p.underline) ? 'sng' : 'none'}"`;
      const fonts = (st: any) =>
        `${fill(st.color ?? p.color, e.opacity)}<a:latin typeface="${x(st.fontFamily ?? p.fontFamily)}"/><a:ea typeface="${x(st.fontFamily ?? p.fontFamily)}"/>`;
      return `<p:txBody><a:bodyPr wrap="square" anchor="${t?.vertical === 'middle' ? 'ctr' : t?.vertical === 'bottom' ? 'b' : 't'}" lIns="${emu(t?.left ?? 0)}" rIns="${emu(t?.right ?? 0)}" tIns="${emu(t?.top ?? 0)}" bIns="${emu(t?.bottom ?? 0)}"/><a:lstStyle/>${paragraphsOf(
        e,
      )
        .map((para) => {
          const positions = [
            ...new Set([
              0,
              para.text.length,
              ...(para.runs ?? []).flatMap((r) => [r.start, r.end]),
            ]),
          ].sort((a, b) => a - b);
          return `<a:p><a:pPr algn="${p.align === 'center' ? 'ctr' : p.align === 'right' ? 'r' : 'l'}" lvl="${para.level}" indent="${emu(para.firstLineIndent??0)}" marL="${emu((para.list==='none'?0:24*(para.level+1))+Math.max(0,-(para.firstLineIndent??0)))}"><a:lnSpc>${para.lineHeightMode==='fixed'?`<a:spcPts val="${Math.round(para.lineHeight*75)}"/>`:`<a:spcPct val="${Math.round(para.lineHeight*100000)}"/>`}</a:lnSpc><a:spcBef><a:spcPts val="${Math.round(para.before * 75)}"/></a:spcBef><a:spcAft><a:spcPts val="${Math.round(para.after * 75)}"/></a:spcAft>${para.list === 'bullet' ? '<a:buChar char="•"/>' : para.list === 'number' ? '<a:buAutoNum type="arabicPeriod"/>' : '<a:buNone/>'}<a:defRPr ${style({ fontSize: para.fontSize,letterSpacing:para.letterSpacing })}>${fonts({})}</a:defRPr></a:pPr>${positions
            .slice(0, -1)
            .map((start, i) => {
              const st = { fontSize: para.fontSize,letterSpacing:para.letterSpacing, ...styleAt(para, start) };
              return `<a:r><a:rPr ${style(st)}>${fonts(st)}</a:rPr><a:t xml:space="preserve">${x(para.text.slice(start, positions[i + 1]))}</a:t></a:r>`;
            })
            .join('')}<a:endParaRPr ${style({ fontSize: para.fontSize,letterSpacing:para.letterSpacing })}/></a:p>`;
        })
        .join('')}</p:txBody>`;
    }
    let body = '';
    for (const original of [...s.elements].sort((a, b) => a.zIndex - b.zIndex)) {
      let e = original;
      const p = e.props,
        w = widgetOf(project, e);
      if (e.groupId) report('组合已展开为独立可编辑对象', e.name, 'info');
      if (
        e.playbackDrag ||
        textInteractionsOf(e).some(b => b.mode !== 'animation' || b.word || b.hotspotId || !b.animationId || b.animationIds?.length || b.alternateAnimationId) ||
        e.mediaEnd ||
        e.eventActions ||
        e.dropActions
      )
        report('拖放、关键词或媒体结束等OpenClass交互未导出为PPT行为', e.name, 'unsupported');
      if (
        e.eventBindings?.some(
          (b) => b.trigger !== 'click' || b.word || b.actions.some((a) => a.type !== 'sequence'),
        )
      )
        report('非对象点击序列的事件绑定未转换', e.name, 'unsupported');
      if (p.shadow || (p.imageEffects && (p.imageEffects.rotation || p.imageEffects.hue || p.imageEffects.saturation !== 100 || p.imageEffects.brightness !== 100 || p.imageEffects.contrast !== 100 || p.imageEffects.blur || p.imageEffects.feather)) || p.linePattern || p.variableText)
        report('阴影、图片滤镜、重复线型或动态文字按基础外观转换', e.name);
      if (p.backgroundAudio)
        report('跨页背景音乐的持续范围需在PowerPoint中重新设置', e.name, 'unsupported');
      if (p.mediaSegment)
        report('媒体裁剪与循环设置需在PowerPoint中重新设置', e.name, 'unsupported');
      if (w?.kind === 'table' || w?.kind === 'chart') {
        const d = w.data,
          rows = dataRows(project, w);
        let graphic = '';
        if (w.kind === 'table') {
          const cols = Math.max(1, rows[0]?.length ?? 1);
          graphic = `<a:graphicData uri="${ns}/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1" bandRow="1"/><a:tblGrid>${Array(
            cols,
          )
            .fill(`<a:gridCol w="${emu(e.width / cols)}"/>`)
            .join('')}</a:tblGrid>${rows
            .map(
              (row, ri) =>
                `<a:tr h="${emu(e.height / rows.length)}">${row
                  .map((cell: any, ci: number) => {
                    const st = { ...(ri ? d.body : d.header), ...d.cellStyles?.[`${ri}:${ci}`] },
                      te = {
                        ...e,
                        props: { ...p, ...st, text: String(cell ?? ''), paragraphs: undefined },
                      };
                    return `<a:tc>${text(te).replaceAll('p:txBody', 'a:txBody')}<a:tcPr>${fill(st.background ?? (ri ? '#ffffff' : '#245b92'))}</a:tcPr></a:tc>`;
                  })
                  .join('')}</a:tr>`,
            )
            .join('')}</a:tbl></a:graphicData>`;
        } else {
          const chartPath = `ppt/charts/chart${++chartIndex}.xml`,
            chartType = d.chartType + 'Chart';
          const workbook = XLSX.utils.book_new();
          XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet(rows), 'Data');
          const workbookPath = `ppt/embeddings/chart${chartIndex}.xlsx`;
          zip.file(workbookPath, XLSX.write(workbook, { type: 'array', bookType: 'xlsx' }));
          defaults.set('xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
          rel(`ppt/charts/_rels/chart${chartIndex}.xml.rels`, [
            { id: 'rIdData', type: 'package', target: `../embeddings/chart${chartIndex}.xlsx` },
          ]);
          const series = d.series
            .map(
              (col: number, i: number) =>
                `<c:ser><c:idx val="${i}"/><c:order val="${i}"/><c:tx><c:v>${x(rows[0]?.[col])}</c:v></c:tx><c:cat><c:strRef><c:f>Data!$A$2:$A$${rows.length}</c:f><c:strCache><c:ptCount val="${rows.length - 1}"/>${rows
                  .slice(1)
                  .map((r: any, j: number) => `<c:pt idx="${j}"><c:v>${x(r[0])}</c:v></c:pt>`)
                  .join(
                    '',
                  )}</c:strCache></c:strRef></c:cat><c:val><c:numRef><c:f>Data!$${XLSX.utils.encode_col(col)}$2:$${XLSX.utils.encode_col(col)}$${rows.length}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${rows.length - 1}"/>${rows
                  .slice(1)
                  .map(
                    (r: any, j: number) =>
                      `<c:pt idx="${j}"><c:v>${Number(r[col]) || 0}</c:v></c:pt>`,
                  )
                  .join('')}</c:numCache></c:numRef></c:val></c:ser>`,
            )
            .join('');
          const axes = ['bar', 'line'].includes(d.chartType),
            axis = axes ? '<c:axId val="1"/><c:axId val="2"/>' : '';
          put(
            chartPath,
            `<c:chartSpace xmlns:c="${ns}/drawingml/2006/chart" xmlns:a="${ns}/drawingml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><c:chart><c:plotArea><c:layout/><c:${chartType}>${d.chartType === 'bar' ? '<c:barDir val="col"/><c:grouping val="clustered"/>' : d.chartType === 'line' ? '<c:grouping val="standard"/>' : ''}${series}${d.chartType === 'doughnut' ? '<c:holeSize val="50"/>' : ''}${axis}</c:${chartType}>${axes ? `<c:catAx><c:axId val="1"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="b"/><c:tickLblPos val="${d.showXAxisLabels === false ? 'none' : 'nextTo'}"/><c:crossAx val="2"/></c:catAx><c:valAx><c:axId val="2"/><c:scaling><c:orientation val="minMax"/></c:scaling><c:axPos val="l"/><c:tickLblPos val="${d.showYAxisLabels === false ? 'none' : 'nextTo'}"/><c:crossAx val="1"/></c:valAx>` : ''}</c:plotArea>${d.showLegend ? '<c:legend><c:legendPos val="r"/></c:legend>' : ''}<c:plotVisOnly val="1"/></c:chart><c:externalData r:id="rIdData"><c:autoUpdate val="0"/></c:externalData></c:chartSpace>`,
            'drawingml.chart',
          );
          graphic = `<a:graphicData uri="${ns}/drawingml/2006/chart"><c:chart xmlns:c="${ns}/drawingml/2006/chart" r:id="${addRel('chart', '../charts/chart' + chartIndex + '.xml')}"/></a:graphicData>`;
          report('图表包含可编辑Excel数据；宿主表格绑定、点击交互和样式不等价保留', e.name);
        }
        body += `<p:graphicFrame><p:nvGraphicFramePr>${nv(e)}<p:cNvGraphicFramePr/><p:nvPr/></p:nvGraphicFramePr>${xfrm(e, 'p:xfrm')}<a:graphic>${graphic}</a:graphic></p:graphicFrame>`;
        continue;
      }
      if (['component', 'teaching'].includes(e.type)) {
        report('专有组件以可编辑说明框替代；原功能需OpenClass播放', e.name, 'unsupported');
        e = {
          ...e,
          type: 'text',
          props: { ...p, text: '[' + (e.name ?? 'OpenClass组件') + ']', paragraphs: undefined },
        };
      }
      if (['image', 'audio', 'video'].includes(e.type)) {
        try {
          const source = p.assetId ? project.assets[p.assetId] : p.src;
          if (!source) throw Error('缺少素材');
          const m = await embed(source),
            r = addRel(
              e.type === 'image' ? 'image' : e.type,
              '../media/' + m.path.split('/').pop(),
            );
          if (e.type === 'image') {
            const c = p.fit === 'cover' || p.fit === 'stretch' ? effectiveCrop(e) : undefined;
            const ratio = (p.sourceWidth ?? e.width) / (p.sourceHeight ?? e.height);
            const frameRatio = e.width / e.height;
            const insetX = p.fit === 'contain' ? Math.round(Math.max(0, 1 - ratio / frameRatio) * 50000) : 0;
            const insetY = p.fit === 'contain' ? Math.round(Math.max(0, 1 - frameRatio / ratio) * 50000) : 0;
            body += `<p:pic><p:nvPicPr>${nv(e)}<p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="${r}"/>${c ? `<a:srcRect l="${Math.round(c.x * 100000)}" t="${Math.round(c.y * 100000)}" r="${Math.round((1 - c.x - c.width) * 100000)}" b="${Math.round((1 - c.y - c.height) * 100000)}"/>` : ''}<a:stretch><a:fillRect l="${insetX}" r="${insetX}" t="${insetY}" b="${insetY}"/></a:stretch></p:blipFill><p:spPr>${xfrm(e)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
          } else {
            const poster = await embed(
              'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',
            );
            const posterId = addRel('image', '../media/' + poster.path.split('/').pop());
            body += `<p:pic><p:nvPicPr>${nv(e)}<p:cNvPicPr/><p:nvPr><a:${e.type}File r:link="${r}"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="${posterId}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${xfrm(e)}<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></p:spPr></p:pic>`;
            report('媒体已嵌入；播放兼容性取决于PowerPoint版本和编解码器', e.name, 'info');
          }
          continue;
        } catch (error) {
          report(String(error), e.name, 'unsupported');
          e = { ...e, type: 'text', props: { ...p, text: '[缺失素材]', paragraphs: undefined } };
        }
      }
      const q = e.props;
      let geom = `<a:prstGeom prst="${e.type === 'ellipse' ? 'ellipse' : ['line', 'arrow'].includes(e.type) ? 'line' : q.outline?.type === 'triangle' ? 'triangle' : q.outline?.type === 'diamond' ? 'diamond' : q.cornerRadius ? 'roundRect' : 'rect'}"><a:avLst/></a:prstGeom>`;
      if (
        q.outline &&
        ['custom', 'polygon', 'star', 'freehand', 'bezier'].includes(q.outline.type)
      ) {
        const points = outlinePoints(q.outline);
        geom = `<a:custGeom><a:avLst/><a:gdLst/><a:ahLst/><a:cxnLst/><a:rect l="0" t="0" r="w" b="h"/><a:pathLst><a:path w="100000" h="100000"${q.outline.closed === false ? ' fill="none"' : ''}>${points.map((pt, i) => `<a:${i ? 'lnTo' : 'moveTo'}><a:pt x="${Math.round(pt.x * 100000)}" y="${Math.round(pt.y * 100000)}"/></a:${i ? 'lnTo' : 'moveTo'}>`).join('')}${q.outline.closed === false ? '' : '<a:close/>'}</a:path></a:pathLst></a:custGeom>`;
        if (q.outline.type === 'bezier') report('贝塞尔曲线已采样为可编辑折线', e.name);
      }
      let surface = fill(
        e.type === 'text' ? (q.controlStyle?.background ?? 'transparent') : q.fill,
        e.opacity,
      );
      if (q.gradient) {
        const g=q.gradient;
        const stops=gradientStops(g).map(stop=>`<a:gs pos="${Math.round(stop.position*100000)}"><a:srgbClr val="${rgb(stop.color)}"><a:alpha val="${stop.color==='transparent'?0:Math.round(e.opacity*100000)}"/></a:srgbClr></a:gs>`).join('');
        const path=g.type==='radial'?`<a:path path="circle"><a:fillToRect l="${Math.round((g.centerX??.5)*100000)}" t="${Math.round((g.centerY??.5)*100000)}" r="${Math.round((1-(g.centerX??.5))*100000)}" b="${Math.round((1-(g.centerY??.5))*100000)}"/></a:path>`:`<a:lin ang="${Math.round(g.angle*60000)}" scaled="1"/>`;
        surface=`<a:gradFill><a:gsLst>${stops}</a:gsLst>${path}</a:gradFill>`;
        if(g.type==='conic')report('PPTX不支持锥形渐变，已降级为保留全部色标的线性渐变',e.id);
      }
      if (q.imageFill) {
        const m = await embed(project.assets[q.imageFill.assetId]);
        surface = `<a:blipFill><a:blip r:embed="${addRel('image', '../media/' + m.path.split('/').pop())}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
      }
      body += `<p:sp><p:nvSpPr>${nv(e)}<p:cNvSpPr${e.type === 'text' ? ' txBox="1"' : ''}/><p:nvPr/></p:nvSpPr><p:spPr>${xfrm(e)}${geom}${surface}<a:ln w="${emu(e.type === 'text' ? (q.controlStyle?.borderWidth ?? 0) : q.strokeWidth)}">${fill(e.type === 'text' ? (q.controlStyle?.borderColor ?? 'transparent') : q.stroke)}${q.dashed ? '<a:prstDash val="dash"/>' : ''}${e.type === 'arrow' ? '<a:tailEnd type="triangle"/>' : ''}</a:ln></p:spPr>${e.type === 'text' ? text(e) : ''}</p:sp>`;
    }
    let bg = fill(s.background);
    if (s.backgroundImage) {
      const m = await embed(project.assets[s.backgroundImage.assetId]);
      bg = `<a:blipFill><a:blip r:embed="${addRel('image', '../media/' + m.path.split('/').pop())}"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>`;
    }
    let transition = '';
    if (s.transition && s.transition.type !== 'none') {
      const t = s.transition,
        supported = [
          'fade',
          'push',
          'wipe',
          'split',
          'cover',
          'uncover',
          'zoom',
          'blinds',
          'checker',
        ].includes(t.type),
        kind = supported ? t.type : 'fade';
      transition = `<p:transition spd="${t.duration < 750 ? 'fast' : t.duration > 1250 ? 'slow' : 'med'}"><p:${kind}${['push', 'wipe', 'cover', 'uncover'].includes(kind) ? ` dir="${({ left: 'l', right: 'r', up: 'u', down: 'd' } as any)[t.direction ?? 'left']}"` : ''}/></p:transition>`;
      if (!supported) report('自定义转场 ' + t.type + ' 使用淡化近似');
    }
    put(
      `ppt/slides/slide${page + 1}.xml`,
      `<p:sld ${namespaces}${s.hidden ? ' show="0"' : ''}><p:cSld name="${x(s.name)}"><p:bg><p:bgPr>${bg}<a:effectLst/></p:bgPr></p:bg><p:spTree>${groupBase}${body}</p:spTree></p:cSld><p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr>${transition}${exportTiming(s, ids, project.canvas, report)}</p:sld>`,
      'presentationml.slide',
    );
    rel(`ppt/slides/_rels/slide${page + 1}.xml.rels`, rs);
  }
  if (options.includeRecovery) {
    defaults.set('ocproj', 'application/octet-stream');
    defaults.set('json', 'application/json');
  }
  put(
    '[Content_Types].xml',
    `<Types xmlns="${ns}/package/2006/content-types">${[...defaults].map(([Extension, ContentType]) => `<Default Extension="${Extension}" ContentType="${ContentType}"/>`).join('')}${overrides.map((o) => `<Override PartName="/${o.path}" ContentType="${o.type}"/>`).join('')}</Types>`,
  );
  if (options.includeRecovery) {
    const fingerprint = [];
    for (const name of Object.keys(zip.files)
      .filter((n) => !zip.files[n].dir)
      .sort())
      fingerprint.push({ name, hash: await sha256(await zip.files[name].async('uint8array')) });
    zip.file('openclass/fingerprint.json', JSON.stringify(fingerprint));
    zip.file('openclass/project.ocproj', await packProject(project));
  }
  issues.push({
    page: 0,
    level: 'info',
    message:
      'PPTX使用本机字体；OpenClass专有交互无法由PowerPoint完整执行。请检查转换报告，并在目标PowerPoint/WPS版本验收。',
  });
  return {
    bytes: await zip.generateAsync({
      type: 'uint8array',
      compression: 'DEFLATE',
      compressionOptions: { level: 3 },
    }),
    issues,
  };
}
