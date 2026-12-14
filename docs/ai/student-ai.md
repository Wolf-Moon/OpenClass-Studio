# 学生小组 AI 活动创作指南

新版支持本组任务状态通知。先订阅再启动，收到 `activity.aiChanged` 且任务已成功或失败时读取 `activity.aiRead`。首次进入或重连时用 `activity.aiList` 恢复。能力检测和事件表见[分范围更新与学生通知](scoped-updates.md)。

适用版本为 classroom-flow 2026-11-30 的课堂服务。学生端由服务器提供。已有制作宿主若支持自定义 HTML 小组活动，可用原有发布机制接入独立 Server；具体旧版 EXE 仍需联测。使用宿主内置课堂时，宿主本身也要包含新版服务。旧课件需加入活动后重新导出。

## 第一次运行

1. 在 OpenClass 中导入[小组 AI 能力测试组件](examples/authoring/student-ai.occomp)，放入课件，导出 HTML。
2. 开启课堂并连接新版服务器，按实际学生分组，在课件里点“发布小组 AI 测试活动”。
3. 可在独立服务器 EXE 旁的 `.env` 中预设各能力的模型，并用 `OPENCLASS_STUDENT_DEFAULT_ALLOWED=text,ocr` 等组合预先授权，重启服务器后发布活动即可使用。留空时按原流程在管理页“学生小组 AI 授权”中读取活动、勾选能力并保存。教师可覆盖本轮授权，下一轮恢复预设。组件和学生端读取实际的 `aiAllowed`。详见[独立服务器指南](../../STANDALONE_SERVER_GUIDE.md)。
4. 两个小组分别提交不同输入，再刷新查看本组记录。测试课件如果需要判断谁提交了正式作业，应另外读取活动提交记录。

## 五种能力

| 能力值 | 学生提供 | 成功后读取 |
| --- | --- | --- |
| text | 寻物描述、候选物品信息等文字 | result.text |
| vision | 照片引用，可附观察问题 | result.text |
| ocr | 标签或手写文字的图片引用 | result.text |
| asr | 短录音引用 | result.text |
| tts | 要朗读的文字 | result.audio，可赋给 audio.src |

组件按能力名发起任务。教师可以为各能力配置不同的服务地址、模型和凭据。独立 Server 长期配置使用 EXE 旁的 .env。学生页面只放任务数据；密钥只在服务端配置。

## 学生端最小调用

以下代码放在已发布的小组 HTML 活动内，页面提供 out 文本元素。教师发布时应在公开参数中传入 activityId。完整示例包含查询循环、文件选择、错误提示与音频播放。[学生源码](examples/authoring/student-ai.html) · [教师发布源码](examples/authoring/student-ai-teacher.html)

```js
const { parameters } = await OpenClass.request("context");
const id = parameters.activityId;
const call = (operation, args = {}) =>
  OpenClass.request("network", { operation, payload: { ...args, id } });
const { runId, aiAllowed } = await call("activity.read");
if (!aiAllowed?.includes("text")) throw Error("请教师先授权文本理解");
const requestId = "match-" + Date.now() + "-" + Math.random().toString(36).slice(2);
await call("activity.aiStart", { runId, requestId, capability: "text", text: "请提取线索：蓝色水杯，杯盖有小熊。" });
const job = await call("activity.aiRead", { runId, requestId });
out.textContent = job.result?.text || job.error || job.status;
```

首次读取可能得到 queued 或 running。隔 1～2 秒再查，遇到 succeeded 或 failed 停止。发起请求后连接中断，重试保留同一 requestId；学生更改输入后再试，使用新编号。刷新后先读当前 runId，再以 activity.aiList 获取本组任务摘要，然后以 activity.aiRead 按需取结果。

## 文件、授权和课堂记录

- 学生选取图片或录音后调用 OpenClass.request("ai.upload",{file})，将返回的 id 传为 fileId。教师已发布的课堂素材直接传 resourceKey。视觉、OCR、ASR 每次使用其中一种引用。上传入口支持 4 MiB 以内的 PNG、JPEG、WebP 和可解码短录音；录音最长 120 秒，上传入口转换为 16 kHz 单声道 WAV。
- 学生可能得到任务编号，随后因文件归属检查失败而看到 failed。测试中主动把甲组编号交给乙组后，乙组未获得图片及识别结果。教师发布的活动素材可供获准的小组使用。
- 整个课堂最多同时执行 10 个任务，每组每活动最多 3 个在途、每轮最多保留 80 个。恢复一个活动时沿用原活动编号和轮次。重开清除任务及授权，关课清空，撤销一项授权会清除该能力的记录。
- 任务完成后若要保存正式作品，由组件走活动提交与已授权的收集流程。跨页读取 AI 结果、恢复表单草稿、向学迹正式提交是三件独立的事。

## 验证范围

发布时 13 项相关回归和 TypeScript 检查通过。Edge 学生端实际上传图片、得到测试结果、刷新读回并验证跨组文件隔离；十组并发和第十一组排队使用本地测试响应。供应商适配已做请求和响应协议测试，真实模型识别质量、课堂时延、费用与安卓录音效果仍须实测。

完整参数及服务配置见 [HTML 组件与学生任务协议](html-authoring.md)。
