import type { ComponentDefinition } from '../components/model.js';
export function screenViewDefinition(): ComponentDefinition {
  return {
    componentSchemaVersion: '1.0.0',
    componentId: 'org.openclass.network.screen-view',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    name: '学生屏幕展示',
    description:
      '教师可勾选小组并直接展示当前 OpenClass 活动，也可邀请学生共享系统屏幕。教师只观看；小窗可展开，隐藏不停止学生活动。',
    tags: ['联网', '投屏', '展示'],
    requiredCapabilities: ['network.screenView.v1', 'network.rtc.v1'],
    size: { width: 480, height: 320 },
    elements: [
      {
        id: 'viewer',
        type: 'rectangle',
        x: 0,
        y: 0,
        width: 480,
        height: 320,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        zIndex: 0,
        props: {
          text: '学生屏幕展示 · 点击展开',
          fill: '#eef3fa',
          stroke: '#315fcb',
          strokeWidth: 2,
          color: '#203555',
          fontFamily: 'Arial',
          fontSize: 22,
          bold: false,
          italic: false,
          underline: false,
          align: 'center',
        },
      },
    ],
    parameters: [
      { key: 'viewId', label: '展示编号', type: 'shortText', default: 'student-screen' },
      { key: 'title', label: '标题', type: 'shortText', default: '学生屏幕展示' },
      {
        key: 'mode',
        label: '展示内容',
        type: 'enum',
        options: ['activity', 'screen'],
        default: 'activity',
      },
      { key: 'lockStudentStop', label: '禁止学生自主停止展示', type: 'boolean', default: true },
      { key: 'activityFrameRate', label: '活动投屏目标帧率（帧/秒）', type: 'number', default: 1, min: 1, max: 30 },
      { key: 'screenFrameRate', label: '系统投屏目标帧率（帧/秒）', type: 'number', default: 15, min: 1, max: 30 },
      { key: 'collapsedView', label: '缩小显示方式', type: 'enum', options: ['icon', 'preview'], default: 'icon' },
      { key: 'collapsedIcon', label: '自定义投屏图标', type: 'image', default: '', required: false },
      { key: 'initialExpanded', label: '初始放大展开', type: 'boolean', default: false },
      { key: 'borderless', label: '展开时无边框（点击外部收起）', type: 'boolean', default: false },
      {
        key: 'expandedWidth',
        label: '展开宽度（屏幕百分比）',
        type: 'number',
        default: 92,
        min: 30,
        max: 98,
      },
      {
        key: 'expandedHeight',
        label: '展开高度（屏幕百分比）',
        type: 'number',
        default: 90,
        min: 30,
        max: 98,
      },
    ],
    bindings: [],
    states: [],
    interactions: [],
    editor: {
      version: 1,
      title: '学生屏幕展示设置',
      tabs: [
        {
          id: 'screen',
          label: '投屏设置',
          groups: [
            {
              label: '展示',
              fields: [
                { key: 'title', label: '标题', kind: 'text' },
                {
                  key: 'mode',
                  label: '展示内容',
                  kind: 'select',
                  options: [
                    { value: 'activity', label: '仅当前OpenClass活动（默认）' },
                    { value: 'screen', label: '系统投屏（需浏览器支持及学生授权）' },
                  ],
                  help: '教师勾选小组并点击“更新展示”即可应用选择，学生端会显示提示。活动画面不传声音；系统投屏由浏览器选择共享范围。',
                },
                { key: 'lockStudentStop', label: '禁止学生自主停止展示', kind: 'boolean', help: '开启后由教师结束展示。系统屏幕共享仍可通过浏览器停止。' },
                { key: 'activityFrameRate', label: '活动投屏目标帧率（帧/秒）', kind: 'number', min: 1, max: 30, help: '默认1，可设1～30。实际速度取决于活动复杂度、设备及网络；忙时跳过，不积压采集任务。' },
                { key: 'screenFrameRate', label: '系统投屏目标帧率（帧/秒）', kind: 'number', min: 1, max: 30, help: '默认15，仅支持系统屏幕采集的浏览器生效。' },
                { key: 'collapsedView', label: '缩小显示方式', kind: 'select', options: [{ value: 'icon', label: '图标（默认）' }, { value: 'preview', label: '实时缩略图' }] },
                { key: 'collapsedIcon', label: '自定义投屏图标', kind: 'asset', help: '可上传图片；不选择时使用默认屏幕图标。点击图标展开后选择展示对象。' },
                { key: 'initialExpanded', label: '初始放大展开', kind: 'boolean' },
                { key: 'borderless', label: '展开时无边框', kind: 'boolean' },
                { key: 'expandedWidth', label: '展开宽度（%）', kind: 'number', min: 30, max: 98 },
                { key: 'expandedHeight', label: '展开高度（%）', kind: 'number', min: 30, max: 98 },
                {
                  key: 'viewId',
                  label: '展示编号',
                  kind: 'text',
                  help: '同页多个展示组件需使用不同编号。小窗的位置和大小直接在画布调整。',
                },
              ],
            },
          ],
        },
      ],
    },
    ai: {
      version: 1,
      summary: '教师可直接展示小组的 OpenClass 页面，系统投屏需学生确认。',
      usage:
        'mode=activity默认只同步当前OpenClass活动；screen需系统授权。activityFrameRate为活动目标帧率1..30默认1；screenFrameRate为系统目标帧率1..30默认15，实际帧率取决于设备。collapsedView=icon默认缩小为图标，preview为实时缩略图；collapsedIcon是可选图片素材ID。initialExpanded决定初始展开。lockStudentStop 默认 true。可用进入/退出动画改变教师端显示，不终止学生任务。',
      examples: ['插入学生屏幕展示，初始小窗，教师点击后放大。'],
    },
  };
}

/** Add optional settings to saved built-in definitions without replacing user appearance. */
export function withScreenViewSettings(d: ComponentDefinition): ComponentDefinition {
  if (d.componentId !== 'org.openclass.network.screen-view') return d;
  const latest = screenViewDefinition();
  const missing = latest.parameters.filter(p => !d.parameters.some(old => old.key === p.key));
  if (!missing.length) return d;
  const copy = structuredClone(d);
  copy.parameters.push(...missing);
  if (!copy.editor) copy.editor = latest.editor;
  else {
    const fields = latest.editor!.tabs[0].groups[0].fields.filter(f => missing.some(p => p.key === f.key));
    copy.editor.tabs[0].groups.push({ label: '投屏显示与帧率', fields });
  }
  copy.ai = latest.ai;
  return copy;
}
