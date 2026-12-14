import { boundAnimationIds } from '../animationOperations';
import { textInteractionsOf } from '../interactions';
import { makeAnimation } from '../animationPresets';
import { animationCore, type AnimationConfig, type Track } from '../animationCore';
import type { Slide, CanvasElement } from '../model';
import { all, first, child, children, attr, number, escape as x } from './xml';
type Reporter = (
  message: string,
  object?: string,
  level?: 'approximation' | 'unsupported' | 'info',
) => void;
export function importTiming(
  doc: Document,
  s: Slide,
  ids: Map<string, CanvasElement>,
  canvas: { width: number; height: number },
  report: Reporter,
  groups: Map<string, CanvasElement[]> = new Map(),
) {
  const timing = first(doc, 'timing');
  if (!timing) return;
  const main: NonNullable<Slide['sequences']>['main'] = [],
    sub: NonNullable<Slide['sequences']>['sub'] = [];
  const effects = all(timing, 'cTn').filter(
    (n) =>
      n.hasAttribute('presetClass') ||
      ['clickEffect', 'withEffect', 'afterEffect'].includes(attr(n, 'nodeType')),
  );
  let order = 0;
  const interactive = new Map<Element, (typeof sub)[number]>();
  const previousByDestination = new Map<object, { start: number; end: number }>();
  function ancestor(n: Element, predicate: (e: Element) => boolean): Element | undefined {
    for (let a: Element | null = n; a; a = a.parentElement) if (predicate(a)) return a;
  }
  const clipped = (value: number, label: string, name: string) => {
    if (value > 60000 || value < 0) report(label + '超出宿主范围，已限制到0~60000ms', name);
    return Math.min(60000, Math.max(0, value));
  };
  for (const node of effects) {
    const target = first(node, 'spTgt'),
      targets = groups.get(attr(target, 'spid')) ?? [ids.get(attr(target, 'spid'))].filter((e): e is CanvasElement => !!e),
      e = targets[0];
    if (!e) {
      report('动画目标缺失或无法转换', undefined, 'unsupported');
      continue;
    }
    const category =
      ({ entr: 'enter', exit: 'exit', emph: 'emphasis', path: 'path' } as any)[
        attr(node, 'presetClass')
      ] ?? 'emphasis';
    const a = makeAnimation(
      category === 'enter' ? 'appear' : category === 'exit' ? 'disappear' : 'opacity',
      e.id,
      order++,
    );
    a.category = category;
    // Imported tracks replace the factory preset. Keeping appear/disappear here
    // makes the player fast-forward real effects to their final frame.
    delete a.presetId;
    a.name = 'PPT ' + (e.name ?? '动画');
    a.tracks = [];
    a.end = attr(node, 'fill') === 'remove' ? 'restore' : 'hold';
    a.trigger =
      ({ clickEffect: 'click', withEffect: 'with', afterEffect: 'after' } as any)[
        attr(node, 'nodeType')
      ] ?? 'with';
    a.delay = clipped(number(child(child(node, 'stCondLst'), 'cond'), 'delay'), '动画延时', a.name);
    const behaviors = Array.from(node.getElementsByTagName('*')).filter((n) =>
      ['anim', 'animEffect', 'animMotion', 'animRot', 'animScale', 'set', 'cmd'].includes(
        n.localName,
      ),
    );
    const timedBehaviors = behaviors.filter(b => !['set', 'cmd'].includes(b.localName));
    a.duration = Math.max(
      1,
      ...(timedBehaviors.length ? timedBehaviors : behaviors).map((b) => clipped(number(first(b, 'cTn'), 'dur', 1000), '动画时长', a.name)),
    );
    const rt =
      [node, ...all(node, 'cTn')].find(
        (n) => n.hasAttribute('repeatCount') || n.hasAttribute('autoRev'),
      ) ?? node;
    a.repeatForever = attr(rt, 'repeatCount') === 'indefinite';
    a.repeat = Math.min(100, Math.max(1, Math.round(number(rt, 'repeatCount', 1000) / 1000)));
    a.autoReverse = attr(rt, 'autoRev') === '1';
    const para = first(target, 'pRg');
    if (para) {
      a.textParagraph = number(para, 'st');
      if (number(para, 'end') !== a.textParagraph)
        report('段落范围动画已展开为独立段落动画', e.name, 'info');
    }
    const add = (property: Track['property'], values: number[]) => {
      a.tracks = a.tracks.filter((t) => t.property !== property);
      a.tracks.push({
        property,
        keys: values.map((value, j) => ({ time: j / (values.length - 1), value })),
      });
    };
    for (const b of behaviors) {
      if (b.localName === 'animEffect') {
        const filter = attr(b, 'filter', 'fade'),
          out = attr(b, 'transition') === 'out' || category === 'exit';
        if (filter === 'fade') {
          a.presetId = out ? 'fade-out' : 'fade-in';
          add('opacity', out ? [1, 0] : [0, 1]);
        }
        else if (filter.startsWith('wipe')) {
          a.presetId = out ? 'wipe-out' : 'wipe-in';
          a.name = 'PPT 擦除' + (out ? '退出' : '进入') + ' · ' + (e.name ?? '对象');
          add('clip', out ? [0, 100] : [100, 0]);
          a.direction = /right/.test(filter)
            ? 'left'
            : /up/.test(filter)
              ? 'down'
              : /down/.test(filter)
                ? 'up'
                : 'right';
        } else {
          add('opacity', out ? [1, 0] : [0, 1]);
          report('对象效果 ' + filter + ' 使用淡化近似，触发和时序保留', e.name);
        }
      } else if (b.localName === 'animRot') {
        add('rotation', [
          number(b, 'from') / 60000,
          number(b, 'to', number(b, 'by', 21600000)) / 60000,
        ]);
      } else if (b.localName === 'animScale') {
        const from = child(b, 'from'),
          to = child(b, 'to') ?? child(b, 'by');
        add('scaleX', [number(from, 'x', 100000) / 100000, number(to, 'x', 100000) / 100000]);
        add('scaleY', [number(from, 'y', 100000) / 100000, number(to, 'y', 100000) / 100000]);
      } else if (b.localName === 'animMotion') {
        try {
          const path = attr(b, 'path').replace(/\s*[Ee]\s*$/, '');
          if (!/^[MmLlCcQqHhVvZz\s\d.,+\-eE]+$/.test(path)) throw Error('路径命令');
          const svg = document.createElementNS('http://www.w3.org/2000/svg', 'path');
          svg.setAttribute('d', path);
          const length = svg.getTotalLength();
          if (!Number.isFinite(length) || length <= 0) throw Error('空路径');
          const points = Array.from({ length: 65 }, (_, j) =>
            svg.getPointAtLength((length * j) / 64),
          );
          add(
            'x',
            points.map((p) => p.x * canvas.width),
          );
          add(
            'y',
            points.map((p) => p.y * canvas.height),
          );
          a.category = 'path';
        } catch {
          report('运动路径无法解析', e.name, 'unsupported');
        }
      } else if (b.localName === 'anim') {
        const name = first(b, 'attrName')?.textContent ?? '',
          property = (
            {
              ppt_x: 'x',
              ppt_y: 'y',
              ppt_r: 'rotation',
              scaleX: 'scaleX',
              scaleY: 'scaleY',
              ppt_w: 'scaleX',
              ppt_h: 'scaleY',
              'style.opacity': 'opacity',
            } as any
          )[name] as Track['property'] | undefined;
        if (!property) {
          report('动画属性 ' + name + ' 尚未支持', e.name, 'unsupported');
          continue;
        }
        const evaluate = (value: string) => {
          const replacements: Record<string, number> = {
            ppt_x: (e.x + e.width / 2) / canvas.width,
            ppt_y: (e.y + e.height / 2) / canvas.height,
            ppt_w: e.width / canvas.width,
            ppt_h: e.height / canvas.height,
          };
          const expr = value.replace(/#(ppt_[xywh])/g, (_, k) => String(replacements[k]));
          return animationCore.evaluate(animationCore.parse(expr), 0);
        };
        try {
          let keys = all(b, 'tav').map((k) => ({
            time: number(k, 'tm') / 100000,
            value: evaluate(attr(children(child(k, 'val'))[0], 'val', '0')),
          }));
          if (!keys.length)
            keys = [
              {
                time: 0,
                value: evaluate(
                  attr(b, 'from', property === 'x' ? '#ppt_x' : property === 'y' ? '#ppt_y' : '0'),
                ),
              },
              { time: 1, value: evaluate(attr(b, 'to', '1')) },
            ];
          if (name === 'ppt_w' || name === 'ppt_h')
            keys = keys.map((k) => ({
              ...k,
              value:
                k.value / (name === 'ppt_w' ? e.width / canvas.width : e.height / canvas.height),
            }));
          if (property === 'x' || property === 'y') {
            a.mode = 'absolute';
            keys = keys.map((k) => ({
              ...k,
              value:
                k.value * (property === 'x' ? canvas.width : canvas.height) -
                (property === 'x' ? e.width : e.height) / 2,
            }));
          }
          a.tracks = a.tracks.filter((t) => t.property !== property);
          a.tracks.push({ property, keys });
        } catch {
          report('动画公式无法安全转换：' + name, e.name, 'unsupported');
        }
      } else if (b.localName === 'cmd') {
        const command = attr(b, 'cmd');
        const action = command.startsWith('play')
          ? 'play'
          : command === 'pause'
            ? 'pause'
            : command === 'stop'
              ? 'stop'
              : undefined;
        if (action && ['audio', 'video'].includes(e.type)) {
          a.mediaAction = action;
          a.tracks = [];
          a.duration = 1;
          a.repeatForever = false;
        } else report('媒体命令未转换：' + command, e.name, 'unsupported');
      }
    }
    if (!a.tracks.length && !a.mediaAction) {
      if (category === 'enter' || category === 'exit') {
        a.presetId = category === 'enter' ? 'appear' : 'disappear';
        add('opacity', category === 'enter' ? [1, 1] : [1, 0]);
        a.duration = 1;
      } else {
        report('未识别的动画行为，已保留对象', e.name, 'unsupported');
        continue;
      }
    }
    const begin = ancestor(
      node,
      (n) => n.localName === 'cTn' && attr(n, 'nodeType') === 'interactiveSeq',
    );
    let destination = main;
    if (begin) {
      let seq = interactive.get(begin);
      if (!seq) {
        const cond = all(child(begin, 'stCondLst'), 'cond').find(
            (c) => attr(c, 'evt') === 'onClick',
          ),
          source = ids.get(attr(first(cond, 'spTgt'), 'spid'));
        if (!source) {
          report('非点击或缺失来源的触发器无法转换', e.name, 'unsupported');
          continue;
        }
        seq = {
          id: crypto.randomUUID(),
          name: '点击 ' + source.name,
          conflict: 'restart',
          entries: [],
        };
        sub.push(seq);
        interactive.set(begin, seq);
        source.eventBindings ??= [];
        source.eventBindings.push({
          version: 1,
          trigger: 'click',
          actions: [{ type: 'sequence', sequenceId: seq.id }],
        });
      }
      destination = seq.entries;
      if (a.trigger === 'click') a.trigger = destination.length ? 'after' : 'with';
    }
    let absoluteStart = 0;
    for (
      let parent: Element | null = node;
      parent && parent !== begin;
      parent = parent.parentElement
    ) {
      if (parent.localName !== 'cTn') continue;
      const conditions = children(child(parent, 'stCondLst'), 'cond');
      for (const condition of conditions) {
        const raw = attr(condition, 'delay');
        if (/^\d+$/.test(raw)) absoluteStart += Number(raw);
        if (first(condition, 'tn')) report('基于其他时序节点的事件依赖需核对', e.name);
      }
    }
    const previous = previousByDestination.get(destination);
    const base =
      a.trigger === 'click' || !previous
        ? 0
        : a.trigger === 'after'
          ? previous.end
          : previous.start;
    if (absoluteStart < base) {
      a.trigger = 'with';
      a.delay = clipped(Math.max(0, absoluteStart - (previous?.start ?? 0)), '动画延时', a.name);
      report('交错时序早于上一动画结束，按同时触发保留', e.name);
    } else a.delay = clipped(absoluteStart - base, '动画延时', a.name);
    previousByDestination.set(destination, {
      start: absoluteStart,
      end: absoluteStart + a.duration * a.repeat * (a.autoReverse ? 2 : 1),
    });
    const targetParagraphs = para
      ? Array.from(
          { length: Math.max(1, Math.min(100, number(para, 'end') - number(para, 'st') + 1)) },
          (_, j) => number(para, 'st') + j,
        )
      : [undefined];
    if (targets.length > 1) report('组合动画展开为子对象同时播放；缩放和旋转中心需核对', e.name);
    let copyIndex = 0;
    for (const member of targets) for (const [paragraphIndex, paragraph] of targetParagraphs.entries()) {
      const copy = {
        ...structuredClone(a),
        id: crypto.randomUUID(),
        targetId: member.id,
        ...(paragraph === undefined ? {} : { textParagraph: paragraph }),
      };
      member.animations ??= [];
      member.animations.push(copy);
      destination.push({
        id: crypto.randomUUID(),
        animationId: copy.id,
        trigger: copyIndex ? 'with' : copy.trigger,
        delay: copyIndex ? 0 : copy.delay,
      });
      copyIndex++;
    }
  }
  for (const media of all(timing, 'cMediaNode')) {
    const e = ids.get(attr(first(child(media, 'tgtEl'), 'spTgt'), 'spid'));
    if (!e || !['audio', 'video'].includes(e.type)) continue;
    const node = child(media, 'cTn'),
      cond = child(child(node, 'stCondLst'), 'cond');
    const cross = e.type === 'audio' && number(media, 'numSld', 1) > 1;
    if (cross) {
      e.props.backgroundAudio = { version: 1, autoStart: attr(cond, 'delay') === '0' };
      report('跨页音乐已转换为背景音乐；指定播放页数边界需手动设置停止动作', e.name);
    }
    if (attr(node, 'repeatCount') === 'indefinite') e.props.mediaSegment = { start: 0, loop: true };
    if (number(media, 'vol', 100000) !== 100000 || attr(media, 'mute') === '1')
      report('媒体音量或静音需在播放器重新设置', e.name);
    if (!e.animations?.some((a) => a.mediaAction === 'play') && !cross) {
      const a = makeAnimation('media-play', e.id, order++);
      a.trigger = attr(cond, 'delay') === 'indefinite' ? 'click' : 'with';
      a.delay = clipped(number(cond, 'delay'), '媒体延时', e.name ?? '媒体');
      e.animations ??= [];
      e.animations.push(a);
      main.push({ id: crypto.randomUUID(), animationId: a.id, trigger: a.trigger, delay: a.delay });
    }
  }
  if (main.length || sub.length) s.sequences = { version: 1, main, sub };
  // Report rather than silently dropping invalid dependency edges.
  for (const seq of [main, ...sub.map((s) => s.entries)]) {
    const configs = seq.map((r, j) => ({
      ...s.elements.flatMap((e) => e.animations ?? []).find((a) => a.id === r.animationId)!,
      trigger: r.trigger,
      delay: r.delay,
      order: j,
    }));
    const accepted = animationCore.schedule(configs, (m) =>
      report(m + '；冲突引用已移出序列，动画定义保留供修正', undefined, 'unsupported'),
    );
    const valid = new Set(accepted.map((i) => i.a.id));
    for (let i = seq.length - 1; i >= 0; i--) if (!valid.has(seq[i].animationId)) seq.splice(i, 1);
  }
  if (all(timing, 'iterate').length)
    report('逐字/逐词迭代尚未映射；段落目标可独立编辑', undefined, 'unsupported');
  if (!effects.length && children(timing).length)
    report('未识别的时序结构，请人工检查', undefined, 'unsupported');
}

export function exportTiming(
  s: Slide,
  ids: Map<string, number>,
  canvas: { width: number; height: number },
  report: Reporter,
) {
  s = structuredClone(s);
  const subSequences = [...(s.sequences?.sub ?? [])];
  for (const e of s.elements) for (const binding of textInteractionsOf(e)) {
    if (binding.mode !== 'animation' || binding.word || binding.hotspotId || !binding.animationId || binding.animationIds?.length || binding.alternateAnimationId) continue;
    const id = 'pptx-legacy-' + e.id + '-' + binding.animationId;
    const animation = s.elements.flatMap(e => e.animations ?? []).find(a => a.id === binding.animationId);
    if (!animation) continue;
    subSequences.push({ id, name: e.name ?? '点击对象', conflict: 'restart', entries: [{ id, animationId: animation.id, trigger: 'with', delay: animation.delay }] });
    e.eventBindings ??= [];
    e.eventBindings.push({ version: 1, trigger: 'click', actions: [{ type: 'sequence', sequenceId: id }] });
  }
  let next = 3;
  const definitions = s.elements.flatMap((e) => e.animations ?? []).filter((a) => a.enabled);
  const refs =
    s.sequences?.main ??
    definitions
      .filter((a) => !boundAnimationIds(s).has(a.id))
      .sort((a, b) => a.order - b.order)
      .map((a) => ({
        animationId: a.id,
        trigger: a.trigger,
        delay: a.delay,
        duration: a.duration,
      }));
  const effect = (
    ref: { animationId: string; trigger: string; delay: number; duration?: number },
    start = ref.delay,
  ) => {
    const a = definitions.find((a) => a.id === ref.animationId);
    if (!a || !ids.has(a.targetId)) return '';
    const e = s.elements.find((e) => e.id === a.targetId)!,
      target = `<p:tgtEl><p:spTgt spid="${ids.get(a.targetId)}">${a.textParagraph === undefined ? '' : `<p:txEl><p:pRg st="${a.textParagraph}" end="${a.textParagraph}"/></p:txEl>`}</p:spTgt></p:tgtEl>`;
    const behavior = (attrs: string) =>
      `<p:cBhvr additive="base"><p:cTn id="${next++}" dur="${ref.duration ?? a.duration}" fill="hold"/>${target}${attrs ? `<p:attrNameLst>${attrs}</p:attrNameLst>` : ''}</p:cBhvr>`;
    const node = next++;
    let body = '';
    if(a.mediaAction==='popup'){
      report('媒体弹窗动画需在 OpenClass 或导出 HTML 中播放',e.name);
      return '';
    }
    if (a.mediaAction)
      body = `<p:cmd type="call" cmd="${a.mediaAction === 'play' ? 'playFrom(0.0)' : a.mediaAction}">${behavior('')}</p:cmd>`;
    for (const track of a.tracks) {
      const prop = track.property,
        attrName = (
          {
            x: 'ppt_x',
            y: 'ppt_y',
            rotation: 'ppt_r',
            scaleX: 'ppt_w',
            scaleY: 'ppt_h',
            opacity: 'style.opacity',
          } as any
        )[prop];
      if (prop === 'clip') {
        body += `<p:animEffect transition="${a.category === 'exit' ? 'out' : 'in'}" filter="wipe(${({ left: 'right', right: 'left', up: 'down', down: 'up' } as any)[a.direction ?? 'left']})">${behavior('')}</p:animEffect>`;
        report('裁剪轨道按擦除效果近似', e.name);
        continue;
      }
      if (!attrName) {
        report('动画轨道 ' + prop + ' 无对应PPT属性，未导出', e.name, 'unsupported');
        continue;
      }
      const value = (v: number) =>
        prop === 'x'
          ? (v + (a.mode === 'relative' ? e.x : 0) + e.width / 2) / canvas.width
          : prop === 'y'
            ? (v + (a.mode === 'relative' ? e.y : 0) + e.height / 2) / canvas.height
            : prop === 'scaleX'
              ? (v * e.width) / canvas.width
              : prop === 'scaleY'
                ? (v * e.height) / canvas.height
                : v;
      body += `<p:anim calcmode="lin" valueType="num">${behavior(`<p:attrName>${attrName}</p:attrName>`)}<p:tavLst>${track.keys.map((k) => `<p:tav tm="${Math.round(k.time * 100000)}"><p:val><p:fltVal val="${value(k.value)}"/></p:val></p:tav>`).join('')}</p:tavLst></p:anim>`;
      if (
        track.keys.some(
          (k) =>
            (k.easing?.type !== 'linear' && k.easing !== undefined) || k.interpolation === 'hold',
        )
      )
        report('缓动/保持插值按线性关键帧导出', e.name);
    }
    if (!body) return '';
    if (a.category === 'enter')
      body =
        `<p:set>${behavior('<p:attrName>style.visibility</p:attrName>')}<p:to><p:strVal val="visible"/></p:to></p:set>` +
        body;
    return `<p:par><p:cTn id="${node}" presetID="${a.category === 'exit' ? 10 : 1}" presetClass="${{ enter: 'entr', exit: 'exit', path: 'path', emphasis: 'emph' }[a.category]}" presetSubtype="0" grpId="0" fill="${a.end === 'restore' ? 'remove' : 'hold'}" nodeType="${ref.trigger === 'click' ? 'clickEffect' : ref.trigger === 'after' ? 'afterEffect' : 'withEffect'}" repeatCount="${a.repeatForever ? 'indefinite' : a.repeat * 1000}"${a.autoReverse ? ' autoRev="1"' : ''}><p:stCondLst><p:cond delay="${start}"/></p:stCondLst><p:childTnLst>${body}</p:childTnLst></p:cTn></p:par>`;
  };
  function scheduled(entries: typeof refs) {
    const configs = entries.flatMap((r, i) => {
      const a = definitions.find((a) => a.id === r.animationId);
      return a ? [{ ...a, ...r, trigger: r.trigger as 'click' | 'with' | 'after', order: i }] : [];
    });
    return animationCore.schedule(configs, (m) => report(m, undefined, 'unsupported'));
  }
  const groups = new Map<number, string>();
  for (const item of scheduled(refs)) {
    const ref = refs[item.a.order];
    groups.set(item.step, (groups.get(item.step) ?? '') + effect(ref, item.start));
  }
  let body = [...groups]
    .map(
      ([step, g]) =>
        `<p:par><p:cTn id="${next++}" fill="hold"><p:stCondLst><p:cond delay="${step === 0 ? '0' : 'indefinite'}"/></p:stCondLst><p:childTnLst>${`<p:par><p:cTn id="${next++}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${g}</p:childTnLst></p:cTn></p:par>`}</p:childTnLst></p:cTn></p:par>`,
    )
    .join('');
  const main = `<p:seq concurrent="1" nextAc="seek"><p:cTn id="2" dur="indefinite" nodeType="mainSeq"><p:childTnLst>${body}</p:childTnLst></p:cTn><p:prevCondLst><p:cond evt="onPrev" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:prevCondLst><p:nextCondLst><p:cond evt="onNext" delay="0"><p:tgtEl><p:sldTgt/></p:tgtEl></p:cond></p:nextCondLst></p:seq>`;
  body = '';
  for (const seq of subSequences) {
    const bindings = s.elements.flatMap((e) =>
      (e.eventBindings ?? [])
        .filter(
          (b) =>
            b.trigger === 'click' &&
            !b.word &&
            b.actions.some((a) => a.type === 'sequence' && a.sequenceId === seq.id),
        )
        .map((b) => ({ e, b })),
    );
    for (const { e, b } of bindings) {
      if (b.condition || (b.rounds?.length ?? 0) > 1) {
        report('条件或多轮触发器按首次点击序列导出', e.name);
      }
      if (!ids.has(e.id)) continue;
      let triggerBody = scheduled(seq.entries)
        .map((item) => effect(seq.entries[item.a.order], item.start))
        .join('');
      for (let level = 0; level < 2; level++)
        triggerBody = `<p:par><p:cTn id="${next++}" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst><p:childTnLst>${triggerBody}</p:childTnLst></p:cTn></p:par>`;
      body += `<p:seq concurrent="1" nextAc="seek"><p:cTn id="${next++}" restart="whenNotActive" fill="hold" nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="${ids.get(e.id)}"/></p:tgtEl></p:cond></p:stCondLst><p:childTnLst>${triggerBody}</p:childTnLst></p:cTn></p:seq>`;
    }
  }
  // WPS expects click-group -> timing-group -> effects, as in its native writer.
  // Build records keep the effect group editable in native animation panes.
  const buildTargets = [
    ...new Set(definitions.filter((a) => ids.has(a.targetId)).map((a) => a.targetId)),
  ];
  const builds = buildTargets
    .map((id) => `<p:bldP spid="${ids.get(id)}" grpId="0" animBg="1"/>`)
    .join('');
  return definitions.length
    ? `<p:timing><p:tnLst><p:par><p:cTn id="1" dur="indefinite" restart="never" nodeType="tmRoot"><p:childTnLst>${main}${body}</p:childTnLst></p:cTn></p:par></p:tnLst>${builds ? `<p:bldLst>${builds}</p:bldLst>` : ''}</p:timing>`
    : '';
}
