import { withAIChatStyles } from './aiChatStyles.js';
import { chatDefinition } from './chatDefinition.js';
export function aiChatDefinition() {
  const d = chatDefinition();
  d.componentId = 'org.openclass.network.ai-chat';
  d.name = '课堂大模型助手';
  d.description = '教师对话助手，读取授权页面的学生提交与课件状态；相同会话名称可跨页共享聊天。';
  d.tags = ['联网', 'AI', '对话'];
  d.requiredCapabilities = ['network.aiChat.v1'];
  d.collection = false;
  d.elements.find((e) => e.id === 'title')!.props.text = d.name;
  d.elements.find((e) => e.id === 'messages')!.props.text =
    '提问时读取当页数据；可设置跨页范围和共享会话。';
  d.elements.find((e) => e.id === 'send')!.props.text = '发送';
  d.elements.find((e) => e.id === 'connect')!.props.text = '对话选项';
  d.bindings = [{ parameter: 'title', target: { elementId: 'title', path: 'props.text' } }];
  d.interactions = [];
  d.states = [];
  d.parameters = [
    { key: 'title', label: '标题', type: 'shortText', default: d.name },
    {
      key: 'conversation',
      label: '共享会话名称（留空独立）',
      type: 'shortText',
      default: '',
      maxLength: 80,
    },
    {
      key: 'instruction',
      label: '自定义提示词',
      type: 'longText',
      maxLength: 8000,
      default: '根据课堂材料帮助教师分析学生作品和回答问题。',
    },
    {
      key: 'scope',
      label: '数据读取范围',
      type: 'enum',
      default: 'current',
      options: ['current', 'selected', 'all'],
    },
    { key: 'pages', label: '指定页面', type: 'list', default: [] },
    { key: 'readUploads', label: '读取学生提交', type: 'boolean', default: true },
    { key: 'readVariables', label: '读取全局、页面及组件变量', type: 'boolean', default: true },
    {
      key: 'readObjects',
      label: '读取页面文字、布局、样式及对象状态',
      type: 'boolean',
      default: true,
    },
  ];
  d.editor = {
    version: 1,
    title: '大模型对话设置',
    tabs: [
      {
        id: 'chat',
        label: '对话与数据',
        groups: [
          {
            label: '对话记忆',
            fields: [
              { key: 'title', label: '标题', kind: 'text' },
              {
                key: 'conversation',
                label: '共享会话名称',
                kind: 'text',
                help: '留空时每个组件独立；同一课件中相同名称共享聊天。只保留本次课堂，结束后清空。',
              },
              {
                key: 'instruction',
                label: '自定义提示词',
                kind: 'textarea',
                maxLength: 8000,
                help: '与课堂服务中的默认系统提示词共同生效；可指定角色、语气、分析标准和回答格式，不会授予修改课件的能力。',
              },
            ],
          },
          {
            label: '数据读取',
            fields: [
              {
                key: 'scope',
                label: '页面范围',
                help: '默认只读取当页绑定的学生提交；指定页面或全部页面才允许跨页读取。共享会话名称只共享聊天，不扩大文件范围。',
                kind: 'select',
                options: [
                  { value: 'current', label: '当页（默认）' },
                  { value: 'selected', label: '指定页面' },
                  { value: 'all', label: '全部页面' },
                ],
              },
              {
                key: 'pages',
                label: '授权页面',
                kind: 'list',
                when: { key: 'scope', equals: 'selected' },
                fields: [{ key: 'slideId', label: '页面', kind: 'slide' }],
                maxItems: 100,
              },
              { key: 'readUploads', label: '学生提交', kind: 'boolean' },
              { key: 'readVariables', label: '变量与组件状态', kind: 'boolean' },
              { key: 'readObjects', label: '文字、布局、样式与对象状态', kind: 'boolean' },
            ],
          },
        ],
      },
    ],
  };
  d.ai = {
    version: 1,
    summary: d.description,
    usage:
      'network.aiChat.v1使用固定部件title/connection/connect/messages/input/send。instruction为用户可编辑的自定义提示词，与宿主默认系统提示词共同生效。默认scope=current，可selected配pages:[{slideId}]或all。conversation为空各自独立，相同名称跨页共享本次课堂聊天；不扩大当次数据范围。API在教师服务窗口配置，禁止在组件参数和HTML嵌入密钥。只读分析，不执行模型生成动作。不支持读取未提供的媒体内容。',
    examples: ['插入课堂大模型助手，读取当页学生答案', '在多页插入共享会话名称为课堂总结的助手'],
  };
  return withAIChatStyles(d);
}
