import { randomQuestionExample } from './randomQuestionExample.js';
import { bindingTypes, componentCapabilities } from './model.js';

// Keep the example executable so tests can check the same contract sent to models.
export const enumEditorExample = {
  parameter: { key: 'sizePreset', label: '尺寸', type: 'enum', default: 'large', options: ['large', 'medium', 'small'] },
  field: { key: 'sizePreset', label: '尺寸', kind: 'select', options: [
    { value: 'large', label: '大' }, { value: 'medium', label: '中' }, { value: 'small', label: '小' },
  ] },
};

export function componentAuthoringContract() {
  return `
组件保存设计：先分析用户需要保存什么，再声明definition.collection；无需保存时用collection:false（或不声明，自定义组件默认不保存）。收集组件可声明{version:1,source:"activity",idParameter:"activityId",label:"学生问卷答案",fields:["answer","reason"]}。source允许chat/photoWall/stickyWall/scratch/activity/files，分别对应课堂消息、作品墙原始媒体、便签SVG及笔迹JSON、Scratch工程、活动答案JSON、上传文件。除chat外idParameter必须引用已声明shortText编号参数，不能直接写编号值。fields仅用于activity，省略保存全部答案字段，填写时仅保存指定字段；不保存不必要的数据。宿主自动为该组件提供默认关闭的allowSaveData布尔选项及本组件的单项/批量下载面板，教师可独立设置每个实例。不要生成统一下载中心、不要自行调用collection.configure开启权限，不要自动持久化或录制直播。可显式声明parameters中的allowSaveData，但必须type:boolean/default:false；只有用户明确要求允许保存时，AI编辑已插入实例才设置overrides.allowSaveData=true。collection:false不开放保存入口。未知数据源应说明缺口，不得假称支持。
【易混淆字段对照：按完整字段路径区分，不可互换】
1. parameters[].options 必须是字符串数组，不是对象数组。editor.tabs[].groups[].fields[].options（kind=select）才是{value,label}对象数组；此规则也适用于嵌套fields。完整配对示例：${JSON.stringify(enumEditorExample)}。示例parameter放入parameters，field放入editor的fields；parameter.default必须等于某个options值，不能写显示label。顶层enum对应编辑字段的每个value必须属于参数options；中文label仅用于显示。不要对已有value自行翻译，表达式和动作仍使用原value。
2. parameters使用type（shortText/longText/number/boolean/color/enum/image/media/scratchProject/slideTarget/list/dictionary等）；editor字段使用kind（text/textarea/number/boolean/color/select/asset/slide/list/object）。字段key绑定同名参数：text或textarea→shortText/longText，select→enum或shortText，object→dictionary，list→list。不要把kind=object写成参数type=object。组件variables的文字类型是string，初始值字段是initial；参数文字类型是shortText/longText，初始值字段是default。参数和变量不是同一命名空间。
3. parameters[].default、variables[].initial、states[].overrides[].value是实际JSON值；dataBindings[].value以及updateData的value/index/key是表达式树。例如参数default:3；数据绑定value:{literal:3}；加一动作{type:"updateData",variable:"count",operation:"increment",value:{literal:1}}。不要把表达式写成JavaScript字符串。{parameter:"count"}读取参数，{variable:"count"}读取组件实例变量。宿主页面/全局变量仅可使用本分支另行明确开放的hostVariable协议，不能直接当成组件变量。
4. bindings格式为{parameter:"title",target:{elementId:"titleText",path:"props.text"}}，用于兼容类型的直接赋值。dataBindings格式为{elementId:"titleText",path:"props.text",value:{parameter:"title"}}，没有target外壳。列表/字典不能直接bindings到props.text；使用dataBindings表达式取出内容并格式化。避免同一目标属性重复绑定。静态绑定路径及类型以本宿主实际表为准：${JSON.stringify(bindingTypes)}。动态dataBindings仅支持props.text、visible、opacity、props.fill、props.color、props.fontSize、x/y/width/height，不能将静态绑定表全部照搬到动态绑定。
5. states[].overrides仅支持visible、props.fill、props.color，不能用它任意覆盖尺寸或文字；尺寸/文字变化使用已支持的dataBindings。editor的when:{key,equals}只是配置字段显隐，不是运行时交互条件；interactions[].condition是布尔表达式树。隐藏字段保留其值，不等于运行时隐藏图形。
6. editor仅在编辑课件时打开，不是放映时的输入面板。声明editor不会自动生成放映输入框、绘图区或业务逻辑。elements定义放映部件；按钮用text/rectangle加click，不存在button对象类型。不要根据浏览器支持某事件就推断声明式组件已开放该事件。
7. list参数可以存JSON列表；但editor的kind=list要求每项都是对象，fields描述对象字段，不能用此编辑器直接编辑字符串列表。内部autoId字段必须kind=text，默认项也须提供非空唯一编号。required:true不生成默认值；字段默认值来自parameters[].default。顶层key对应参数，嵌套key对应所在对象属性，不能用点路径代替嵌套fields。
8. elements的x/y/width/height是组件设计坐标，definition.size是组件初始设计尺寸；修改内部图形width/height不会自动缩小外部组件选择框。defaultAppearance的surface/parts位置尺寸及popup位置尺寸采用百分比；平面hotspotList的x/y采用0到1比例；全景yaw/pitch采用角度。不要混用这些坐标。
9. scratchProject是Scratch工程资源参数，只接收application/x.scratch.sb2或sb3，可default:""、required:false，不用于图片/媒体动作；配置界面自动提供文件绑定入口。image参数及props.assetId/imageFill是图片引用，不能装入视频。只有本宿主明确支持media参数及对应装饰绑定时才能使用视频背景。editor的asset控件是素材选择UI，不是新参数类型；图片参数仍只能选图片。参数/部件内写素材ID，assets映射写dataURL，不能把ID写进assets当成文件内容或用显示文件名替代ID。
10. requiredCapabilities只声明本宿主已实现的能力，不会安装新能力；本分支允许的能力名称为：${JSON.stringify(componentCapabilities)}。不要从另一分支或HTML接口推断声明式支持。组件ID、元素ID、参数key、中文label分别用于定义、引用、存值和显示，不可混用。
弹窗动作参数绑定已支持：{type:"showMedia",parameter:"video1",popup:弹窗设置}读取media或image参数；{type:"showPage",parameter:"page1"}读取slideTarget参数。parameter是参数key字符串，不是表达式，不可与assetId/targetSlideId同时出现。媒体参数可{key:"video1",label:"视频1",type:"media",default:"",required:false}，教师安装后绑定素材，替换后播放随之改变。未绑定会显示明确提示并停止本动作链，不会播放旧素材。固定assetId/targetSlideId旧动作保持兼容。此处不支持任意数据表达式或动态列表渲染，不要伪造。
随机题库已支持，不要报告缺少随机抽题能力。使用data.v1，questions为list参数，每题是{id,prompt,answer}字典，教师通过editor的list字段编辑。以下是可直接复用的变量和抽题事件片段：${JSON.stringify(randomQuestionExample)}。把condition和actions放入抽题按钮的同一interaction；为空时不执行抽题，另用条件绑定显示“题库为空或已抽完”。question用get读取prompt/answer供题目显示与答案判断。先存一次pickedIndex，再读取整道题并按该索引移除，不能在题干、答案和remove中分别调用randomInt，也不能把随机运算直接放在dataBindings里导致刷新重抽。默认不重复；允许重复时省略最后的remove动作。reset仅重置剩余题库，是否清空题目/得分由需求决定；不得每次点击前自动reset。批量固定N题可顺序展开N组动作并预先检查剩余数量；任意动态N循环未开放，不得编造shuffle/sample或循环动作。此片段不是完整组件，仍需定义questions参数、部件、editor和dataBindings。
生成前检查所有default、表达式类型、引用及绑定路径；遇到缺失能力明确说明，不能用说明文字承诺尚未实现的功能。
`;
}
