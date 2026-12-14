# AI 制作交付前的校验和师生预演

## 校验文件

在已安装 Node.js 22 或更新版本的电脑上，将[官方校验器](examples/authoring/check-authoring.cjs)保存到本机。可以直接处理一个或多个文件，无需安装 OpenClass 或 npm 依赖。JSON 输入是完整工程 JSON。HTML 组件助手简写请先通过助手生成组件包。

```sh
node check-authoring.cjs "课堂.ocproj" "规则收集.occomp" "完整课件.json"
```

每行输出一个文件的 JSON 结果。全部通过时退出码为 0，有文件失败时为 1，缺少参数时为 2。单个文件报告首先遇到的错误。层级示例的路径 `slides[1].elements[3].zIndex` 表示第 2 页第 4 个对象，按这个数组顺序应填 3。诊断保留可确定的 code、path、elementId 和 hint。包损坏等情况可能没有对象路径。校验通过只说明通过该格式的导入校验。

## 选择制作方式

| 教学动作 | 制作入口和边界 |
| --- | --- |
| 在教师投影页拖一个标签到分类区 | 用课件页面对象的放映拖放区域和 drop 绑定。可设置多个目标区。 |
| 在一个可复用原生组件内部自由拖放标签 | 当前组件内部事件未开放通用拖放。可用点选标签再点选分类区；必须保留拖动手势时采用本地 HTML 组件。 |
| 每组在自己的设备上拖动并提交，教师汇总 | 用自定义学生 HTML 处理手势，activity.submit 提交字段值，教师用 activity.read 或 activity.list 读结果。 |
| 制作静态、可解组的图形素材 | .ocshape 可包含文字、图片、矩形、椭圆、线、箭头；含运行时逻辑时使用组件。 |

网页作者优先使用组件助手简写，写 name、html 和需要的参数，联网权限放在顶层 networkCapabilities。完整包中，定义 requiredCapabilities 声明组件依赖，本地网页 widget.networkCapabilities 声明网页可请求的权限，包清单须与定义一致。播放器在其选中的配置对象上读取 requiredCapabilities，缺省才回退到 networkCapabilities；一个显式空数组也会生效。请勿把这个回退当作跨层授权。

schemaVersion 描述课件结构，componentSchemaVersion 描述组件结构，packageFormatVersion 描述封包格式，minAppVersion 是打包器算出的宿主版本下限。对旧机的承诺还需用目标宿主和课堂服务实测。

## 发布自定义学生页

先等待 activity.publish 成功，再等待 activity.setView 成功，分别处理异常。同一活动编号重复 publish 会沿用已有字段和记录。首次 setView 失败时，已建立的活动显示默认表单；更新失败时可能继续显示以前发布的自定义页。activity.read 的 studentView.version 是服务端保存的版本，学生设备实际打开的页面须在学生端验证。调用超时或断线时先回读状态，再决定是否重试。

setView.parameters 是学生可见的 JSON 对象。没有参数就传 {}。表单控件应取 input.value、checkbox.checked 等值，避免传入整个控件、函数或循环对象。例如 parameters.rows[0].title 应为标题字符串。收到 VIEW_PARAMETERS_INVALID 时按 error.path 修改生成参数的代码，教师提示同时显示失败原因与可查到的活动状态。缺少权限或查询失败时，当前视图可能无法确认。

## 制作 AI 的通用交付预演

制作 AI 在交付前自行运行校验和预演。教师只需用日常方式浏览课件。文件校验支持课件、完整工程 JSON、组件包、图形包 .ocshape 和动画包 .ocanimation。逐文件读取退出码和报告，修正后重跑。

在解压版的 AI使用文档/examples/authoring 下运行下列命令。便携包自带运行工具，使用本机 Chrome 或 Edge。独立复制资料包时，可使用 Node.js 22+，设置 OPENCLASS_APP_ROOT 指向解压版 resources/app，然后用 node rehearse.mjs 代替 rehearse-portable.cmd。

```bat
rehearse-portable.cmd "D:\课程\我的课件.ocproj" --out "D:\课程\预演记录"
rehearse-portable.cmd network-teacher.ocproj --scenario rehearse-groups.json
```

[通用预演工具](examples/authoring/rehearse.mjs)接受任意 OpenClass 工程、完整工程 JSON 或导出的放映 HTML。无步骤时检查放映首页能打开、有可见画布，并保存截图。有相邻 assets 的 HTML 请保留原目录。联网案例用真实本机课堂，结束后关闭；每个模拟学生拥有独立浏览器会话。无需真实班级或账号。

制作 AI 按教学要求编写少量 JSON 步骤，复用[三组学生提交、教师汇总样例](examples/authoring/rehearse-groups.json)。students 项填写唯一的 id、name，可设置 group 与 viewport（width、height）；多人填写同一 group 即模拟同组。teacherViewport 可调整教师屏幕尺寸。steps 按顺序执行，role 默认 teacher，可填学生 id。target 使用页面中唯一的 CSS 选择器。组件内控件可用 frame 指定 iframe 选择器，多层用由外到内的数组。支持以下操作。

| action | 参数及用途 |
| --- | --- |
| click、visible | 点击或等待目标可见 |
| fill、press | value 填文字或按键名，如 Enter |
| check、select | value 填复选框最终状态 true/false，或选项值；多选用数组 |
| drag | to 填同一 frame 内目标区的选择器 |
| text | 等待目标可见且包含 value 指定的文字，用于核对投票、汇总或提交结果 |

预演输出每次使用新目录。report.json 记录通过的步骤、师生角色、课堂请求名称和状态码、未捕获的浏览器异常，以及各端截图文件。失败返回非零，报告带阶段、步骤号和目标，导入错误保留宿主提供的字段路径。检查实际教学结果时应编写断言，例如确认学生看到自定义页，三个小组分别操作后，教师看到预期票数。只打开首页的报告只证明首页能打开。动画中间态和真机触摸需另外验证。教师只看教学结果，需要排错时 AI 再读取日志。

## 联网发布失败的专项回归

[师生预演脚本](examples/authoring/rehearse-network.mjs)和[小组规则收集课件](examples/authoring/network-teacher.ocproj)放在同一目录。脚本新建仅本机可访问的课堂和临时导出文件，使用两个独立浏览器会话。它直接使用现有课堂服务代码，结束后关闭临时课堂。

在 classroom-flow 源码根目录，安装项目已有依赖、准备 Chrome，执行以下命令。CHROME_PATH 可指定其他已安装 Chrome 的路径。

```sh
npm run build:io
node docs/ai/examples/authoring/rehearse-network.mjs
```

使用便携版中的样例时，OPENCLASS_APP_ROOT 指向解压目录下的 resources/app（需要本轮或更新的宿主）。另外提供 Playwright，环境变量 OPENCLASS_PLAYWRIGHT 可指向已安装的 playwright 包的绝对路径。校验器单独使用时没有这两项依赖。

脚本验证首次失败的默认表单、成功发布的自定义页、后续失败保留的旧页、学生实际提交及教师读回。输出记录已通过的环节，任一步失败返回非零退出码。制作其他活动时，替换样例中的目标课件、控件选择器、测试答案与预期结果。样例的一次成功只覆盖它实际跑过的操作。

