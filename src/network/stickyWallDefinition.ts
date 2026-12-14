import { photoWallDefinition } from './photoWallDefinition.js';
export function stickyWallDefinition() {
  const d = photoWallDefinition();
  d.componentId = 'org.openclass.network.sticky-wall';
  d.name = '绘画便签墙';
  d.description = '学生平板绘画、文字便签，自由部署或教师统一部署。';
  d.tags = ['联网', '绘画', '便签墙'];
  d.requiredCapabilities = ['network.stickyWall.v1'];
  d.size = { width: 1000, height: 650 };
  d.defaultAppearance!.parts = {};
  d.elements = d.elements.filter((e) => !['photo', 'caption'].includes(e.id));
  const gallery = d.elements.find((e) => e.id === 'gallery')!;
  Object.assign(gallery, { x: 10, y: 110, width: 980, height: 530 });
  Object.assign(
    d.elements.find((e) => e.id === 'connect')!,
    { x: 800, y: 65, width: 180 },
  );
  gallery.props.text = '学生绘画便签将在放映连接后显示';
  d.elements.find((e) => e.id === 'title')!.props.text = d.name;
  d.parameters = [
    {
      key: 'maxNotes',
      label: '每位学生最多新增张数（含待部署）',
      type: 'number',
      default: 10,
      min: 1,
      max: 50,
      step: 1,
    },
    { key: 'title', label: '标题', type: 'shortText', default: '绘画便签墙', maxLength: 120 },
    { key: 'showTitle', label: '显示标题', type: 'boolean', default: true },
    {
      key: 'wallId',
      label: '便签墙编号',
      type: 'shortText',
      default: 'class-notes',
      maxLength: 80,
    },
    { key: 'mode', label: '部署模式', type: 'enum', default: 'free', options: ['free', 'teacher'] },
    {
      key: 'shape',
      label: '新便签默认形状',
      type: 'enum',
      default: 'rounded',
      options: ['rectangle', 'rounded', 'circle', 'heart'],
    },
    {
      key: 'width',
      label: '便签宽度（墙宽1000单位）',
      type: 'number',
      default: 180,
      min: 60,
      max: 500,
    },
    { key: 'height', label: '便签高度', type: 'number', default: 160, min: 60, max: 500 },
    { key: 'background', label: '便签底色', type: 'color', default: '#fff4ad' },
    {
      key: 'pattern',
      label: '背景图案',
      type: 'enum',
      default: 'plain',
      options: ['plain', 'lines', 'grid', 'dots'],
    },
    {
      key: 'backgroundImage',
      label: '自定义背景图片',
      type: 'image',
      default: '',
      required: false,
    },
    {
      key: 'rotation',
      label: '旋转规则',
      type: 'enum',
      default: 'free',
      options: ['free', 'none', 'random'],
    },
    { key: 'angleMin', label: '随机最小角度', type: 'number', default: -15, min: -180, max: 180 },
    { key: 'angleMax', label: '随机最大角度', type: 'number', default: 15, min: -180, max: 180 },
  ];
  d.editor = {
    version: 1,
    title: '便签墙设置',
    tabs: [
      {
        id: 'wall',
        label: '便签与部署',
        groups: [
          {
            label: '课堂设置',
            fields: [
              {
                key: 'maxNotes',
                label: '每位学生最多新增张数（含待部署）',
                kind: 'number',
                min: 1,
                max: 50,
              },
              { key: 'title', label: '标题', kind: 'text' },
              { key: 'wallId', label: '编号（不同墙使用不同编号）', kind: 'text' },
              {
                key: 'mode',
                label: '部署模式',
                kind: 'select',
                options: [
                  { value: 'free', label: '学生自由拖动自己的便签' },
                  { value: 'teacher', label: '教师从待部署区拖上墙' },
                ],
              },
            ],
          },
          {
            label: '外观',
            fields: [
              {
                key: 'shape',
                label: '新便签默认形状',
                kind: 'select',
                options: [
                  { value: 'rectangle', label: '矩形' },
                  { value: 'rounded', label: '圆角矩形' },
                  { value: 'circle', label: '圆形 / 椭圆' },
                  { value: 'heart', label: '爱心' },
                ],
              },
              { key: 'width', label: '宽度', kind: 'number', min: 60, max: 500 },
              { key: 'height', label: '高度', kind: 'number', min: 60, max: 500 },
              { key: 'background', label: '底色', kind: 'color' },
              {
                key: 'pattern',
                label: '图案',
                kind: 'select',
                options: [
                  { value: 'plain', label: '纯色' },
                  { value: 'lines', label: '横线' },
                  { value: 'grid', label: '方格' },
                  { value: 'dots', label: '点阵' },
                ],
              },
              { key: 'backgroundImage', label: '背景图片（建议小于500KB）', kind: 'asset' },
            ],
          },
          {
            label: '旋转',
            fields: [
              {
                key: 'rotation',
                label: '规则',
                kind: 'select',
                options: [
                  { value: 'free', label: '允许手动旋转' },
                  { value: 'none', label: '不可旋转' },
                  { value: 'random', label: '范围内随机旋转并固定' },
                ],
              },
              { key: 'angleMin', label: '最小角度', kind: 'number', min: -180, max: 180 },
              { key: 'angleMax', label: '最大角度', kind: 'number', min: -180, max: 180 },
            ],
          },
        ],
      },
    ],
  };
  d.ai = {
    version: 1,
    summary:
      d.description +
      'maxNotes限制每人现有便签总数（待部署与已部署合计，默认10，范围1至50）；删除释放名额。选中便签后使用删除和旋转手柄。',
    usage:
      '插入org.openclass.network.sticky-wall@1.0.0。wallId决定共享便签墙；mode=free允许学生移动旋转自己的便签，teacher只由教师部署。shape/width/height/background/pattern/backgroundImage设置便签外观；rotation=free/none/random，随机范围angleMin至angleMax且最小不得大于最大。支持笔刷粗细颜色实线/点状/虚线、文字、橡皮擦、选择移动、直线矩形椭圆、撤销重做。学生本人提交，默认每人最多10张；教师可移动或删除全部便签。network.stickyWall.v1提供stickyWall.configure/list/submit/move/remove，服务端校验身份与修订号。课堂结束清空临时便签；不得冒充永久保存。',
    examples: ['制作一个爱心形状便签墙，让学生画出今天的心情，教师统一部署，随机旋转-12到12度。'],
  };
  return withStickyTools(d);
}
export function withStickyTools(definition: ReturnType<typeof photoWallDefinition>){
  if(definition.componentId!=='org.openclass.network.sticky-wall'||definition.parameters.some(p=>p.key==='initialTool')) return definition;
  const d=structuredClone(definition);
  const tools = [['pen','画笔'],['text','文字'],['eraser','橡皮擦'],['select','选择/移动'],['line','直线'],['rectangle','矩形'],['ellipse','椭圆']];
  d.parameters.push({key:'initialTool',label:'默认工具',type:'enum',default:'pen',options:tools.map(([id])=>id)});
  for(const [id,label] of tools) d.parameters.push({key:'allow_'+id,label:'允许'+label,type:'boolean',default:true});
  d.editor?.tabs[0]?.groups.push({label:'学生绘制工具',fields:[
    {key:'initialTool',label:'默认工具',kind:'select',options:tools.map(([value,label])=>({value,label}))},
    ...tools.map(([id,label])=>({key:'allow_'+id,label:'允许'+label,kind:'boolean' as const}))
  ]});
  return d;
}
