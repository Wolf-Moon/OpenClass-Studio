# 课件变量、事件和动画序列编排

不必把所有功能塞进一个大组件。可以把普通图文、媒体、VR、字幕、原生组件和本地 HTML 用宿主已有事件与变量串起来。

完整工程字段见 [Project 类型](references/source-project-model.ts)、[宿主变量](references/source-host-data.ts)、[事件动作](references/source-media-end.ts)、[动画序列](references/source-sequences.ts)。这些是源类型/实现快照，不能把其中函数体粘进工程。已连接 Agent 采用 [命令合同](references/tool-contract.json)中实际允许的操作；没有开放的界面能力不要编造调用名。

## 四种数据生命周期

| 数据 | 作用范围 | 保存/清理 |
| --- | --- | --- |
| 工程 parameters/default、实例 overrides | 教师配置 | 随工程保存 |
| 组件 data.v1 variables | 当前实例运行 | 离页重进初始化，不当成永久进度 |
| HTML stateRead/stateWrite | 本地 HTML 实例会话 | 翻页返回保留，刷新/重新放映清空 |
| 宿主 global/page 变量与课堂 activity | 分别由宿主放映及课堂服务管理 | 初始化/重开规则不同；不能互相冒充或默认永久保存 |

先在工程中声明变量，再让组件读取/更新；不要让 HTML 自行创建任意宿主变量。原生 hostVariable 的 fallback 用于缺失值/独立预览。实际保存课堂提交使用 collection 的教师许可。

## 动画定义与序列引用

动画定义放在目标元素 animations；主/子序列引用定义的 animationId，不复制一份新动画冒充引用。Slide.sequences 的结构为 version:1、main 引用列表、sub 子序列列表。子序列含 id/name/entries/conflict，conflict 为 ignore/restart/queue。

每个引用为 id/animationId/trigger/delay，可带 duration。主序列允许 click/with/after，子序列只允许 with/after；主序列点击步与进入子序列的事件不要混为一谈。引用的 duration 可覆盖这一轮时长，但定义仍保留。含无限重复的子序列不能使用 queue。

对象 eventBindings、文字交互、媒体结束、全景事件及 HTML 信号能触发各自已开放动作；具体字段按事件类型，而不是将组件 interactions 原样复制到普通对象。组件通过 playSequence，HTML 通过 sequence 桥调用已存在的子序列。

## 可组合的活动设计

- 点击原生按钮启动一段对象动画与配音，再通过结束事件显示提示。
- VR 热点打开媒体/页面弹窗，或触发当前页已有子序列。
- 原生组件更新已声明的全局分数，另一个监视器使用 hostVariable 显示。
- HTML 实现复杂互动，通过宿主 signal/已支持事件连接课件；文字、素材和难度通过参数给教师配置。
- 联网组件收集学生答案，教师按需展示，公共反馈通过 shared 发布；不要把它解释为跨页组件变量自动共享。

这些是组合方案，不保证每一种组合在任意旧宿主都可用。产物至少检查实际点击、时序、离页返回、工程保存重开和导出后运行；媒体播放还受浏览器手势及编码限制。
