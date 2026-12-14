# 图片标注与通用采集（0.8.0-dev.9）

运行 `npm start` 打开新版编辑器，`npm run classroom` 独立启动课堂服务器。旧版 0.8.0-dev.8 便携包不含本轮接口，本轮未重新打包 Electron。

手动导入 `outputs/image-labeler/图片标注与分类.occomp`。在“图片标注设置”中批量选择图片或文件夹，设置类别并保存工程。文件夹是一次性导入入口，不保存外部路径依赖；取消编辑不写入工程。组件不注册到内置库。

导出 HTML，连接课堂，点击发布给学生。学生只提交图片编号和文字标签，教师收集多数标签训练，平票跳过。教师可选择新图片或摄像头画面预测。分类器为 RGB 直方图与 4×4 空间颜色特征的最近质心算法，不能代替通用物体识别。每类至少3张标注图片时留出一张验证，最终预测模型用全部样本训练。

## 可复用宿主接口

- editor 的 list 字段支持 `bulkImport:{assetKey:"assetId",nameKey:"name",accept:"image"|"audio"|"video"|"media"}`。对应 fields 必须有 asset 和 text 控件；可增加 autoId。单次128MiB，数量受 maxItems 限制。图片支持PNG/JPEG/WEBP/GIF。明确声明的editor素材字段自动进入本组件本地HTML的context.assets。
- `activity.resourceSet {id,key,data}` 仅教师发布本活动的dataURL素材；`activity.resourceRead {id,key}`按需读取。每项1MiB、每活动200项/32MiB；仅图片及音视频，不允许HTML。学生沙箱只能访问本活动，任务restart清理资源。
- `activity.publish`字段新增`type:"json"`。提交例：`values:{labels:[{imageId:"image-1",label:"猫"}]}`。总提交64KiB、单字符串10000字符、深度10、每容器1000项。每人/组保留一份完整清单；再次提交替换，不是追加。组件验证图片编号、类别及数据集版本。
- `OpenClass.request('capture',payload)`用于教师本地HTML及学生组件界面。`open`指定audio/video，video可加audio:true；用户在宿主窗口点击开始后才请求设备。`status`读取状态，`sample`输出视频JPEG和/或2048点音频波形与采样率，建议2至5Hz，不是连续无丢帧音频流。`stop`停止，`result`在finished返回录制dataURL，`close`释放设备和结果。最多120秒/8MiB；离开页面/任务释放设备。

Android采集需要可信HTTPS，沿用原证书，不必因本轮升级重签。摄像头/麦克风仍需设备授权。录像录音与跨设备WebRTC直播是不同接口。本轮没有新增音频分类模型、语音识别或域名证书配置。

保存由各组件的“允许保存数据”控制，默认关闭。只读训练使用activity.list；下载使用activity.export核验权限。下载包括模型与标签JSON，不含原图；原图保存在工程。课堂结束清空提交，刷新会丢失未下载模型。

组件内部界面使用本地HTML，整体尺寸、标题、图片与类别可配置；内部按钮不是宿主可解组的原生部件。

学生组件可调用capture的upload命令，上传刚完成的录音录像，返回文件元数据；重复上传同一录制幂等。文件channel固定本活动ID，仅学生本人和教师可访问。教师用file.list/read取得文件；标签提交可关联fileId。该接口不允许上传任意路径，保存下载仍由组件配置控制。
