import type { ComponentDefinition } from '../components/model.js';
import { createElement } from '../model.js';

export function slideProjectionDefinition(): ComponentDefinition {
  const controls = [
    { id: 'start', label: '开始投射', fill: '#2456bb' },
    { id: 'stop', label: '结束投射', fill: '#40536b' },
  ];
  return {
    componentSchemaVersion: '1.0.0',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    componentId: 'org.openclass.network.slide-projection',
    name: '课件页投射',
    description: '将本页发给全班学生独立浏览，教师可随时结束，翻页自动收回。',
    tags: ['联网', '投射', '幻灯片'],
    size: { width: 320, height: 56 },
    requiredCapabilities: ['network.slideProjection.v1', 'actions.networkRequest'],
    parameters: [],
    bindings: [],
    states: [],
    collection: false,
    elements: controls.map((c, i) => {
      const e = createElement('text', i);
      return {
        ...e,
        id: c.id,
        x: i * 164,
        y: 0,
        width: 156,
        height: 56,
        props: {
          ...e.props,
          text: c.label,
          fill: c.fill,
          color: '#ffffff',
          fontSize: 20,
          align: 'center',
          cornerRadius: 10,
          textLayout: { top: 0, right: 0, bottom: 0, left: 0, vertical: 'middle' },
        },
      };
    }),
    interactions: controls.map((c) => ({
      id: c.id + 'Projection',
      source: { elementId: c.id, event: 'click' },
      actions: [{ type: 'networkRequest', operation: 'slides.' + c.id, payload: { literal: {} } }],
    })),
    ai: {
      version: 1,
      summary: '两个按钮投射和收回所在页',
      usage: '插在目标页即可。开发者可用 slides.list、slides.start 和 slides.stop 选择多页。',
      examples: ['将任务说明页推送到学生端'],
    },
  };
}
