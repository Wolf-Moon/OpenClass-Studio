import { createElement } from '../model.js';
import type { ComponentDefinition } from './model.js';
export function dataExampleDefinition(): ComponentDefinition {
  const text = (id: string, value: string, y: number) => {
    const e = createElement('text', 0);
    Object.assign(e, { id, x: 24, y, width: 590, height: 65 });
    e.props.text = value;
    e.props.fontSize = 26;
    return e;
  };
  const elements = [
    text('score', '得分', 20),
    text('tasks', '任务列表', 105),
    text('profile', '资料', 190),
    text('next', '完成下一个任务', 280),
    text('reset', '重置', 355),
  ];
  elements.forEach((e, i) => (e.zIndex = i));
  return {
    componentSchemaVersion: '1.0.0',
    componentId: 'user.data-tasks',
    componentVersion: '1.0.0',
    componentKind: 'composite',
    name: '数据结构任务示例',
    description: '列表、字典和计分变量驱动真实交互',
    tags: ['数据', '任务'],
    size: { width: 640, height: 440 },
    elements,
    parameters: [
      { key: 'tasks', label: '任务列表（JSON）', type: 'list', default: ['前进', '起飞', '跳跃'] },
    ],
    bindings: [],
    states: [],
    requiredCapabilities: ['data.v1'],
    variables: [
      { name: 'score', type: 'number', initial: 0 },
      { name: 'tasks', type: 'list', initial: [], parameter: 'tasks' },
      { name: 'profile', type: 'dictionary', initial: { completed: 0 } },
    ],
    dataBindings: [
      {
        elementId: 'score',
        path: 'props.text',
        value: { op: 'concat', args: [{ literal: '得分：' }, { variable: 'score' }] },
      },
      {
        elementId: 'tasks',
        path: 'props.text',
        value: { op: 'join', args: [{ variable: 'tasks' }, { literal: '、' }] },
      },
      {
        elementId: 'profile',
        path: 'props.text',
        value: {
          op: 'concat',
          args: [
            { literal: '已完成：' },
            { op: 'get', args: [{ variable: 'profile' }, { literal: 'completed' }] },
          ],
        },
      },
    ],
    interactions: [
      {
        id: 'complete',
        source: { elementId: 'next', event: 'click' },
        condition: {
          op: 'gt',
          args: [{ op: 'length', args: [{ variable: 'tasks' }] }, { literal: 0 }],
        },
        actions: [
          { type: 'updateData', variable: 'score', operation: 'increment', value: { literal: 1 } },
          {
            type: 'updateData',
            variable: 'profile',
            operation: 'setKey',
            key: { literal: 'completed' },
            value: { variable: 'score' },
          },
          { type: 'updateData', variable: 'tasks', operation: 'remove', index: { literal: 0 } },
        ],
      },
      {
        id: 'reset',
        source: { elementId: 'reset', event: 'click' },
        actions: [
          { type: 'updateData', variable: 'score', operation: 'set', value: { literal: 0 } },
          {
            type: 'updateData',
            variable: 'tasks',
            operation: 'set',
            value: { parameter: 'tasks' },
          },
          {
            type: 'updateData',
            variable: 'profile',
            operation: 'set',
            value: { literal: { completed: 0 } },
          },
        ],
      },
    ],
    ai: {
      version: 1,
      summary: '计分、任务列表和字典示例',
      usage:
        'component.add创建，component.update用tasks参数设置JSON列表。点击完成会更新变量，重置恢复初始参数。',
      examples: ['将任务设为前进、起飞、跳跃'],
    },
  };
}
