# 本地 HTML 组件与宿主桥接

[文件校验器、发布失败处理与师生预演](authoring-checks.md)

使用时机：原生声明式不足以表达的绘图、复杂交互、模拟与自由输入。独立网页、教师本地 HTML 组件、学生自定义界面三者不能假设有相同权限。

## 交付格式

组件助手接受 {name,html,parameters,editor,assetReferences,ai}，可加 size；联网时声明 networkCapabilities。html 是单文件内联 CSS/JS；不依赖 CDN。widget 是保留参数名。源码完整示例见 [HTML 答案卡 JSON](examples/authoring/html-answer.json)。最大助手输入16 MiB，HTML 简写正文8 MiB；这不是完整工程 JSON 的64 MiB限制。

宿主会包装 HTML 为已有网页部件。教师设置参数通过 await OpenClass.request("context") 的 parameters 读取，不能只声明面板而仍写死内容。context.assets 只给声明资源，不等于整个工程文件系统；教师素材由参数/assetReferences/素材编辑字段声明后使用。原始 HTML 在普通浏览器直接打开没有桥，应给出‘请放入 OpenClass’提示或提供明确的独立演示模式，不能把模拟桥当真实联网。

完整桥接说明已包含在 [组件协议](references/component-authoring-protocol.txt)，HTML 参数和会话见 [HTML 专用协议](references/html-authoring-protocol.txt)。

## 学生弹窗如何出现在教师投影中

学生打开便签、查看线索或编辑答案时，教师端的“学生屏幕展示”应能看到当前窗口。普通活动内容会自动进入快照。在学生自定义 HTML 或教师投射给学生的网页中，推荐通过公共入口打开教学弹窗。下面的代码在当前组件自己的页面执行。

```html
<button id="clue-open">查看线索</button>
<dialog id="clue"><p>线索一：书包上有星星贴纸。</p><button id="clue-close">返回</button></dialog>
<script>
  const clue = document.getElementById('clue');
  document.getElementById('clue-open').onclick = () => {
    if (window.OpenClassPopups) window.OpenClassPopups.showModal(clue);
    else clue.showModal();
  };
  document.getElementById('clue-close').onclick = () => clue.close();
</script>
```

- 公共入口会设置 `data-openclass-popup` 并记录打开顺序。嵌套打开教学弹窗时，投影优先展示当前最上层的已标记窗口。关闭、隐藏或移除它后，投影回到下层窗口或原活动。
- 已有自定义浮层（例如用 `div` 实现的绘图面板）可保留原显示逻辑，每次显示后调用 `window.OpenClassPopups?.register(panel)`。关闭时隐藏或移除该元素。普通组件把弹窗留在自己的文档内；宿主内置组件若将弹窗挂在学生活动区外，也应走同一入口。投影标记不改变互动权限。
- 在凭据、摄像头授权提示等私人区域的最外层加 `data-no-share`，整个子树会从活动快照中排除。浏览器系统屏幕共享由浏览器决定实际共享范围。
- 交付前用学生身份打开弹窗，核对教师投影中的未提交内容；再打开第二层、关闭返回，并检查私密内容未出现在活动投影中。

## 可以复用什么

| 接口族 | 用途与边界 |
| --- | --- |
| context | 读取当前上下文、参数、声明素材、身份；使用返回的真实 ID |
| show / hide / toggle | 控制当前允许的目标，不等于任意访问父页面 DOM |
| media | 对目标媒体 play/pause/stop；不要混淆为创建新媒体或弹窗 |
| animation / sequence | 播放已定义动画或本页子序列 |
| variableRead / variableUpdate | 读写已声明的 global/page 变量；更新值按协议使用表达式 |
| panorama | look/rotate/scene/hotspot/read，沿用可用命令和目标 |
| navigate / signal / OpenClass.on | 页面跳转、宿主信号及当前支持事件；不能推断任意事件可订阅 |
| stateRead / stateWrite / stateDelete / stateClear | 本实例临时 JSON 状态，翻页返回保留、刷新重新开始，不保存到工程 |
| capture | 用户授权的录音/录像，受时长体积限制；不是语音识别或直播 |
| network | 只开放已声明能力和角色允许的操作，见联网章节 |

stateWrite 的 value 是原始 JSON；variableUpdate 的 value/index/key 是表达式。这是常见混淆点。会话每实例64键/1 MiB、总16 MiB、深度16；不使用沙箱 localStorage 代替宿主状态。对动画、轮询、监听器、设备的清理必须处理离页和销毁。

## 真实浏览器能力

可在本地 HTML 使用 DOM、Canvas、定时器、WebAudio 等浏览器能力构建交互。使用图片作为碰撞对象并无障碍，但碰撞、物理和绘制由组件实现，宿主不会自动提供。教师可配置的功能仍需参数与面板。使用预训练模型时必须另行准备模型及本地运行库，声明资源需求并实测性能，不能声称 OpenClass 内置任意视觉或语音模型。

媒体弹窗、页面弹窗和普通媒体控制不是同一个接口。需要完全沿用宿主弹窗配置时，优先原生 showMedia/showPage 或组合原生触发部件；不要编造 OpenClass.request("showMedia")。HTML 可以在自身范围绘制对话框，但应说明那不是宿主弹窗。

## 学生页面权限差异

学生 activity HTML 的 context、activity.read/submit/resourceRead、resize、受控 capture 等以 [联网协议](references/network-authoring-protocol.txt) 为准。不要把教师 variableUpdate、navigate、stateWrite、文件协议或学生任意 fetch 当已开放。学生通过既有课堂入口加入，不要把教师凭据写入源码。外部 URL 网页没有本地 HTML 桥。

## 教师端调用课堂模型

本地 HTML 组件可通过宿主使用教师课堂服务中配置的模型。在 HTML 简写定义的顶层声明 `"networkCapabilities":["network.aiAsk.v1"]`。手工编写完整组件包时，在定义的 `requiredCapabilities` 和本地网页的 `widget.networkCapabilities` 中声明此能力。将组件放入课件，用新版宿主重新导出，并在教师放映端连接新版独立课堂服务、开启课堂。

```js
try {
  const { text } = await OpenClass.request("ai.ask", {
    text: "请回答这个问题。",
    context: "组件选择提供的资料",
    instruction: "用简短的中文回答"
  });
  output.textContent = text;
} catch (error) {
  output.textContent = error.message;
}
```

上例的 `output` 是组件自己的显示元素。`text` 必填，最多 8000 字符。`context` 和 `instruction` 可省略，分别最多 100000 和 8000 字符。返回对象为 `{text: string}`。每次请求独立，沿用教师服务的模型配置和系统提示词。作者自行决定何时调用、提供什么资料、怎样处理文本或验证 JSON。未连接、未配置、超时或模型失败会拒绝 Promise。密钥保存在教师端。学生自定义界面和外链网页没有此接口。

## 教师授权的小组 AI 任务

在带学生 HTML 的小组活动中使用。教师在本机课堂管理页点“读取已发布的小组活动”，按本轮授权 text、vision、ocr、asr、tts。教师端 ai.ask 的协议继续有效。学生端用 network 调用下列三个活动操作。样例在 [学生界面](examples/authoring/student-ai.html) 和 [可导入组件](examples/authoring/student-ai.occomp)。

1. 用 context.parameters.activityId 得到 id，用 activity.read 得到 runId 和 aiAllowed。
2. activity.aiStart 接收 {id,runId,requestId,capability,text?,resourceKey?,fileId?}。text、tts 使用文字；vision、ocr、asr 须给一个课堂素材键或本组文件编号。同一轮同一组的同一个 requestId 对应同一任务；有新的输入时生成新编号。身份和小组由服务端确定。
3. 学生上传照片或录音时，用 await OpenClass.request('ai.upload',{file}) 取得 id 作为 fileId。文件来自学生选取的 File 或 Blob，最大 4 MiB。支持 PNG、JPEG、WebP 和可解码短录音；该上传入口将音频转换为 16 kHz 单声道 WAV，最长 120 秒。使用 activity.resourceRead 对应的课堂素材时直接传 resourceKey。使用 capture.upload 已上传的录音时须符合模型接受的文件格式。
4. activity.aiRead 接收 {id,runId,requestId}，返回 {requestId,capability,status,result?,error?}。状态为 queued、running、succeeded、failed。成功时 result.text 为文字，TTS 返回 result.audio，可作为 audio.src。activity.aiList 接收 {id,runId}，列出本组任务摘要。建议每隔 1～2 秒查询，遇到终态停止。
5. 重新挂载或刷新时，读当前轮次并查询 aiList，然后读结果。跨教师幻灯片请绑定同一活动编号，并在要访问它的页包含该活动。重开活动会清除旧任务和授权，关闭课堂后清空。撤销某能力会清除该能力的任务和结果。组内的通用表单草稿需另外保存。需要向学迹提交时，组件仍须走已授权的作品提交路径。
6. 整堂同时执行最多 10 个模型任务，每组每活动最多 3 个在途任务，后续排队；同一组本轮最多保留 80 项。单次模型请求最长 180 秒。限制属于宿主端，供应商仍可能限流。

在服务器管理页的“按能力设置模型服务”可分别绑定地址、模型、密钥与声音。独立服务器窗口内的修改只对本次运行生效，长期配置写入 EXE 同目录的 .env。支持 OPENCLASS_STUDENT_{TEXT,VISION,OCR,ASR,TTS}_{ENDPOINT,MODEL,API_KEY,VOICE}。默认沿用教师配置；不同服务地址需要对应密钥。DeepSeek 官方服务使用 chat/completions 和专用 OCR、ASR、TTS 接口。其他服务需要相应的兼容接口，OCR 使用视觉模型转写，不自动适配供应商私有协议。
