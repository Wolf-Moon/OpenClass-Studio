import { createElement } from '../model.js';
import type { ComponentDefinition } from '../components/model.js';

/** Stable part IDs are the declarative contract for network.chat.v1. */
export function chatDefinition(): ComponentDefinition {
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
      fontSize: 22,
      color: '#24364b',
      fill: '#ffffff',
      strokeWidth: 0,
    });
    return e;
  };
  return {
    componentSchemaVersion: '1.0.0',
    componentId: 'org.openclass.network.chat',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    name: '课堂聊天室',
    description: '在课件页面显示学生提交与教师广播；通过联网课堂连接服务、展示学生二维码。',
    tags: ['联网', '聊天室', '学生消息'],
    requiredCapabilities: ['network.chat.v1'],
    size: { width: 720, height: 480 },
    elements: [
      part('title', '聊天室标题', 20, 12, 680, 48, '课堂聊天室'),
      part('connection', '连接状态', 20, 65, 490, 36, '尚未开启课堂'),
      part('connect', '课堂连接按钮', 520, 65, 180, 36, '连接 / 二维码'),
      part('messages', '消息区域', 20, 115, 680, 260, '学生加入后，消息将显示在这里。'),
      part('input', '教师消息输入框', 20, 390, 500, 70, '输入发给全体学生的消息'),
      part('send', '发送按钮', 540, 390, 160, 70, '发送消息'),
    ],
    defaultAppearance: {
      version: 1,
      surface: {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        background: '#f4f8ff',
        borderColor: '#c7d6ea',
        borderWidth: 1,
        radius: 16,
      },
      parts: {
        input: {
          x: (20 / 720) * 100,
          y: (390 / 480) * 100,
          width: (500 / 720) * 100,
          height: (70 / 480) * 100,
          background: '#ffffff',
          borderColor: '#9eb5cf',
          borderWidth: 1,
          radius: 8,
        },
        send: {
          x: 75,
          y: (390 / 480) * 100,
          width: (160 / 720) * 100,
          height: (70 / 480) * 100,
          background: '#dceaff',
          borderColor: '#7398c8',
          borderWidth: 1,
          radius: 8,
        },
        connect: {
          x: (520 / 720) * 100,
          y: (65 / 480) * 100,
          width: 25,
          height: (36 / 480) * 100,
          background: '#ffffff',
          borderColor: '#9eb5cf',
          borderWidth: 1,
          radius: 6,
        },
      },
    },
    parameters: [
      {
        key: 'title',
        label: '聊天室标题',
        type: 'shortText',
        default: '课堂聊天室',
        maxLength: 120,
      },
      { key: 'showTitle', label: '显示标题', type: 'boolean', default: true },
      { key: 'theme', label: '文字颜色', type: 'color', default: '#24364b' },
    ],
    bindings: [
      { parameter: 'title', target: { elementId: 'title', path: 'props.text' } },
      { parameter: 'showTitle', target: { elementId: 'title', path: 'visible' } },
      ...['title', 'connection', 'connect', 'messages', 'input', 'send'].map((elementId) => ({
        parameter: 'theme',
        target: { elementId, path: 'props.color' },
      })),
    ],
    states: [],
    interactions: [],
    ai: {
      version: 1,
      summary: '可编辑外观的联网课堂聊天室',
      usage:
        '使用component.add插入。title/showTitle/theme可配置；外观编辑器可调整稳定部件title、connection、connect、messages、input、send的布局与样式。network.chat.v1由宿主管理连接和消息；勿在工程中保存教师连接码。导出HTML后通过连接按钮开启课堂。此版本学生提交给教师，教师广播到全体学生，私信不显示在投影消息区域。',
      examples: ['插入课堂聊天室，将标题改为课堂讨论，调整消息区域和发送按钮的位置。'],
    },
  };
}
