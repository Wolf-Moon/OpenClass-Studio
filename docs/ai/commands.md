# 完整命令与参数

由 src/ai/contract.ts 自动生成，API 1.15.0。每个命令的嵌套限制与描述请查看 [JSON 合同](references/tool-contract.json)。这些是操作 ID，不是单独的 MCP 工具；均放在 openclass_preview 的 plan.operations 中。

## host.sequences

替换当前页序列编排，需要页面或工程授权，保存为工程格式14。

必填：id、slideId、sequences

字段：id、slideId、sequences

## host.variables

定义变量；global需要工程授权，page需要页面授权。读取表达式{variable:"page.名称"}，常量{literal:值}，操作{op:add/sub/mul/div/eq/gte/and/get/length等,args:[表达式]}。

必填：id、slideId、scope、variables

字段：id、slideId、scope、variables

## project.theme

批量更换工程背景/文字/强调色，六位十六进制颜色；与界面主题替换一致，需工程授权。

必填：id、background、text、accent

字段：id、background、text、accent

## project.font

批量替换工程字体，from可为*，to为本机/工程字体名称；需工程授权。

必填：id、from、to

字段：id、from、to

## element.clear

移除指定可选设置，恢复缺省效果；不删除对象和动画。

必填：id、slideId、elementId、fields

字段：id、slideId、elementId、fields

## element.manage

管理对象显示隐藏、名称和锁定；locked:false显式解锁。

必填：id、slideId、elementId

字段：id、slideId、elementId、name、visible、locked

## project.canvas

设置全局画布尺寸，需要整份工程授权。

必填：id、width、height

字段：id、width、height

## elements.arrange

排列多对象。align value:left/center/right/top/middle/bottom；distribute:x/y；layer:top/up/down/bottom；group/ungroup/connector无需value。

必填：id、slideId、elementIds、operation

字段：id、slideId、elementIds、operation、value

## element.copyToSlide

跨页复制对象及其资源，需源和目标页授权。

必填：id、slideId、elementId、targetSlideId

字段：id、slideId、elementId、targetSlideId

## element.copyFormat

应用同页授权对象的格式，兼容性与GUI格式刷一致。

必填：id、slideId、elementId、sourceId

字段：id、slideId、elementId、sourceId

## slide.add

新增页面（仅整份工程授权）

必填：id

字段：id、name

## slide.update

修改页面名称、背景色或隐藏状态

必填：id、slideId

字段：id、slideId、name、background、hidden、backgroundImage、transition、guides、rulers

## slide.delete

删除页面，需要额外删除确认

必填：id、slideId

字段：id、slideId

## slide.duplicate

复制页面（仅整份工程授权）

必填：id、slideId

字段：id、slideId

## slide.move

重排页面（仅整份工程授权）

必填：id、slideId、index

字段：id、slideId、index

## element.add

创建文字或基础形状；可设 ref（例如 ellipse），后续操作用 $ellipse 引用新对象

必填：id、slideId、kind

字段：id、ref、slideId、kind、patch

## element.update

修改对象文字、整框默认样式与几何属性；局部字词样式必须使用 text.style

必填：id、slideId、elementId、patch

字段：id、slideId、elementId、patch

## text.style

只修改普通文本框内精确匹配的局部文字：字体、字号、颜色、加粗、斜体和下划线。保留其他字词及未指定样式。重复词需 occurrence 或 all:true；找不到即拒绝。不能用 element.update 的整框样式替代此命令。可引用同批 element.add ref 创建的文本框。

必填：id、slideId、elementId、text

字段：id、slideId、elementId、text、occurrence、all、mode、style

## element.delete

删除对象，需要额外删除确认

必填：id、slideId、elementId

字段：id、slideId、elementId

## element.duplicate

复制对象（需要页面或工程授权）

必填：id、slideId、elementId

字段：id、slideId、elementId

## component.add

从现有组件目录实例化；只允许已暴露参数。若目录含已导入的联网活动组件，优先使用其ai说明和参数，不要因学生提交/跨设备同步而改用HTML。活动编号不同代表不同任务，相同编号复用课堂状态；按组活动由教师在放映的联网课堂面板分组。组件制作助手已开放network.activities.v1通用活动接口，但不要在本工具中编造不存在的组件定义。

必填：id、slideId、definitionId

字段：id、slideId、definitionId、overrides、ref

## component.update

修改指定组件实例参数

必填：id、slideId、elementId、overrides

字段：id、slideId、elementId、overrides

## component.bindActivity

显式绑定同定义同版本的已有联网活动。sourceInstanceId为来源组件对象ID（可跨页），不填则新建独立活动且不复制提交。名称相同不自动共享。绑定后活动参数联动，外观和allowSaveData独立；需要所有受影响对象的编辑授权。

必填：id、slideId、elementId

字段：id、slideId、elementId、sourceInstanceId

## animation.set

设置普通动画，elementId/elementIds二选一，可一次对最多100个对象添加相同动画；每个对象独立ID，按elementIds顺序追加。preset或custom二选一。custom开放自定义轨道/关键帧/缓动，默认保持结果；trigger控制click/with/after。默认只替换普通动画，保留已绑定的触发器动画及序列；append按全页顺序追加。背景放大150%可用custom的scaleX/scaleY从1到1.5，end:hold；文字出现动画用with与其同时。

必填：id、slideId

字段：id、ref、slideId、elementId、elementIds、preset、custom、duration、direction、mode、trigger

## animation.update

修改现有动画且保留ID、轨道与绑定。elementId/elementIds二选一；animationId/filter二选一。单段用inspect返回的animationId；多对象批量用elementIds和filter:ordinary/trigger/all。仅修改patch明确字段。普通触发方式仅适用于ordinary；不能直接停用被绑定动画。整批原子提交。

必填：id、slideId、patch

字段：id、slideId、elementId、elementIds、animationId、filter、patch

## animation.delete

删除单个动画或多对象动画，不删除对象。elementId/elementIds二选一；animationId/filter二选一。单个动画使用实际animationId，批量明确选择ordinary/trigger/all。删除时同步移除序列对应步骤，空绑定删除，其余步骤及动画保留；所有受影响的源对象也须获授权且未锁定，需要edit和delete权限。

必填：id、slideId

字段：id、slideId、elementId、elementIds、animationId、filter

## interaction.set

统一使用 mode:animation。多次点击序列使用 sequence 数组，每步指定 animationId、preset 或 custom（三选一），可附 duration/direction/amplitude；completion 为 stop（默认无动作）或 restart（再次点击从头开始）。sequence 不与顶层 preset/custom/animationId/exitPreset 混用。图片/形状可作为整个对象热点；组件热点用 hotspotId，不填 word。指定已有 animationId、preset 或 custom（三选一）；custom 支持自定义轨道/关键帧/缓动，精确缩放用 scaleX/scaleY 的 1、1.5、2 表示100%、150%、200%，end:hold保持结果；需要再次点击退出时可加 exitPreset 或已有 alternateAnimationId。多个词语分别绑定时后续用 append:true。显示使用 appear/fade-in，隐藏使用 disappear/fade-out，移动使用 line 加 direction/amplitude。历史 show/toggle/move 输入仅作兼容，执行时自动转换为动画触发器并迁移同目标旧绑定，相关源和目标必须获授权。只有绑定的动画不随背景点击播放，同一目标未绑定动画仍属于普通时间线。

必填：id、slideId、elementId、targetId、mode

字段：id、slideId、elementId、targetId、word、occurrence、mode、animationId、alternateAnimationId、hotspotId、completion、sequence、exitPreset、preset、custom、direction、amplitude、append、dx、dy、duration

## asset.assign

将本地资源插入页面，替换媒体对象，或绑定组件参数；不上传媒体。插入时省略 elementId，可用 ref 声明新音视频/图片对象的别名。

必填：id、slideId、assetId

字段：id、slideId、elementId、assetId、parameterKey、ref

## panorama.scene.add

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.scene.update

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.scene.delete

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.scene.copy

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.scene.move

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.hotspot.add

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId、hotspotId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.hotspot.update

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId、hotspotId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.hotspot.delete

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId、sceneId、hotspotId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition

## panorama.settings

新增转场机制使用effect字段，结构{"version":1,"kind":"curl","x":50,"y":50,"intensity":50,"count":12,"softness":10,"angle":35,"stagger":35,"seed":1,"color":"#f5efd9","quality":"auto"}。kind可选dissolve/burn/ink/brush/shape/strips/tiles/scan/shutters/diaphragm/vortex/ripple/liquid/cloth/lens/fold/curl/fisheye/shatter/puzzle/tileFlip/cards/curtain/depth/pixel/mosaic/glitch/contour/luminance/defocus/particles/sand/warp/echoes/ribbons；version必须1。x/y中心0..100，intensity强度0..100，count细节数2..64，softness羽化0..100，angle方向-180..180，stagger错开0..95，seed固定随机种子0..65535，color六位十六进制，reverse布尔，quality:auto/low/high，easing:linear/ease-in/ease-out/ease-in-out。shape机制可附shape:circle/diamond/star/text/image，text最多80字，mask仅内嵌PNG/JPEG/WebP data URL不超过3000000字符；brush可附path:[[x,y],...]，2..64点，坐标0..100。普通翻页type=effect；全景style=effect，均附effect对象并保留各自其他必填字段。这是二维画面转场，不承诺真实场景深度。进阶VR：tour版本4，沿用原有scene/hotspot字段；声明panorama.v1、panorama.advanced.v1。guide.autoRotate为带方向速度(-20..20度/秒)，autoStart布尔值单独控制进入是否开始。settings.patch.advanced可含effect={style:fade/portal/tunnel/iris/effect,duration:100..10000,color:#RRGGBB,radius:1..100,rings:1..12,center:screen/hotspot,x:0..100,y:0..100,zoom:0..50,handoff?:0.1..0.9,layers?:[{id,name,shape:circle/rectangle,color,phase:exit/enter,from:{x,y,scale,opacity,rotation},to:{x,y,scale,opacity,rotation}}]}；hotspot.effect可覆盖默认切换。effect还支持contour:circle/ellipse/diamond（星门/穿越光环），waveCount:0..24,waveAmplitude:0..10（画面高度百分比）,waveSpeed:0..20,glowWidth:0..10（画面高度百分比）,glowStrength:0..3；省略沿用旧效果。advanced.particles={kind:stars/snow/fireflies,count:1..150,size:1..30,speed:0..5,color:#RRGGBB}。advanced.devices={stereo,orientation,gaze,gazeDelay:500..10000}；设备需用户主动开启，单幅全景分屏没有真实立体深度。advanced.occlusions=[{sceneId,name,enabled,points:[[yaw,pitch],...]}]为用户标记的遮挡轮廓，不能编造识别未见图片的轮廓。hotspot.visual可用完整默认结构{"placement":"billboard","width":140,"height":100,"distance":10,"rotation":0,"tiltX":0,"tiltY":0,"screenX":50,"screenY":50,"mask":"none","points":[[0,0],[100,0],[100,100],[0,100]],"feather":0,"animation":"none","duration":2000,"videoLoop":true,"videoMuted":true,"videoAutoplay":true}，decorative:true表示非交互内容，appearance:text用label，appearance:image的iconAssetId可引用GIF或视频；保留原始媒体，不转换GIF首帧。placement=screen/billboard/plane/sphere；states可定义hover/pressed/selected/visited/disabled，每项支持color/opacity/scale/radius/assetId；toggle开启选中切换，disabled禁用交互。visual.enabledWhen/selectedWhen可使用宿主DataExpression引用global.或page.变量，不编写JS；visual.crop={zoom:0.01..10,x:-100..100,y:-100..100,fit:contain/cover/fill}。仅切换外观而不执行其他动作时action:none。未知素材必须请求绑定，不能生成内部assetID冒充资源。全景内部编辑，共用GUI命令。settings.patch可含guide:{navigation:boolean,progress:boolean,autoRotate:-20到20,tasks:每行一项文字,panelWidth:160到600,fontSize:12到48,position:bottom-left/bottom-right/top-left/top-right,background:六位十六进制颜色,color:六位十六进制颜色}，更新为全景版本3。sceneId/hotspotId为稳定ID；add可指定新ID。patch仅含对应场景或热点字段；view={yaw,pitch,hfov}，均为度。新热点默认贴合球面。宽度和高度分别用visual.width和visual.height（0..2000），任一为0即隐藏；visual.rotation为-180..180度。旧热点size范围0..1000，0仍为隐藏。scaleWithZoom可选布尔值，true随视野Zoom缩放，false保持固定大小。热点坐标yaw(-180..180)、pitch(-90..90)，可useMarkedPosition:true使用用户标记。用户明确授权自行选择位置、无需标记或在初始视角附近布局时，允许直接设置yaw/pitch，不要求panoramaMark，也不要设置useMarkedPosition:true；可按场景初始view在可见范围内错开布局，例如默认视角附近(-15,-5)与(20,5)，避免重叠。只有要求定位图片中具体物体而缺少坐标/标记时才请求标记；不得声称识别了未看到的图片内容。scene.update支持name/description/assetId/view；hotspot支持name/text/yaw/pitch/icon/color/size/action/assetId/targetId/view。media/pagePopup可用popup={version:1,x:10,y:10,width:80,height:80,enter:fade,exit:fade,resize:zoom,duration:250}配置百分比位置尺寸；效果为none/fade/zoom/slide，duration为0..5000毫秒，窗口不得超出0..100范围。action为info/scene/media/slide/url/animation/pagePopup/hotspots。url使用url字段（完整http/https）；animation使用当前页targetId对象和animationId；pagePopup使用targetId页面；hotspots使用当前场景hotspotIds数组及visibility=show/hide/toggle；hidden表示初始隐藏。appearance=icon/text/image设置热点外观，label为直接显示的文字，iconAssetId为授权图片资源；与动作assetId分开。文字热点可选textStyle={shape:rectangle/rounded/pill/ellipse,opacity:0..1,color:六位十六进制颜色,fontSize:8..96,bold:布尔,borderWidth:0..10,borderColor:六位十六进制颜色}，底色使用color字段。info可用typewriter:true和characterDelay:10..1000毫秒设置逐字显示，narrationAssetId引用授权音频作为配音。info的text显示在全景底部对话框，media在课件内弹窗展示媒体，autoplay:true在点击热点后尝试自动播放音频/视频（受浏览器策略限制，保留播放控件）。不支持独立操作系统/浏览器窗口；用户允许近似替代时用media弹窗并继续生成操作，不要因此仅返回notice。settings允许初始场景、视角范围、drag/zoom/transition/guide/advanced。

必填：id、slideId、elementId

字段：id、slideId、elementId、sceneId、hotspotId、patch、index、useMarkedPosition
