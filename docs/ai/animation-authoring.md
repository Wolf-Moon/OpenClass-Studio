# 动画包和图形包编写

这部分用于创建资源，不是只给对象挑选现成动画。完整当前生成协议：[动画包](references/animation-authoring-protocol.txt)、[图形包](references/shape-authoring-protocol.txt)。类型与校验实现：[动画核心](references/source-animation-core.ts)、[动画包](references/source-animation-package.ts)、[图形包](references/source-shape-package.ts)。

## 跨页平滑切换（Morph）

把 `"transition":{"type":"morph","duration":1200,"easing":{"type":"preset","name":"ease-in-out"}}` 写在**目标页**。教师可以复制幻灯片，在副本里移动、缩放、旋转对象，再单击画布空白处选择“页面切换 → 平滑切换”。预览从上一张可见页开始。已有两页可在目标页选中对象，通过“位置与尺寸 → 关联上一页对象”手动配对。

生成完整工程时，每个对象的 `id` 仍全局唯一。在两页同类型的对象顶层分别写相同的 `"morphId":"planet-earth"`，不要放到 `props`。AI 工具新增或修改对象时写入 `patch.morphId`。关联标识为 1 至 128 个字符，同一页只使用一次。复制页会自动延续标识，未填写时以对象自身 id 为准。连续多页使用同一个标识即可跟踪同一物体。

放映按实际离开的页面和进入的页面配对。匹配对象的中心、尺寸和旋转角连续变化，旋转沿较短方向。不同类型、重复标识、未配对或尚未显示的对象不做几何变换。页面背景与未匹配内容淡入淡出。需要对象连续移动时，请避免让它在目标页先隐藏等待进入动画。组件以外框整体参与，内部视角、视频时间和动态状态不跨页插值。

## 三类动画包

统一头部 format:"openclass.animation", version:1, id, name, kind。name 最多60字。kind=object 使用 animations 数组；kind=transition 使用 transition；kind=panorama 使用 panorama。通过“动画开发助手”粘贴 JSON 校验预览并安装，再从相应界面使用；不要把整个包当作某个对象的 animation 字段。

对象动画每条包含 version/id/name/category/targetId/duration/delay/trigger/repeat/enabled/order/mode/end/tracks。targetId 在包中用占位目标，应用时由宿主绑定选中对象；直接写工程时必须引用实际对象。category 为 enter/emphasis/exit/path，trigger 为 click/with/after。duration 1–60000 毫秒，delay 0–60000，repeat 1–100。不要混用秒和毫秒。

轨道 property 可用 x/y/rotation/scaleX/scaleY/opacity/blur/clip/glow/color。keys 的 time 为0–1且严格递增，value 是属性值；插值支持 linear/hold；easing 使用 linear/preset/cubicBezier/expression 的实际结构。表达式只允许有限数学函数与 t/pi/e，不执行任意 JS。完整可导入例子见样例目录。

mode=relative/absolute、end=hold/restore 决定动画相对基准及结束状态。autoReverse 正放后反放，每周期总时间加倍。repeatForever 不能用于媒体控制，后续不能用 after 等待无限动画结束。文字分段 textParagraph 从0开始。路径用同步 x/y 关键帧；对象轨道不提供任意顶点变形或自定义 GPU 着色器。

翻页 transition.duration 为100–10000毫秒，type 可以使用内置类型、custom 或 effect。custom 有 incoming/outgoing 两套轨道，x/y 单位是页面百分比，属性集合比对象动画少。请勿直接照搬对象像素坐标。effect 的具体机制、方向、强度、遮罩与细节参数见 [转场协议](references/transition-protocol.txt)。

全景 kind=panorama 使用 PanoEffect，而不是普通 transition。全景视角 yaw/pitch/hfov 为角度，特效中心等字段使用协议指定单位。全景及翻页共用一些二维转场机制，不意味着提供真实三维场景深度。完整全景规范见 [VR 协议](references/panorama-protocol.txt)。

## 图形资源包

format:"openclass.shape", version:1, id, name, elements, assets，可带 assetNames。最多100对象，类型仅 text/image/rectangle/ellipse/line/arrow。插入后组合且可解组；不携带组件、事件或动画。图像使用真实资源引用与数据。完整样例见 [图形包 JSON](examples/authoring/shape-label.json)。

支持 outline 多边形、星形、自由线和贝塞尔等宿主已有外形；线条可使用 linePattern 的波浪、虚线与 repeat 重复单元。重复阵列应利用 linePattern.repeat，不要把固定数量三角形伪装成会自适应延长的图案。

## 交付前检查

先通过宿主校验器，再实际播放；有结构合法性不等于视觉符合要求。检查动画对象、触发顺序、with/after、无限循环终止、翻页返回、保存重开和导出 HTML。现代浏览器、老式兼容模式、减少动画设置及视频编码都可能影响最终表现；不能保证任意旧浏览器支持所有效果。
