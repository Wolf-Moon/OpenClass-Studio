# 原生组件编写规则

这是从零制作组件的规范，不是 component.add 的调用说明。完整当前助手提示词见 [组件协议快照](references/component-authoring-protocol.txt)，字段类型见 [组件类型](references/source-component-model.ts)、[数据类型](references/source-data-model.ts)、[配置面板](references/source-editor-schema.ts)。这些来自当前实现；完整 JSON 示例见 [创作样例](authoring-examples.md)。

学生侧活动使用教学弹窗时，请遵循[弹窗投影与私密区域规则](html-authoring.md)，并验证学生尚未提交的弹窗内容能出现在教师的活动展示中。

## 定义和安装

组件助手接收 {"definition":完整定义,"assets":资源ID到真实dataURL的映射}。definition 至少包含 componentSchemaVersion:"1.0.0"、componentId:"user.你的名称"、componentVersion:"1.0.0"、componentKind:"composite"、name、description、tags、size、elements、parameters、bindings、states、interactions。还应提供 ai:{version:1,summary,usage,examples}，让后续模型知道如何配置。

保持组件 ID 稳定，行为或参数变化时递增语义版本。部件 ID、参数 key、实例 ID、页面 ID 各有用途；不要混用名称作为引用。不要占用系统保留的组件命名空间。支持 definitions 嵌套，但受深度限制。

助手校验并预览后可安装，再保存为“我的组件”或导出 occomp。完整课件 JSON 也能自带 componentDefinitions，不要求先存在于组件库。打包格式的权威实现见 [包格式实现](references/source-component-package.ts)；优先让宿主打包，以保留资源摘要、路径、类型和能力信息。

## 部件与外观

内部类型为 text/image/rectangle/ellipse/line/arrow/component/teaching；不存在 button 或 rect 类型。按钮由文字或矩形加点击事件组成。所有部件应给完整 x/y/width/height/rotation/opacity/visible/locked/zIndex/props。基础 props 包括 fill/stroke/strokeWidth/color/fontFamily/fontSize/bold/italic/underline/align。普通颜色使用六位十六进制，支持处可用 transparent，不直接填 rgba 或 none。

内部 x/y/width/height 是组件设计坐标；size 决定初始整体尺寸；defaultAppearance 的 surface/parts 位置尺寸为百分比。状态覆盖和动态绑定会影响外观，不能声称教师拖动后一定能覆盖数据绑定。默认外观结构见 [外观类型](references/source-appearance.ts)。

原生图片用 props.assetId 引用资源表，不在组件部件里写 src。资源不能用虚构 Base64、磁盘路径或临时 blob URL。HTML 使用的隐藏资源要声明 assetReferences；列表素材应通过 editor 的 asset 字段声明，见协议中的 bulkImport。

### 教师修改部件文字

在「编辑组件外观与布局」中点选文字部件，通过「部件文字内容」修改标题、说明和文字按钮。固定文字允许留空、换行；修改只作用于当前实例。直接绑定到文字参数的部件会显示参数名称，修改会同步到当前实例共用该参数的部件。变量表达式和计时器生成的文字由放映数据更新。教师需要修改提示前缀或单位时，可在组件中把可编辑文案与动态数值分开，或在表达式中引用教师文字参数。

应用后可保存课件、导出 HTML，也可把当前实例另存为「我的组件」。教学控件的标题、逐条内容、按钮文字按其实际支持的字段修改；网页内部内容由网页组件自身的参数或 HTML 编辑器管理。

## 制作时如何选择原生或 HTML

| 制作需求 | 当前可用方式 |
| --- | --- |
| 固定数量的文字、图片、按钮和反馈 | 用原生部件、实例参数、显隐、变量和动画动作组合。状态覆盖目前接受显示、填充色和文字颜色。 |
| 学生输入、选择、按人或按组计票 | 标准联网活动能生成学生表单。组件配置面板里的输入框用于教师备课。自定义学生答题界面通过活动协议另行发布。 |
| 拖放、连续手势或绘图 | 课件页面可以配置原生拖放；通用组件内部没有可声明的拖放事件。需要组件内部自由拖动、绘制轨迹等交互时，使用本地 HTML。 |
| 从一份题库重复生成界面 | 原生参数能存列表和字典，数据绑定指向已定义的部件。固定版式可复用已有部件并切换内容；任意数量的卡片同时排版，HTML 可按数据生成。 |
| 跨页保留作答、离线恢复、联网提交 | 分别确定数据属于组件实例、课件、活动、个人或小组，再选择相应接口。HTML 的页面状态也要显式保存和恢复。 |
| 自由绘图、物理模拟、特殊音视频或三维效果 | 可先查专用内置组件。有自定义渲染需求时可在本地 HTML 中使用浏览器图形和媒体能力，通过宿主桥读取授权参数、素材或调用课堂服务。 |

## 参数、面板与绑定

参数用 type 和 default；配置字段用 kind；变量用 type 和 initial。shortText/longText 是参数文字，string 才是变量文字。enum 参数 options 是字符串数组，面板 select 的 options 是 {value,label} 数组。不要混写。

静态 bindings 为 {parameter:"title",target:{elementId:"title",path:"props.text"}}。动态 dataBindings 为 {elementId:"title",path:"props.text",value:表达式}。两者结构不同；支持的路径以协议中的绑定表为准，动态路径比静态路径少。

editor 用 tabs → groups → fields 组织教师设置，支持文字、数值、颜色、选择、素材、列表、对象。list 字段要求每项是对象，autoId 字段要用 text；嵌套字段使用 fields，不写伪造点路径。when 只控制编辑面板字段是否显示，不控制放映对象。面板声明不会生成学生表单或补上业务逻辑。

## 数据与事件

requiredCapabilities 声明 data.v1 后，variables 支持 number/string/boolean/list/dictionary。{literal:值}、{parameter:参数名}、{variable:变量名}、{op:运算,args:表达式数组} 是数据表达式；不是 JavaScript。支持算术、比较、if、列表/字典 get/has/length、concat/join、type、randomInt 等，完整参数数目见数据类型及协议。

updateData 支持 set/increment/push/pop/insert/remove/setKey/deleteKey/clear。value/index/key 使用表达式。动作顺序执行，后续可读取前面新值；中途出错不是整个链回滚。列表/字典取值缺失为 null；先检查长度再抽取。一次随机抽题要把 randomInt 的结果存起来，题目/答案/删除共用同一索引，不在动态显示绑定里反复抽题。

组件变量按实例独立，离页再进入恢复初始值。读取已有宿主变量用 {hostVariable:"global.分数",fallback:0} 或参数化名称；写入宿主变量使用已开放的 hostVariableUpdate 及权限，不能把 updateData 的变量名写成 global.* 来冒充。

交互 source.event 支持 click/init/dblclick/pointerenter/pointerleave，以及已声明能力的网络和计时器事件。不是所有 DOM 事件都已开放。actions 包括显隐、状态、动画、导航、媒体/页面弹窗、计时、声音、数据、宿主序列和网络操作；逐项按协议的能力要求声明。

弹窗优先复用 showMedia/showPage，支持参数绑定 parameter:"video" 或 parameter:"page"，分别对应 media/image 与 slideTarget 参数；不要同时填固定目标和 parameter。popup 使用宿主百分比位置、尺寸及现有样式设置，详见 [弹窗结构](references/source-popup.ts)。未绑定媒体不能假装已播放。

## 时间、声音和保存

timer.v1 是真实离线计时器，配置 timers、时长参数、显示文字部件，可用开始/暂停/重置动作。timer.events.v1 支持 tick/threshold/complete 等，audio.v1 支持 beep 和音频播放。计时不是播放预制动画；离页会清理。自动声音受浏览器用户手势约束。

需要保存课堂结果时声明 collection，源只能使用当前允许的 activity/files/photoWall/stickyWall/scratch/chat 等；allowSaveData 默认 false，由教师选择。不需要保存用 collection:false。组件本地变量、HTML 会话状态、联网提交、工程文件是不同的存储层，不能混称永久保存。

当前常见限制：256 部件、1024 参数、32 状态、256 交互、每交互32动作；数据变量64个，列表/字典1000项，单变量256 KiB，数据嵌套12层、表达式深度16/节点256。实际校验优先于提示词，不能通过声明新 capability 绕过。
