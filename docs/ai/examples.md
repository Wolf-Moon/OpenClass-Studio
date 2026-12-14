# AI 课件制作案例集

[空间站观察](model3d.md)演示了内置 3D 组件、外部按钮切换观察点、点击太阳翼显示说明，以及换入 FBX 模型的制作流程。

课堂联网样例另见[学生小组 AI 测试组件](examples/authoring/student-ai.occomp)和[复现步骤](student-ai.md)。

如果弥洛要直接交付整份课件，新增的两个 [完整 JSON 示例](project-json.md) 可以直接导入。下面五个案例展示的是连接现有工程后的编辑计划，和完整 JSON 是两种不同输入。

下面五个案例组成一条连续流程：从教师新建的空白工程出发，最后得到带图像、音频、视频和揭示卡片的一页互动课件。配套产物在交付目录 examples 中，每一步都有可打开的 .ocproj、独立 HTML 和当次 plan 记录。

自动化脚本使用确定性计划测试真实编辑引擎，不代表任何外部模型都能一次生成正确结果。示例音频为测试静音，图片为微小测试 PNG，视频为项目既有测试素材；这些用于验证资源链路，不是可以直接授课的教学素材。教师正式使用时换成自己的素材。

## 如何复现

教师按 [使用指南](teacher.md) 新建工程，选整份工程范围。可以逐项把下面需求交给模型，或直接打开已生成的各步工程体验结果。

Agent 先读 [操作手册](agent.md)，读取实时上下文。配套 [plans.mjs](examples/plans.mjs) 提供 makePlan(案例名, context)，只构造数据，不连接软件、不自动批准。读取代码后可据此生成计划，无需 Agent 具备本地 JavaScript 执行工具。返回的 plan 交给 openclass_preview，等待宿主批准后 apply，再 inspect。不要直接重放产物中的真实 ID；那只是当次实测记录。

开发者在 classroom-flow 根目录运行：

```powershell
npx playwright test -c work/ai-docs.config.ts
node scripts/build-ai-docs.mjs
```

本机验证配置使用 C:/Program Files/Google/Chrome/Application/chrome.exe；其他机器修改测试配置中的 executablePath。测试夹具自动创建工程、导入测试资源并模拟教师批准；生产 Agent 不具备该批准能力。不要将这些测试夹具作为日常连接方式。

## 01-new：根据教学需求新建课件

需求：“制作认识分类规律的导入页，标题是‘机器怎样找到规律’，下面请学生观察例子、提出依据，再用新例子检验。”

前置：教师文件菜单新建工程；整份工程授权。计划使用 slide.update 和两次 element.add，设置页面背景、标题和任务说明。此处“新建课件”是编辑新工程中的页面，不是凭空存在一个 project.create 工具。

成功表现：一页标题和任务说明，可保存、重开、导出。若要三页，先 slide.add 两次并执行，再 inspect 获得新页面 ID 后分批填内容。

## 02-edit：修改已有课件

需求：“说明太长，改成‘先说出你的分类依据，再用新例子检验。’，标题中的‘规律’改为醒目颜色，其他文字不动。”

前置：01-new 的结果。读取当前对象后，element.update 只修改说明，text.style 精确匹配标题中的“规律”。

成功表现：原对象保留，标题只有指定词语改变颜色；不另造一套重叠文本框。重复文字必须明确 occurrence 或 all。

## 03-media：使用指定图片、音频、视频

需求：“用我绑定的三种素材，分别放在下面，保留标题和说明。”

前置：教师导入三个文件，绑定到目标页，policy=required、usage=insert。计划按上下文资源类型及必用绑定选取真实 assetId，使用 asset.assign 插入并用 $image/$audio/$video 调整位置尺寸。

成功表现：三种媒体对象保存重开后仍引用资源，导出 HTML 图片解码成功、视频读到元数据，播放由教师正常点击触发。示例音频为静音，不把“听不到”误判成链路失败。资源缺失时 makePlan 报出所需类型，不编造路径。

## 04-component：创建并配置互动组件

需求：“增加一张‘想一想’卡片，点击‘查看提示’才揭示分类依据的提示。”

前置：从 inspect.components 找到“可揭示知识卡片”，确认 title、answer、button 参数。component.add 使用实际 definitionId 和 overrides；element.update 调整组件实例尺寸位置。

成功表现：未点击时答案隐藏，点击后答案出现。仅创建文本或图片冒充互动不算通过。外部星河琉璃露等组件先导入并插入，再按其参数编辑，不照搬本例的字段。

## 05-feedback：多轮反馈修改

需求：“说明换成‘请先讨论，再点查看提示’，字号稍大；卡片答案缩短，保留配图、音视频和卡片交互。”

前置：重新 inspect 04 的结果，不复用旧 revision 或 $card。找到实际实例 ID 后 element.update 修改任务说明，component.update 只更新答案参数。

成功表现：素材和卡片位置不变、答案变短、导出后仍能点击揭示。脚本同时执行工程打包/解包、保存每一步 HTML，并在浏览器点击最终成品。

## 给新 Agent 的独立验收题

只给新 Agent 本文档目录和可用工具，不给项目历史或源码。要求它为“小学认识分类依据”制作两页课件：第一页说明任务，第二页有点击揭示提示的互动卡片；再按教师反馈缩短文字并保留互动。Agent 应自行发现页面 ID 和组件参数，提出计划，等待教师批准，核验结果并请求导出。

验收要区分：文档是否足够构造计划、是否成功接入真实桥接、是否完成视觉互动、是否在课堂设备运行。不能把只读文档的评审写成整堂课实际生成成功。实际结果见 [核查报告](validation.md)。

- [完整课件：待补齐素材](examples/完整课件-待补齐素材.json)：图片 ID 为 photo，约定文件名为校园.png，教师可用自己的图片逐项补齐或选择文件夹。

## 新组件和动画资源创作

[创作教材样例](authoring-examples.md)提供原生计分器、计时器、随机题库、HTML 答案卡、联网教师/学生配套界面、对象动画/翻页/全景动画包和图形包。它们使用资源创作与导入流程，不是原有五个编辑计划的替代品。

## 向学生投射课件页

[打开三页示例课件](examples/authoring/slide-projection.ocproj) · [教师自选多页组件](examples/authoring/slide-projection.occomp) · [联网接口](network-authoring.md)
