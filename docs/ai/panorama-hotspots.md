# 制作可编辑的全景热点

从[完整课件 JSON](examples/authoring/panorama-hotspots.json)开始，可以在「文件 → 导入完整课件 JSON」直接生成课件。也可以打开[示例工程](examples/authoring/panorama-hotspots.ocproj)，或双击[离线放映示例](examples/authoring/panorama-hotspots.html)。示例将同一张带圆点的箭头图放在四处，点击会显示对应的放置和适配方式。

## 怎么选放置方式

| 教学意图 | visual.placement | 试看片段 |
|---|---|---|
| 把标记贴在星空、墙面等全景背景中 | sphere | 转动视角，观察倾斜的箭头随球面转走。新建热点默认使用此方式。 |
| 在场景中标出位置，标记始终朝向观察者 | billboard | 改变观察角度，箭头仍朝向观众。 |
| 展示有固定朝向的牌子或素材 | plane | 从侧面看，素材会产生透视。 |
| 让说明入口始终留在画面一角 | screen | 转动视角，箭头仍留在原来的屏幕位置。用 screenX、screenY 设置百分比坐标。 |

新版本编辑器中，在「进入全景内部编辑」选中热点即可设置宽度、高度、放置、适配和旋转。选框有八个缩放方柄：左右调宽，上下调高，四角同时调宽高。拖动时保持热点中心位置，顶部圆柄用于旋转。编辑完成后在放映中点击热点检查动作，拖过热点检查环视。

## AI 写入与修改

1. 全景实例使用 `org.openclass.builtin.panorama@1.0.0`，场景和热点位于实例的 `props.component.overrides.tour.scenes`。含进阶外观的 tour 使用 `version: 4`。整份课件可保留示例中的定义和素材表，再替换自己的内容。
2. 场景背景引用 `scene.assetId`。热点图标使用 `appearance: "image"` 和 `iconAssetId`。点击后弹出的媒体才使用热点的 `action: "media"` 和 `assetId`。先从资源表或授权上下文确认实际 ID。示例附有独立的[背景网格](examples/authoring/panorama-grid.png)和[方向标](examples/authoring/panorama-arrow.png)。
3. 宽高分别写 `visual.width`、`visual.height`，范围为 0–2000，任一为 0 时隐藏。旋转写 `visual.rotation`，范围为 −180° 至 180°。旧热点的 `size` 为 0 时仍然隐藏；编辑历史热点时保留其既有放置方式。
4. 适配统一写在 `visual.crop.fit`。完整显示选 `contain`，铺满并裁掉溢出部分选 `cover`，拉伸至指定长宽选 `fill`。这三种模式都可以保留独立的裁剪缩放 `zoom` 和百分比偏移 `x`、`y`。
5. 修改已有热点时先读回完整 `visual`。宿主更新热点会整体替换传入的 `visual`，应保留原有的距离、遮罩、状态和媒体设置。下面的函数可用于已经有 `visual` 的热点。

```js
function resizeArrow(hotspot) {
  const visual = hotspot.visual;
  if (!visual) throw Error('请从完整示例复制基础 visual 后再编辑老格式热点');
  return { visual: {
    ...visual, width: 120, height: 60, rotation: 30,
    crop: { zoom: 1, x: 0, y: 0, ...visual.crop, fit: 'contain' }
  }};
}
```

连接宿主时，将返回值放在 `panorama.hotspot.update` 的 `patch` 中，并提供实际的 `slideId`、`elementId`、`sceneId`、`hotspotId`。写独立课件 JSON 时，可直接将完整外观写回对应热点。完整工程中的兼容字段 `size` 可保留正值。通过 `panorama.hotspot.add` 新建普通球面热点时省略旧 `size`；显式传旧 `size` 且未传 `visual` 会走旧方形热点路径。

热点基础设置和手柄由宿主提供，使用 2026-12-06 全景热点版或后续兼容版本制作。导出独立 VR 时可保留场景内部交互；涉及课件其他幻灯片或对象的动作应在整份课件中验证。另见[全景协议](references/panorama-protocol.txt)和[全景过渡动画示例](examples/authoring/animation-panorama.json)。
