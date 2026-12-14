import { chatDefinition } from './chatDefinition.js';
import { createElement } from '../model.js';
import type { ComponentDefinition } from '../components/model.js';

export function photoWallDefinition(): ComponentDefinition {
  const d = chatDefinition();
  d.componentId = 'org.openclass.network.photo-wall';
  d.name = '小组照片墙';
  d.description =
    '教师选择照片、视频或混合模式，学生按小组上传；同组新作品替换旧作品，按实际提交数量自动排版，不保留空格。';
  d.tags = ['联网', '照片墙', '小组作品'];
  d.requiredCapabilities = ['network.photoWall.v1', 'network.files.v1'];
  d.elements = d.elements.filter((e) => ['title', 'connection', 'connect'].includes(e.id));
  d.elements[0].props.text = '小组作品照片墙';
  const part = (
    id: string,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
    text: string,
  ) => {
    const e = createElement('text', 0);
    Object.assign(e, { id, name, x, y, width, height });
    Object.assign(e.props, {
      text,
      fontSize: 20,
      color: '#24364b',
      fill: '#edf3ff',
      strokeWidth: 0,
      align: 'center',
    });
    return e;
  };
  d.elements.push(
    part('gallery', '照片墙排版区域', 20, 115, 680, 345, ''),
    part('photo', '重复照片样式模板', 40, 135, 200, 200, '学生照片'),
    part('caption', '重复组名样式模板', 40, 340, 200, 40, '第 1 组'),
  );
  d.defaultAppearance!.parts = { connect: d.defaultAppearance!.parts.connect };
  d.parameters = [
    {
      key: 'submissionMode',
      label: '提交身份',
      type: 'enum',
      default: 'group',
      options: ['person', 'group'],
    },
    {
      key: 'mediaMode',
      label: '作品类型',
      type: 'enum',
      default: 'photo',
      options: ['photo', 'video', 'mixed'],
    },
    { key: 'autoOrient', label: '按横竖比例自动排版', type: 'boolean', default: true },
    {
      key: 'title',
      label: '照片墙标题',
      type: 'shortText',
      default: '小组作品照片墙',
      maxLength: 120,
    },
    {
      key: 'wallId',
      label: '收集编号（同编号共享作品）',
      type: 'shortText',
      default: 'class-photos',
      maxLength: 80,
    },
    {
      key: 'groups',
      label: '旧版小组数量（兼容）',
      type: 'number',
      default: 8,
      min: 1,
      max: 200,
      step: 1,
    },
    {
      key: 'columns',
      label: '每行照片数（0为自动排版）',
      type: 'number',
      default: 0,
      min: 0,
      max: 20,
      step: 1,
    },
    { key: 'multiple', label: '允许每组上传多个作品', type: 'boolean', default: false },
    {
      key: 'minPhotos',
      label: '每组最少数量（多作品）',
      type: 'number',
      default: 1,
      min: 1,
      max: 50,
      step: 1,
    },
    {
      key: 'maxPhotos',
      label: '每组最多数量（多作品）',
      type: 'number',
      default: 10,
      min: 1,
      max: 50,
      step: 1,
    },
    { key: 'gap', label: '照片间距', type: 'number', default: 12, min: 0, max: 80, step: 1 },
    {
      key: 'fit',
      label: '照片显示方式',
      type: 'enum',
      default: 'contain',
      options: ['contain', 'cover'],
    },
    { key: 'showNames', label: '显示小组编号', type: 'boolean', default: true },
    { key: 'showTitle', label: '显示标题', type: 'boolean', default: true },
  ];
  d.bindings = [
    { parameter: 'title', target: { elementId: 'title', path: 'props.text' } },
    { parameter: 'showTitle', target: { elementId: 'title', path: 'visible' } },
  ];
  d.editor = {
    version: 1,
    title: '作品墙设置',
    tabs: [
      {
        id: 'collection',
        label: '收集与排版',
        groups: [
          {
            label: '内容类型',
            fields: [
              {
                key: 'submissionMode',
                kind: 'select',
                label: '提交身份',
                options: [
                  { value: 'person', label: '每位学生' },
                  { value: 'group', label: '教师分配的小组' },
                ],
              },
              {
                key: 'mediaMode',
                label: '作品类型',
                kind: 'select',
                options: [
                  { value: 'photo', label: '照片' },
                  { value: 'video', label: '视频' },
                  { value: 'mixed', label: '混合' },
                ],
              },
              { key: 'multiple', label: '允许每组上传多个作品', kind: 'boolean' },
              {
                key: 'minPhotos',
                label: '每组最少数量',
                kind: 'number',
                min: 1,
                max: 50,
                when: { key: 'multiple', equals: true },
              },
              {
                key: 'maxPhotos',
                label: '每组最多数量',
                kind: 'number',
                min: 1,
                max: 50,
                when: { key: 'multiple', equals: true },
              },
              { key: 'autoOrient', label: '按横竖比例自动排版', kind: 'boolean' },
            ],
          },
        ],
      },
    ],
  };
  d.ai = {
    version: 1,
    summary: '可自由编辑外观、自动排版的原生联网小组照片墙',
    usage:
      '使用component.add插入org.openclass.network.photo-wall@1.0.0。参数wallId为1至80位英文字母数字下划线短横线或点；不同收集任务用不同wallId，同编号的多个组件共享作品且配置应一致。submissionMode=person按个人提交，group按教师分组提交；groups仅作旧版兼容，columns=0自动排版，gap设置间距，fit=contain完整显示或cover铺满。mediaMode=photo/video/mixed对应照片/视频/混合；autoOrient=true按实际横竖比例自动排版。视频只展示封面，点击放大后加载播放。默认同组最新提交替换旧图；multiple=true允许一批多图，minPhotos/maxPhotos限制每组本次提交1至50张且最少不得超过最多，整批验证成功后替换旧组。点击照片打开悬浮窗口，双箭头切组、单箭头切本组图片。外观编辑器中title/connection/connect/gallery为固定部件，photo/caption为每个动态卡片的重复模板，可自由调整字体、位置、大小、颜色、形状及图片GIF视频装饰。照片保留比例，按实际提交数量排列，无空槽。放映连接课堂服务后学生扫码，使用服务端分配的身份上传；默认每位学生以姓名独立成组，教师可合组，学生不能自行选组，组件显示教师设置的组名。无需HTML；不在工程中保存连接码；课堂结束清空临时作品。',
    examples: [
      '插入12组照片墙，自动排版，照片完整显示。',
      '把照片模板改成圆形，组名字体改成24号。',
    ],
  };
  return d;
}
