# OpenClass Studio

在 Windows 上制作可互动、可离线放映的课件。用文字、图形、音视频、全景和 3D 模型组织页面，配合动画、触发和网页组件设计课堂活动。

**只带 HTML 课件去教室，想让学生扫码参与？** 在教师电脑上运行 OpenClass Server 单文件版（Windows 64 位，约 37 MiB），无需安装 Studio。

[国内下载 EXE（CNB）](https://cnb.cool/Haigetsuwang/OpenClass-Studio/-/releases/download/v0.9.0-dev.3/OpenClass-Server-0.9.0-dev.3-win-x64.exe) · [GitHub 下载 EXE](https://github.com/Wolf-Moon/OpenClass-Server/releases/download/v0.9.0-dev.3/OpenClass-Server-0.9.0-dev.3-win-x64.exe) · [第一次开课](https://github.com/Wolf-Moon/OpenClass-Server#第一次开课)

复制管理页的教师连接码，在同一台电脑打开课件，进入 **联网课堂**，粘贴连接码，点 **连接本机课堂服务** → **开启课堂**。

## 教师第一次使用

1. 在项目的 **Releases（发行版）** 页选择 Windows x64 便携包（文件名以 `-portable.zip` 结尾），完整解压到可写目录。请保留目录结构。
2. 双击 `OpenClass Studio.exe`。可以从 `examples/示例工程.ocproj` 开始，先另存一份再修改。编辑器的 **帮助** 菜单包含教师操作手册。
3. 保留 `.ocproj` 工程用于再次编辑。导出 HTML 后，先在授课电脑的 Chrome 或 Edge 上检查放映、字体和媒体。纯离线放映无需启动课堂服务器。
4. 携带完整便携包时，双击包内的 `启动课堂服务器.cmd` 即可启动课堂服务，和上面的独立 EXE 二选一。确保师生设备能互相访问，按服务器页面指引配对。需要 HTTPS 的功能请使用学校自行管理的证书和私钥。

## 公开预览版 0.9.0-dev.3

包含跨页平滑切换、可视化网页编辑、独立图片替换与全景热点同步缩放。内置的 HTML 编辑器和独立版可分别使用。教师手册在 [此处](public/teacher-help/index.html)，AI 制作资料见 [创作指南](docs/ai/index.md)。组件包和示例在 [distribution](distribution)。

本版未附带个人课堂证书、独立 FFmpeg 可执行文件以及 Scratch、TurboWarp 离线编辑器。依赖这些外部文件的转码、视频导出和积木工作台功能受限。普通图片、音视频插入与播放无须单独安装 FFmpeg。需要本地转码时，可自行从 [FFmpeg 下载页](https://ffmpeg.org/download.html) 获取可信的 Windows 构建，将 ffmpeg.exe、ffprobe.exe 放在解压目录的 `resources/app/vendor/ffmpeg/bin/` 下，再重启编辑器。请勿把自行添加的程序、证书、密钥提交到仓库。

## 从源码运行

使用 Windows x64、Node.js 22.16.0 和 npm，首次安装需要网络下载依赖和 Electron。打开项目根目录执行以下命令。

```sh
npm ci
npm run setup:fonts
npm run build
npm start
```

使用 `npm run package:win` 在 `outputs` 生成并校验便携包。运行 `npm run test:network` 检查课堂通信，浏览器测试需要另外安装 Playwright Chromium 或设置 M0_BROWSER 指向本机 Chrome。第三方说明见 [licenses](licenses/README.md)。

## 反馈与授权

通过 Issues 报告可复现的问题，请写明系统、软件版本、操作步骤、预期与实际结果。使用讨论区分享教学经验和功能建议。请勿公开学生信息、含个人资料的课件、课堂凭据、API 密钥或证书私钥。维护时间有限，暂不接收代码合并请求，不承诺答复期限或更新周期。

© 2026 Tuckson_Moon。源码公开，非商业教学与个人非商业使用免费。允许保留署名、许可和修改说明后进行非商业修改、分享。暂不开放商业授权。第三方依赖适用各自许可。详见 [非商业使用许可](LICENSE.md)。

