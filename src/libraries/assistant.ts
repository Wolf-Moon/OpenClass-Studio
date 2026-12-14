import { effectProtocol } from '../transitions/catalog';
import { advancedVRProtocol } from '../panorama/advancedModel';
import { builtInShapes } from './shapes';
import { builtInAnimations, customTransition } from './animations';
import type { Project } from '../model';
import { resourceLabel } from '../displayNames';
export function parseLibraryJSON(text: string): any {
  if (text.length > 70 * 1024 * 1024) throw Error('资源包过大');
  const clean = text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1');
  return JSON.parse(clean);
}
export function libraryPrompt(
  kind: 'shapes' | 'animations',
  need: string,
  project: Project,
  assets: string[],
) {
  return (
    effectProtocol +
    `制作OpenClass可编辑${kind === 'shapes' ? '图形' : '动画'}包。仅返回一个json代码块，不输出JS/HTML/SVG脚本，不编造未支持字段。用户需求：${need}\n` +
    (kind === 'shapes'
      ? `格式示例（完整几何、props、zIndex按数组顺序、ID唯一）：${JSON.stringify(builtInShapes()[0])}\n允许文字text、图片image、rectangle、ellipse、line、arrow，最多100对象；多个对象插入后组合且可解组。所有资源仅用内嵌data URL，或者已授权的assetId。图片需要props.src和assetId，当前绑定资源的src由宿主补充。图形外形props.outline支持triangle/diamond/polygon(sides)/star(sides,innerRatio)/custom(points归一化0..1)/freehand/bezier。line可用props.linePattern:{version:1,kind:solid/wave/zigzag/dashed/dotted/dashdot/double/repeat,period:4..500,amplitude:0..250,gap:0..100,start:none/arrow/circle,end:none/arrow/circle,headSize:2..100}；延长时重复单元重新生成，不把波浪转换为被拉长的固定路径。kind=repeat时必须附加unit:{points:[{x:0.5,y:0},{x:1,y:1},{x:0,y:1}],width:12,height:12,spacing:8,closed:true,filled:true}。points为2..128个0..1归一化坐标，可自定义任意多边形或折线重复单元；width/height为1..500像素，spacing为0..500像素的单元边缘间距，closed/filled均布尔值，filled=true需要closed=true。三角形、菱形等重复阵列必须使用repeat，不要用固定对象拼接。单元大小不随线条尺寸缩放，长度只改变完整单元数量；对象height应大于unit.height加线宽。颜色六位十六进制或transparent。没有动画、事件或组件。绑定图片必须实际引用：${JSON.stringify(assets.map((id) => ({ id, name: resourceLabel(project, id) })))}`
      : `对象动画包示例：${JSON.stringify(builtInAnimations().find((p) => p.id === 'builtin-fade-in'))}\n翻页动画包示例：${JSON.stringify({ format: 'openclass.animation', version: 1, id: 'user.transition', name: '自定义翻页', kind: 'transition', transition: customTransition() })}\n对象动画animations数组1..100；每条完整version:1,id,name,category:enter/emphasis/exit/path,targetId占位,duration:1..60000,delay:0..60000,trigger:click/with/after,repeat:1..100,autoReverse可选布尔值（正向后反向，每周期总时长加倍）；textParagraph可选从0开始的文字段落索引；repeatForever可选布尔值（无限重复，不能用于媒体控制；后续不能after，主序列下次点击结束，子序列重启或离页结束）,enabled:true,order,mode:relative/absolute,end:hold/restore,tracks。属性x/y/rotation/scaleX/scaleY/opacity/blur/clip/glow/color；clip为0..100裁切百分比，direction指定left/right/up/down；blur/glow为非负像素，color为0..1混合比例且只支持纯色矩形/椭圆，动画color:#RRGGBB为目标色/辉光颜色。路径用同步x/y关键帧，时长控制速度；对象轨道不支持局部网格变形；卷角请用翻页effect.kind=curl，不接受任意着色器代码。keys:[{time:0..1严格递增,value,interpolation:linear/hold,easing:{type:linear/preset/cubicBezier/expression}}]，表达式仅t、pi、e及sin/cos/abs/min/max/pow等数学函数，不支持任意代码。翻页duration:100..10000，type支持none/morph/fade/push/cover/uncover/wipe/split/zoom/slide/checker/blinds/flip/custom/effect，direction:left/right/up/down。morph 在目标页按同类型对象的 morphId（默认对象 id）匹配，关联标识须页内唯一。custom={incoming:轨道数组,outgoing:轨道数组}，仅x/y/rotation/scaleX/scaleY/opacity/blur/clip；x/y为页面百分比。`) +
    (kind === 'animations'
      ? '\n全景场景切换包使用kind:panorama，panorama字段为以下effect结构。' + advancedVRProtocol
      : '') +
    '\n无法实现时仅返回{"notice":"具体原因"}，不可用静态图伪装功能。包中name最多60字符，format与version不可省略。'
  );
}
