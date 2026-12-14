# OpenClass Studio AI 使用文档

空间课件制作可从[全景热点手册与四种放置示例](panorama-hotspots.md)或[3D 观察台与运动按钮示例](model3d.md)开始。

[3D 模型观察台制作与示例](model3d.md)

学生分组测试文字、照片或录音时，从[小组 AI 活动指南](student-ai.md)进入。

适用于 classroom-flow 当前源码，应用版本 0.9.0-dev.2，AI 操作合同 1.15.0。基础操作核查于 2026-11-17，小组 AI 活动资料更新于 2026-11-30。应用版本与 AI 合同版本不是同一编号。

给教师：从 [AI 使用指南](teacher.md) 开始，照着完成一次“提出需求 → 查看变化 → 批准 → 放映 → 保存”。

给弥洛：想从零创作组件、动画、图形或联网活动，先读 [创作工具箱](authoring.md)。

给首次接触项目的 Agent：编辑已打开课件时先读 [Agent 操作手册](agent.md)，再读 [案例集](examples.md)。连接后以运行中的 capabilities 和 inspect 为准，不把本文的示例 ID 当成真实 ID。

- [AI 使用指南](teacher.md)：界面入口、资源指派、确认、恢复。
- [直接导入完整课件 JSON](project-json.md)：无需求、无上下文的新工程生成入口，含两个可直接导入示例。
- [Agent 操作手册](agent.md)：连接、六个工具、事务与权限。
- [AI 课件制作案例集](examples.md)：五个可复现案例及产物。
- [完整命令与参数](commands.md)：由当前合同生成，不手抄维护。
- [组件目录](components.md)：当前内置组件快照，实例参数仍以实时查询为准。
- [创作工具箱](authoring.md)：不改宿主的完整创作路线。
- [课件编排](host-orchestration.md)：变量、事件、动画序列与跨组件协作。
- [创作样例](authoring-examples.md)：原生/HTML/联网组件及图形动画包。
- [核查、测试与限制](validation.md)：测试证据与没有验证的部分。
- [机器可读合同](references/tool-contract.json)：命令 Schema、工具 Schema。
- [机器可读组件目录](references/components.json)：参数默认值、类型和用途。

本文档不要求教师按测试工程师的方式逐项操作。课堂验收只需按正常流程走一遍：打开课件、翻页、点击互动、播放媒体，再打开导出的文件看效果。开发用的逐项检查由配套脚本完成。
