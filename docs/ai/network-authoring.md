# 教师端与学生端联网活动编写

[文件校验器、发布失败处理与师生预演](authoring-checks.md)

同一组件每次更新可单独指定仅教师、本组、互评大组或全班。收件权限、学生事件和旧课件兼容方式见[分范围更新指南](scoped-updates.md)。

学生小组模型任务的授权、文件归属、查询、跨页恢复与样例见[小组 AI 活动指南](student-ai.md)。

当前完整协议：[联网接口快照](references/network-authoring-protocol.txt)。操作名、角色、限额都来自当前代码。不要另建一个假服务或把浏览器本地数组称为跨设备同步。

学生侧活动使用教学弹窗时，请遵循[弹窗投影与私密区域规则](html-authoring.md)，并验证学生尚未提交的弹窗内容能出现在教师的活动展示中。

## 连接与边界

教师连接独立课堂服务，学生从课堂入口加入；组件只使用宿主桥，不携带连接密钥。组件声明 network.activities.v1 等已实现能力。教师本地 HTML 用 OpenClass.request("network",{operation,payload})；学生自定义页面只允许当前公开的活动操作，不获得教师令牌。共享 Wi-Fi/LAN 可用不代表系统摄像头在 HTTP 下可用，见能力地图。

## 最小活动闭环

1. 教师点击发布，activity.publish 给定稳定 id、title、mode:person/group、allowReplace 和 fields。
2. activity.setView 发布学生 HTML 和公开 parameters。只在初次或有意改版时发布；重复发布会重载学生界面，不要放进轮询。
3. 学生读取 context.parameters 取得绑定活动 ID，以 activity.read 获得本轮 runId/status/own/shared 等。不能操作另一个活动。
4. 点击提交时使用 activity.submit:{id,runId,requestId,values}；服务端认定身份/小组，不由学生指定 group/participantId。
5. 教师 activity.list 读取提交，以 activity.control 控制暂停/关闭/揭示/重开；需要公开反馈时用 activity.sharedUpdate。

一次提交用一个 requestId；网络失败重试必须保留原 requestId、runId 和 values，不得偷偷变成新答案。新答案用新 requestId。restart 会更换 runId 并清空本轮提交/shared，旧轮不能覆盖新轮。更换题目通常用新活动 ID；相同 ID 的 publish 返回原活动，不重置内容。

mode=group 每组一份答案，同组学生共享提交；教师事先分组。allowReplace:true 可提交新的完整版本，不是追加日志。字段支持 choice/multiple/text/number/boolean/json。教师读取 submission 的 groupId/name等真实字段，不用数组下标冒充身份。

## 公开状态和图片

shared 是全活动公开状态，64 KiB，并按 revision 原子替换。冲突须重读后决定合并，不能盲重试覆盖。不可把完整学生隐私、密钥或大媒体写进 shared。界面只显示某组任务不构成访问隔离。

公共图库由教师 activity.resourceSet 发布，学生 activity.resourceRead 按 key 读取。本活动每项 dataURL 最多1 MiB、200项/32 MiB；图片只提交其 ID 与标签或理由，别重复上传原图。较大媒体走已有文件协议，但不能据此认为学生自定义 HTML 已开放全部文件 API。

当前没有现成的任意组间私信或‘随机互评活动’。可制作教师端协调组件：收集 → 随机无自配分配 → 发布公开任务 → 收反例 → 公布反馈。已确认的分配需保存，不在轮询/重连中洗牌；不足两组不能交换；处理缺交、补交与重开；教师组件停止后不会自主协调。真正私密的按组信箱需要宿主新增权限，不能用前端隐藏冒充。

## 更多现有能力

文件分块上传、教师指定接收者、断点续传、流媒体、WebRTC、作品墙、便签墙、Scratch、学生屏幕展示、流程编排、网页投射等已有受控能力。每个功能先读协议对应段落与身份限制。学生文件默认先交教师；教师可定向分发。不向学生页面注入教师 API 或密钥。

受控 capture 需用户点击授权；sample 是低频采样而非连续无损音频；录制最长120秒/8 MiB；录制上传能力与任意文件上传不同。公开参数、发布 HTML 和 shared 都不能携带凭据。

保存成绩时用组件 collection 声明，默认不下载，教师开启 allowSaveData。activity.list 用于读取，activity.export 属于存档下载，不应为实时排行强行打开下载权限。服务结束清空临时课堂数据；不能承诺永远保存。

## 可运行起点

[联网示例](authoring-examples.md)提供教师组件 JSON 与学生 HTML，包含发布、读取、提交和请求重试的基础闭环。它不是已经完成的规则挑战书。可在此基础上扩展图库、分配、反例和修订，但仍要实际联机测试。

## 从教师课件向学生投射幻灯片

教师在「内置联网组件」插入「课件页投射」，连接并开启课堂后点「开始投射」。学生打开独立的活动窗口，可以自己播放媒体、运行动画、打开资料弹窗。「结束投射」及教师翻离发起页都会收回。晚加入的学生也能打开。投射发给当前课堂全班，每位学生从相同的初始内容独立操作。教师联网控制组件只在教师端运行。

教师本地 HTML 组件声明 `networkCapabilities: ["network.slideProjection.v1"]`。原生组件声明 `network.slideProjection.v1` 和 `actions.networkRequest`，使用相同操作名及表达式形式的 payload。连接课堂后调用：

```js
const slides = (operation, payload = {}) => OpenClass.request("network", {operation, payload});
const {currentSlideId, pages} = await slides("slides.list");
// pages 按课件顺序列出 slideId、title、pageNumber（从 1 开始）。
await slides("slides.start"); // 当前页
// 需要多页时，从教师选择得到真实的 ID，可自行排序。
const slideIds = pages.slice(0, 3).map(p => p.slideId);
await slides("slides.start", {slideIds});
await slides("slides.stop"); // 收回本实例发起的投射
```

显式页单不能为空，ID 须互不重复且属于当前课件。一次只投一页时，放映内跳页无效，分步动画仍可前进。多页时学生只能在已选页之间导航。显式引用的幻灯片弹窗可以打开，弹窗资料页不会加入学生的翻页列表。请使用课件自带素材，并把要打开的资料页声明为页面弹窗或组件的页面参数。课件全局变量从工程初始值开始，投射适合可向学生公开的资料。学生不会取得教师的课堂连接码。

「学生屏幕展示」选择 OpenClass 活动画面后可观察学生操作，包括课件页弹窗和视频画面。课件自带音视频播放时，教师可在相应展示格点击「收听本组」；声音按学生播放进度在教师端重播。远程网站、独立网页自己合成的声音及麦克风不在这条音轨内。

[可导入的开发者示例](examples/authoring/slide-projection.json)
