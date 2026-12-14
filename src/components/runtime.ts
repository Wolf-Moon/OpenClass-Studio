import {mountVideoSubtitles} from './videoSubtitles.js';
import { componentDataKernel, type DataExpression } from './data.js';
import { configurePopup } from '../popup.js';
import type { ComponentDefinition, ComponentAction, Hotspot } from './model.js';
import type { createAnimationPlayer } from '../animationPlayer.js';
import type { animationKernel } from '../animationCore.js';
/** Serialized into offline HTML. All code belongs to the host, all component input remains JSON. */
export function mountComponents(
  scene: HTMLElement,
  navigate: (id: string) => void,
  makePlayer: typeof createAnimationPlayer,
  core: ReturnType<typeof animationKernel>,
  mountPano?: any,
  resources?: string[],
  panoramaActions?: {
    readHostVariable?: (name: string) => unknown;
    triggerAnimation?: (id: string) => boolean;
    animationRunning?: (id:string)=>boolean;
    popupPage?: (id: string, host: HTMLElement) => (() => void) | undefined;
  },
  popupUI: typeof configurePopup = configurePopup,
  dataKernel: typeof componentDataKernel = componentDataKernel,
  subtitlePlayer=mountVideoSubtitles,
) {
  const disposers: (() => void)[] = [];
  scene.querySelectorAll<HTMLElement>('[data-component]').forEach((root) => {
    const data = JSON.parse(root.dataset.component!) as {
      definition: ComponentDefinition;
      values: Record<string, unknown>;
      panoramaResources?: Record<string, number>;
    };
    const d = data.definition,
      values = data.values,
      nodes = new Map<string, HTMLElement>();
    if(d.requiredCapabilities?.includes('subtitles.v1')){
      disposers.push(subtitlePlayer(scene,root,values));
      return;
    }
    if (d.requiredCapabilities?.includes('panorama.v1') && mountPano) {
      const assets = Object.fromEntries(
        Object.entries(data.panoramaResources ?? {}).map(([id, index]) => [id, resources![index]]),
      );
      const controller = mountPano(
        root.querySelector('[data-panorama-host]'),
        values.tour,
        assets,
        navigate,
        panoramaActions,
      );
      disposers.push(() => controller.dispose());
      return;
    }
    root.querySelectorAll<HTMLElement>('[data-local]').forEach((n) => {
      if (
        n.closest('[data-component]') === root ||
        (n.matches('[data-component]') && n.parentElement?.closest('[data-component]') === root)
      )
        nodes.set(n.dataset.local!, n);
    });
    const textNode = (n: HTMLElement) => {
      const existing = n.querySelector<HTMLElement>(
        '[data-paragraph-text],:scope > [data-skin-content]',
      );
      if (existing) return existing;
      if (!n.querySelector(':scope > [data-skin-media]')) return n;
      const content = document.createElement('span');
      content.dataset.skinContent = '';
      for (const child of Array.from(n.childNodes))
        if (!(child instanceof HTMLElement && child.hasAttribute('data-skin-media')))
          content.append(child);
      n.append(content);
      return content;
    };
    const originals = new Map([...nodes].map(([id, n]) => [id, n.getAttribute('style') ?? '']));
    let state = d.initialState,
      players: ReturnType<typeof makePlayer>[] = [];
    const stop = () => {
      players.forEach((p) => p.dispose());
      players = [];
    };
    const applyState = (id: string) => {
      const s = d.states.find((s) => s.id === id);
      if (!s) return;
      stop();
      state = id;
      for (const [key, style] of originals) nodes.get(key)!.setAttribute('style', style);
      for (const o of s.overrides) {
        const n = nodes.get(o.elementId);
        if (!n) continue;
        const key =
          o.path === 'visible'
            ? 'display'
            : o.path === 'props.fill'
              ? 'background'
              : o.path === 'props.color'
                ? 'color'
                : undefined;
        if (key)
          n.style[key] = o.path === 'visible' ? (o.value ? 'block' : 'none') : String(o.value);
      }
    };
    let eventDepth = 0;
    const emitTimer = (event: string, timerId: string, seconds?: number) => {
      if (eventDepth >= 8) return;
      eventDepth++;
      try {
        for (const r of d.interactions.filter(
          (r) =>
            r.source.event === event &&
            r.source.timerId === timerId &&
            (r.source.remainingAtMost === undefined ||
              (seconds !== undefined && seconds <= r.source.remainingAtMost)) &&
            (r.source.remainingAtLeast === undefined ||
              (seconds !== undefined && seconds >= r.source.remainingAtLeast)) &&
            (event !== 'timerThreshold' || r.source.remainingSeconds === seconds),
        ))
          run(r.actions, r.condition);
      } finally {
        eventDepth--;
      }
    };
    let audioContext: AudioContext | undefined;
    const sounds = new Set<HTMLAudioElement>();
    disposers.push(() => {
      sounds.forEach((a) => {
        a.pause();
        a.removeAttribute('src');
      });
      void audioContext?.close();
    });
    const timers = new Map<string, { start: () => void; pause: () => void; reset: () => void }>();
    for (const t of d.timers ?? []) {
      const display = nodes.get(t.displayElementId),
        inputNode = t.inputElementId ? nodes.get(t.inputElementId) : undefined,
        finished = t.completionElementId ? nodes.get(t.completionElementId) : undefined;
      const displayText = display ? textNode(display) : undefined;
      let duration = Number(values[t.durationParameter]) * 1000,
        remaining = duration,
        deadline = 0,
        running = false,
        previousSecond = Math.ceil(duration / 1000),
        interval: ReturnType<typeof setInterval> | undefined;
      const render = () => {
        const sec = Math.max(0, Math.ceil(remaining / 1000));
        if (displayText)
          displayText.textContent =
            String(Math.floor(sec / 60)).padStart(2, '0') + ':' + String(sec % 60).padStart(2, '0');
        if (finished) finished.style.display = sec === 0 ? 'block' : 'none';
      };
      const halt = () => {
        if (interval !== undefined) clearInterval(interval);
        interval = undefined;
        running = false;
      };
      const tick = () => {
        remaining = Math.max(0, deadline - performance.now());
        if (remaining === 0) halt();
        render();
        const sec = Math.ceil(remaining / 1000),
          before = previousSecond;
        previousSecond = sec;
        if (sec !== before) {
          emitTimer('timerTick', t.id, sec);
          for (const threshold of new Set(
            d.interactions
              .filter((r) => r.source.event === 'timerThreshold' && r.source.timerId === t.id)
              .map((r) => r.source.remainingSeconds!),
          )) {
            if (threshold < before && threshold >= sec)
              emitTimer('timerThreshold', t.id, threshold);
          }
          if (sec === 0) emitTimer('timerComplete', t.id, 0);
        }
      };
      const pause = () => {
        if (running) tick();
        halt();
        emitTimer('timerPause', t.id);
      };
      const reset = () => {
        halt();
        remaining = duration;
        previousSecond = Math.ceil(duration / 1000);
        render();
        emitTimer('timerReset', t.id);
      };
      const start = () => {
        if (running || remaining <= 0) return;
        deadline = performance.now() + remaining;
        running = true;
        interval = setInterval(tick, 100);
        emitTimer('timerStart', t.id);
      };
      if (inputNode) {
        const old = inputNode.innerHTML;
        const field = document.createElement('input');
        field.type = 'number';
        field.min = '1';
        field.max = '86400';
        field.step = '1';
        field.value = String(duration / 1000);
        field.setAttribute('aria-label', '倒计时秒数');
        field.style.cssText =
          'box-sizing:border-box;width:100%;height:100%;font:inherit;color:inherit;background:transparent;text-align:inherit;border:1px solid currentColor;';
        inputNode.replaceChildren(
          ...Array.from(inputNode.children).filter((n) => n.hasAttribute('data-skin-media')),
          field,
        );
        const change = () => {
          const n = Number(field.value);
          if (Number.isInteger(n) && n >= 1 && n <= 86400) {
            duration = n * 1000;
            reset();
          } else field.value = String(duration / 1000);
        };
        const stopEvent = (e: Event) => e.stopPropagation();
        field.addEventListener('change', change);
        field.addEventListener('click', stopEvent);
        field.addEventListener('keydown', stopEvent);
        disposers.push(() => {
          field.removeEventListener('change', change);
          field.removeEventListener('click', stopEvent);
          field.removeEventListener('keydown', stopEvent);
          inputNode.innerHTML = old;
        });
      }
      render();
      timers.set(t.id, { start, pause, reset });
      disposers.push(halt);
    }
    const dataState = dataKernel().create(d, values, panoramaActions?.readHostVariable);
    const readState=(event:Event)=>{event.stopPropagation();(event as CustomEvent).detail.result={variables:dataState.snapshot(),state:state??null};};
    root.addEventListener('openclass-read-component-state',readState);
    disposers.push(()=>root.removeEventListener('openclass-read-component-state',readState));
    const refreshData = () => {
      for (const b of d.dataBindings ?? []) {
        const n = nodes.get(b.elementId);
        if (!n) continue;
        const v = dataState.evaluate(b.value);
        if (b.path === 'props.text')
          textNode(n).textContent = typeof v === 'object' ? JSON.stringify(v) : String(v);
        else if (b.path === 'visible') {
          if (typeof v !== 'boolean') throw Error('visible需要布尔值');
          n.style.display = v ? 'block' : 'none';
        } else if (b.path === 'props.fill' || b.path === 'props.color') {
          if (typeof v !== 'string' || !/^(?:#[0-9a-f]{6}|transparent)$/i.test(v))
            throw Error('数据绑定颜色须为六位十六进制');
          n.style[b.path === 'props.fill' ? 'background' : 'color'] = v;
        } else {
          if (
            typeof v !== 'number' ||
            !Number.isFinite(v) ||
            Math.abs(v) > 100000 ||
            (b.path === 'opacity' && (v < 0 || v > 1)) ||
            (['width', 'height'].includes(b.path) && v < 0) || (b.path === 'props.fontSize' && v <= 0)
          )
            throw Error('数据绑定尺寸或数字无效');
          const key =
            ({ x: 'left', y: 'top', 'props.fontSize': 'fontSize' } as Record<string, string>)[
              b.path
            ] ?? b.path;
          (n.style as any)[key] = v + (b.path === 'opacity' ? '' : 'px');
        }
      }
    };
    let dataError: HTMLElement | undefined;
    const reportDataError = (error: unknown) => {
      if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:root.dataset.object,error:String(error)}}));
      dataError ??= document.createElement('div');
      dataError.setAttribute('role', 'alert');
      dataError.style.cssText =
        'position:absolute;bottom:0;left:0;right:0;background:#fff;color:#a00;font:14px sans-serif;z-index:9999';
      dataError.textContent = String(error);
      root.append(dataError);
    };
    try {
      refreshData();
    } catch (error) {
      reportDataError(error);
    }
    disposers.push(() => dataError?.remove());
    let disposed = false;
    disposers.push(() => {
      disposed = true;
      root.dispatchEvent(new CustomEvent('openclass-network-dispose', { bubbles: true }));
    });
    const hostChanged = () => {
      try {
        refreshData();
        dataError?.remove();
      } catch (error) {
        reportDataError(error);
      }
    };
    scene.addEventListener('openclass-host-data-changed', hostChanged);
    disposers.push(() => scene.removeEventListener('openclass-host-data-changed', hostChanged));
    const run = (actions: ComponentAction[], condition?: DataExpression) => {
      try {
        if (condition !== undefined) {
          const enabled = dataState.evaluate(condition);
          if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:root.dataset.object,condition:enabled}}));
          if (typeof enabled !== 'boolean') throw Error('组件条件需要布尔值');
          if (!enabled) return;
        }
        dataError?.remove();
        for (const a of actions.slice(0, 32)) {
          if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:root.dataset.object,action:a.type}}));
          if (a.type === 'hostVariableUpdate') {
            const request: any = { type: 'variableUpdate', payload: dataState.evaluate(a.payload) };
            scene.dispatchEvent(new CustomEvent('openclass-data-command', { detail: request }));
            if (!request.handled || request.error) throw Error(request.error || '变量系统不可用');
            continue;
          }
          if (a.type === 'playSequence') {
            if (!panoramaActions?.triggerAnimation?.('sequence:' + a.sequenceId))
              throw Error('子序列不可用');
            continue;
          }
          if (a.type === 'networkRequest') {
            const payload = dataState.evaluate(a.payload);
            new Promise((resolve, reject) => {
              root.dispatchEvent(
                new CustomEvent('openclass-network-request', {
                  bubbles: true,
                  detail: { operation: a.operation, payload, resolve, reject },
                }),
              );
            })
              .then((result) => {
                if (disposed) return;
                if (a.resultVariable)
                  dataState.update({
                    type: 'updateData',
                    variable: a.resultVariable,
                    operation: 'set',
                    value: { literal: { ok: true, value: result } },
                  });
                refreshData();
                run(actions.slice(actions.indexOf(a) + 1));
              })
              .catch((error) => {
                if (disposed) return;
                if (a.resultVariable) {
                  dataState.update({
                    type: 'updateData',
                    variable: a.resultVariable,
                    operation: 'set',
                    value: { literal: { ok: false, error: String(error) } },
                  });
                  refreshData();
                }
                reportDataError(error);
              });
            return true;
          }
          if (a.type === 'updateData') {
            const before = (window as any).__openclassDiagnostic ? structuredClone(dataState.evaluate({variable:a.variable})) : undefined;
            dataState.update(a);
            if ((window as any).__openclassDiagnostic) window.dispatchEvent(new CustomEvent('openclass-diagnostic',{detail:{page:scene.dataset.slide,object:root.dataset.object,variable:a.variable,before,after:dataState.evaluate({variable:a.variable})}}));
            refreshData();
            continue;
          }
          if (a.type === 'showMedia' || a.type === 'showPage') {
            const target = a.parameter ? values[a.parameter] : a.type === 'showMedia' ? a.assetId : a.targetSlideId;
            if (typeof target !== 'string' || !target) throw Error('请先在组件设置中选择'+(a.type === 'showMedia' ? '媒体' : '页面')+'：'+(d.parameters.find(p=>p.key===a.parameter)?.label ?? a.parameter ?? '目标'));
            const resource = a.type === 'showMedia' ? data.panoramaResources?.[target] : undefined;
            if (a.type === 'showMedia' && resource === undefined) throw Error('所选媒体不可用，请重新绑定素材');
            dataError?.remove(); dataError = undefined;
            const detail = a.type === 'showMedia'
              ? { type: 'media', resource, popup: a.popup }
              : { type: 'pagePopup', target, popup: a.popup };
            root.dispatchEvent(new CustomEvent('openclass-popup', { bubbles: true, detail }));
          }
          if (a.type === 'beep') {
            try {
              audioContext ??= new AudioContext();
              void audioContext.resume();
              const o = audioContext.createOscillator(),
                g = audioContext.createGain();
              o.frequency.value = a.frequency ?? 880;
              g.gain.value = a.volume ?? 0.15;
              o.connect(g);
              g.connect(audioContext.destination);
              o.start();
              o.stop(audioContext.currentTime + (a.duration ?? 120) / 1000);
            } catch {}
          }
          if (a.type === 'playAudio') {
            const index = data.panoramaResources?.[a.assetId],
              src = index === undefined ? undefined : resources?.[index];
            if (src) {
              const audio = new Audio(src);
              audio.volume = a.volume ?? 1;
              sounds.add(audio);
              audio.onended = () => sounds.delete(audio);
              void audio.play().catch(() => sounds.delete(audio));
            }
          }
          if (a.type === 'timerStart') timers.get(a.timerId)?.start();
          if (a.type === 'timerPause') timers.get(a.timerId)?.pause();
          if (a.type === 'timerReset') timers.get(a.timerId)?.reset();
          if (a.type === 'show' || a.type === 'hide' || a.type === 'toggleVisibility') {
            const n = nodes.get(a.targetElementId);
            if (n) {
              const visible = n.style.display !== 'none';
              const styles = new Map(
                [...nodes].map(([id, node]) => [id, node.getAttribute('style') ?? '']),
              );
              stop();
              for (const [id, style] of styles) nodes.get(id)!.setAttribute('style', style);
              n.style.display =
                a.type === 'show' || (a.type === 'toggleVisibility' && !visible) ? 'block' : 'none';
            }
          }
          if (a.type === 'setState') applyState(a.stateId);
          if (a.type === 'toggleState')
            applyState(state === a.states[0] ? a.states[1] : a.states[0]);
          if (a.type === 'playAnimation') {
            const id = a.parameter ? values[a.parameter] : a.animationId;
            if (!id) continue;
            const target = d.elements.find((e) => e.animations?.some((x) => x.id === id)),
              n = target && nodes.get(target.id);
            if (n && n.style.display !== 'none') {
              const configs = target!
                .animations!.filter((x) => x.id === id)
                .map((x) => ({ ...x, targetId: n.dataset.object!, trigger: 'click' as const }));
              const old = n.dataset.animations;
              n.dataset.animations = JSON.stringify(configs);
              // A scoped scene wrapper is unnecessary: temporarily exclude every other animation in this instance.
              const saved = [...nodes.values()]
                .filter((x) => x !== n)
                .map((x) => [x, x.dataset.animations] as const);
              saved.forEach(([x]) => (x.dataset.animations = '[]'));
              const player = makePlayer(root, core);
              n.dataset.animations = old;
              saved.forEach(([x, v]) => {
                x.dataset.animations = v;
              });
              players.push(player);
              player.play();
            }
          }
          if (a.type === 'navigateSlide') {
            const target = a.parameter ? values[a.parameter] : a.targetSlideId;
            if (typeof target === 'string' && target) navigate(target);
            return true;
          }
        }
      } catch (error) {
        reportDataError(error);
      }
    };
    const listeners: {
      node: HTMLElement;
      click: (e: Event) => void;
      key: (e: KeyboardEvent) => void;
    }[] = [];
    const networkEvent = (event: Event) => {
      if (event.target !== root || disposed) return;
      const value = (event as CustomEvent).detail;
      for (const r of d.interactions.filter(
        (r) => r.source.event === 'networkEvent' && r.source.networkType === value.type,
      )) {
        try {
          if (r.source.eventVariable)
            dataState.update({
              type: 'updateData',
              variable: r.source.eventVariable,
              operation: 'set',
              value: { literal: value },
            });
          run(r.actions, r.condition);
          refreshData();
        } catch (e) {
          reportDataError(e);
        }
      }
    };
    root.addEventListener('openclass-network-event', networkEvent);
    disposers.push(() => root.removeEventListener('openclass-network-event', networkEvent));
    for (const [id, n] of nodes) {
      const rules = d.interactions.filter(
        (r) => r.source.event === 'click' && r.source.elementId === id,
      );
      if (!rules.length) continue;
      n.setAttribute('role', 'button');
      n.tabIndex = 0;
      const click = (e: Event) => {
        e.stopPropagation();
        if (d.requiredCapabilities?.includes('audio.v1')) {
          try {
            audioContext ??= new AudioContext();
            void audioContext.resume();
          } catch {}
        }
        for (const r of rules) if (run(r.actions, r.condition)) break;
      };
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          click(e);
        }
      };
      n.addEventListener('click', click);
      n.addEventListener('keydown', key);
      listeners.push({ node: n, click, key });
    }
    const hotspots = [...root.querySelectorAll<HTMLButtonElement>('[data-hotspot]')].filter(
      (n) => n.closest('[data-component]') === root,
    );
    const popup = [...root.querySelectorAll<HTMLElement>('[data-hotspot-popup]')].find(
      (n) => n.closest('[data-component]') === root,
    );
    const popupBaseStyle = popup?.getAttribute('style') ?? '';
    if (popup)
      disposers.push(() => {
        popup.replaceChildren();
        popup.hidden = true;
      });
    hotspots.forEach((n) => {
      const h = JSON.parse(n.dataset.hotspot!) as Hotspot;
      const click = (e: Event) => {
        e.stopPropagation();
        if (h.action === 'navigateSlide' && h.targetSlideId) navigate(h.targetSlideId);
        else if (h.action === 'showMedia' || h.action === 'showPage')
          root.dispatchEvent(
            new CustomEvent('openclass-popup', {
              bubbles: true,
              detail: {
                type: h.action === 'showMedia' ? 'media' : 'pagePopup',
                resource: data.panoramaResources?.[h.assetId ?? ''],
                target: h.targetSlideId,
                popup: h.popup,
              },
            }),
          );
        else if (popup) {
          popup.setAttribute('style', popupBaseStyle);
          popup.hidden = !popup.hidden && popup.dataset.active === h.id;
          popup.dataset.active = h.id;
          popup.textContent = h.text;
          if (!popup.hidden)
            popupUI(
              popup,
              () => {
                popup.hidden = true;
              },
              h.popup,
            );
        }
      };
      n.addEventListener('click', click);
      disposers.push(() => n.removeEventListener('click', click));
    });
    if (d.hotspot) {
      const e = d.elements.find((e) => e.id === d.hotspot!.imageElementId)!,
        n = nodes.get(e.id),
        img = n?.querySelector('img');
      const position = () => {
        if (!img?.naturalWidth) return;
        const fit = e.props.fit === 'cover' ? Math.max : Math.min;
        const scale = fit(e.width / img.naturalWidth, e.height / img.naturalHeight),
          w = img.naturalWidth * scale,
          h = img.naturalHeight * scale;
        hotspots.forEach((n) => {
          const v = JSON.parse(n.dataset.hotspot!);
          const x = (e.width - w) / 2 + v.x * w,
            y = (e.height - h) / 2 + v.y * h;
          n.style.left = e.x + x + 'px';
          n.style.top = e.y + y + 'px';
          n.hidden = x < 0 || y < 0 || x > e.width || y > e.height;
        });
      };
      if (img) {
        img.addEventListener('load', position);
        position();
        disposers.push(() => img.removeEventListener('load', position));
      }
    }
    for (const event of ['dblclick', 'pointerenter', 'pointerleave'])
      for (const rule of d.interactions.filter((r) => r.source.event === event)) {
        const n = nodes.get(rule.source.elementId);
        if (!n) continue;
        const handler = (e: Event) => {
          e.stopPropagation();
          run(rule.actions, rule.condition);
        };
        n.addEventListener(event, handler);
        disposers.push(() => n.removeEventListener(event, handler));
      }
    for (const r of d.interactions.filter((r) => r.source.event === 'init'))
      run(r.actions, r.condition);
    disposers.push(() => {
      stop();
      listeners.forEach(({ node, click, key }) => {
        node.removeEventListener('click', click);
        node.removeEventListener('keydown', key);
      });
      for (const [id, style] of originals) nodes.get(id)!.setAttribute('style', style);
      if (popup) popup.hidden = true;
    });
  });
  return () => disposers.forEach((d) => d());
}
