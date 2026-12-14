import { createElement } from '../model.js';
import type { ComponentDefinition } from './model.js';
export function countdownDefinition(): ComponentDefinition {
  const part = (id: string, text: string, x: number, y: number, width: number, height: number) => {
    const e = createElement('text', 0);
    Object.assign(e, { id, name: text, x, y, width, height });
    Object.assign(e.props, {
      text,
      fontSize: id === 'clock' ? 64 : 24,
      align: 'center',
      fill: '#edf4ff',
    });
    return e;
  };
  const elements = [
    part('title', '课堂倒计时', 20, 10, 600, 50),
    part('clock', '01:00', 100, 70, 440, 100),
    part('seconds', '60', 220, 180, 200, 50),
    part('start', '开始 / 继续', 20, 250, 190, 60),
    part('pause', '暂停', 225, 250, 190, 60),
    part('reset', '重置', 430, 250, 190, 60),
    part('finished', '时间到！', 140, 325, 360, 55),
  ];
  elements.at(-1)!.visible = false;
  elements.forEach((e, i) => (e.zIndex = i));
  return {
    componentSchemaVersion: '1.0.0',
    componentId: 'org.openclass.examples.countdown',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    name: '可设置倒计时',
    description: '设置秒数，开始、暂停、继续和重置，归零提示。全部离线运行。',
    tags: ['计时'],
    size: { width: 640, height: 400 },
    elements,
    parameters: [
      {
        key: 'duration',
        label: '倒计时时长（秒）',
        type: 'number',
        default: 60,
        min: 1,
        max: 86400,
        step: 1,
      },
      { key: 'title', label: '标题', type: 'shortText', default: '课堂倒计时' },
    ],
    bindings: [{ parameter: 'title', target: { elementId: 'title', path: 'props.text' } }],
    states: [],
    interactions: ['start', 'pause', 'reset'].map((op) => ({
      id: op,
      source: { elementId: op, event: 'click' as const },
      actions: [
        {
          type: ('timer' + op[0].toUpperCase() + op.slice(1)) as
            'timerStart' | 'timerPause' | 'timerReset',
          timerId: 'main',
        },
      ],
    })),
    requiredCapabilities: ['timer.v1'],
    timers: [
      {
        version: 1,
        id: 'main',
        durationParameter: 'duration',
        displayElementId: 'clock',
        inputElementId: 'seconds',
        completionElementId: 'finished',
      },
    ],
    ai: {
      version: 1,
      summary: '离线倒计时，支持开始暂停继续重置',
      usage:
        'component.add创建；component.update overrides.duration设置秒数，overrides.title设置标题；部件布局和字体用componentAppearance。放映时秒数输入框可更改本次时长，修改后暂停并重置。',
      examples: ['创建5分钟课堂倒计时'],
    },
  };
}
