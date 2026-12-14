import { effectProtocol } from '../transitions/catalog.js';
import { advancedVRProtocol } from '../panorama/advancedModel';
import { assertJson } from '../projectValidation.js';

export const API_VERSION = '1.15.0';
export type Permission = 'read' | 'edit' | 'delete' | 'export';
export type Scope = {
  kind: 'project' | 'slide' | 'elements' | 'parameter';
  slideId?: string;
  elementIds?: string[];
  parameterKey?: string;
  panoramaSceneId?: string;
};
export type Binding = {
  id: string;
  assetId: string;
  slideId: string;
  elementId?: string;
  parameterKey?: string;
  policy: 'required' | 'optional' | 'reference-only' | 'excluded';
  sceneId?: string;
  hotspotId?: string;
  usage: 'insert' | 'replace' | 'component-parameter' | 'reference';
};
export type Grant = {
  projectId: string;
  sessionId: string;
  scope: Scope;
  permissions: Permission[];
  bindings: Binding[];
  expiresAt: number;
  autoExecute?: boolean;
  panoramaMark?: { elementId: string; sceneId: string; yaw: number; pitch: number };
};
export type Operation = { id: string; [key: string]: unknown };
export type PlanInput = { expectedRevision: number; operations: Operation[] };
type Schema = {
  description?: string;
  type?: string;
  properties?: Record<string, Schema>;
  required?: readonly string[];
  additionalProperties?: boolean;
  enum?: readonly unknown[];
  items?: Schema;
  minItems?: number;
  maxItems?: number;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  const?: unknown;
};
const str: Schema = { type: 'string', minLength: 1, maxLength: 128 };
const num: Schema = { type: 'number', minimum: -100000, maximum: 100000 };
const object = (properties: Record<string, Schema>, required: string[] = []): Schema => ({
  type: 'object',
  properties,
  required,
  additionalProperties: false,
});
const customAnimation = object(
  {
    name: { ...str, maxLength: 100 },
    category: { enum: ['enter', 'emphasis', 'exit', 'path'] },
    mode: { enum: ['relative', 'absolute'] },
    end: { enum: ['hold', 'restore'] },
    delay: { type: 'number', minimum: 0, maximum: 60000 },
    repeat: { type: 'integer', minimum: 1, maximum: 100 },
    autoReverse: { type: 'boolean', description: '每周期正向播放后反向返回；总周期时长加倍。' },
    textParagraph: {
      type: 'integer',
      minimum: 0,
      maximum: 9999,
      description: '文字段落索引，从0开始；省略为整个对象。',
    },
    repeatForever: {
      type: 'boolean',
      description:
        '无限重复；主序列下次点击结束，子序列重启或离页结束；后续不能使用after；媒体控制动作不能启用。',
    },
    tracks: {
      type: 'array',
      minItems: 1,
      maxItems: 10,
      items: object(
        {
          property: {
            description:
              'x/y为位置，rotation角度，scaleX/scaleY倍率，opacity透明度；clip为0..100裁切百分比并由动画direction指定方向；blur/glow为非负像素；color为0..1目标色混合（仅纯色矩形/椭圆），动画color字段指定目标/辉光颜色。路径可用同步x/y关键帧，duration控制速度。不支持卷角和任意着色器。',
            enum: [
              'x',
              'y',
              'rotation',
              'scaleX',
              'scaleY',
              'opacity',
              'blur',
              'clip',
              'glow',
              'color',
            ],
          },
          keys: {
            type: 'array',
            minItems: 1,
            maxItems: 128,
            items: object(
              {
                time: { type: 'number', minimum: 0, maximum: 1 },
                value: num,
                interpolation: { enum: ['linear', 'hold'] },
                easing: object(
                  {
                    type: { enum: ['linear', 'preset', 'cubicBezier', 'expression'] },
                    name: str,
                    steps: { type: 'integer', minimum: 1, maximum: 100 },
                    points: {
                      type: 'array',
                      minItems: 4,
                      maxItems: 4,
                      items: { type: 'number', minimum: -10, maximum: 10 },
                    },
                    expression: { type: 'string', minLength: 1, maxLength: 512 },
                  },
                  ['type'],
                ),
              },
              ['time', 'value'],
            ),
          },
        },
        ['property', 'keys'],
      ),
    },
  },
  ['category', 'tracks'],
);
customAnimation.description =
  '自定义关键帧，不能与preset或animationId混用。scaleX/scaleY的1、1.5、2分别是原始大小的100%、150%、200%，不是累乘；保持结果用end:hold。百分比选择器用单关键帧time:0，value为目标倍率，可从任意当前大小直接切换。平滑插值使用明确起终值。';
export const patchSchema = object({
  eventBindings: {
    type: 'array',
    maxItems: 32,
    items: { type: 'object' },
    description:
      '统一事件绑定列表。每项version:1,trigger:click/drop/ended/sceneEnter/sceneLeave/hotspot/viewComplete/modelPoint，word可选关键词、occurrence第几次匹配、hotspotId平面组件热点可选，sourceId在drop事件中指定本页投放区域对象ID（每区域独立计次；省略则所有区域共用计次），在全景事件中指定场景或热点ID。3D 模型观察台的 modelPoint 来源是教师或学生点选的观察点，sourceId 填该观察点 ID，省略则监听全部。actions为默认动作，rounds为多次触发动作数组，completion:stop/restart。动作支持modelView(targetId,viewId)切换本页模型实例的观察点、sequence(sequenceId)、animation(targetId,animationIds)、show/hide/toggle(targetId)、media(assetId,popup)、page/pagePopup(targetId,popup)、url(url)、previous/next/back（上一页/下一页/返回跳转来源）、resetPage、updateData(variable:global.名称或page.名称,operation:set/increment/push/pop/insert/remove/clear/setKey/deleteKey,value/index/key为JSON表达式)。condition为已有数据表达式（编辑器提供可视化条件编辑）；支持eq/ne/gt/gte/lt/lte比较和and/or/not组合，变量须为global.名称或page.名称。子序列内只能with/after，无单击。',
  },
  eventActions: {
    type: 'object',
    description: '单个统一事件，结构同eventBindings条目，优先使用eventBindings。',
  },
  x: num,
  y: num,
  width: { ...num, minimum: 1 },
  height: { ...num, minimum: 1 },
  morphId: { ...str, minLength: 1, maxLength: 128, description: '跨页平滑切换关联标识。同一对象在不同页使用相同 morphId，页内唯一，实际 id 仍须全局唯一。' },
  rotation: num,
  opacity: { type: 'number', minimum: 0, maximum: 1 },
  name: { ...str, maxLength: 60 },
  visible: { type: 'boolean' },
  locked: { type: 'boolean' },
  action: {
    type: 'object',
    description:
      '旧版兼容动作；新建交互优先用eventBindings统一入口。type:none/previous/next/back/page/url/media/pagePopup；media用assetId引用授权媒体；pagePopup用target页面ID；弹窗可加popup配置（version:1,x/y/width/height百分比,enter/exit/resize效果,duration毫秒,fitContent/borderless/closeOutside布尔,closeAfterMediaMs播放结束后延时、closeAfterMs弹出后延时（均毫秒，可省略）；borderless:true隐藏窗口控件栏并强制closeOutside:true）。page用target页面ID，url用url完整http(s)网址。',
  },
  playbackDrag: {
    type: 'object',
    description:
      '放映拖放：多区域使用version:2,snap:false,once:false,action:none,regions数组（1~32项，每项targetId接收对象,snap布尔,once布尔,success:stay/return/hide,action:none/page/pagePopup/media,pageId/assetId/popup可选）。同一源的投放区域矩形随对象旋转，必须互不重叠；接边允许。多区域仅successRule:region。每区域动作与多次触发用eventBindings中trigger:drop,sourceId:接收对象ID,rounds,completion配置。旧单区域可用version:1,targetId接收对象,snap布尔,once布尔,action:none/page/pagePopup/media,pageId目标页,assetId媒体资源,popup共用弹窗配置；pathId可选自绘曲线对象，success:stay/return/hide，successRule:region/endpoint。',
  },
  mediaEnd: {
    type: 'object',
    description:
      '音视频自然结束动作：version:1,actions数组。每项type为animation(targetId,animationIds)/show/hide/toggle(targetId)/media(assetId)/page/pagePopup(targetId)/url(url)/previous/next/back。使用真实动画ID。',
  },
  dropActions: {
    type: 'object',
    description:
      '拖放成功后附加动作（与playbackDrag位置设置并用）：version:1,actions数组。每项type为animation(targetId,animationIds)/show/hide/toggle(targetId)/media(assetId)/page/pagePopup(targetId)/url(url)/previous/next/back。使用真实动画ID。',
  },
  teachingState: {
    type: 'object',
    description:
      '仅旧工程兼容；新方案使用host.variables与eventBindings。教学状态规则，version:1,initiallyHidden布尔,event:none/click/drop,once布尔,condition可选{variable,operator:eq/gte/lte,value数值},actions:[{type:set,variable,value}/{type:show或hide,targetId}/{type:media,assetId,popup?}/{type:pagePopup,pageId,popup?}/{type:reset}]。仅本页数值条件。',
  },
  reveal: { type: 'object', description: '逐步呈现：step整数,effect:appear/fade,duration毫秒。' },

  props: object({
    linePattern: {
      type: 'object',
      description:
        '仅line/arrow使用参数化重复线条。完整字段version:1,kind:solid/wave/zigzag/dashed/dotted/dashdot/double/repeat,period:4..500像素,amplitude:0..250,gap:0..100,start/end:none/arrow/circle,headSize:2..100。调整width会增加重复数，不拉伸波长/线宽/端点。kind=repeat时必须附加unit:{points:[{x:0.5,y:0},{x:1,y:1},{x:0,y:1}],width:12,height:12,spacing:8,closed:true,filled:true}。points为2..128个0..1归一化坐标，可自定义任意多边形或折线重复单元；width/height为1..500像素，spacing为0..500像素的单元边缘间距，closed/filled均布尔值，filled=true需要closed=true。三角形、菱形等重复阵列必须使用repeat，不要用固定对象拼接。单元大小不随线条尺寸缩放，长度只改变完整单元数量；对象height应大于unit.height加线宽。默认period24,amplitude8,gap6,headSize18,start/end:none。',
    },
    text: { type: 'string', maxLength: 10000 },
    fontSize: { type: 'number', minimum: 8, maximum: 240 },
    fontFamily: str,
    color: str,
    fill: str,
    stroke: str,
    strokeWidth: { type: 'number', minimum: 0, maximum: 100 },
    bold: { type: 'boolean' },
    italic: { type: 'boolean' },
    underline: { type: 'boolean' },
    align: { enum: ['left', 'center', 'right'] },
    textLayout: {
      type: 'object',
      description: 'top/right/bottom/left非负像素，vertical:top/middle/bottom。',
    },
    paragraphs: {
      type: 'array',
      maxItems: 1000,
      items: { type: 'object' },
      description:
        '完整段落数组；每段text,lineHeight(倍数),before/after像素,list:none/bullet/number,level:0..2，可有fontSize和runs。保留未修改段落及runs；text须与段落拼接一致。',
    },
    fit: { enum: ['stretch', 'contain', 'cover'] },
    imageEffects: {
      type: 'object',
      description:
        '图片非破坏效果：完整字段version:1,rotation(-360..360),flipX/flipY布尔,hue(-180..180),saturation/brightness/contrast(0..300，默认100),blur(0..50像素),feather(0..50百分比)。默认角度和模糊羽化为0。',
    },
    crop: {
      type: 'object',
      description: '源图归一化区域x/y/width/height，范围0..1；图片适配选cover。',
    },
    outline: {
      type: 'object',
      description:
        'type:rectangle/ellipse/triangle/diamond/polygon/star/custom/freehand/bezier；bezier.points为3n+1个归一化控制点，freehand.points为2至256个点，closed可选；自绘points:[{x:0..1,y:0..1}]。',
    },
    outlineOnly: { type: 'boolean' },
    dashed: { type: 'boolean' },
    cornerRadius: { type: 'number', minimum: 0, maximum: 5000 },
    gradient: { type: 'object', description: '兼容start/end与angle；多色渐变version:2，type:linear/radial/conic，stops:[{color,position:0..1}]（2至32个），centerX/centerY:0..1。颜色支持六位十六进制或transparent。' },
    shadow: {
      type: 'object',
      description: 'enabled布尔、offsetX/offsetY偏移、blur模糊、color六位颜色或transparent、opacity:0..1。',
    },
    imageFill: object({ assetId: str, fit: { enum: ['cover', 'contain', 'stretch'] } }, [
      'assetId',
      'fit',
    ]),
    variableText: {
      type: 'string',
      description: '文本框显示变量值，global.名称或page.名称；保留字体排版。',
    },
    initiallyHidden: { type: 'boolean' },
    mediaSegment: {
      type: 'object',
      description: 'start秒>=0,end秒可省略，必须大于start；loop布尔。仅播放片段，原文件保留。',
    },
    mediaVolume: {type:'number',minimum:0,maximum:5},
    mediaPlaybackRate: {type:'number',minimum:0.25,maximum:4},
    mediaControls: { enum: ['hover', 'always', 'pointer', 'hidden'] },
    // Audio only; segment.loop controls music looping independently of animations.
    backgroundAudio: {
      ...object({ version: { const: 1 }, autoStart: { type: 'boolean' } }, [
        'version',
        'autoStart',
      ]),
      description:
        '仅audio：跨页背景音乐。autoStart为首次进入来源页自动开始；翻页保持进度，返回不重播；新背景音乐播放时暂停旧曲。循环使用mediaSegment:{start:0,loop:true}，不是无限重复播放动作。放映有全局播放/暂停/停止按钮。',
    },
    teachingWidget: {
      type: 'object',
      description:
        '仅编辑旧工程teaching对象；使用现有上下文的version:1结构及kind，更新标题/说明/字体/内容/appearance。新建请用组件目录的component.add。嵌入网页kind:web可设置allowNavigation布尔，默认false，仅在用户要求控件内浏览时启用，本地HTML的新窗口链接转为当前框架跳转；Electron外部网页使用带地址栏的隔离浏览器，不授予父页面访问权限。B站视频若需导出HTML播放，可使用https://player.bilibili.com/player.html?bvid=对应BV号&autoplay=0；任意网站仍受自身嵌入策略限制。',
    },
    componentAppearance: {
      type: 'object',
      description:
        'version:1,size可选width/height（20..16384），parts以稳定部件ID为键，每部件x/y/width/height百分比。surface配置整体容器，结构同部件（x:0,y:0,width:100,height:100）。支持visible/background/borderColor/borderWidth/radius/opacity/text/align/vertical/imageFill；rotation(-360..360)、zIndex(-1000..1000)；shape为rectangle/ellipse/pill/diamond/hexagon/triangle/custom，custom使用points:[{x,y}]（3..64点，0..100）。media:{assetId,fit:cover/contain/stretch,opacity:0..1}可用授权图片/GIF/MP4/WebM装饰，置于功能内容后方，视频静音循环。视频不得放入imageFill、slide.backgroundImage或image类型参数。整体背景示例：{version:1,parts:{},surface:{x:0,y:0,width:100,height:100,media:{assetId:授权视频ID,fit:cover,opacity:1}}}；修改时保留已有parts和surface样式。颜色支持六位十六进制或transparent。不能改部件ID或功能，不能使用远程src；保留未修改部件。',
    },
  }),
});
const objectId: Schema = {
  ...str,
  description:
    '已有对象使用上下文中的真实 id；本批新对象使用 $name，并必须有较早的 element.add 或插入媒体的 asset.assign 操作声明 ref:"name"。不能凭空写 $newObject、$last 或按名称猜测 ID。',
};
const target = {
  slideId: { ...str, description: '必须使用上下文提供的真实页面 id，不使用对象 ref。' },
  elementId: objectId,
};
const specs: Record<
  string,
  { fields: Record<string, Schema>; required: string[]; description: string }
> = {
  'host.sequences': {
    fields: {
      slideId: str,
      sequences: {
        type: 'object',
        description:
          'version:1,main引用数组,sub数组。引用{id,animationId,trigger:click/with/after,delay:毫秒,duration:可选毫秒}；sub每项{id,name,conflict:ignore/restart/queue,entries:引用数组}，子序列禁止click。必须使用已有动画id或前序animation.set声明的$ref；引用不改变定义。主序列必须明确保留所需普通动画。',
      },
    },
    required: ['slideId', 'sequences'],
    description: '替换当前页序列编排，需要页面或工程授权，保存为工程格式14。',
  },
  'host.variables': {
    fields: {
      slideId: str,
      scope: { enum: ['global', 'page'] },
      variables: {
        type: 'array',
        maxItems: 64,
        items: { type: 'object' },
        description:
          '每项{name,type:number/string/boolean/list/dictionary,initial:对应JSON值}，名称不带global./page.前缀。',
      },
    },
    required: ['slideId', 'scope', 'variables'],
    description:
      '定义变量；global需要工程授权，page需要页面授权。读取表达式{variable:"page.名称"}，常量{literal:值}，操作{op:add/sub/mul/div/eq/gte/and/get/length等,args:[表达式]}。',
  },
  'project.theme': {
    fields: { background: str, text: str, accent: str },
    required: ['background', 'text', 'accent'],
    description: '批量更换工程背景/文字/强调色，六位十六进制颜色；与界面主题替换一致，需工程授权。',
  },
  'project.font': {
    fields: { from: str, to: str },
    required: ['from', 'to'],
    description: '批量替换工程字体，from可为*，to为本机/工程字体名称；需工程授权。',
  },
  'element.clear': {
    fields: {
      ...target,
      fields: {
        type: 'array',
        minItems: 1,
        maxItems: 10,
        items: {
          enum: [
            'imageFill',
            'crop',
            'outline',
            'gradient',
            'shadow',
            'componentAppearance',
            'mediaEnd',
            'dropActions',
            'playbackDrag',
            'teachingState',
            'reveal',
          ],
        },
      },
    },
    required: ['slideId', 'elementId', 'fields'],
    description: '移除指定可选设置，恢复缺省效果；不删除对象和动画。',
  },
  'element.manage': {
    fields: { ...target, name: str, visible: { type: 'boolean' }, locked: { type: 'boolean' } },
    required: ['slideId', 'elementId'],
    description: '管理对象显示隐藏、名称和锁定；locked:false显式解锁。',
  },
  'project.canvas': {
    fields: {
      width: { type: 'integer', minimum: 240, maximum: 16384 },
      height: { type: 'integer', minimum: 240, maximum: 16384 },
    },
    required: ['width', 'height'],
    description: '设置全局画布尺寸，需要整份工程授权。',
  },
  'elements.arrange': {
    fields: {
      slideId: str,
      elementIds: { type: 'array', minItems: 1, maxItems: 100, items: objectId },
      operation: { enum: ['align', 'distribute', 'group', 'ungroup', 'layer', 'connector'] },
      value: str,
    },
    required: ['slideId', 'elementIds', 'operation'],
    description:
      '排列多对象。align value:left/center/right/top/middle/bottom；distribute:x/y；layer:top/up/down/bottom；group/ungroup/connector无需value。',
  },
  'element.copyToSlide': {
    fields: { ...target, targetSlideId: str },
    required: ['slideId', 'elementId', 'targetSlideId'],
    description: '跨页复制对象及其资源，需源和目标页授权。',
  },
  'element.copyFormat': {
    fields: { ...target, sourceId: objectId },
    required: ['slideId', 'elementId', 'sourceId'],
    description: '应用同页授权对象的格式，兼容性与GUI格式刷一致。',
  },
  'slide.add': { fields: { name: str }, required: [], description: '新增页面（仅整份工程授权）' },
  'slide.update': {
    fields: {
      slideId: str,
      name: str,
      background: str,
      hidden: { type: 'boolean' },
      backgroundImage: {
        type: 'object',
        description:
          '仅图片背景：assetId为授权图片，fit:cover/contain。禁止视频；组件视频背景用componentAppearance.surface.media。',
      },
      transition: {
        type: 'object',
        description:
          effectProtocol +
          'type:none/morph/fade/push/cover/uncover/wipe/split/zoom/slide/checker/blinds/flip/custom/effect，duration:100..10000毫秒，direction:left/right/up/down。morph 为平滑切换，按两页同类型对象的 morphId（省略时用对象 id）一一匹配，连续移动、缩放、旋转。custom须提供custom:{incoming:轨道数组,outgoing:轨道数组}，轨道结构同自定义对象动画，属性仅x/y/rotation/scaleX/scaleY/opacity/blur/clip，x/y单位为页面百分比。',
      },
      guides: { type: 'object', description: 'x/y为参考线像素数组' },
      rulers: { type: 'boolean' },
    },
    required: ['slideId'],
    description: '修改页面名称、背景色或隐藏状态',
  },
  'slide.delete': {
    fields: { slideId: str },
    required: ['slideId'],
    description: '删除页面，需要额外删除确认',
  },
  'slide.duplicate': {
    fields: { slideId: str },
    required: ['slideId'],
    description: '复制页面（仅整份工程授权）',
  },
  'slide.move': {
    fields: { slideId: str, index: { type: 'integer', minimum: 0, maximum: 499 } },
    required: ['slideId', 'index'],
    description: '重排页面（仅整份工程授权）',
  },
  'element.add': {
    fields: {
      ref: {
        ...str,
        description:
          '本批新对象的唯一别名，例如 ellipse1（不带 $，字母开头）。后续 elementId/targetId 用 $ellipse1。先创建，再引用。若后续会用到此对象，必须提供此字段。',
      },
      slideId: str,
      kind: { enum: ['text', 'rectangle', 'ellipse', 'line', 'arrow'] },
      patch: patchSchema,
    },
    required: ['slideId', 'kind'],
    description: '创建文字或基础形状；可设 ref（例如 ellipse），后续操作用 $ellipse 引用新对象',
  },
  'element.update': {
    fields: { ...target, patch: patchSchema },
    required: ['slideId', 'elementId', 'patch'],
    description: '修改对象文字、整框默认样式与几何属性；局部字词样式必须使用 text.style',
  },
  'text.style': {
    fields: {
      ...target,
      text: {
        type: 'string',
        minLength: 1,
        maxLength: 10000,
        description: '精确匹配待设置样式的原文字（区分大小写，支持跨段换行）；不修改文字内容。',
      },
      occurrence: {
        type: 'integer',
        minimum: 1,
        maximum: 10000,
        description: '从1开始的第几处非重叠匹配；有重复时必须指定此项或 all:true，不能猜测。',
      },
      all: {
        type: 'boolean',
        description: '仅用户要求所有匹配处时设为 true；不能与 occurrence 同时使用。',
      },
      mode: {
        enum: ['merge', 'clear'],
        description:
          '默认 merge，仅更新指定样式；clear 清除匹配文字的局部格式并恢复整框/段落默认值，此时不提供 style。',
      },
      style: object({
        fontFamily: str,
        fontSize: { type: 'number', minimum: 8, maximum: 240 },
        color: { ...str, description: '六位十六进制颜色或transparent，例如 #ff0000' },
        bold: { type: 'boolean' },
        italic: { type: 'boolean' },
        underline: { type: 'boolean' },
      }),
    },
    required: ['slideId', 'elementId', 'text'],
    description:
      '只修改普通文本框内精确匹配的局部文字：字体、字号、颜色、加粗、斜体和下划线。保留其他字词及未指定样式。重复词需 occurrence 或 all:true；找不到即拒绝。不能用 element.update 的整框样式替代此命令。可引用同批 element.add ref 创建的文本框。',
  },
  'element.delete': {
    fields: target,
    required: ['slideId', 'elementId'],
    description: '删除对象，需要额外删除确认',
  },
  'element.duplicate': {
    fields: target,
    required: ['slideId', 'elementId'],
    description: '复制对象（需要页面或工程授权）',
  },
  'component.add': {
    fields: { slideId: str, definitionId: str, overrides: { type: 'object' }, ref: str },
    required: ['slideId', 'definitionId'],
    description:
      '从现有组件目录实例化；只允许已暴露参数。若目录含已导入的联网活动组件，优先使用其ai说明和参数，不要因学生提交/跨设备同步而改用HTML。活动编号不同代表不同任务，相同编号复用课堂状态；按组活动由教师在放映的联网课堂面板分组。组件制作助手已开放network.activities.v1通用活动接口，但不要在本工具中编造不存在的组件定义。',
  },
  'component.update': {
    fields: { ...target, overrides: { type: 'object' } },
    required: ['slideId', 'elementId', 'overrides'],
    description: '修改指定组件实例参数',
  },
  'component.bindActivity': {
    fields: { ...target, sourceInstanceId: str },
    required: ['slideId', 'elementId'],
    description: '显式绑定同定义同版本的已有联网活动。sourceInstanceId为来源组件对象ID（可跨页），不填则新建独立活动且不复制提交。名称相同不自动共享。绑定后活动参数联动，外观和allowSaveData独立；需要所有受影响对象的编辑授权。',
  },
  'animation.set': {
    fields: {
      ref: {
        ...str,
        description:
          '单个新动画别名；后续mediaEnd.actions.animationIds可用$name，不能用于批量动画。',
      },
      ...target,
      elementIds: { type: 'array', minItems: 1, maxItems: 100, items: objectId },
      preset: str,
      custom: customAnimation,
      duration: { type: 'number', minimum: 100, maximum: 10000 },
      direction: { enum: ['left', 'right', 'up', 'down'] },
      mode: { enum: ['replace', 'append'] },
      trigger: { enum: ['click', 'with', 'after'] },
    },
    required: ['slideId'],
    description:
      '设置普通动画，elementId/elementIds二选一，可一次对最多100个对象添加相同动画；每个对象独立ID，按elementIds顺序追加。preset或custom二选一。custom开放自定义轨道/关键帧/缓动，默认保持结果；trigger控制click/with/after。默认只替换普通动画，保留已绑定的触发器动画及序列；append按全页顺序追加。背景放大150%可用custom的scaleX/scaleY从1到1.5，end:hold；文字出现动画用with与其同时。',
  },
  'animation.update': {
    fields: {
      ...target,
      elementIds: { type: 'array', minItems: 1, maxItems: 100, items: objectId },
      animationId: str,
      filter: { enum: ['ordinary', 'trigger', 'all'] },
      patch: object({
        order: {
          type: 'integer',
          minimum: 0,
          maximum: 10000,
          description: '零起始序号；冲突时原位置及后续动画后移。',
        },
        duration: { type: 'number', minimum: 1, maximum: 60000 },
        delay: { type: 'number', minimum: 0, maximum: 60000 },
        repeat: { type: 'integer', minimum: 1, maximum: 100 },
        autoReverse: { type: 'boolean', description: '每周期正向播放后反向返回；总周期时长加倍。' },
        textParagraph: {
          type: 'integer',
          minimum: 0,
          maximum: 9999,
          description: '文字段落索引，从0开始；省略为整个对象。',
        },
        repeatForever: {
          type: 'boolean',
          description:
            '无限重复；主序列下次点击结束，子序列重启或离页结束；后续不能使用after；媒体控制动作不能启用。',
        },
        trigger: { enum: ['click', 'with', 'after'] },
        end: { enum: ['hold', 'restore'] },
        enabled: { type: 'boolean' },
      }),
    },
    required: ['slideId', 'patch'],
    description:
      '修改现有动画且保留ID、轨道与绑定。elementId/elementIds二选一；animationId/filter二选一。单段用inspect返回的animationId；多对象批量用elementIds和filter:ordinary/trigger/all。仅修改patch明确字段。普通触发方式仅适用于ordinary；不能直接停用被绑定动画。整批原子提交。',
  },
  'animation.delete': {
    fields: {
      ...target,
      elementIds: { type: 'array', minItems: 1, maxItems: 100, items: objectId },
      animationId: str,
      filter: { enum: ['ordinary', 'trigger', 'all'] },
    },
    required: ['slideId'],
    description:
      '删除单个动画或多对象动画，不删除对象。elementId/elementIds二选一；animationId/filter二选一。单个动画使用实际animationId，批量明确选择ordinary/trigger/all。删除时同步移除序列对应步骤，空绑定删除，其余步骤及动画保留；所有受影响的源对象也须获授权且未锁定，需要edit和delete权限。',
  },
  'interaction.set': {
    fields: {
      ...target,
      targetId: objectId,
      word: { type: 'string', minLength: 1, maxLength: 200 },
      occurrence: { type: 'integer', minimum: 1, maximum: 1000 },
      mode: { enum: ['show', 'toggle', 'move', 'animation'] },
      animationId: str,
      alternateAnimationId: str,
      hotspotId: str,
      completion: { enum: ['stop', 'restart'] },
      sequence: {
        type: 'array',
        minItems: 1,
        maxItems: 32,
        items: {
          type: 'object',
          additionalProperties: false,
          properties: {
            animationId: str,
            preset: str,
            custom: customAnimation,
            duration: { type: 'number', minimum: 100, maximum: 10000 },
            direction: { enum: ['left', 'right', 'up', 'down'] },
            amplitude: { type: 'number', minimum: 1, maximum: 10000 },
          },
        },
      },
      exitPreset: str,
      preset: str,
      custom: customAnimation,
      direction: { enum: ['left', 'right', 'up', 'down'] },
      amplitude: { type: 'number', minimum: 1, maximum: 10000 },
      append: {
        type: 'boolean',
        description: '同一文本框绑定另一个词语时必须 true，保留之前交互；默认替换。',
      },
      dx: {
        type: 'number',
        minimum: -10000,
        maximum: 10000,
        description: 'move 水平位移，正值向右；课件坐标像素。',
      },
      dy: {
        type: 'number',
        minimum: -10000,
        maximum: 10000,
        description: 'move 垂直位移，正值向下。',
      },
      duration: {
        type: 'number',
        minimum: 0,
        maximum: 10000,
        description: 'move 动画时长毫秒，默认500。',
      },
    },
    required: ['slideId', 'elementId', 'targetId', 'mode'],
    description:
      '统一使用 mode:animation。多次点击序列使用 sequence 数组，每步指定 animationId、preset 或 custom（三选一），可附 duration/direction/amplitude；completion 为 stop（默认无动作）或 restart（再次点击从头开始）。sequence 不与顶层 preset/custom/animationId/exitPreset 混用。图片/形状可作为整个对象热点；组件热点用 hotspotId，不填 word。指定已有 animationId、preset 或 custom（三选一）；custom 支持自定义轨道/关键帧/缓动，精确缩放用 scaleX/scaleY 的 1、1.5、2 表示100%、150%、200%，end:hold保持结果；需要再次点击退出时可加 exitPreset 或已有 alternateAnimationId。多个词语分别绑定时后续用 append:true。显示使用 appear/fade-in，隐藏使用 disappear/fade-out，移动使用 line 加 direction/amplitude。历史 show/toggle/move 输入仅作兼容，执行时自动转换为动画触发器并迁移同目标旧绑定，相关源和目标必须获授权。只有绑定的动画不随背景点击播放，同一目标未绑定动画仍属于普通时间线。',
  },
  'asset.assign': {
    fields: {
      ...target,
      assetId: str,
      parameterKey: str,
      ref: {
        ...str,
        description:
          '仅插入新的媒体对象时可声明别名，例如 audioEI；不带 $。后续用 $audioEI 引用。替换已有对象或设置组件参数时不要提供 ref。',
      },
    },
    required: ['slideId', 'assetId'],
    description:
      '将本地资源插入页面，替换媒体对象，或绑定组件参数；不上传媒体。插入时省略 elementId，可用 ref 声明新音视频/图片对象的别名。',
  },
};
for (const action of [
  'scene.add',
  'scene.update',
  'scene.delete',
  'scene.copy',
  'scene.move',
  'hotspot.add',
  'hotspot.update',
  'hotspot.delete',
  'settings',
])
  specs['panorama.' + action] = {
    fields: {
      ...target,
      sceneId: str,
      hotspotId: str,
      patch: { type: 'object' },
      index: { type: 'integer', minimum: 0, maximum: 31 },
      useMarkedPosition: { type: 'boolean' },
    },
    required: [
      'slideId',
      'elementId',
      ...(action === 'settings' ? [] : ['sceneId']),
      ...(action.startsWith('hotspot.') ? ['hotspotId'] : []),
    ],
    description:
      advancedVRProtocol +
      '全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。',
  };
export const capabilities = Object.entries(specs).map(([id, spec]) => ({
  id,
  version: API_VERSION,
  description: spec.description,
  inputSchema: {
    ...object({ id: { const: id }, ...spec.fields }, ['id', ...spec.required]),
    description: spec.description,
  },
  permissions: id.endsWith('.delete') ? ['edit', 'delete'] : ['edit'],
  undoable: true,
  target: id.startsWith('slide.') ? 'slide' : 'element',
  errorCodes: [
    'invalid_reference',
    'invalid_arguments',
    'permission_denied',
    'target_not_found',
    'stale_revision',
    'requires_confirmation',
    'not_connected',
    'unsupported_capability',
    'binding_conflict',
    'resource_type_mismatch',
    'unsupported_media',
  ],
  sideEffects: 'project',
  requiresApproval: true,
  outputSchema: object(
    { operationId: str, affectedIds: { type: 'array', items: str }, revision: { type: 'integer' } },
    ['operationId', 'affectedIds', 'revision'],
  ),
}));
export const planSchema = {
  type: 'object',
  additionalProperties: false,
  required: ['expectedRevision', 'operations'],
  properties: {
    expectedRevision: { type: 'integer', minimum: 0 },
    operations: {
      type: 'array',
      minItems: 1,
      maxItems: 50,
      items: { oneOf: capabilities.map((c) => c.inputSchema) },
    },
  },
};
export class AIError extends Error {
  constructor(
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
export function fail(code: string, message: string): never {
  throw new AIError(code, message);
}
export function validate(schema: Schema, value: unknown, path = '参数'): void {
  if ('const' in schema && value !== schema.const) fail('invalid_arguments', path + ' 不匹配');
  if (schema.enum && !schema.enum.includes(value))
    fail('invalid_arguments', path + ' 不在允许列表');
  if (schema.type === 'object') {
    if (!value || typeof value !== 'object' || Array.isArray(value))
      fail('invalid_arguments', path + ' 需要对象');
    const v = value as Record<string, unknown>;
    for (const key of schema.required ?? [])
      if (!Object.hasOwn(v, key)) fail('invalid_arguments', path + ' 缺少 ' + key);
    for (const [key, item] of Object.entries(v)) {
      if (schema.additionalProperties === false && !Object.hasOwn(schema.properties ?? {}, key))
        fail('invalid_arguments', path + ' 未知字段 ' + key);
      if (schema.properties?.[key]) validate(schema.properties[key], item, path + '.' + key);
    }
  } else if (schema.type === 'array') {
    if (
      !Array.isArray(value) ||
      value.length < (schema.minItems ?? 0) ||
      value.length > (schema.maxItems ?? Infinity)
    )
      fail('invalid_arguments', path + ' 列表数量无效');
    if (schema.items) value.forEach((v) => validate(schema.items!, v, path));
  } else if (schema.type === 'string') {
    if (
      typeof value !== 'string' ||
      value.length < (schema.minLength ?? 0) ||
      value.length > (schema.maxLength ?? Infinity)
    )
      fail('invalid_arguments', path + ' 文字长度无效');
  } else if (schema.type === 'number' || schema.type === 'integer') {
    if (
      typeof value !== 'number' ||
      !Number.isFinite(value) ||
      (schema.type === 'integer' && !Number.isInteger(value)) ||
      value < (schema.minimum ?? -Infinity) ||
      value > (schema.maximum ?? Infinity)
    )
      fail('invalid_arguments', path + ' 数字无效');
  } else if (schema.type === 'boolean' && typeof value !== 'boolean')
    fail('invalid_arguments', path + ' 需要布尔值');
}
export function validatePlan(input: PlanInput) {
  assertJson(input);
  if (Array.isArray(input?.operations) && input.operations.length === 0)
    fail(
      'empty_plan',
      '模型未提出可执行操作，工程未修改。插入音乐需要先导入本地音频并绑定到页面或音频对象；无法执行的任务请补充目标或素材。',
    );
  validate(
    object(
      {
        expectedRevision: { type: 'integer', minimum: 0 },
        operations: { type: 'array', minItems: 1, maxItems: 50 },
      },
      ['expectedRevision', 'operations'],
    ),
    input,
  );
  for (const op of input.operations) {
    const c = capabilities.find((c) => c.id === op?.id);
    if (!c) fail('unsupported_capability', '不支持的编辑命令');
    validate(c.inputSchema, op);
  }
}
