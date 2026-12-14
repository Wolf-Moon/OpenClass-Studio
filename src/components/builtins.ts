import {subtitleDefinition} from './subtitleDefinition.js';
import {modelViewerBuiltin} from './modelViewerBuiltin.generated.js';
import {htmlProjectionDefinition} from '../network/htmlProjectionDefinition.js';
import {slideProjectionDefinition} from '../network/slideProjectionDefinition.js';
import {screenViewDefinition} from '../network/screenViewDefinition.js';
import {flowDefinition} from '../network/flowDefinition.js';
import {aiChatDefinition} from '../network/aiChatDefinition.js';
import { stickyWallDefinition } from '../network/stickyWallDefinition.js';
import { scratchDefinition } from '../network/scratchDefinition.js';
import { voteDefinition } from '../network/voteDefinition.js';
import { multiVoteDefinition } from '../network/multiVoteDefinition.js';
import { liveWallDefinition } from '../network/liveWallDefinition.js';
import { photoWallDefinition } from '../network/photoWallDefinition.js';
import { chatDefinition } from '../network/chatDefinition.js';
import { countdownDefinition } from './countdown.js';
import { createElement } from '../model.js';
import { makeAnimation } from '../animationPresets.js';
import type { ComponentDefinition, ComponentEntry } from './model.js';
const image =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
function element(
  type: string,
  id: string,
  x: number,
  y: number,
  width: number,
  height: number,
  text = '',
) {
  const e = createElement(type, 0);
  Object.assign(e, { id, x, y, width, height });
  Object.assign(e.props, { text, fontSize: 28, strokeWidth: 0 });
  return e;
}
function base(id: string, name: string): ComponentDefinition {
  return {
    componentSchemaVersion: '1.0.0',
    componentId: id,
    componentVersion: '1.0.0',
    componentKind: 'composite',
    name,
    description: name + '（可配置，无外部脚本）',
    tags: ['教学'],
    size: { width: 640, height: 400 },
    elements: [],
    parameters: [],
    bindings: [],
    states: [],
    interactions: [],
  };
}
export function builtInComponents(): ComponentEntry[] {
  const card = base('org.openclass.examples.card', '可揭示知识卡片');
  card.elements = [
    element('rectangle', 'background', 0, 0, 640, 400),
    element('text', 'title', 24, 20, 592, 60, '课堂问题'),
    element('image', 'picture', 24, 90, 160, 140),
    element('text', 'answer', 210, 95, 400, 190, '答案内容'),
    element('text', 'button', 24, 310, 592, 60, '显示 / 隐藏答案'),
  ];
  card.elements[2].props.assetId = 'component-example-image';
  card.elements[2].props.fit = 'contain';
  card.elements[3].visible = false;
  const animation = makeAnimation('fade-in', 'answer');
  animation.id = 'answer-animation';
  animation.trigger = 'click';
  card.elements[3].animations = [animation];
  card.parameters = [
    { key: 'showTitle', label: '显示组件标题', type: 'boolean', default: true },
    { key: 'title', label: '标题', type: 'shortText', default: '课堂问题', maxLength: 120 },
    {
      key: 'image',
      label: '配图',
      type: 'image',
      default: 'component-example-image',
      required: true,
    },
    { key: 'answer', label: '答案', type: 'longText', default: '答案内容', maxLength: 3000 },
    { key: 'button', label: '按钮文字', type: 'shortText', default: '显示 / 隐藏答案' },
    { key: 'theme', label: '主题色', type: 'color', default: '#dce8ff' },
    { key: 'animation', label: '答案动画', type: 'animationRef', default: 'answer-animation' },
  ];
  card.bindings = [
    ['showTitle', 'title', 'visible'],
    ['title', 'title', 'props.text'],
    ['image', 'picture', 'props.assetId'],
    ['answer', 'answer', 'props.text'],
    ['button', 'button', 'props.text'],
    ['theme', 'background', 'props.fill'],
  ].map(([parameter, elementId, path]) => ({ parameter, target: { elementId, path } }));
  card.interactions = [
    {
      id: 'reveal',
      source: { elementId: 'button', event: 'click' },
      actions: [
        { type: 'toggleVisibility', targetElementId: 'answer' },
        { type: 'playAnimation', parameter: 'animation' },
      ],
    },
  ];
  const teaching = teachingDefinitions();
  const scratch = structuredClone(teaching.find((d) => d.componentId.endsWith('.web'))!);
  scratch.componentId = 'org.openclass.teaching.scratch';
  scratch.name = 'Scratch 离线工作台';
  scratch.description = '内置离线Scratch编辑器，支持本地sb3导入与下载';
  return [
    card,
    panoramaDefinition(),
    ...teaching.filter(d=>!['org.openclass.teaching.dialogue','org.openclass.teaching.tasks','org.openclass.teaching.eliza'].includes(d.componentId)),
    subtitleDefinition(),
    // Public source distribution excludes separately licensed offline editors.
    countdownDefinition(),
    chatDefinition(),
    aiChatDefinition(),
    photoWallDefinition(),
    stickyWallDefinition(),
    // Re-enable scratch and scratchDefinition() only with the matching local runtimes.
    voteDefinition(),
    multiVoteDefinition(),
    liveWallDefinition(),
    screenViewDefinition(),
    flowDefinition(),
    htmlProjectionDefinition(),
    slideProjectionDefinition(),
  ].map<ComponentEntry>((definition) => ({
    definition,
    assets:
      definition.requiredCapabilities?.includes('teaching.v1') ||
      definition.requiredCapabilities?.includes('timer.v1') ||
      definition.requiredCapabilities?.includes('subtitles.v1') ||
      definition.requiredCapabilities?.some((c) => c.startsWith('network.'))
        ? ({} as Record<string, string>)
        : { 'component-example-image': image },
    source: 'built-in',
  })).concat(modelViewerBuiltin());
}
import { panoramaDefinition } from '../panorama/model.js';

import { teachingDefinitions } from '../teaching/componentDefinitions.js';

export async function materializeBuiltin(entry: ComponentEntry): Promise<ComponentEntry> {
  if (
    entry.source !== 'built-in' ||
    entry.definition.componentId !== 'org.openclass.teaching.scratch'
  )
    return entry;
  const response = await fetch(new URL('teaching/scratch.html', document.baseURI));
  if (!response.ok) throw Error('无法读取本地Scratch资源');
  const copy = structuredClone(entry);
  const id = 'openclass-scratch-15-2-0';
  copy.assets = { [id]: dataURL(new Uint8Array(await response.arrayBuffer()), 'text/html') };
  copy.definition.parameters[0].default = {
    ...(copy.definition.parameters[0].default as object),
    title: 'Scratch 离线工作台',
    assetId: id,
  };
  return copy;
}
import { dataURL } from '../projectValidation.js';
