# 创作教材：可运行样例与复现

空间课件制作可从[全景热点手册与四种放置示例](panorama-hotspots.md)或[3D 观察台与运动按钮示例](model3d.md)开始。

[3D 模型观察台示例](model3d.md)包含可导入 JSON、可编辑工程和连接宿主时使用的计划函数。

## 一份方案学习单，四种接收范围

[导入组件](examples/authoring/scoped-updates.occomp) · [学习单代码](examples/authoring/scoped-updates-student.html) · [教师端代码](examples/authoring/scoped-updates-teacher.html) · [操作与权限说明](scoped-updates.md)。可分别验证本组草稿、大组互评、教师私收件和全班展示。

## 学生小组 AI 能力测试

[可导入组件](examples/authoring/student-ai.occomp) · [完整 HTML 与配置 JSON](examples/authoring/student-ai.json) · [教师发布页面](examples/authoring/student-ai-teacher.html) · [学生页面](examples/authoring/student-ai.html) · [接口及操作步骤](student-ai.md)。两组分别上传照片，可验证各自任务和刷新恢复。

这些是当前宿主实际解析、打包或校验过的输入，不是省略字段的示意代码。下载文档包后可离线查看。路径中的 JSON 文件供相应导入器使用，不能混用入口。

## 原生计分器

- [助手输入 JSON](examples/authoring/native-counter.json)：完整 definition/assets，支持教师配置“每次增加”。
- [组件包](examples/authoring/native-counter.occomp)：通过组件库导入。
- [可编辑课件](examples/authoring/native-counter.ocproj)；[独立放映 HTML](examples/authoring/native-counter.html)。
- 点击“增加分数”，显示从0变2；用它学习参数、editor、变量、表达式与点击动作。已验证包读写、工程保存重开、实际导出 HTML 点击。

## 计时与随机题库

- [真实倒计时 JSON](examples/authoring/native-timer.json)、[组件包](examples/authoring/native-timer.occomp)、[放映 HTML](examples/authoring/native-timer.html)：为便于验证默认1秒，教师可改时长；已经实际点击开始并看到归零提示。
- [不重复抽题 JSON](examples/authoring/native-questions.json)、[组件包](examples/authoring/native-questions.occomp)、[放映 HTML](examples/authoring/native-questions.html)：题目通过可视列表编辑，复用保存随机索引再取题/移除的模式。已经验证两次抽题不同，抽完再次点击不会越界。示例故意只有两题，不冒充完整测验系统。

## HTML 答案卡

- [助手输入 JSON](examples/authoring/html-answer.json)：HTML 简写与教师参数面板。
- [组件包](examples/authoring/html-answer.occomp)；[可编辑课件](examples/authoring/html-answer.ocproj)；[放映 HTML](examples/authoring/html-answer.html)。
- 读取 context.parameters.answer，用 stateRead/stateWrite 管理本次放映状态。原生计分器的数据变量与 HTML 会话生命周期不同；不要为了共用进度把不同实例写进同一个伪全局变量。
- 已通过实际宿主导出页的 iframe 桥验证揭晓答案；本轮没有逐条重测所有 HTML 桥命令。

## 动画及图形

- [对象淡入动画包](examples/authoring/animation-object.json)。
- [自定义翻页动画包](examples/authoring/animation-transition.json)。
- [全景过渡动画包](examples/authoring/animation-panorama.json)。
- [可编辑图形包](examples/authoring/shape-label.json)。

通过相应图形库/动画库的“导入图形包/动画包”选择 JSON；也可粘贴到对应助手。图形包扩展名为 .ocshape、动画包为 .ocanimation，两者本质是对应格式的 JSON，也接受 .json。三类动画先选对应使用场景，不能把全景包当普通对象动画应用。本轮验证了包的真实校验器，包括非法时长拒绝；未逐一验证全部视觉效果和所有浏览器。

## 联网：教师与学生配套起点

- [教师组件助手输入](examples/authoring/network-teacher.json)；[教师组件包](examples/authoring/network-teacher.occomp)。
- [可编辑教师课件](examples/authoring/network-teacher.ocproj)；[导出教师 HTML](examples/authoring/network-teacher.html)。
- [学生界面源码](examples/authoring/network-student.html)；[教师原始 HTML](examples/authoring/network-teacher-raw.html)。原始页面直接打开会说明缺少宿主，不伪造联网。
- [配套源码生成器](examples/authoring/network-demo.mjs)：普通 JavaScript，导出 networkDemo()，返回学生 HTML 和教师助手输入，可据此改写自己的活动。不需要修改宿主。

使用顺序：教师导入组件 → 设置独立的活动编号和标题 → 放映并连接课堂服务 → 学生通过课堂入口加入、教师分组 → 点击发布学生界面 → 学生提交 → 教师点击读取各组提交。不要在轮询中重复 setView。示例使用 group 模式、allowReplace=true，无成绩自动评定、随机分配或私信功能；没有开启下载保存权限。

演示界面用于学习协议，不是已完成的《规则挑战书》。可以继续扩展公共图库、固定的随机交换表、反例、修订和教师展示，但要遵守公开 shared 与按组权限的边界。每个新活动使用不同 ID。

本轮测试将浏览器中的这两份真实脚本通过明确的测试适配器连接到 createActivities 服务，实现分组提交、教师读取、丢失回包的同请求重试和权限拒绝。没有把这个适配器写入交付 HTML；用户使用时走真实宿主桥。尚未完成该示例的平板/校园网/完整认证链端到端验收。

## 精确协议与示例的来源

- [组件完整提示词](references/component-authoring-protocol.txt)：定义、配置、数据、计时、HTML、联网等当前助手约定。
- [HTML 简写协议](references/html-authoring-protocol.txt)；[联网协议](references/network-authoring-protocol.txt)。
- [动画提示词](references/animation-authoring-protocol.txt)；[图形提示词](references/shape-authoring-protocol.txt)。
- [转场协议](references/transition-protocol.txt)；[进阶全景协议](references/panorama-protocol.txt)。
- [能力和来源清单](references/authoring-capabilities.json)；[验证记录](examples/authoring/verification.json)。

协议文本中的示例 ID、资源和上下文是模板，不是教师当前工程的真实 ID。references/source-*.ts 是字段和实现参考，不是可独立运行的 SDK，也不授权修改宿主。面对旧版 EXE 或其他分支，以该版本实际能力及校验结果为准。

## 维护这些教材

在当前源码仓库根目录运行 npx playwright test --config work/authoring-docs.config.ts，可重新生成协议快照和样例，并运行上述验证。它需要仓库依赖与本机 Chrome，不要求普通教师安装开发环境。随后运行 node scripts/build-ai-docs.mjs 更新软件内置离线帮助、文档 ZIP 和同名 Agent 文档包。仓库外的弥洛可直接使用本包 JSON/occomp，不必运行这些开发命令。

## 教师自选多页投射

[自选课件页投射组件 JSON](examples/authoring/slide-projection.json) · [可导入组件包](examples/authoring/slide-projection.occomp)。在教师课件插入该组件，连接课堂后读取页面、勾选资料页、开始或收回投射。接口和学生端范围见[联网组件创作](network-authoring.md)。

[三页示例课件](examples/authoring/slide-projection.ocproj)的「观察任务」演示本页投射和资料卡弹窗，「小组讨论」演示勾选多页。
