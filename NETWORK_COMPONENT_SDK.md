# 通用联网组件开发接口 v1

适用：network-lab 0.8.0-dev.7。开发内容是宿主能力和 SDK；本轮另提供手动安装的原生投票组件，不注册为内置组件。

新增 `network.activities.v1`：通用学生表单、活动生命周期、教师分组、按人/组提交、共享数据版本控制、事件联动和结果导出。详见 [通用活动与安装说明](NETWORK_ACTIVITIES.md)。组件制作的自动与半自动提示词、开发包 `MODEL_PROTOCOL.txt` 和 `api.json` 同步开放这些接口。普通课件 AI 编辑复用已导入组件目录中的参数与 ai 说明。

## 接入层次

1. 原生声明式组件通过 `networkRequest` 动作和 `networkEvent` 事件接入。功能部件仍使用现有外观编辑器；不执行模型任意生成的宿主脚本。
2. 确需本地 HTML 时，由组件声明 `networkCapabilities`，通过 `OpenClass.request('network',{operation,payload})` 调用同一受控接口。`OpenClass.on` 接收网络事件。外部网址仍无此桥权限。
3. 学生前端从课堂服务同源 `/transport-sdk.js` 导入 `createClassroomTransport(request)`。SDK 不包含凭证；调用者使用学生加入课堂取得的自身凭证。

联网课堂必须先在导出的 HTML 中配对并启动独立课堂服务。密钥不写入组件包、工程或二维码。教师端沿用本机受认证控制桥，学生接口为 `POST /api/transfer`，JSON `{operation,payload}`，请求头 `Authorization: Bearer 学生token`。

```js
import { createClassroomTransport } from '/transport-sdk.js';
const client = createClassroomTransport(async (operation, payload) => {
  const response = await fetch('/api/transfer', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + ownToken },
    body: JSON.stringify({ operation, payload })
  });
  const result = await response.json();
  if (!response.ok) throw Object.assign(Error(result.error), { status: response.status });
  return result;
});
```

`ownToken` 必须由学生自己加入课堂获得，不能嵌入源码。任意声明式学生端视图的发布/安装系统尚未开发，本 SDK 可用于独立学生前端。

## 能力与操作

| 声明能力 | 操作 |
|---|---|
| network.files.v1 | context、capabilities、events、file.begin/append/status/finish/list/read/publish/remove/cancel、宿主 file.pickAndUpload |
| network.streams.v1 | stream.begin/append/read/manifest/finish/cancel；宿主 recordStart/recordStop/play/stop |
| network.rtc.v1 | rtc.open/accept/signal/poll/close/authorize；宿主 captureStart/captureStop/connect/acceptPeer/closePeer |

详细参数规范与组件助手共用，见 `src/network/transportProtocol.ts` 的 `networkComponentProtocol`。它同时进入自动和半自动制作提示词，不依赖模型猜测操作名。

原生示例动作：

```json
{
  "type": "networkRequest",
  "operation": "file.list",
  "payload": {"literal": {"channel": "works"}},
  "resultVariable": "reply"
}
```

`reply` 是声明为 dictionary 的组件实例变量，需声明 data.v1；结果为 `{ok:true,value:结果}` 或 `{ok:false,error:说明}`。成功才继续动作链，失败停止该链。二进制大块不能写入实例变量，应使用 SDK 或宿主媒体操作。

事件示例：`source:{elementId:"status",event:"networkEvent",networkType:"file.completed",eventVariable:"event"}`。事件字典包含 namespace、sessionId、id、sequence、time 和业务字段。事件命名空间为 `openclass.transport.v1`，不能用一个显示名称当全局事件名。

文件事件：file.started/progress/completed/shared/removed；分段事件：stream.started/progress/completed；实时事件：rtc.offered/accepted/closed，宿主连接另发 rtc.connected/disconnected/error；队列溢出或会话切换可收到 events.reset，应重新获取列表。

## 文件收发

支持任意文件字节，不自动执行、内嵌或写入课件。上传先 begin，再按 offset 连续 append，最后 finish。重复 requestId 与分块须内容一致，否则409；可 status 获取断点后继续。finish 返回 SHA-256，也可提供预期 sha256 校验。续传必须使用同一原文件，建议提供预期摘要。

SDK：`upload(file,{requestId,id,channel,recipients,signal,onProgress})`。取消客户端上传保留断点；显式 file.cancel 删除临时文件。`read(id)` 是分块异步迭代器；`download(id)` 汇集为 Blob，大文件宜使用 read 逐块处理，避免在浏览器内存保留完整副本。

学生上传默认只对自己和教师可见。教师 file.publish 授权具体学生或 `*`（全体）读取，学生不能直接覆盖别人文件或扩大接收范围。撤销服务端访问不能收回接收者已经下载的副本。

文件暂存在教师服务专用临时目录，以随机 ID 存储，不接受组件提供的磁盘路径。结束课堂清空，当前不提供持久作业存档或崩溃后恢复。

## 视频分段与实时媒体

stream.begin 不指定总大小；每次 append 后就能 read/manifest。SDK `playStream(id,video)` 使用 MediaSource；文件须是适合流播的 WebM、fragmented MP4 等，且编码受浏览器支持。普通 MP4 可能需要先完成上传或预处理，不能把分块上传等同于任意编码都能即时播放。

SDK `capture(constraints)` 请求摄像头/麦克风权限；`record(stream,options)` 用 MediaRecorder 分段上传，返回句柄的 stop 会等待最后分块上传并结束流。上传队列超过16MiB会停止录制并报告错误。SDK 不会替调用者停止共享的输入 MediaStream，使用完须 `stream.getTracks().forEach(t=>t.stop())`。

`openPeer(target,kind,stream,onStream)` 发起 P2P；接收端主动 `acceptPeer(id,stream,onStream)` 后交换 SDP/ICE。关闭使用返回句柄的 close。SDK不配置公共STUN/TURN；同网段可达性仍受防火墙/校园网隔离影响，不是大规模SFU服务。学生间连接必须先由教师 rtc.authorize 授权，撤销会关闭服务端会话。

原生组件无需自行实现RTCPeerConnection：宿主 captureStart/connect/acceptPeer 将采集及显示绑定到本组件 targetPart。采集必须用户点击，提供停止按钮；离开页面自动释放。录制或播放的 ID 也只供本组件使用。

## HTTPS与部署边界

普通文件收发支持现有HTTP课堂服务。学生手机通过局域网地址访问摄像头/麦克风时，通常必须使用受信任HTTPS；localhost可用于本机测试。

可用 `scripts/start-classroom-https.ps1 -CertificatePath ... -PrivateKeyPath ...` 启动。证书必须匹配学生访问地址并由设备信任；脚本不自动安装证书、不修改防火墙、不输出私钥。浏览器权限仍需用户授权。设备证书、真实手机采集和跨机网络须在目标教室验证。

## 限额与尚未提供的能力

- 每文件1GiB，每分块1MiB，每课堂4GiB、256文件，每文件8192分块；RTC最多32会话。以 capabilities 为准。
- 事件环形队列2048项，实时信令每会话512项，学生传输接口每分钟900次。
- 尚未提供任意学生端声明式页面分发、跨设备共享变量数据库、小组/名单管理、持久作业库、SFU/TURN中继、任意远程网络访问。这些不能由提示词虚构为已支持。
- 照片墙等具体应用按要求未开发。现有聊天室继续可用。

## 测试

服务端测试覆盖真实HTTP文件收发、续传、重复提交校验、隔离与教师分发、媒体未结束读取、会话授权、关闭清理。浏览器测试覆盖原生声明式调用、真实学生上传教师下载、未结束媒体流播放、真实WebRTC视频传输与解码，并回归聊天室和宿主变量。

浏览器使用生成的画面，没有访问真实摄像头或麦克风；未测试真实手机HTTPS授权、校园网络或32路同时视频负载。未调用外部大模型，也未打包Electron。


## dev.6 原生照片墙

优先复用 `org.openclass.network.photo-wall@1.0.0`，支持 wallId、groups、columns（0自动）、gap、fit（contain/cover）、showNames、showTitle、title。外观部件 title/connection/connect/gallery；photo/caption 为可编辑的重复模板。声明 network.photoWall.v1 和 network.files.v1，宿主渲染重复照片，学生页面已有按服务端身份上传的入口，不能自行选组，不必改用HTML。

新增公开操作（network.files.v1）：
- `photoWall.configure {id,title,groups}`：教师注册收集任务；1–200组，同编号共享。
- `photoWall.list {id}`：教师读取 `{id,title,groups,photos:[{group,fileId,name,participantId,updatedAt}]}`。
- `photoWall.submit {id,group,fileId}`：学生完成上传后提交。文件必须归自己所有，channel 为 `photo-wall.` 加 id，JPEG/PNG/WEBP且不超过8MB。同组最新成功提交替换旧文件。学生不能配置墙或读取其他组作品。

照片墙业务提交不是通用 file.completed 的同义事件：上传完成后还需 photoWall.submit 成功。当前照片墙每2.5秒轮询已提交结果；自定义组件可调用 list，不应把未经提交的临时文件误当作已批准作品。完整操作清单与模型协议已同步到 outputs/network-developer-kit。


## 学生身份与分组（2026-10-25）

同一课堂拒绝重名新身份；凭据重连保留原身份和分组。默认每位学生以姓名独立成组。教师可通过 group.assign {participantId,groupName} 合组，group.rename {groupId,name} 改名，roster.removeOffline {participantId} 清除断联15秒以上的学生。学生不得调用管理接口。roster.list/group.list 返回成员数组；教师可读取全班，学生仅能读取自己。成员含 id/name/groupId/groupName/groupNumber/personalNumber/online，context 也提供 identity 与权限范围内的 participants。

作品墙和录像墙的 submissionMode=person/group 决定个人或小组提交；学生不得自选。photoWall.submit {id,fileId} 或 {id,fileIds,details}、liveWall.begin {id} 由服务端确定提交身份；旧调用如提供group必须匹配。liveWall.begin返回group、identity、callId，心跳与停止使用返回值。展示优先使用displayName/groupName/studentName，不显示内部ID。改组对后续提交生效，历史作品不自动搬迁；清除断联身份不删除历史作品。

声明式组件使用 networkRequest（requiredCapabilities包含network.activities.v1）调用roster.list，并通过resultVariable保存返回值；本地HTML与学生SDK共用同一权限检查。组件不应另建可由学生编辑的组号字段。


## Scratch 联网工程与共创

能力 `network.scratch.v1` 使用宿主离线编辑环境和课堂文件服务，不要求外部组件自行运行服务器。详细参数和操作见导出的 MODEL_PROTOCOL.txt。资源参数使用 `scratchProject`，而非 image/media。

- `scratch.configure`：选择 turbowarp/scratch3/scratch2、groups/teams/class；scratch2 为 SB2 文件兼容，保存为 SB3。
- `scratch.configureTeams`：组合课堂小组为任务内大组，不修改学生原分组。
- `scratch.policy`：protected、assignments、leaders、leaderDelete、allowNew、autoAccept。leaderDelete 默认 false。组长不是个人副本的编辑者；开启后只增加本组其他角色删除权。
- `scratch.fork`：创建本人角色副本。`scratch.deleteRole`：显式删除，需当前 revision；教师还需 key。禁止删除舞台和保护角色，也不能在提交文件中隐式删除角色。
- `scratch.catalog/source`：只读复制来源；source 的 kind=costume 限本组，代码允许跨组阅读复制。复制不要求组长身份，不改变来源位置和内容。
- `scratch.claim/release/heartbeat/submit`：30秒编辑权租约、版本核验、分角色合入；新增共享变量和广播允许由学生创建，冲突不会静默覆盖。
- 学生默认只调试本人领取的角色；可切换小组、大组。复制是显式快照，不是自动跟踪来源修改。

教师工具栏和课堂身份由宿主控制；外部大模型不能通过声明伪造学生身份或提升删除权限。

## 每个组件独立声明保存数据

组件定义可声明 collection:{version:1,source:"activity",idParameter:"activityId",label:"学生答案",fields:["answer"]}；不保存用 collection:false 或省略（自定义组件默认不保存）。source支持chat/photoWall/stickyWall/scratch/activity/files，除chat外idParameter引用shortText参数；files引用上传channel，只保存该channel内容。fields仅用于活动答案，省略保存全部答案字段。

宿主在组件属性面板提供allowSaveData默认false，设置随实例保存；放映中仅为开启的组件显示本组件下载入口。每个实例使用component:实例ID作为下载key，关闭的同源实例不得借用另一个实例的授权。单项/批量格式及下载清理沿用collection.export协议。collection.bind是宿主将实例设置同步到课堂服务的内部接口，不需要模型生成绑定动作；禁止生成统一下载中心、自动开启保存或自动录制直播。

## 教师课堂大模型组件

network.aiChat.v1是宿主管理的教师对话运行器，内置org.openclass.network.ai-chat@1.0.0。支持修改外观和instruction自定义提示词；conversation指定同一课件的共享会话，空值独立；scope默认current，selected配pages:[{slideId}]，或all。readUploads/readVariables/readObjects控制范围。宿主系统提示词与组件提示词共同生效，API仅在本机课堂服务设置。通用学生SDK、networkRequest与HTML桥不开放ai.*调用。模型只读回答，媒体文件仅提交元数据。详情见outputs/CLASSROOM_AI_GUIDE.md，模型制作协议已同步。


## 组件自带学生界面（2026-10-27）

新增 `activity.setView {id,html,parameters}`（仅教师）及 `activity.studentView {id}`（读取）。单文件HTML最多512KiB，公开参数对象最多16KiB。学生端以sandbox=allow-scripts的独立iframe显示，不注入Bearer或教师连接码。iframe只能调用自己的activity.read/submit，以及context读取公开参数和本人名字/组名；不能访问父DOM、其他活动、教师控制操作或任意外网。SDK自动适配内容高度，最长2400px后滚动。

教师用activity.sharedUpdate同步公开题目和模式，学生按需轮询；学生界面的OpenClass.on暂不提供事件流。activity.read新增startedAt/serverTime/ownTime时间信息和studentView版本摘要，正文按需读取；restart更新开赛时间并清空提交，不删除界面定义。避免循环setView导致学生不断重载。

教师本地HTML的OpenClass.request("context")提供parameters和role:"teacher"，可读取组件属性设置。学生context返回role:"student"、parameters、identity.name/groupName。两种上下文不同，学生不可获取teacher资源映射。

页面跟随优先使用组件的收集/任务声明；旧组件成功发布活动时也会关联当前页。界面任务筛选不是服务端历史活动的权限隔离。保存下载仍由allowSaveData默认关闭控制；课堂只读排行使用activity.list，不应为此调用下载型activity.export。

完整应用示例：`component-packages/sudoku/`。数独是外部导入包，不注册内置组件。


## 0.8.0-dev.9 图片标注与设备采集

[本轮能力、使用方法与限制](IMAGE_LABELER_GUIDE.md)。外部组件包：outputs/image-labeler/图片标注与分类.occomp。此前Electron便携包未更新，请使用当前源码构建启动。


## 学生屏幕展示

新增 network.screenView.v1：教师勾选小组并更新只读展示。OpenClass 页面直接展示，系统屏幕共享需学生授权。内置 org.openclass.network.screen-view@1.0.0，支持多个学生自动宫格、初始展开、无边框及进入退出动画。详细权限和参数见 MODEL_PROTOCOL.txt 与 SCREEN_VIEW_GUIDE.md。默认activity为约1秒刷新快照，不是连续视频；screen为浏览器系统投屏，不绕过用户授权或安卓支持限制。无录像下载及远程控制接口。
