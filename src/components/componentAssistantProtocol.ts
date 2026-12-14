import { htmlAuthoringProtocol } from './htmlAuthoringProtocol';
import { componentAuthoringContract } from './authoringContract';
import { componentEditorProtocol } from './editorSchema';
import { advancedVRProtocol } from '../panorama/advancedModel';
import { networkComponentProtocol, classroomAIProtocol } from '../network/transportProtocol';
import { resourceLabel } from '../displayNames.js';
import { dataExampleDefinition } from './dataExample.js';
import { assistantColor } from './assistantColors';
import { teachingDefinitions } from '../teaching/componentDefinitions';
import { countdownDefinition } from './countdown';
import { builtInComponents } from './builtins';
import { validateDefinition } from './validation';
import { referencedAssets, packComponent } from './packageIO';
import { createElement, createProject, type Project } from '../model';
import { validateComponentAI } from './aiMetadata';
import type { ComponentEntry } from './model';
export function componentAssistantPrompt(
  requirement: string,
  project: Project,
  bindings: Record<string, string> = {},
) {
  const example = structuredClone(builtInComponents()[0]);
  example.definition.componentId = 'user.example-card';
  example.definition.ai = {
    version: 1,
    summary: '点击揭示答案的知识卡片',
    usage:
      '用component.add创建；component.update通过title/answer/button/image/theme参数调整。可通过componentAppearance编辑部件布局和样式。',
    examples: ['制作一道点击后揭示答案的思考题'],
  };
  if (/计时|倒数|timer|countdown/i.test(requirement)) {
    example.definition = countdownDefinition();
    example.definition.componentId = 'user.example-countdown';
    example.assets = {};
  }
  return `${componentAuthoringContract()}${componentEditorProtocol}${htmlAuthoringProtocol}
你是OpenClass Studio组件制作助手。默认必须优先生成原生声明式组件，方便教师逐个部件自由编辑。先核对下述能力；不得因为熟悉HTML、需要变量/列表/字典/定时器/媒体背景/读取课件变量而退回HTML。仅当需求确实依赖未开放能力时，说明具体missingCapabilities及影响后才提供HTML替代方案；用户明确要求不做HTML时只给能力缺口，不得偷偷嵌入网页。需求：${requirement}\n仅返回一个json代码块，内容为{"definition":组件定义,"assets":资源ID到dataURL的映射}；或{"files":{"definition.json":"完整JSON文件文本","assets.json":"资源映射JSON文件文本","README.md":"使用说明"}}。缺少素材/不支持时返回{"notice":"说明","materials":[{"name":"文件名","kind":"image/audio/video/font/html/other","purpose":"用途","requirements":"要求"}]}，列出全部缺失文件。宿主能力缺失应返回notice和missingCapabilities字符串数组，不得把定时器、动作等能力写入materials。不要编造素材或远程引用。\n复用下方完整可运行示例的字段结构，声明式方案不要返回独立JS、TS文件或占位按钮；无法表达的功能使用下述本地HTML方案。组件必须有稳定部件ID、可编辑参数及bindings；所有内部图形和文字可在外观编辑器拖动、缩放、设置样式，defaultAppearance可选。componentId使用user.前缀；componentSchemaVersion为1.0.0，componentKind为composite，componentVersion语义版本。内部对象type仅支持text、image、rectangle、ellipse、line、arrow、component、teaching；矩形必须写rectangle，不要使用SVG名称rect；圆形使用等宽高ellipse。不要发明button等对象类型，按钮用text或rectangle部件绑定click交互。所有元素要有完整几何、visible/locked、zIndex、props字段。所有对象（包括矩形/线条/图片）均需基础props：fill、stroke、color为六位十六进制颜色如#ffffff，strokeWidth、fontSize、fontFamily、bold、italic、underline、align也需提供。允许transparent表示完全透明；不要使用none或rgba，部分透明使用对应opacity字段。图片必须assetId引用，不能src；图片填充props.imageFill={assetId,fit:cover/contain/stretch}。所有颜色参数允许transparent表示透明；图形gradient支持version:2、type:linear/radial/conic、stops:[{color,position:0..1}]，保留start/end/angle供兼容。参数可为shortText/longText/number/boolean/color/image/media/enum/slideTarget/animationRef/hotspotList/list/dictionary，bindings每项为{parameter,target:{elementId,path}}，path使用props.text/props.fill/props.color/props.fontSize/props.assetId/props.fit/props.appearanceSkin.media.assetId/props.appearanceSkin.media.fit/x/y/width/height/rotation/opacity/visible。\n交互为{id,source:{elementId,event:click/init},actions:[{type:show/hide/toggleVisibility,targetElementId}/{type:setState,stateId}/{type:toggleState,states:[id1,id2]}/{type:playAnimation,animationId}/{type:navigateSlide,parameter}]}，states为{id,overrides:[{elementId,path,value}]}。不要发明可执行宿主脚本或未支持的动作。做不到的功能必须明确说明，不能以静态图替代功能。必须提供ai:{version:1,summary,usage,examples:[字符串]}，usage说明如何使用component.add/update及每个参数；不得要求越权。\n宿主支持data.v1通用数据结构，优先使用声明式组件实现计分、题库、任务列表、字典查询，不要仅因为需要变量或数组而退回HTML。requiredCapabilities包含data.v1。variables:[{name,type:number/string/boolean/list/dictionary,initial:JSON值,parameter?:初始化参数名}]，每实例独立，离开页面后重进恢复初始值，不写回工程进度。参数新增list、dictionary；应为教师配置editor列表/对象控件；未声明editor的旧组件才回退通用参数编辑。
参数化变量监视器原生支持：声明shortText参数target，default:"global.分数"，表达式{hostVariable:{parameter:"target"},fallback:null}会读取该参数指定的宿主变量；用户只改参数即可切换目标。也支持用concat表达式组合作用域和变量名。名称计算结果必须是global.名称或page.名称，不接受脚本或属性遍历。类型判断为{op:"type",args:[表达式]}，返回number/string/boolean/list/dictionary/null。可用if+eq按类型选择join或文字显示；props.text本身即可安全显示所有类型（列表/字典显示JSON），无需HTML。缺失变量返回fallback，使用null可显示“未找到变量”。例如dataBindings:[{elementId:"display",path:"props.text",value:{hostVariable:{parameter:"target"},fallback:null}}]；要显示类型则用type包住同一个读取表达式。不要再报告dynamicName或typeIntrospection缺失。
课件变量读取：表达式{hostVariable:"global.分数",fallback:0}读取全局变量，{hostVariable:"page.答案",fallback:""}读取组件所在页面变量。支持数字、布尔、文字、列表、字典，可嵌入get/length/if等运算，也可用于dataBindings、condition及updateData的value。放映中变量变化会自动刷新显示。fallback必填，供变量不存在或组件独立预览时使用；不得把全局变量复制成组件内部变量冒充读取。内部{variable:"名称"}仍仅访问实例变量；updateData仍修改实例变量，不得声称能直接写宿主变量。当前工程变量清单（各页独立，以实际插入页为准）：${JSON.stringify({global:project.variables??[],pages:project.slides.map(s=>({id:s.id,name:s.name,variables:s.variables??[]}))})}
表达式仅用JSON树：{literal:值}、{variable:变量名}、{parameter:参数名}、{op:运算名,args:[表达式]}。运算：add/sub/mul/div/mod/min/max、eq/ne/lt/lte/gt/gte、and/or/not、if(条件,真值,假值)、length、get(列表或字典,索引或键)、has、concat、join(列表,分隔文字)、randomInt(整数下界,整数上界，含端点)。索引从0开始，get缺失返回null；不接受JavaScript语句。变量type用string，参数文字仍用shortText/longText。
交互可加condition布尔表达式。actions可用{type:"updateData",variable,operation,value?,index?,key?}；set/increment/push/insert/setKey需要value；insert/remove需要index；setKey/deleteKey需要key；pop删除列表末项；clear清空列表、字典或文字。按顺序执行，同一事件后续操作能读取前序新值，类型错误/越界停止该次序列并显示错误，已成功操作保留。dataBindings:[{elementId,path,value:表达式}]动态刷新界面，path支持props.text、visible、opacity、props.fill、props.color、props.fontSize、x/y/width/height。数据驱动属性优先于静态样式，颜色必须六位十六进制。
限制：64变量，列表/字典最多1000项，JSON深度12，每变量256KiB；表达式深度16、节点256；不开放任意脚本、无限循环或跨实例共享变量。超出声明式能力才考虑本地HTML桥。完整可执行数据示例：${JSON.stringify(dataExampleDefinition())}
宿主现在支持真实离线倒计时timer.v1，不要声称不支持计时。定义声明requiredCapabilities:["timer.v1"]以及timers:[{version:1,id:"main",durationParameter:"duration",displayElementId:"clock",inputElementId:"seconds",completionElementId:"finished"}]。duration参数为number，min:1,max:86400,step:1，默认整数秒；display/input/completion必须为互不重复的text部件，input和completion可省略。运行时自动显示MM:SS，input变为秒数输入框；修改时长自动暂停重置。按钮动作{type:"timerStart",timerId:"main"}开始或继续，timerPause暂停，timerReset重置；归零显示completion部件。初始completion.visible=false。计时使用真实经过时间，离开页面销毁定时器，重进页面重置；每个实例独立。不得用每秒预设状态或假动画替代。
组件事件扩展：requiredCapabilities添加timer.events.v1后source.event可用timerTick（剩余整秒变化，非补发全部错过的秒）、timerThreshold（下降跨过remainingSeconds时一次触发）、timerComplete、timerStart、timerPause、timerReset，均指定timerId和elementId；timerTick可加remainingAtMost:10,remainingAtLeast:1限制最后10秒（10到1）。归零tick也会触发。还支持dblclick、pointerenter、pointerleave。添加audio.v1后actions支持{type:"beep",frequency:880,duration:120,volume:0.15}，无需音频素材；或{type:"playAudio",assetId:"已绑定音频ID",volume:1}。最后十秒滴滴声用timerTick+remainingAtMost:10+remainingAtLeast:1+beep，不得报告缺少此能力。自动播放可能需先点击开始以解锁浏览器音频。
通用素材列表：editor的list字段支持bulkImport:{assetKey:"assetId",nameKey:"name",accept:"image"|"audio"|"video"|"media"}，fields须含asset控件assetId和text控件name，建议加autoId:true的id。教师可多选文件或文件夹批量导入；素材副本随工程保存，取消配置不写入，单次128MiB且受maxItems限制。list不需要手写JSON。明确声明的editor素材字段会自动加入本组件本地HTML的context.assets（含图片/音频/视频），不会枚举整个工程。示例参数images type:list default:[]；面板list maxItems:100，fields:[{key:"id",label:"编号",kind:"text",autoId:true},{key:"name",label:"名称",kind:"text"},{key:"assetId",label:"素材",kind:"asset"}]。
学生组件还可request("capture",{command:"upload",name:"作品名"})上传已完成的本次录制，只传给教师，channel固定为本活动ID，返回文件元数据/id；重复上传同一录制返回同一文件。不能通过该接口上传任意路径或读其他文件；可把返回fileId写入json标注提交。教师以network.files.v1的file.list/read读取，用本组件保存声明控制是否允许下载。该upload命令仅学生界面；教师本地HTML可用既有文件接口上传result数据。
受控实时采集：本地HTML及组件学生界面可OpenClass.request("capture",{command:"open",mode:"audio"|"video",audio?:true})；open只显示宿主授权面板，用户点击开始再调用浏览器摄像头/麦克风。status返回state/error/bytes；sample在recording时返回audio浮点波形2048点与sampleRate（有音轨时）、image JPEG320宽（有视频轨时），建议每秒2至5次，不能当连续无丢帧音频流；stop停止，轮询result直到finished取得data录制dataURL，close停止并释放结果。最多120秒/8MiB，离开页面/任务释放设备。Android需可信HTTPS，localhost开发可用；外部URL无桥，学生无教师权限。不等于WebRTC直播；跨设备流式传输使用既有network接口，不要声称所有学生沙箱接口均开放。录音、语音识别和音频分类是不同能力；本地HTML可自行实现简单特征分类，预训练模型/离线运行库必须另行准备，不得依赖CDN或宣称任意物体识别准确率。
如果声明式能力仍不能实现需求，允许返回本地HTML方案：{name,html:"完整单文件HTML（含内联JS/CSS）",parameters:[{key:"text",label:"答案文字",type:"longText",default:"请输入答案"}],editor:{version:1,title:"刮刮卡设置",tabs:[{id:"content",label:"内容",groups:[{label:"文字",fields:[{key:"text",label:"答案文字",kind:"textarea"}]}]}]},assetReferences:[使用的绑定素材ID],ai:{version:1,summary,usage,examples}}。宿主会包装为已有嵌入HTML组件，不要仅返回拒绝。HTML可用定时器、Canvas、WebAudio等浏览器能力，禁止任意外网/CDN，联网课堂仅通过下述受控network接口；内部UI由HTML实现（宿主外观编辑器只能调整容器）。使用OpenClass.request(type,payload)返回Promise，type可为context（返回本页对象、声明素材映射、parameters组件参数及role:"teacher"）、show/hide/toggle（{targetId}）、media（{targetId,command:"play/pause/stop"}）、animation（{animationId}）、sequence（{sequenceId}，本页子序列）、variableRead（{variable:"global.名称"或"page.名称"}）、variableUpdate（{variable,operation,value/index/key为JSON表达式}，只可更新已声明变量）、panorama（{targetId,command:"look/rotate/scene/hotspot/read",parameters:{yaw,pitch,hfov,duration}或{speed}或{sceneId}或{sceneId,hotspotId,visible}；duration毫秒，speed:-90..90，0停止旋转）、navigate（{slideId}）、signal（{name,value}）；OpenClass.on(handler)接收同页本地HTML或对象点击/mediaEnded及全景sceneEnter/sceneLeave/hotspot/viewComplete/hotspotState事件。context.assets仅包含assetReferences声明的素材dataURL。协议为本地HTML专用，外部URL不可调用。HTML组件必须提供合理的parameters及editor，不得只在CONFIG里写死文字/颜色/字号/阈值后声称教师能配置。面板由宿主在课件编辑阶段显示；HTML通过const {parameters}=await OpenClass.request("context")读取并实际应用参数，保存配置后下次放映获得新值。无需用户手工创建definition.json、manifest.json、HTML文件或ZIP；返回一个可粘贴的JSON代码块，宿主负责打包安装。widget是内部保留参数名，不能重复声明。enum.options为字符串数组；editor select.options为{value,label}数组。可省略size，或给{width:780,height:480}。HTML内部不必重复显示教师配置面板；学生放映操作需要的输入框才写入HTML。
组件实例会话状态：本地HTML可调用stateRead:{key}返回JSON值或null、stateWrite:{key,value:原始JSON值}、stateDelete:{key}、stateClear:{}。宿主自动按页面和内部对象实例隔离，不能指定其他实例，不需创建全局变量。翻页/返回、重新挂载同一组件时保留；刷新HTML或重新启动放映时清空，不写回工程、不跨设备。每实例64键/总计1MiB，整个播放器16MiB，数据深度16。不支持localStorage/sessionStorage，不得因此请求放宽沙箱。刮刮卡应在启动await stateRead恢复revealed及归一化笔迹，笔划结束后await stateWrite保存，重置按钮清除或覆盖自己的状态；尺寸改变后重绘已存笔迹。不得每个pointermove都保存整张位图。context.instanceId供显示标识用，不需要用它拼存储key。该状态API为教师本地HTML接口，不要声称学生network HTML自动具有此接口。
先await context取得资源后赋给audio.src等；网页音频由用户点击解锁。不得直接访问父页面DOM或Electron API。若需求涉及在控件内浏览链接，告知用户在组件属性启用“允许控件内浏览”；不要通过脚本绕过沙箱。该开关不会开放父窗口导航或外部网页的OpenClass桥。
平面图片热点hotspotList的action也支持showMedia（assetId）及showPage（targetSlideId），两者均可配置popup。
通用弹窗动作：actions支持{type:"showMedia",assetId,popup}及{type:"showPage",targetSlideId,popup}，可由任意组件事件触发。本地HTML桥新增popupMedia({assetId,popup})与popupPage({slideId,popup})，媒体须声明assetReferences。popup={version:1,x:10,y:10,width:80,height:80,enter:"fade",exit:"fade",resize:"zoom",duration:250,fitContent:true,borderless:false,closeOutside:true,closeAfterMediaMs:1000}。位置尺寸为百分比，fitContent保持比例适配，closeAfterMediaMs可省略表示不自动关闭，否则在媒体ended后延时关闭。closeAfterMs可选，表示弹出后经过指定毫秒关闭（图片也支持，范围0–600000）。borderless:true时隐藏窗口控件栏并强制closeOutside:true。
进阶全景：panoramaTour支持version:3及guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项的文字,panelWidth:160到600,fontSize:12到48}。声明panorama.v1与panorama.guide.v1。保留现有场景与热点结构，任务为放映中可勾选清单，热点进度按访问去重，重进组件重置；设备扩展见下述版本4协议。${advancedVRProtocol}
原生媒体处理：组件可声明requiredCapabilities包含editor.media.v1，并提供editorMediaTools:[{id:"inspect",label:"读取媒体信息",operation:"probe"},{id:"compress",label:"压缩素材副本",operation:"compress"}]。宿主在Electron编辑属性中提供受控按钮，由用户选择已有工程音视频和压缩等级后点击执行；结果进入素材库，原素材不覆盖。最多8个工具，id唯一，不能携带命令或路径。可取消，有进度；缺少FFmpeg时提示不可用。这不是放映交互或OpenClass.request动作，导出HTML及外部网页不能运行FFmpeg。需要媒体应在编辑阶段准备好。
可替换视频背景：用rectangle部件，props.appearanceSkin={x:0,y:0,width:100,height:100,media:{assetId:"已绑定的视频ID",fit:"cover",opacity:1}}；声明{key:"videoLeft",label:"左侧视频",type:"media",default:"已绑定的视频ID"}，bindings使用{parameter:"videoLeft",target:{elementId:"left",path:"props.appearanceSkin.media.assetId"}}。填充方式enum参数绑定props.appearanceSkin.media.fit。左右视频分别声明参数与绑定，不要把视频写成image对象或image参数。media参数仅支持图片/GIF/视频。
参数绑定规则：bindings是直接赋值，list/dictionary不能直接绑定props.text。若要把列表或字典显示为文字，声明data.v1，并使用dataBindings:[{elementId:"preview",path:"props.text",value:{parameter:"fields"}}]，宿主会转成JSON文本。需要更友好排版时用get/concat/join数据表达式。不要为同一文本属性同时设置bindings和dataBindings。activity.export只返回结果JSON，不会自动下载文件；每个组件自行提供保存入口并声明collection，allowSaveData默认false，只有开启后才可下载；不要引导到不存在的统一下载中心。
${networkComponentProtocol}
${classroomAIProtocol}
外观能力：视频背景必须用componentAppearance.surface.media（组件定义用defaultAppearance.surface.media，教学widget用appearance.surface.media），部件背景用parts[部件ID].media。imageFill、slide.backgroundImage和image类型参数仅接受图片，不能填视频；不得把视频建成图片对象。defaultAppearance={version:1,size:{width,height},surface:{x:0,y:0,width:100,height:100,...样式},parts:{稳定部件ID:{x,y,width,height,...样式}}}。位置尺寸为百分比。样式支持background/borderColor（#RRGGBB或transparent）、borderWidth(0..30)、radius(0..240)、opacity(0..1)、align、vertical、text字体样式、rotation(-360..360)、zIndex(-1000..1000)、shape(rectangle/ellipse/pill/diamond/hexagon/triangle/custom)。custom需points:[{x,y}]，3..64点，坐标0..100。media:{assetId,fit:cover/contain/stretch,opacity:0..1}支持图片/GIF/视频装饰，静音循环、不拦截功能操作。必须保留稳定部件ID和功能交互。teachingWidget的appearance同结构，tasks/dialogue另有next/restart，eliza另有input/send/voice/stopRecording，media有openMedia，web有frame可单独布置，保留title/body/button/description旧分组兼容。不要使用src、脚本或外部URL替代素材引用。
本次必须引用的绑定素材及用途：${JSON.stringify(bindings)}。
以下是示例，不是本次要求：\n${JSON.stringify(example)}\n当前本地素材仅提供元数据，没看到实际内容；已有素材可直接在定义中引用ID，无需复制其载荷：\n${JSON.stringify(Object.keys(project.assets).map((id) => ({ id, name: resourceLabel(project, id), mime: project.assets[id].slice(5, project.assets[id].indexOf(';')) })))}`;
}
export function parseComponentSource(text: string, project: Project): ComponentEntry {
  if (text.length > 16 * 1024 * 1024) throw Error('组件输入超过16MB，请使用资源库引用');
  let v = decodeComponentJSON(text);
  if (typeof v.html === 'string') {
    if (v.html.length > 8 * 1024 * 1024) throw Error('HTML超过8MB');
    const definition = structuredClone(
      teachingDefinitions().find((d) => d.componentId.endsWith('.web'))!,
    );
    definition.componentId = 'user.html-' + crypto.randomUUID();
    definition.componentKind = 'composite';
    definition.requiredCapabilities!.push('html.bridge.v1');
    if (Array.isArray(v.networkCapabilities)) definition.requiredCapabilities!.push(...v.networkCapabilities);
    definition.name = String(v.name ?? 'HTML组件').slice(0, 120);
    definition.ai = v.ai;
    const assetId = 'html-' + crypto.randomUUID();
    const widget = {
      ...(definition.parameters[0].default as any),
      title: definition.name,
      showTitle: false,
      showDescription: false,
      assetId,
      assetReferences: v.assetReferences ?? [],
      ...(v.networkCapabilities ? {networkCapabilities:v.networkCapabilities} : {}),
    };
    definition.parameters[0].default = widget;
    definition.elements[0].props.teachingWidget = widget;
    if (v.parameters !== undefined) {
      if (!Array.isArray(v.parameters)) throw Error('HTML组件parameters必须为数组');
      if (v.parameters.some((p: any) => p?.key === 'widget')) throw Error('widget为宿主保留参数名');
      definition.parameters.push(...v.parameters);
    }
    if (v.editor !== undefined) definition.editor = v.editor;
    if (v.size !== undefined) {
      if (!v.size || !Number.isFinite(v.size.width) || !Number.isFinite(v.size.height)) throw Error("HTML组件size须包含有效width和height");
      definition.size = v.size;
      definition.elements[0].width = v.size.width;
      definition.elements[0].height = v.size.height;
    }
    v = {
      definition,
      assets: {
        [assetId]:
          'data:text/html;base64,' +
          btoa(
            Array.from(new TextEncoder().encode(v.html), (b) => String.fromCharCode(b)).join(''),
          ),
      },
    };
  }
  if (v.files) {
    if (
      Object.keys(v.files).some((k) => !['definition.json', 'assets.json', 'README.md'].includes(k))
    )
      throw Error('文件模式仅支持definition.json、assets.json和README.md；不执行脚本');
    v = {
      definition: JSON.parse(v.files['definition.json']),
      assets: JSON.parse(v.files['assets.json'] ?? '{}'),
    };
  }
  if (!v.definition || !v.assets || typeof v.assets !== 'object' || Array.isArray(v.assets))
    throw Error('需要definition和assets对象');
  const d = v.definition;
  // Normalize only an unambiguous model shorthand at the assistant boundary.
  // Keep stored projects/packages canonical; never rewrite text, IDs or arbitrary props.
  const normalizeTypes = (definition: any, depth = 0) => {
    if (!definition || typeof definition !== 'object' || depth > 1) return;
    // Lists/dictionaries are formatted by dataBindings, never assigned as raw text props.
    if (Array.isArray(definition.bindings) && Array.isArray(definition.parameters) && Array.isArray(definition.elements)) {
      const converted: any[] = [];
      definition.bindings = definition.bindings.filter((binding: any) => {
        const parameter = definition.parameters.find((p: any) => p.key === binding?.parameter);
        const target = binding?.target;
        if (!['list', 'dictionary'].includes(parameter?.type) || target?.path !== 'props.text' ||
            !definition.elements.some((e: any) => e.id === target.elementId && e.type === 'text')) return true;
        if (definition.dataBindings !== undefined && !Array.isArray(definition.dataBindings)) throw Error('dataBindings须为数组');
        if ([...(definition.dataBindings ?? []), ...converted].some((b: any) => b.elementId === target.elementId && b.path === target.path))
          throw Error(`参数 ${parameter.key} 的文本绑定与已有数据绑定冲突：${target.elementId}.${target.path}`);
        converted.push({elementId:target.elementId,path:target.path,value:{parameter:parameter.key}});
        return false;
      });
      if (converted.length) {
        definition.dataBindings = [...(definition.dataBindings ?? []), ...converted];
        definition.requiredCapabilities ??= [];
        if (!definition.requiredCapabilities.includes('data.v1')) definition.requiredCapabilities.push('data.v1');
      }
    }
    if (Array.isArray(definition.elements)) {
      for (const element of definition.elements) {
        if (!element || typeof element !== 'object') continue;
        if (element.type === 'rect') element.type = 'rectangle';
        if (
          ![
            'text',
            'image',
            'rectangle',
            'ellipse',
            'line',
            'arrow',
            'component',
            'teaching',
          ].includes(element.type)
        )
          continue;
        if (!element.props || typeof element.props !== 'object' || Array.isArray(element.props))
          continue;
        const defaults = createElement(element.type, 0).props;
        for (const key of [
          'fill',
          'stroke',
          'color',
          'strokeWidth',
          'fontFamily',
          'fontSize',
          'bold',
          'italic',
          'underline',
          'align',
        ] as const)
          if (!Object.hasOwn(element.props, key)) element.props[key] = defaults[key];
        for (const key of ['fill', 'stroke', 'color'])
          element.props[key] = assistantColor(
            element.props[key],
            `对象${element.id ?? ''}.props.${key}`,
          );
        if (element.props.shadow?.color !== undefined)
          element.props.shadow.color = assistantColor(
            element.props.shadow.color,
            `对象${element.id}.shadow.color`,
          );
        if(Array.isArray(element.props.gradient?.stops))for(const stop of element.props.gradient.stops)stop.color=assistantColor(stop.color,`对象${element.id}.gradient.stops.color`);
        for (const key of ['start', 'end'])
          if (element.props.gradient?.[key] !== undefined)
            element.props.gradient[key] = assistantColor(
              element.props.gradient[key],
              `对象${element.id}.gradient.${key}`,
            );
      }
    }
    if (Array.isArray(definition.parameters))
      for (const parameter of definition.parameters)
        if (parameter?.type === 'color')
          parameter.default = assistantColor(parameter.default, `参数${parameter.key}.default`);
    if (Array.isArray(definition.states))
      for (const state of definition.states)
        if (Array.isArray(state?.overrides))
          for (const override of state.overrides)
            if (['props.fill', 'props.color'].includes(override?.path))
              override.value = assistantColor(
                override.value,
                `状态${state.id}.${override.elementId}.${override.path}`,
              );
    if (definition.definitions && typeof definition.definitions === 'object')
      for (const child of Object.values(definition.definitions)) normalizeTypes(child, depth + 1);
  };
  normalizeTypes(d);
  if (!String(d.componentId).startsWith('user.')) throw Error('新组件ID必须以user.开头');
  validateComponentAI(d.ai);
  if (!Array.isArray(d.parameters) || !d.parameters.length)
    throw Error('组件必须声明至少一个可调整参数');
  const p = { ...createProject(), assets: { ...project.assets, ...v.assets } };
  // Only repair image slots whose bound asset is demonstrably a video. Ordinary
  // images retain their existing validation; no resource content is guessed.
  const videoElements = new Set<string>();
  for (const e of d.elements ?? []) {
    if (e.type !== 'image' || !/^data:video\//.test(p.assets[e.props?.assetId] ?? '')) continue;
    if (e.props.imageFill && e.props.imageFill.assetId !== e.props.assetId)
      throw Error('视频背景与图片填充引用冲突，请明确使用一个素材');
    videoElements.add(e.id);
    e.type = 'rectangle';
    e.props.appearanceSkin = {
      x: 0,
      y: 0,
      width: 100,
      height: 100,
      ...e.props.appearanceSkin,
      media: { opacity: 1, assetId: e.props.assetId, fit: e.props.fit ?? 'cover' },
    };
    delete e.props.assetId;
    delete e.props.imageFill;
    delete e.props.fit;
  }
  for (const b of d.bindings ?? []) {
    if (!videoElements.has(b.target.elementId)) continue;
    if (b.target.path === 'props.assetId') {
      const param = d.parameters.find((v: any) => v.key === b.parameter);
      if (
        !param ||
        (d.bindings ?? []).some(
          (other: any) =>
            other.parameter === b.parameter &&
            other.target.path === 'props.assetId' &&
            !videoElements.has(other.target.elementId),
        )
      )
        throw Error('同一素材参数不能同时绑定图片对象和视频背景');
      param.type = 'media';
      b.target.path = 'props.appearanceSkin.media.assetId';
    } else if (b.target.path === 'props.fit') b.target.path = 'props.appearanceSkin.media.fit';
  }
  validateDefinition(d, p);
  const assets = Object.fromEntries(
    [...referencedAssets(d)].map((id) => {
      if (!p.assets[id]) throw Error('缺少素材：' + id);
      return [id, p.assets[id]];
    }),
  );
  return { definition: d, assets, source: 'imported' };
}
export async function verifiedComponentSource(text: string, project: Project) {
  const entry = parseComponentSource(text, project);
  const bytes = await packComponent(entry);
  return { entry, bytes };
}

/** Repair only transport whitespace outside JSON strings; never rewrite user string contents. */
export function decodeComponentJSON(text: string): any {
  if (text.length > 16 * 1024 * 1024) throw Error('组件输入超过16MB');
  let source = text.trim();
  const fence = /^```(?:json)?\s*\n([\s\S]*?)\n```$/i.exec(source);
  if (fence) source = fence[1];
  let out = '',
    quoted = false,
    escaped = false;
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      out += c;
      if (escaped) escaped = false;
      else if (c === '\\') escaped = true;
      else if (c === '"') quoted = false;
      continue;
    }
    if (c === '"') {
      quoted = true;
      out += c;
      continue;
    }
    if (source.startsWith('&#x20;', i)) {
      out += ' ';
      i += 5;
      continue;
    }
    if (c === '\\' && /^[\r\n]/.test(source[i + 1] ?? '')) continue;
    out += c;
  }
  return JSON.parse(out);
}
