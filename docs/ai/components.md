# 内置组件目录

生成自 src/components/builtins.ts。此表不是磁盘组件包清单。使用时仍读取 inspect.components；自定义组件先导入并插入。

## 可揭示知识卡片

定义 ID：`org.openclass.examples.card@1.0.0`

可揭示知识卡片（可配置，无外部脚本）

参数：`showTitle`（显示组件标题，boolean）、`title`（标题，shortText）、`image`（配图，image）、`answer`（答案，longText）、`button`（按钮文字，shortText）、`theme`（主题色，color）、`animation`（答案动画，animationRef）

## 360°全景漫游

在全景内部编辑中，每个场景的背景支持静态图片、循环 GIF 动图、MP4 和 WebM 视频。选 2:1 等距柱状素材可覆盖整个球面。GIF 和视频随视角一起投影。勾选「播放视频背景声音」可启用该场景的原声，「视频背景音量」范围为 0–500%。课件参数对应 `tour.scenes[].assetId`、`backgroundSound`（默认 false）和 `backgroundVolume`（0–5，默认 1）。替换当前场景背景的热点也能选择动图或视频，沿用场景的声音设置。

定义 ID：`org.openclass.builtin.panorama@1.0.0`

等距柱状全景、场景与球面热点；需要OpenClass Studio 0.6.0+受信任运行时。

参数：`tour`（全景场景与热点，panoramaTour）

## 媒体弹窗

定义 ID：`org.openclass.teaching.media@1.0.0`

可配置教学组件，可保存参数预设并导出组件包

参数：`widget`（教学配置，teachingWidget）

## 嵌入网页

定义 ID：`org.openclass.teaching.web@1.0.0`

可配置教学组件，可保存参数预设并导出组件包

参数：`widget`（教学配置，teachingWidget）

## 表格

定义 ID：`org.openclass.teaching.table@1.0.0`

可配置教学组件，可保存参数预设并导出组件包

参数：`widget`（教学配置，teachingWidget）

## 图表

定义 ID：`org.openclass.teaching.chart@1.0.0`

可配置教学组件，可保存参数预设并导出组件包

参数：`widget`（教学配置，teachingWidget）

## 视频同步字幕

定义 ID：`user.video-subtitles@1.1.0`

按本页视频的播放进度显示字幕，支持暂停、跳播、重复播放及不随循环重置的连续字幕。

参数：`videoId`（同步视频，shortText）、`clockMode`（字幕计时方式，enum）、`fontFamily`（字幕字体，shortText）、`align`（水平对齐，enum）、`vertical`（垂直对齐，enum）、`lineHeightMode`（行距类型，enum）、`lineHeight`（行距数值，number）、`letterSpacing`（字间距 px，number）、`padding`（内边距 px，number）、`theme`（字幕风格，enum）、`effect`（切换效果，enum）、`size`（字号，number）、`cues`（字幕，list）

## Scratch 离线工作台

定义 ID：`org.openclass.teaching.scratch@1.0.0`

内置离线Scratch编辑器，支持本地sb3导入与下载

参数：`widget`（教学配置，teachingWidget）

## 可设置倒计时

定义 ID：`org.openclass.examples.countdown@1.0.0`

设置秒数，开始、暂停、继续和重置，归零提示。全部离线运行。

参数：`duration`（倒计时时长（秒），number）、`title`（标题，shortText）

## 课堂聊天室

定义 ID：`org.openclass.network.chat@1.0.0`

在课件页面显示学生提交与教师广播；通过联网课堂连接服务、展示学生二维码。

参数：`title`（聊天室标题，shortText）、`showTitle`（显示标题，boolean）、`theme`（文字颜色，color）

## 课堂大模型助手

定义 ID：`org.openclass.network.ai-chat@1.0.0`

教师对话助手，读取授权页面的学生提交与课件状态；相同会话名称可跨页共享聊天。

参数：`title`（标题，shortText）、`conversation`（共享会话名称（留空独立），shortText）、`instruction`（自定义提示词，longText）、`scope`（数据读取范围，enum）、`pages`（指定页面，list）、`readUploads`（读取学生提交，boolean）、`readVariables`（读取全局、页面及组件变量，boolean）、`readObjects`（读取页面文字、布局、样式及对象状态，boolean）、`userBubbleColor`（气泡背景，color）、`userTextColor`（文字颜色，color）、`userFontSize`（字号，number）、`userFontFamily`（字体，shortText）、`userBold`（文字加粗，boolean）、`userAlign`（气泡位置，enum）、`userWidth`（最大宽度（%），number）、`userRadius`（圆角，number）、`userPadding`（内边距，number）、`userBorderWidth`（边框粗细，number）、`userBorderColor`（边框颜色，color）、`userShadow`（气泡阴影，boolean）、`userMarkdown`（渲染 Markdown，boolean）、`assistantBubbleColor`（气泡背景，color）、`assistantTextColor`（文字颜色，color）、`assistantFontSize`（字号，number）、`assistantFontFamily`（字体，shortText）、`assistantBold`（文字加粗，boolean）、`assistantAlign`（气泡位置，enum）、`assistantWidth`（最大宽度（%），number）、`assistantRadius`（圆角，number）、`assistantPadding`（内边距，number）、`assistantBorderWidth`（边框粗细，number）、`assistantBorderColor`（边框颜色，color）、`assistantShadow`（气泡阴影，boolean）、`assistantMarkdown`（渲染 Markdown，boolean）、`messageGap`（消息间距，number）、`showRoleLabels`（显示角色名称，boolean）

## 小组照片墙

定义 ID：`org.openclass.network.photo-wall@1.0.0`

教师选择照片、视频或混合模式，学生按小组上传；同组新作品替换旧作品，按实际提交数量自动排版，不保留空格。

参数：`submissionMode`（提交身份，enum）、`mediaMode`（作品类型，enum）、`autoOrient`（按横竖比例自动排版，boolean）、`title`（照片墙标题，shortText）、`wallId`（收集编号（同编号共享作品），shortText）、`groups`（旧版小组数量（兼容），number）、`columns`（每行照片数（0为自动排版），number）、`multiple`（允许每组上传多个作品，boolean）、`minPhotos`（每组最少数量（多作品），number）、`maxPhotos`（每组最多数量（多作品），number）、`gap`（照片间距，number）、`fit`（照片显示方式，enum）、`showNames`（显示小组编号，boolean）、`showTitle`（显示标题，boolean）

## 绘画便签墙

定义 ID：`org.openclass.network.sticky-wall@1.0.0`

学生平板绘画、文字便签，自由部署或教师统一部署。

参数：`maxNotes`（每位学生最多新增张数（含待部署），number）、`title`（标题，shortText）、`showTitle`（显示标题，boolean）、`wallId`（便签墙编号，shortText）、`mode`（部署模式，enum）、`shape`（新便签默认形状，enum）、`width`（便签宽度（墙宽1000单位），number）、`height`（便签高度，number）、`background`（便签底色，color）、`pattern`（背景图案，enum）、`backgroundImage`（自定义背景图片，image）、`rotation`（旋转规则，enum）、`angleMin`（随机最小角度，number）、`angleMax`（随机最大角度，number）、`initialTool`（默认工具，enum）、`allow_pen`（允许画笔，boolean）、`allow_text`（允许文字，boolean）、`allow_eraser`（允许橡皮擦，boolean）、`allow_select`（允许选择/移动，boolean）、`allow_line`（允许直线，boolean）、`allow_rectangle`（允许矩形，boolean）、`allow_ellipse`（允许椭圆，boolean）

## Scratch联网创作

定义 ID：`org.openclass.network.scratch@1.1.0`

下发工程、分组作品收集或跨小组共创，查看与下载作品。

参数：`title`（任务名称，shortText）、`taskId`（任务编号（不同任务使用不同编号），shortText）、`engine`（编辑环境，enum）、`mode`（创作模式，enum）、`starter`（起始Scratch工程，scratchProject）、`card`（作品卡片，enum）、`preload`（学生加入后预加载编辑器，boolean）、`autoAccept`（共创提交自动合入（关闭则教师审核），boolean）

## 联网投票与选择

定义 ID：`org.openclass.network.vote@1.0.0`

内置的原生声明式活动组件，教师自由编辑各部件外观。学生扫码作答，可按人或教师分配的小组统计。

参数：`activityId`（活动编号（不同题目请修改），shortText）、`question`（问题，shortText）、`optionA`（选项A，shortText）、`optionB`（选项B，shortText）、`optionC`（选项C，shortText）、`optionD`（选项D，shortText）、`mode`（提交单位，enum）、`allowReplace`（允许修改答案，boolean）

## 多题投票（可视化配置）

定义 ID：`org.openclass.network.multi-vote@1.0.1`

教师发布多题投票活动，学生通过课堂扫码表单提交，教师可开放、暂停、结束、揭晓、重启、读取和导出结果。

参数：`activityId`（活动ID（ASCII字母数字下划线短横线点），shortText）、`activityTitle`（活动标题，shortText）、`mode`（参与模式（person 或 group），shortText）、`allowReplace`（允许修改答案，boolean）、`fields`（题目字段列表（JSON），list）

## 实时录像墙

定义 ID：`org.openclass.network.live-wall@1.0.0`

学生主动开启平板摄像头，以小组为单位实时展示作品。无需上传录像文件，不保存视频。

参数：`submissionMode`（提交身份，enum）、`autoOrient`（按横竖比例自动排版，boolean）、`title`（画面墙标题，shortText）、`wallId`（收集编号（同编号共享直播），shortText）、`groups`（最多同时展示数量，number）、`columns`（每行画面数（0为自动排版），number）、`gap`（画面间距，number）、`fit`（画面显示方式，enum）、`showNames`（显示小组编号，boolean）、`showTitle`（显示标题，boolean）、`quality`（推流画质，enum）

## 学生屏幕展示

定义 ID：`org.openclass.network.screen-view@1.0.0`

教师可勾选小组并直接展示当前 OpenClass 活动，也可邀请学生共享系统屏幕。教师只观看；小窗可展开，隐藏不停止学生活动。

参数：`viewId`（展示编号，shortText）、`title`（标题，shortText）、`mode`（展示内容，enum）、`lockStudentStop`（禁止学生自主停止展示，boolean）、`activityFrameRate`（活动投屏目标帧率（帧/秒），number）、`screenFrameRate`（系统投屏目标帧率（帧/秒），number）、`collapsedView`（缩小显示方式，enum）、`collapsedIcon`（自定义投屏图标，image）、`initialExpanded`（初始放大展开，boolean）、`borderless`（展开时无边框（点击外部收起），boolean）、`expandedWidth`（展开宽度（屏幕百分比），number）、`expandedHeight`（展开高度（屏幕百分比），number）

## 学生分支活动

定义 ID：`org.openclass.network.flow@1.0.0`

教师统一开始和结束，可让小组进入指定路线、由小组选择任务，或让学生自由阅读；教师翻页自动结束本环节。

参数：`flowId`（活动编号，shortText）、`title`（活动标题，shortText）、`allowChoice`（允许未分配的小组自选路线，boolean）、`sourceActivity`（领取结果来源 · 联网活动编号，shortText）、`sourceField`（领取结果字段编号，shortText）、`sourceFlow`（变量来源 · 先前分支活动编号，shortText）、`sourceVariable`（来源变量（如 page.任务 或 global.角色），shortText）、`pages`（允许学生访问的页面，list）

## 网页投射

定义 ID：`org.openclass.network.html-projection@1.0.0`

将本地互动网页投射给学生，支持内嵌视频。配合新版课堂服务器，学生可查看接收进度，连接中断后可重试。翻页自动结束。

参数：`activityId`（活动编号，shortText）、`title`（活动名称，shortText）、`widget`（本地网页，teachingWidget）

## 课件页投射

定义 ID：`org.openclass.network.slide-projection@1.0.0`

将本页发给全班学生独立浏览，教师可随时结束，翻页自动收回。

参数：

## 3D 模型观察台

定义 ID：`user.model-viewer@1.4.1`

旋转、缩放和拆分模型，保存观察点，使用课件动作切换视角。

参数：`widget`（教学配置，teachingWidget）、`modelViews`（观察点，list）
