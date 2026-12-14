import type { animationKernel, AnimationConfig, Property } from './animationCore.js';
/** Same DOM evaluator in editor preview and exported HTML. */
export function createAnimationPlayer(
  scene: HTMLElement,
  core: ReturnType<typeof animationKernel>,
  report: (s: string) => void = () => {},
  reduced = () => false,
  onChange: () => void = () => {},
  deferStart = false,
) {
  const nodes = new Map<string, HTMLElement>(),
    original = new Map<string, string>(),
    bases = new Map<string, { x: number; y: number; rotation: number; opacity: number }>();
  const list: AnimationConfig[] = [];
  const paragraphTargets = new Map<string, string>();
  const textTargets = new Map<string, (progress:number|null)=>void>();
  const textRanges = new Map<string,string>();
  const textCleanup: (()=>void)[] = [];
  // Wrap only selected text nodes. Existing rich text, line breaks and interaction nodes stay in place.
  function prepareText(n:HTMLElement,a:AnimationConfig) {
    const fx=a.textEffect!;
    const blocks=Array.from(n.querySelectorAll<HTMLElement>('[data-paragraph-text]'));
    const text=blocks.map(b=>b.textContent??'').join('\n');
    if (!text.length) return;
    let start=fx.range?.start??0;
    const selected=fx.range?.text??text;
    if (!text.startsWith(selected,start)) {
      start=text.indexOf(selected);
      if(start<0 || text.indexOf(selected,start+1)>=0){report('文字已修改，无法定位动画选区：'+a.name);return;}
    }
    const end=start+selected.length, typing=fx.kind==='words'||fx.kind==='characters';
    const boundaries:number[]=[];
    if(typing){
      const Segmenter=(Intl as any).Segmenter;
      if(Segmenter){
        const segments=new Segmenter('zh',{granularity:fx.kind==='words'?'word':'grapheme'}).segment(selected);
        for(const s of segments)boundaries.push(start+s.index+s.segment.length);
      }else{
        let pos=start;
        for(const part of (fx.kind==='words'?selected.match(/[A-Za-z0-9]+|\s+|[^\s]/gu)??[]:Array.from(selected)))boundaries.push(pos+=part.length);
      }
    }else boundaries.push(end);
    const spans:{node:HTMLSpanElement;unit:number}[]=[];
    let base=0, unit=0;
    for(const block of blocks){
      const walker=document.createTreeWalker(block,NodeFilter.SHOW_TEXT);
      const leaves:Text[]=[];
      for(let leaf=walker.nextNode();leaf;leaf=walker.nextNode())leaves.push(leaf as Text);
      for(const leaf of leaves){
        const raw=leaf.data,left=Math.max(base,start),right=Math.min(base+raw.length,end);
        if(left<right){
          const frag=document.createDocumentFragment();
          frag.append(raw.slice(0,left-base));
          let pos=left;
          while(pos<right){
            while(boundaries[unit]<=pos)unit++;
            const stop=Math.min(right,boundaries[unit]), span=document.createElement('span');
            span.dataset.textFx=a.id;span.textContent=raw.slice(pos-base,stop-base);
            frag.append(span);spans.push({node:span,unit});pos=stop;
          }
          frag.append(raw.slice(right-base));leaf.replaceWith(frag);
        }
        base+=raw.length;
      }
      base++;
    }
    if(!spans.length)return;
    const marker=document.createElement('span');blocks[0].append(marker);
    const key=n.dataset.object+':text:'+a.id;
    textRanges.set(key,JSON.stringify([n.dataset.object,start,end]));
    nodes.set(key,marker); original.set(key,'');
    bases.set(key,{x:0,y:0,rotation:0,opacity:1});
    const color=a.color??'#d43b30';
    const rgb=[1,3,5].map(offset=>parseInt(color.slice(offset,offset+2),16));
    const modernColor=typeof CSS!=='undefined' && CSS.supports('color','color-mix(in srgb, red, currentColor)');
    const baseColors=new Map<HTMLSpanElement,number[]>();
    if(fx.kind==='ink'&&!modernColor){
      for(const {node} of spans){
        const original=getComputedStyle(node).color.match(/[\d.]+/g);
        baseColors.set(node,original?.slice(0,3).map(Number)??[0,0,0]);
      }
    }
    let previous:number|null=null;
    textTargets.set(key,(progress)=>{
      const p=typing&&progress!==null?Math.floor(progress*boundaries.length):progress;
      if(p===previous)return;
      const prior=previous;previous=p;
      for(const {node,unit:i} of spans){
        if(p===null){node.removeAttribute('style');continue;}
        if(typing){if(prior===null || (i<prior)!==(i<p))node.style.opacity=i<p?'1':'0';continue;}
        const tint='rgba('+rgb.join(',')+','+p+')';
        if(fx.kind==='ink'){
          if(modernColor)node.style.color='color-mix(in srgb, '+color+' '+(p*100)+'%, currentColor)';
          else{
            const base=baseColors.get(node)!;
            node.style.color='rgb('+rgb.map((v,i)=>Math.round(base[i]+(v-base[i])*p)).join(',')+')';
          }
        }
        else if(fx.kind==='highlight')node.style.backgroundColor=tint;
        else if(fx.kind==='enlarge')node.style.fontSize=(1+p*((fx.scale??1.35)-1))+'em';
        else if(fx.kind==='fade')node.style.opacity=String(p);
        else{
          node.style.textDecorationLine='underline';
          node.style.textDecorationStyle=fx.kind==='underline'?'solid':fx.kind==='double'?'double':'wavy';
          node.style.textDecorationColor=tint;
        }
      }
    });
    textCleanup.push(()=>{marker.remove();for(const {node} of spans)node.replaceWith(...Array.from(node.childNodes));});
    return key;
  }
  scene.querySelectorAll<HTMLElement>('[data-object]').forEach((n) => {
    if (
      n.closest('[data-component]') &&
      n.closest('[data-component]') !== scene &&
      n.closest('[data-component]') !== n
    )
      return;
    if (n.dataset.animations === '[]') return;
    const id = n.dataset.object!;
    nodes.set(id, n);
    original.set(id, n.getAttribute('style') ?? '');
    try {
      bases.set(id, JSON.parse(n.dataset.base!));
      const parsed = JSON.parse(n.dataset.animations ?? '[]');
      if (Array.isArray(parsed))
        for (const a of parsed) {
          if (a && a.targetId === id) {
            if(a.textEffect){
              const key=prepareText(n,a);
              if(key){paragraphTargets.set(a.id,key);list.push({...a,targetId:key});}
            } else if (a.textParagraph !== undefined) {
              const part = n.querySelector<HTMLElement>(
                '[data-paragraph="' + a.textParagraph + '"]',
              );
              if (!part) {
                report('动画段落不存在，已跳过');
                continue;
              }
              const key = id + ':paragraph:' + a.textParagraph;
              nodes.set(key, part);
              original.set(key, part.getAttribute('style') ?? '');
              bases.set(key, { x: bases.get(id)!.x, y: bases.get(id)!.y, rotation: 0, opacity: 1 });
              paragraphTargets.set(a.id, key);
              list.push({ ...a, targetId: key });
            } else list.push(a);
          } else report('动画目标不匹配，已跳过');
        }
    } catch {
      report('动画数据无法读取，保留基础显示');
    }
  });
  // Routing is per animation: only bound IDs leave the ordinary timeline.
  const bindings: { targetId: string; animationId: string }[] = [];
  const initialEntries = new Set<string>();
  const initialSequences = new Set<string>();
  scene.querySelectorAll<HTMLElement>('[data-click-behavior]').forEach((n) => {
    try {
      const data = JSON.parse(n.dataset.clickBehavior!);
      for (const b of Array.isArray(data) ? data : [data])
        if (b.mode === 'animation') {
          bindings.push(b);
          initialEntries.add(b.animationIds?.[0] ?? b.animationId);
          for (const id of b.animationIds ?? [])
            bindings.push({ targetId: b.targetId, animationId: id });
          if (b.alternateAnimationId)
            bindings.push({ targetId: b.targetId, animationId: b.alternateAnimationId });
        }
    } catch {
      report('动画触发器无法读取');
    }
  });
  for (const attribute of [
    'mediaEnd',
    'triggerActions',
    'dropActions',
    'eventActions',
    'eventBindings',
  ] as const)
    scene
      .querySelectorAll<HTMLElement>(
        '[data-media-end],[data-trigger-actions],[data-drop-actions],[data-event-actions],[data-event-bindings]',
      )
      .forEach((n) => {
        if (!n.dataset[attribute]) return;
        try {
          const cfg = JSON.parse(n.dataset[attribute]!);
          for (const c of Array.isArray(cfg) ? cfg : [cfg])
            for (const a of c.rounds?.[0] ?? c.actions ?? [])
              if (a.type === 'sequence') initialSequences.add(a.sequenceId);
          for (const a of (Array.isArray(cfg) ? cfg : [cfg]).flatMap((c) => [
            ...(c.actions ?? []),
            ...(c.rounds ?? []).flat(),
          ])) {
            if (a.type === 'animation') {
              initialEntries.add(a.animationIds[0]);
              for (const id of a.animationIds)
                bindings.push({ targetId: a.targetId, animationId: id });
            }
          }
        } catch {
          report('媒体结束动画无法读取');
        }
      });
  scene.querySelectorAll<HTMLElement>('[data-component]').forEach((n) => {
    try {
      const data = JSON.parse(n.dataset.component!);
      if (!data.definition?.requiredCapabilities?.includes('panorama.v1')) return;
      for (const s of data.values?.tour?.scenes ?? [])
        for (const h of (s.hotspots ?? []).flatMap((hotspot:any)=>hotspot.events?.length?hotspot.events:[hotspot])) {
          if (h.action === 'animation' && h.targetId && h.animationId) {
            bindings.push({ targetId: h.targetId, animationId: h.animationId });
            initialEntries.add(h.animationId);
          }
        }
    } catch {
      report('全景动画触发器无法读取');
    }
  });
  for (const b of bindings) b.targetId = paragraphTargets.get(b.animationId) ?? b.targetId;
  const sequences = JSON.parse(scene.dataset.sequences ?? 'null') as
    import('./sequences.js').SequenceSet | null;
  const sequenceMembers = new Map<string, { id: string; start: number; end: number }[]>();
  const sequenceTimers = new Map<string, ReturnType<typeof setTimeout>[]>();
  const sequenceQueues = new Map<string, number>();
  if (sequences)
    for (const seq of sequences.sub) {
      const configs = seq.entries.flatMap((r, i) => {
        const original = list.find((a) => a.id === r.animationId);
        return original
          ? [
              {
                ...original,
                id: 'sequence-entry:' + seq.id + ':' + r.id,
                trigger: i === 0 ? ('click' as const) : r.trigger,
                delay: r.delay,
                duration: r.duration ?? original.duration,
                order: i,
              },
            ]
          : [];
      });
      const scheduled = core.schedule(configs, report);
      sequenceMembers.set(
        seq.id,
        scheduled.map((i) => ({
          id: i.a.id,
          start: i.start,
          end: i.a.repeatForever ? Infinity : i.end,
        })),
      );
      for (const item of scheduled) {
        const a = { ...item.a, delay: 0 };
        list.push(a);
        bindings.push({ targetId: a.targetId, animationId: a.id });
      }
      const seen = new Set<string>();
      for (const item of scheduled) {
        if (
          initialSequences.has(seq.id) &&
          !seen.has(textRanges.get(item.a.targetId)??item.a.targetId) &&
          item.a.category === 'enter'
        )
          initialEntries.add(item.a.id);
        seen.add(textRanges.get(item.a.targetId)??item.a.targetId);
      }
    }
  const controlled = new Set(bindings.map((b) => b.animationId));
  const triggered = new Map<
    string,
    {
      a: AnimationConfig;
      time: number;
      started: number;
      running: boolean;
      end: number;
      activation: number;
    }
  >();
  for (const a of list)
    if (bindings.some((b) => b.animationId === a.id && b.targetId === a.targetId)) {
      const item = core.schedule([{ ...a, trigger: 'click' }], report)[0];
      if (item)
        triggered.set(a.id, {
          a,
          time: -0.001,
          started: 0,
          running: false,
          end: a.repeatForever ? Infinity : item.end,
          activation: 0,
        });
    }
  let triggerRaf = 0;
  const schedule = core.schedule(
    sequences
      ? sequences.main.flatMap((r, i) => {
          const a = list.find((a) => a.id === r.animationId);
          return a
            ? [
                {
                  ...a,
                  id: 'main-reference:' + r.id,
                  trigger: r.trigger,
                  delay: r.delay,
                  duration: r.duration ?? a.duration,
                  order: i,
                },
              ]
            : [];
        })
      : list.filter((a) => !controlled.has(a.id)),
    report,
  );
  const initialOrdinaryEntries = new Set<string>();
  const seenTargets = new Set<string>();
  for (const { a } of schedule) {
    const range=textRanges.get(a.targetId)??a.targetId;
    if (!seenTargets.has(range) && a.category === 'enter') initialOrdinaryEntries.add(a.id);
    seenTargets.add(range);
  }
  for (const id of initialEntries) {
    const a = list.find((a) => a.id === id);
    if (a && seenTargets.has(textRanges.get(a.targetId)??a.targetId)) initialEntries.delete(id);
  }
  let offset = 0;
  const groups = [...new Set(schedule.map((i) => i.step))]
    .sort((a, b) => a - b)
    .map((step) => {
      const members = schedule.filter((i) => i.step === step),
        duration = Math.max(0, ...members.map((i) => i.end));
      const group = { step, start: offset, end: offset + duration, members };
      offset += duration;
      return group;
    });
  const duration = offset;
  const completedLoops = new Set<string>();
  const looping = () =>
    !reduced() &&
    !!groups[groupIndex]?.members.some(
      (i) => i.a.repeatForever && !completedLoops.has(i.a.id) && !suppressed.has(i.a.id),
    );
  let position = 0,
    raf = 0,
    playing = false,
    previousTime = 0,
    limit = 0,
    groupIndex = -1;
  let activationClock = 0,
    currentCap = -1;
  const pageActivations = new Map<string, number>();
  const suppressed = new Set<string>();
  const checkedActivations = new Map<string, number>();
  const mediaHistory: { id: string; media: HTMLMediaElement; time: number; paused: boolean }[] = [];
  function restoreMedia(ids?: Set<string>) {
    for (let i = mediaHistory.length - 1; i >= 0; i--) {
      const entry = mediaHistory[i];
      if (ids && !ids.has(entry.id)) continue;
      entry.media.pause();
      try {
        entry.media.currentTime = entry.time;
      } catch {}
      if (!entry.paused)
        void entry.media.play().catch(() => report('媒体恢复播放失败，请点击播放控件'));
      mediaHistory.splice(i, 1);
    }
  }
  const warnings = new Set<string>();
  const warn = (s: string) => {
    if (!warnings.has(s)) {
      warnings.add(s);
      report(s);
    }
  };
  function restore() {
    nodes.forEach((n, id) => {
      n.setAttribute('style', original.get(id)!);
      if (n.dataset.dragTranslate) n.style.translate = n.dataset.dragTranslate;
      if (n.dataset.dragLayer) n.style.zIndex = n.dataset.dragLayer;
      n.inert = false;
    });
  }
  function draw(time: number, cap = Infinity) {
    currentCap = cap;
    restore();
    const values = new Map<string, Partial<Record<Property, number>>>(),
      modes = new Map<string, Record<string, string>>(),
      colors = new Map<string, string>(),
      directions = new Map<string, string>(),
      hidden = new Map<string, boolean>();
    const textProgress=new Map<string,number>();
    const contributions: {
      a: AnimationConfig;
      time: number;
      start: number;
      end: number;
      activation: number;
    }[] = [];
    for (const [gi, group] of groups.entries())
      for (const item of group.members) {
        const { a } = item,
          start = group.start + item.start,
          end =
            a.repeatForever && !completedLoops.has(a.id) && !reduced()
              ? Infinity
              : group.start + item.end;
        if (time < start || gi > cap) {
          if (initialOrdinaryEntries.has(a.id)) hidden.set(a.targetId, true);
          continue;
        }
        if (!pageActivations.has(a.id)) pageActivations.set(a.id, ++activationClock);
        contributions.push({ a, time, start, end, activation: pageActivations.get(a.id)! });
      }
    for (const r of triggered.values()) {
      if (r.time < r.a.delay) {
        if (r.a.category === 'enter' && initialEntries.has(r.a.id)) hidden.set(r.a.targetId, true);
        continue;
      }
      if (!r.activation) r.activation = ++activationClock;
      contributions.push({
        a: r.a,
        time: r.time,
        start: r.a.delay,
        end: r.end,
        activation: r.activation,
      });
    }
    // Layer by actual activation, not by whether the animation has a trigger.
    // A restoring effect releases its properties to earlier held results.
    const parentUnavailable = (n: HTMLElement) => {
      const parent = n.closest<HTMLElement>('[data-object]');
      return (
        !!parent &&
        parent !== n &&
        (hidden.get(parent.dataset.object!) === true ||
          !!parent.hidden ||
          parent.style.display === 'none' ||
          parent.style.visibility === 'hidden' ||
          parent.dataset.interactionHidden === 'true')
      );
    };
    const unavailable = (id: string) => {
      const n = nodes.get(id)!;
      return (
        parentUnavailable(n) ||
        hidden.get(id) === true ||
        n.hidden ||
        n.style.display === 'none' ||
        n.style.visibility === 'hidden' ||
        n.dataset.interactionHidden === 'true'
      );
    };
    for (const { a, time, start, end, activation } of contributions.sort(
      (a, b) => a.activation - b.activation,
    )) {
      const id = a.targetId;
      if (!nodes.has(id)) continue;
      if (suppressed.has(a.id)) continue;
      // A hidden target cannot silently accumulate a path/emphasis result.
      // Entrance effects are the explicit way to make a target visible again.
      const firstSample = checkedActivations.get(a.id) !== activation;
      checkedActivations.set(a.id, activation);
      if (
        firstSample &&
        (nodes.get(id)!.hidden ||
          nodes.get(id)!.style.display === 'none' ||
          (a.category !== 'enter' && unavailable(id)))
      ) {
        suppressed.add(a.id);
        const r = triggered.get(a.id);
        if (r) r.running = false;
        continue;
      }
      if (firstSample && a.mediaAction) {
        const media = nodes.get(id)!.querySelector<HTMLMediaElement>('audio:not([data-skin-media]),video:not([data-skin-media])');
        if(a.mediaAction==='popup'){
          const node=nodes.get(id)!;
          const source=media ?? node.querySelector<HTMLImageElement>('.image-window img');
          if(source)node.dispatchEvent(new CustomEvent('openclass-popup',{bubbles:true,detail:{type:'media',resource:Number(source.dataset.resource),src:source.src.startsWith('data:')?source.src:undefined,popup:a.popup}}));
        }else if (media) {
          mediaHistory.push({ id: a.id, media, time: media.currentTime, paused: media.paused });
          if (a.mediaAction === 'play')
            void media.play().catch(() => report('媒体播放失败，请检查素材或点击播放控件'));
          else {
            media.pause();
            if (a.mediaAction === 'stop') media.currentTime = 0;
          }
        }
      }
      if (a.category === 'enter') {
        hidden.set(id, false);
        if (firstSample) delete nodes.get(id)!.dataset.interactionHidden;
      }
      if (a.category === 'exit' && time >= end) hidden.set(id, true);
      if (time >= end && a.end === 'restore') continue;
      const cycle = a.duration * (a.autoReverse ? 2 : 1);
      const phase = ((time - start) % cycle) / a.duration;
      const progress =
        reduced() || time >= end
          ? a.autoReverse
            ? 0
            : 1
          : a.autoReverse && phase > 1
            ? 2 - phase
            : phase;
      if(a.textEffect){textProgress.set(id,progress);continue;}
      const v = core.sample(a, progress, warn);
      values.set(id, { ...values.get(id), ...v });
      modes.set(id, {
        ...modes.get(id),
        ...Object.fromEntries(Object.keys(v).map((k) => [k, a.mode])),
      });
      if (v.color !== undefined || v.glow !== undefined) colors.set(id, a.color ?? '#ff8800');
      if (v.clip !== undefined) directions.set(id, a.direction ?? 'left');
    }
    // Another timeline may hide the object while this effect is still running.
    for (const { a, time, end } of contributions) {
      if (a.category !== 'enter' && time < end && unavailable(a.targetId)) {
        suppressed.add(a.id);
        const r = triggered.get(a.id);
        if (r) r.running = false;
      }
    }
    for(const [key,paint] of textTargets)paint(hidden.get(key)?0:textProgress.get(key)??null);
    nodes.forEach((n, id) => {
      if (hidden.has(id) || n.dataset.interactionHidden !== undefined || parentUnavailable(n)) {
        const hide =
          parentUnavailable(n) || hidden.get(id) === true || n.dataset.interactionHidden === 'true';
        n.style.visibility = hide ? 'hidden' : 'visible';
        n.inert = hide;
      }
      const v = values.get(id);
      if (!v) return;
      const b = bases.get(id)!,
        m = modes.get(id)!;
      const x = (v.x ?? (m.x === 'absolute' ? b.x : 0)) - (m.x === 'absolute' ? b.x : 0),
        y = (v.y ?? (m.y === 'absolute' ? b.y : 0)) - (m.y === 'absolute' ? b.y : 0),
        rotation =
          v.rotation === undefined
            ? b.rotation
            : m.rotation === 'absolute'
              ? v.rotation
              : b.rotation + v.rotation;
      n.style.transform =
        'translate(' +
        x +
        'px,' +
        y +
        'px) rotate(' +
        rotation +
        'deg) scale(' +
        (v.scaleX ?? 1) +
        ',' +
        (v.scaleY ?? 1) +
        ')';
      n.style.opacity = String(
        v.opacity === undefined
          ? b.opacity
          : m.opacity === 'absolute'
            ? v.opacity
            : b.opacity * v.opacity,
      );
      if (v.blur !== undefined || v.glow !== undefined)
        n.style.filter =
          'blur(' +
          Math.max(0, v.blur ?? 0) +
          'px) drop-shadow(0 0 ' +
          Math.max(0, v.glow ?? 0) +
          'px ' +
          (colors.get(id) ?? '#ff8800') +
          ')';
      if (v.clip !== undefined) {
        const c = Math.max(0, Math.min(100, v.clip)),
          d = directions.get(id);
        n.style.clipPath =
          'inset(' +
          (d === 'down' ? c : 0) +
          '% ' +
          (d === 'left' ? c : 0) +
          '% ' +
          (d === 'up' ? c : 0) +
          '% ' +
          (d === 'right' ? c : 0) +
          '%)';
      }
      if (v.color !== undefined) {
        const mix = Math.max(0, Math.min(1, v.color));
        n.style.backgroundColor =
          'color-mix(in srgb, ' +
          (colors.get(id) ?? '#ff8800') +
          ' ' +
          mix * 100 +
          '%, ' +
          (n.style.backgroundColor || 'transparent') +
          ')';
      }
    });
  }
  function pause() {
    playing = false;
    cancelAnimationFrame(raf);
    raf = 0;
    onChange();
  }
  function seek(ms: number) {
    pause();
    restoreMedia();
    pageActivations.clear();
    suppressed.clear();
    checkedActivations.clear();
    position = Math.max(0, Math.min(duration, ms));
    draw(position);
  }
  function tick(now: number) {
    if (!playing) return;
    position = looping()
      ? position + now - previousTime
      : Math.min(limit, position + now - previousTime);
    previousTime = now;
    draw(position, groupIndex < 0 ? Infinity : groupIndex);
    if (position >= limit && !looping()) {
      pause();
      return;
    }
    raf = requestAnimationFrame(tick);
  }
  function play(all = true) {
    pause();
    if (all) groupIndex = -1;
    limit = all ? duration : (groups[groupIndex]?.end ?? 0);
    if (position >= limit) return;
    playing = true;
    previousTime = performance.now();
    raf = requestAnimationFrame(tick);
  }
  function instant(a: AnimationConfig) {
    return !!a.mediaAction || (
      ['appear', 'disappear'].includes(a.presetId ?? '') &&
      a.tracks.every(t => t.keys.every(k => k.value === t.keys[0]?.value))
    );
  }
  function advance() {
    if (playing) {
      for (const i of groups[groupIndex]?.members ?? [])
        if (i.a.repeatForever) completedLoops.add(i.a.id);
      pause();
      position = limit;
      draw(position, groupIndex);
      return true;
    }
    const next = groups[groupIndex + 1];
    if (!next) return false;
    groupIndex++;
    position = next.start;
    draw(position, groupIndex);
    // Appearance/disappearance have no transition to wait for. A second click
    // must advance to the next step, rather than merely finish an invisible timer.
    if (
      next.members.every(
        (i) =>
          instant(i.a) &&
          i.a.delay === 0 &&
          i.a.repeat === 1,
      )
    ) {
      position = next.end;
      draw(position, groupIndex);
      return true;
    }
    play(false);
    return true;
  }
  function retreat() {
    if (groupIndex < 0) return false;
    pause();
    groupIndex--;
    restoreMedia(
      new Set(groups.slice(groupIndex + 1).flatMap((g) => g.members.map((i) => i.a.id))),
    );
    for (const group of groups.slice(groupIndex + 1))
      for (const { a } of group.members) {
        completedLoops.delete(a.id);
        pageActivations.delete(a.id);
        checkedActivations.delete(a.id);
        suppressed.delete(a.id);
      }
    position = groups[groupIndex]?.end ?? 0;
    limit = position;
    draw(groupIndex < 0 ? -0.001 : position, groupIndex);
    onChange();
    return true;
  }
  function triggerTick(now: number) {
    let running = false;
    for (const r of triggered.values())
      if (r.running) {
        r.time =
          reduced() ||
          (instant(r.a) &&
            r.a.delay === 0 &&
            r.a.repeat === 1)
            ? Number.isFinite(r.end)
              ? r.end
              : r.a.delay + r.a.duration
            : Math.min(r.end, now - r.started);
        r.running = !reduced() && r.time < r.end;
        running ||= r.running;
      }
    draw(position, currentCap);
    triggerRaf = running ? requestAnimationFrame(triggerTick) : 0;
  }
  function trigger(id: string, restart = false, sequenceEntry = false) {
    if (id.startsWith('sequence:')) return playSequence(id.slice(9));
    const r = triggered.get(id);
    if (
      !r ||
      (!sequenceEntry &&
        [...triggered.values()].some((v) => v.a.targetId === r.a.targetId && v.running))
    )
      return false;
    if (restart) {
      triggered.forEach((v) => {
        if (v.a.targetId === r.a.targetId) {
          v.time = -0.001;
          v.running = false;
          v.activation = 0;
          suppressed.delete(v.a.id);
        }
      });
      draw(position, currentCap);
    }
    const target = nodes.get(r.a.targetId)!,
      style = getComputedStyle(target);
    if (
      target.hidden ||
      style.display === 'none' ||
      (r.a.category !== 'enter' && style.visibility === 'hidden')
    )
      return false;
    // Keep results in activation order so later entrance/exit effects win.
    triggered.delete(id);
    triggered.set(id, r);
    suppressed.delete(id);
    r.activation = 0;
    r.time = 0;
    r.started = performance.now();
    r.running = true;
    cancelAnimationFrame(triggerRaf);
    triggerTick(r.started);
    return true;
  }
  function clearSequence(id: string) {
    for (const timer of sequenceTimers.get(id) ?? []) clearTimeout(timer);
    sequenceTimers.delete(id);
    for (const entry of sequenceMembers.get(id) ?? []) {
      const r = triggered.get(entry.id);
      if (r) {
        r.running = false;
        r.time = -0.001;
        r.activation = 0;
        suppressed.delete(entry.id);
      }
    }
  }
  function playSequence(id: string): boolean {
    const seq = sequences?.sub.find((s) => s.id === id),
      entries = sequenceMembers.get(id);
    if (!seq || !entries?.length) return false;
    if (sequenceTimers.has(id)) {
      if (seq.conflict === 'ignore') return false;
      if (seq.conflict === 'queue') {
        sequenceQueues.set(id, Math.min(32, (sequenceQueues.get(id) ?? 0) + 1));
        return true;
      }
    }
    clearSequence(id);
    draw(position, currentCap);
    const timers: ReturnType<typeof setTimeout>[] = [];
    sequenceTimers.set(id, timers);
    for (const entry of entries)
      timers.push(
        setTimeout(
          () => {
            if (sequenceTimers.has(id)) trigger(entry.id, false, true);
          },
          reduced() ? 0 : entry.start,
        ),
      );
    if (reduced() || entries.every((e) => Number.isFinite(e.end)))
      timers.push(
        setTimeout(
          () => {
            sequenceTimers.delete(id);
            const queued = sequenceQueues.get(id) ?? 0;
            if (queued > 0) {
              sequenceQueues.set(id, queued - 1);
              playSequence(id);
            }
          },
          reduced() ? 20 : Math.max(...entries.map((e) => e.end)) + 30,
        ),
      );
    return true;
  }
  function clearSequences() {
    for (const id of sequenceTimers.keys()) clearSequence(id);
    sequenceQueues.clear();
  }
  function reset(startAutomatically = true) {
    clearSequences();
    completedLoops.clear();
    restoreMedia();
    activationClock = 0;
    pageActivations.clear();
    suppressed.clear();
    checkedActivations.clear();
    cancelAnimationFrame(triggerRaf);
    triggerRaf = 0;
    triggered.forEach((r) => {
      r.time = -0.001;
      r.running = false;
      r.activation = 0;
    });
    pause();
    position = 0;
    groupIndex = -1;
    draw(-0.001, -1);
    if (startAutomatically && groups[0]?.step === 0) advance();
  }
  function stopLoops() {
    for (const [gi, group] of groups.entries())
      for (const { a, start } of group.members)
        if (gi <= currentCap && position >= group.start + start && a.repeatForever)
          completedLoops.add(a.id);
    for (const [id, entries] of sequenceMembers)
      if (entries.some((e) => !Number.isFinite(e.end))) {
        clearSequence(id);
        sequenceQueues.delete(id);
      }
    for (const r of triggered.values())
      if (r.a.repeatForever) {
        r.running = false;
        r.time = -0.001;
        r.activation = 0;
      }
    if (position >= limit) {
      position = limit;
      pause();
    }
    draw(position, currentCap);
    onChange();
  }
  function dispose(preserveBackground = false) {
    clearSequences();
    for (const entry of mediaHistory)
      if (!preserveBackground || entry.media.dataset.backgroundAudio !== 'true')
        entry.media.pause();
    mediaHistory.length = 0;
    cancelAnimationFrame(triggerRaf);
    triggerRaf = 0;
    pause();
    restore();
    for(const undo of textCleanup.reverse())undo();
  }
  reset(!deferStart);
  return {
    seek,
    stopLoops,
    isRunning: (id: string) =>
      id.startsWith('sequence:')
        ? sequenceTimers.has(id.slice(9))
        : (triggered.get(id)?.running ?? false),
    trigger,
    play,
    pause,
    reset,
    dispose,
    advance,
    retreat,
    duration,
    get position() {
      return position;
    },
    get playing() {
      return playing;
    },
    get pending() {
      return playing || groupIndex < groups.length - 1;
    },
    get canRetreat() {
      return groupIndex >= 0;
    },
  };
}
