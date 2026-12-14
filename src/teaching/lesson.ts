import { createElement, createProject, type CanvasElement, type Slide } from '../model.js';
import { defaultWidget, type WidgetKind } from './widgets.js';
import { addCurtains } from './curtainTemplate.js';
import { assemblyFixture } from './assemblyTemplate.js';

/** All text, shapes, interactions and media bindings remain editable. Images are reused by ID. */
export function historyLesson(assets: Record<string, string>) {
  const p = createProject();
  p.schemaVersion = 13;
  p.assets = assets;
  p.assetNames = {
    stage: '剧场舞台.png',
    museum: '机械博物馆.png',
    maid: '黄金侍女.png',
    puppet: '偃师人偶.png',
    turing: '图灵.png',
    scratch: 'Scratch离线编辑器.html',
    speech: '中文离线识别模型.tar.gz',
  };
  p.slides = Array.from({ length: 12 }, (_, i) => ({
    id: `lesson-${i + 1}`,
    name: `${i + 1}. ${['一座舞台，一段智能史', '神话时代', '黄金侍女的故事', '偃师的故事', '机械时代', '自动机械博物馆', '给机器发布任务', '计算机时代', '图灵测试', '与ELIZA对话', '人工智能的发展与寒冬', '拼装我们的智能人偶'][i]}`,
    background: '#f6f0e3',
    elements: [],
  }));
  const add = (
    s: Slide,
    kind: string,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const e = createElement(kind, s.elements.length);
    e.id = `${s.id}-${name}`;
    Object.assign(e, { name: name.slice(0, 60), x, y, width, height });
    e.props.color = '#163f49';
    e.props.strokeWidth = 0;
    s.elements.push(e);
    return e;
  };
  const text = (
    s: Slide,
    name: string,
    value: string,
    x: number,
    y: number,
    width: number,
    height: number,
    size = 38,
    color = '#163f49',
  ) => {
    const e = add(s, 'text', name, x, y, width, height);
    Object.assign(e.props, { text: value, fontSize: size, color });
    return e;
  };
  const title = (s: Slide, value: string, light = false) => {
    const e = text(s, '页面标题', value, 100, 65, 1720, 130, 68, light ? '#ffe4b4' : '#163f49');
    e.props.bold = true;
    return e;
  };
  const image = (s: Slide, key: string, x: number, y: number, width: number, height: number) => {
    const e = add(s, 'image', key, x, y, width, height);
    Object.assign(e.props, { assetId: key, src: assets[key], fit: 'contain' });
    return e;
  };
  const background = (s: Slide, key = 'stage') => {
    s.backgroundImage = { assetId: key, fit: 'cover' };
  };
  const button = (s: Slide, label: string, target: number, x = 1450, y = 935) => {
    const e = text(s, label, label, x, y, 360, 75, 34, '#a95f25');
    e.action = { type: 'page', target: `lesson-${target}` };
    return e;
  };
  const widget = (
    s: Slide,
    kind: WidgetKind,
    name: string,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    const e = add(s, 'teaching', name, x, y, width, height);
    e.props.teachingWidget = { ...defaultWidget(kind), title: name };
    return e;
  };
  const footer = (s: Slide, value = '人工智能历史课堂 · 图片为教学想象性插画') =>
    text(s, '页脚', value, 100, 1020, 1600, 45, 24, '#9c8660');

  let s = p.slides[0];
  background(s);
  const cover = title(s, '从神话人偶，到人工智能', true);
  Object.assign(cover, { x: 280, y: 260, width: 1360, height: 210 });
  cover.props.fontSize = 96;
  cover.props.align = 'center';
  text(
    s,
    '封面副标题',
    '一场关于“机器能做什么”的探索',
    480,
    480,
    1000,
    100,
    44,
    '#f6e6cc',
  ).props.align = 'center';
  button(s, '进入舞台 →', 2, 820, 800);
  footer(s, '12页互动课件 · 点击按钮开始 · 视频均为可替换占位');

  s = p.slides[1];
  background(s);
  title(s, '选择一个故事', true);
  text(
    s,
    '拖放提示',
    '单击合幕，再单击开幕；将人偶拖入舞台中央',
    370,
    230,
    1250,
    80,
    38,
    '#f6e6cc',
  );
  const target = add(s, 'rectangle', '舞台投放区', 650, 570, 620, 320);
  target.props.fill = '#eed6a4';
  target.opacity = 0.14;
  for (const [key, name, x, page] of [
    ['maid', '黄金侍女', 140, 3],
    ['puppet', '偃师人偶', 1520, 4],
  ] as const) {
    const e = image(s, key, x, 470, 250, 440);
    e.playbackDrag = {
      version: 1,
      targetId: target.id,
      snap: true,
      once: false,
      action: 'page',
      pageId: `lesson-${page}`,
    };
    text(s, name, name, x - 10, 930, 310, 65, 36, '#ffe4b4');
  }
  addCurtains(s, '神话时代');

  s = p.slides[2];
  title(s, '赫菲斯托斯的黄金侍女');
  image(s, 'maid', 140, 245, 480, 690);
  text(
    s,
    '故事正文（可替换）',
    '在古希腊神话中，工匠之神赫菲斯托斯拥有黄金打造的侍女。她们被描述为能够理解、说话并帮助主人。\n\n这不是机器制造的历史记录，而是古人对“人造帮手”的想象。\n\n【教师可在这里补充故事原文、提问或讲解】',
    750,
    260,
    1000,
    560,
    42,
  );
  text(s, '思考问题', '思考：让一个人偶“像人”，需要哪些能力？', 750, 850, 1000, 90, 36, '#a95f25');
  button(s, '返回故事选择', 2, 150, 950);
  button(s, '走向机械时代 →', 5);
  footer(s);

  s = p.slides[3];
  title(s, '偃师的故事');
  widget(s, 'media', '偃师故事视频（待替换）', 100, 240, 1180, 650);
  image(s, 'puppet', 1390, 260, 370, 630);
  text(
    s,
    '视频说明',
    '讲述古代中国关于人造人偶的想象。请在对象属性中绑定本地视频。',
    110,
    910,
    1200,
    65,
    30,
  );
  button(s, '返回故事选择', 2, 110, 970);
  button(s, '走向机械时代 →', 5, 1450, 970);

  s = p.slides[4];
  background(s);
  title(s, '从故事走进机械', true);
  text(s, '章节介绍', '齿轮、凸轮与水力，让动作能够被重复。', 460, 410, 1100, 140, 55, '#ffe4b4');
  button(s, '参观博物馆 →', 6, 810, 810);
  addCurtains(s, '机械时代');

  s = p.slides[5];
  background(s, 'museum');
  title(s, '会行动的机械', true);
  for (const [i, name] of ['雅克德罗的三个自动人偶', '马钧的水转百戏', '机械计算机'].entries()) {
    const e = widget(s, 'media', name, 80 + i * 620, 790, 560, 235);
    e.props.teachingWidget!.button = '观看展品视频';
  }

  s = p.slides[6];
  title(s, '给机器一串明确的指令');
  const tasks = widget(s, 'tasks', '课堂任务发布', 60, 215, 490, 790);
  tasks.props.teachingWidget!.typewriter = false;
  const scratch = widget(s, 'web', 'Scratch 离线工作台', 590, 215, 1280, 790);
  scratch.props.teachingWidget!.assetId = 'scratch';

  s = p.slides[7];
  background(s);
  image(s, 'turing', 300, 330, 440, 650);
  const thought = widget(s, 'dialogue', '图灵的思考', 900, 460, 780, 380);
  thought.props.teachingWidget!.lines = [
    '机械能够思考吗？',
    '我们能否设计一个可观察、可讨论的测试？',
  ];
  title(s, '当机器开始处理符号', true);
  addCurtains(s, '计算机时代');

  s = p.slides[8];
  title(s, '图灵测试：通过对话作判断');
  for (const [i, label] of ['提问者', '文字对话', '人 / 机器'].entries()) {
    const box = add(s, 'rectangle', `流程框${i}`, 160 + i * 580, 260, 450, 180);
    box.props.fill = '#dce9e8';
    text(s, label, label, 180 + i * 580, 310, 410, 85, 48).props.align = 'center';
    if (i < 2) text(s, `箭头${i}`, '→', 640 + i * 580, 310, 100, 85, 60);
  }
  text(
    s,
    '测试方法占位（可编辑）',
    '【教师填写具体方法】\n例如：提问者通过文字分别与两位对象交流，再说明自己的判断及依据。\n\n讨论：回答得像人，是否等于真正理解？一个测试又能说明什么、不能说明什么？',
    160,
    560,
    1600,
    350,
    43,
  );
  footer(s, '参考：Alan Turing, Computing Machinery and Intelligence (1950)。此页为课堂简化说明。');

  s = p.slides[9];
  title(s, 'ELIZA：一句回答是怎样产生的');
  widget(
    s,
    'eliza',
    '试着与规则程序对话',
    90,
    245,
    1000,
    700,
  ).props.teachingWidget!.speechModelAssetId = 'speech';
  text(
    s,
    '匹配原理',
    '① 输入一句话\n② 从上到下寻找关键词\n③ 套用对应的回答模板\n④ 没有命中时使用默认回答\n\n试试：“我觉得机器很聪明”\n再试一个不含关键词的句子。\n\n这里是教学简化版，不是原版完整复刻。',
    1180,
    265,
    630,
    650,
    38,
  );
  footer(
    s,
    '内嵌中文小模型，首次加载需稍候；语音仅在本机处理。允许麦克风后说话，检查识别文字再发送。',
  );

  s = p.slides[10];
  title(s, '跨越千年，也经历低谷');
  text(
    s,
    '时间跨度',
    '古代神话与自动机械  ─────  近代计算机器  ──  现代人工智能',
    110,
    220,
    1700,
    110,
    40,
  );
  const points = [
    [160, 780],
    [430, 730],
    [680, 500],
    [870, 680],
    [1110, 460],
    [1300, 640],
    [1580, 340],
    [1750, 250],
  ];
  for (let i = 0; i < points.length - 1; i++) {
    const [x, y] = points[i],
      [nx, ny] = points[i + 1];
    const line = add(
      s,
      'line',
      `趋势线${i}`,
      (x + nx) / 2 - Math.hypot(nx - x, ny - y) / 2,
      (y + ny) / 2 - 5,
      Math.hypot(nx - x, ny - y),
      10,
    );
    line.rotation = (Math.atan2(ny - y, nx - x) * 180) / Math.PI;
    line.props.stroke = '#b57932';
    line.props.strokeWidth = 8;
  }
  for (const [label, x, y] of [
    ['古代想象', 100, 820],
    ['机械探索', 390, 820],
    ['AI兴起', 610, 390],
    ['第一次寒冬', 760, 720],
    ['再次发展', 1040, 350],
    ['第二次寒冬', 1190, 690],
    ['新的方法与算力', 1490, 170],
  ] as const)
    text(s, label, label, x, y, 320, 80, 30);
  text(
    s,
    '图表说明',
    '教学示意：横轴非等距，纵轴无量纲，不是科研进步的量化数据。\n两次寒冬通常指20世纪70年代及80年代末至90年代初的低潮；原因涉及预期、能力与投入。',
    120,
    930,
    1690,
    110,
    28,
  );

  const assembly = assemblyFixture().slides[0];
  s = p.slides[11];
  s.elements = assembly.elements;
  // Remap the reusable template's object IDs so the complete project remains globally unique.
  const ids = new Map(s.elements.map((e) => [e.id, `lesson-12-${e.id}`]));
  for (const e of s.elements) {
    e.id = ids.get(e.id)!;
    if (e.playbackDrag?.targetId) e.playbackDrag.targetId = ids.get(e.playbackDrag.targetId)!;
    if (e.teachingState)
      for (const a of e.teachingState.actions)
        if ('targetId' in a) a.targetId = ids.get(a.targetId)!;
  }
  background(s);
  const heading = s.elements.find((e) => e.id === 'lesson-12-title')!;
  heading.props.color = '#ffe4b4';
  s.elements.find((e) => e.id === 'lesson-12-help')!.props.color = '#ffe4b4';
  for (const e of s.elements.filter((e) =>
    ['偃师人偶', '齿轮', '传感器', 'CPU芯片', '重新拼装'].includes(e.name ?? ''),
  ))
    e.props.color = '#ffe4b4';
  const puppet = s.elements.find((e) => e.id === 'lesson-12-puppet')!;
  puppet.type = 'image';
  Object.assign(puppet.props, { src: assets.puppet, assetId: 'puppet', fit: 'contain' });
  puppet.height = 160;
  puppet.y = 310;
  s.elements.find((e) => e.id === 'lesson-12-stage')!.opacity = 0.05;
  const frame = s.elements.find((e) => e.id === 'lesson-12-frame')!;
  Object.assign(frame, { x: 780, y: 320, width: 420, height: 620 });
  Object.assign(frame.props, {
    outlineOnly: true,
    dashed: true,
    stroke: '#62b8ff',
    strokeWidth: 5,
    outline: {
      type: 'custom',
      points: [
        [0.3, 0.02],
        [0.7, 0.02],
        [0.8, 0.13],
        [0.76, 0.29],
        [0.64, 0.35],
        [0.9, 0.4],
        [1, 0.62],
        [0.85, 0.68],
        [0.72, 0.5],
        [0.7, 0.76],
        [0.72, 1],
        [0.52, 1],
        [0.5, 0.77],
        [0.48, 1],
        [0.28, 1],
        [0.3, 0.76],
        [0.28, 0.5],
        [0.15, 0.68],
        [0, 0.62],
        [0.1, 0.4],
        [0.36, 0.35],
        [0.24, 0.29],
        [0.2, 0.13],
      ].map(([x, y]) => ({ x, y })),
    },
  });
  const heart = s.elements.find((e) => e.id === 'lesson-12-heart')!;
  heart.type = 'rectangle';
  Object.assign(heart.props, {
    outlineOnly: true,
    dashed: true,
    stroke: '#62b8ff',
    strokeWidth: 5,
    outline: {
      type: 'custom',
      points: Array.from({ length: 48 }, (_, i) => {
        const t = (i * Math.PI * 2) / 48;
        return {
          x: 0.5 + Math.pow(Math.sin(t), 3) * 0.48,
          y:
            0.48 -
            (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) *
              0.027,
        };
      }),
    },
  });
  addCurtains(s, '从机械，走向智能');
  for (const slide of p.slides)
    slide.elements.forEach((e, i) => {
      e.zIndex = i;
      if (e.type === 'teaching') {
        const widget = e.props.teachingWidget!;
        const d = teachingDefinitions().find(
          (d) =>
            (d.parameters[0].default as import('./widgets').TeachingWidget).kind === widget.kind,
        )!;
        // Preserve the designed layout while using the same host capability and package contract.
        d.componentId = 'org.openclass.lesson.' + slide.id + '-' + i;
        d.name = e.name ?? d.name;
        d.size = { width: e.width, height: e.height };
        d.elements[0].width = e.width;
        d.elements[0].height = e.height;
        const key = definitionKey(d);
        p.componentDefinitions = {
          ...((p.componentDefinitions as Record<string, unknown>) ?? {}),
          [key]: d,
        };
        e.type = 'component';
        e.props.component = {
          version: '1.0.0',
          definitionId: key,
          overrides: { widget: structuredClone(widget) },
        };
        delete e.props.teachingWidget;
      }
    });
  return p;
}

import { teachingDefinitions } from './componentDefinitions.js';
import { definitionKey } from '../components/model.js';
