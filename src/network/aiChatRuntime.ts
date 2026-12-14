import type { createChatPresentation } from './chatPresentation.js';
/** Embedded in file:// lessons. Requests only the authenticated loopback teacher bridge. */
export function createAIChatRuntime(
  request: (op: string, p?: any) => Promise<any>,
  connect: () => void,
  makePresentation: typeof createChatPresentation,
) {
  const presentation = makePresentation();
  const mounted = new Map<HTMLElement, any>();
  const scenes = () => Array.from(document.querySelectorAll<HTMLElement>('.scene[data-slide]'));
  function mount() {
    for (const root of document.querySelectorAll<HTMLElement>('[data-component]')) {
      if (mounted.has(root)) continue;
      const config = JSON.parse(root.dataset.component!);
      if (!config.definition.requiredCapabilities?.includes('network.aiChat.v1')) continue;
      const v = {
        ...Object.fromEntries(config.definition.parameters.map((p: any) => [p.key, p.default])),
        ...config.values,
      };
      const part = (id: string) => root.querySelector<HTMLElement>('[data-local="' + id + '"]');
      const body = part('messages'),
        inputHost = part('input'),
        sendHost = part('send'),
        optionsHost = part('connect'),
        status = part('connection');
      if (!body || !inputHost || !sendHost || !optionsHost) continue;
      const slot = (n: HTMLElement) => {
        const content = document.createElement('div');
        content.style.cssText = 'position:relative;width:100%;height:100%;box-sizing:border-box';
        for (const c of Array.from(n.childNodes))
          if (!(c instanceof HTMLElement && c.hasAttribute('data-skin-media'))) c.remove();
        n.append(content);
        return content;
      };
      const messageHost = slot(body),
        feedback = document.createElement('div'),
        messages = document.createElement('div'),
        input = document.createElement('textarea'),
        send = document.createElement('button'),
        options = document.createElement('button');
      messageHost.style.display = 'flex';
      messageHost.style.flexDirection = 'column';
      feedback.setAttribute('role', 'status');
      feedback.setAttribute('aria-live', 'polite');
      feedback.style.cssText =
        'flex:none;padding:8px;background:#fff4db;color:#523416;font:16px system-ui;white-space:pre-wrap;overflow-wrap:anywhere';
      feedback.hidden = true;
      messages.style.flex = '1';
      messages.style.minHeight = '0';
      messageHost.append(feedback, messages);
      function showStatus(text: string, error = false) {
        if (status) status.textContent = text;
        const style = status && getComputedStyle(status);
        feedback.hidden =
          !error &&
          !!status &&
          !!status.getClientRects().length &&
          style?.visibility !== 'hidden' &&
          style?.display !== 'none' &&
          Number(style?.opacity) !== 0;
        feedback.textContent = text;
      }
      messages.style.overflow = 'auto';
      messages.style.whiteSpace = 'pre-wrap';
      messages.style.overflowWrap = 'anywhere';
      input.setAttribute('aria-label', '向课堂大模型提问');
      input.placeholder = '输入问题，Ctrl+Enter发送';
      input.maxLength = 8000;
      send.textContent = '发送';
      options.textContent = '对话选项';
      for (const n of [input, send, options])
        n.style.cssText =
          'width:100%;height:100%;box-sizing:border-box;font:inherit;color:inherit;border:1px solid #9eb5cf;border-radius:6px;background:#ffffffcc';
      slot(inputHost).append(input);
      slot(sendHost).append(send);
      slot(optionsHost).append(options);
      let connected = false,
        polling = false,
        sending = false,
        signature = '',
        generation = 0,
        localError = '';
      const key = () =>
        document.body.dataset.project + ':' + (v.conversation || root.dataset.object);
      const chosen = () =>
        v.scope === 'all'
          ? scenes()
          : v.scope === 'selected'
            ? scenes().filter((s) =>
                (v.pages || []).some((p: any) => p.slideId === s.dataset.slide),
              )
            : [root.closest<HTMLElement>('.scene')!];
      function summary() {
        return (
          (v.conversation ? '共享会话：' + v.conversation : '独立会话') +
          ' · ' +
          (v.scope === 'current'
            ? '当页'
            : v.scope === 'all'
              ? '全部页面'
              : chosen().length + '个指定页')
        );
      }
      async function context() {
        const selected = chosen();
        if (!selected.length) throw Error('请先选择允许读取的页面');
        const sources: any[] = [],
          pages: any[] = [];
        for (const scene of selected) {
          const state: any = { slideId: scene.dataset.slide };
          if (v.readVariables)
            document.dispatchEvent(new CustomEvent('openclass-read-page-state', { detail: state }));
          const objects: any[] = [];
          for (const el of scene.querySelectorAll<HTMLElement>(':scope > [data-object]')) {
            const entry: any = {
              id: el.dataset.object,
              name: el.dataset.name,
              type: el.dataset.type,
            };
            if (v.readObjects) {
              const design = JSON.parse(el.dataset.aiObject || '{}');
              const computed = getComputedStyle(el);
              entry.name = design.name || entry.name;
              entry.design = design;
              entry.currentStyle = Object.fromEntries(
                [
                  'left',
                  'top',
                  'width',
                  'height',
                  'transform',
                  'transformOrigin',
                  'zIndex',
                  'color',
                  'backgroundColor',
                  'backgroundImage',
                  'borderColor',
                  'borderWidth',
                  'borderRadius',
                  'fontFamily',
                  'fontSize',
                  'fontWeight',
                  'fontStyle',
                  'textAlign',
                  'lineHeight',
                  'padding',
                  'filter',
                  'clipPath',
                ]
                  .map((k) => [k, computed[k as any]])
                  .filter(([, value]) => typeof value === 'string' && !/url\(/i.test(value)),
              );
              entry.visible =
                !el.hidden &&
                el.style.display !== 'none' &&
                getComputedStyle(el).visibility !== 'hidden' &&
                el.dataset.interactionHidden !== 'true';
              entry.opacity = getComputedStyle(el).opacity;
              entry.transform = el.style.transform;
              entry.animations = el
                .getAnimations()
                .map((a) => ({ state: a.playState, time: a.currentTime }));
              const media = el.querySelector<HTMLMediaElement>('video,audio');
              if (media)
                entry.media = {
                  paused: media.paused,
                  currentTime: media.currentTime,
                  ended: media.ended,
                };
              if (!el.dataset.component) entry.text = el.textContent?.slice(0, 8000);
            }
            if (el.dataset.component) {
              const c = JSON.parse(el.dataset.component),
                spec = c.collection;
              if (c.definition.requiredCapabilities?.includes('network.aiChat.v1')) continue;
              if (v.readVariables) {
                const detail: any = {};
                el.dispatchEvent(new CustomEvent('openclass-read-component-state', { detail }));
                entry.componentState = detail.result ?? { status: '未运行或无声明式状态' };
                const pano = el.querySelector('[data-panorama-host]');
                if (pano) {
                  const r: any = { command: 'read' };
                  pano.dispatchEvent(new CustomEvent('openclass-panorama-command', { detail: r }));
                  entry.panorama = r.result ?? { status: r.error || '全景未运行' };
                }
              }
              if (v.readUploads && spec) {
                const id = spec.source === 'chat' ? 'classroom' : c.values[spec.idParameter];
                if (id && !sources.some((r) => r.type === spec.source && r.id === id))
                  sources.push({ type: spec.source, id, slideId: scene.dataset.slide });
              }
            }
            if (v.readVariables || v.readObjects) objects.push(entry);
          }
          pages.push({
            id: scene.dataset.slide,
            name: scene.getAttribute('aria-label'),
            ...(v.readObjects
              ? {
                  canvas: {
                    width: Number(scene.dataset.width),
                    height: Number(scene.dataset.height),
                    background: scene.style.background,
                  },
                }
              : {}),
            ...(v.readVariables ? { variables: state.result } : {}),
            objects,
          });
        }
        const uploads = v.readUploads ? await request('ai.context', { sources }) : { sources: [] };
        return JSON.stringify({
          scope: summary(),
          allowedSlideIds: selected.map((s) => s.dataset.slide),
          coordinateSystem:
            '设计坐标以页面左上角为原点，x向右、y向下，单位为画布像素；design为编辑时值，currentStyle为播放时CSS值，transform包含动画变换。',
          pages,
          uploads,
          limitations:
            '只读取授权页面绑定的收集来源，不枚举全课堂文件；共享聊天不扩大文件范围。同一收集来源被多页复用时共享其提交记录。上传图片/视频/音频/Scratch仅包含名称、提交信息等元数据，不含媒体内容或代码。便签包含文字与笔迹数据。聊天频道若被选中为全课堂公共频道。未访问页及已卸载组件状态明确标注，不推测。',
        });
      }
      function render(data: any) {
        send.disabled = sending || data.busy;
        const sig = JSON.stringify(data.messages);
        if (sig !== signature) {
          signature = sig;
          messages.replaceChildren(...data.messages.map((m: any) => presentation.message(m, v)));
          messages.scrollTop = messages.scrollHeight;
        }
        showStatus(
          localError || data.error || summary() + (data.busy ? ' · 正在回答…' : ' · 就绪'),
          !!(localError || data.error),
        );
      }
      async function refresh() {
        if (polling || !connected || !root.getClientRects().length) return;
        polling = true;
        const k = key(),
          g = generation;
        try {
          const result = await request('ai.read', { key: k });
          if (k === key() && g === generation) render(result);
        } catch (e) {
          showStatus(String(e), true);
        } finally {
          polling = false;
        }
      }
      send.onclick = async (e) => {
        e.stopPropagation();
        if (!connected) {
          connect();
          return;
        }
        const text = input.value.trim();
        if (sending) return;
        if (!text) {
          localError = '请输入问题后再发送';
          showStatus(localError, true);
          input.focus();
          return;
        }
        sending = true;
        localError = '';
        send.disabled = true;
        showStatus('正在读取授权数据…');
        try {
          const ctx = await context();
          if (ctx.length > 100000)
            throw Error('数据超过10万字符，请缩小读取页面或关闭不需要的数据类型');
          await request('ai.ask', {
            key: key(),
            text,
            context: ctx,
            instruction: v.instruction || '',
          });
          input.value = '';
        } catch (e) {
          localError = String(e);
          showStatus(localError, true);
        } finally {
          sending = false;
          send.disabled = false;
          void refresh();
        }
      };
      input.onkeydown = (e) => {
        if (e.key === 'Enter' && e.ctrlKey) {
          e.preventDefault();
          send.click();
        }
      };
      options.onclick = () => {
        const dialog = document.createElement('dialog');
        dialog.dataset.noShare = 'true';
        dialog.setAttribute('aria-label', '大模型对话选项');
        dialog.style.cssText =
          'width:min(640px,90vw);max-height:85vh;overflow:auto;padding:20px;border:1px solid #abc;border-radius:12px;font:16px system-ui';
        const close = document.createElement('button');
        close.textContent = '×';
        close.setAttribute('aria-label', '关闭大模型选项');
        close.style.cssText =
          'float:right;position:sticky;top:0;min-width:44px;min-height:44px;font-size:26px';
        close.onclick = () => dialog.close();
        dialog.append(close);
        const text = document.createElement('p');
        text.textContent =
          '教师发送问题时，以下授权数据将发往所绑定的模型服务。共享记忆保留最近20轮左右对话，数据快照每次重读。结束课堂或退出服务即清空。';
        dialog.append(text);
        const scope = document.createElement('select');
        for (const [value, label] of [
          ['current', '当页'],
          ['selected', '指定页面'],
          ['all', '全部页面'],
        ])
          scope.add(new Option(label, value));
        scope.value = v.scope;
        const label = document.createElement('label');
        label.textContent = '读取范围 ';
        label.append(scope);
        dialog.append(label);
        const pages = document.createElement('div');
        dialog.append(pages);
        function showPages() {
          pages.style.display = scope.value !== 'selected' ? 'none' : 'block';
        }
        scope.onchange = showPages;
        showPages();
        for (const scene of scenes()) {
          const l = document.createElement('label'),
            check = document.createElement('input');
          check.type = 'checkbox';
          check.value = scene.dataset.slide!;
          check.checked = (v.pages || []).some((p: any) => p.slideId === check.value);
          l.style.display = 'block';
          l.append(check, document.createTextNode(scene.getAttribute('aria-label') || check.value));
          pages.append(l);
        }
        const info = document.createElement('p');
        info.textContent =
          summary() +
          '。本窗口的范围调整仅本次放映有效；永久设置请在编辑器修改。API请在独立课堂服务窗口配置。';
        dialog.append(info);
        const apply = document.createElement('button');
        apply.textContent = '应用范围';
        apply.onclick = () => {
          v.scope = scope.value;
          v.pages = Array.from(pages.querySelectorAll<HTMLInputElement>('input:checked')).map(
            (c) => ({ slideId: c.value }),
          );
          dialog.close();
        };
        const link = document.createElement('button');
        link.textContent = '连接课堂服务';
        link.onclick = () => {
          dialog.close();
          connect();
        };
        const clear = document.createElement('button');
        clear.textContent = '清空此会话';
        clear.onclick = async () => {
          if (!confirm('清空此会话？使用相同会话名称的组件会一起清空。')) return;
          try {
            generation++;
            render(await request('ai.clear', { key: key() }));
            dialog.close();
          } catch (e) {
            info.textContent = String(e);
          }
        };
        dialog.append(apply, link, clear);
        document.body.append(dialog);
        dialog.onclose = () => dialog.remove();
        for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup'])
          dialog.addEventListener(type, (e) => e.stopPropagation());
        dialog.showModal();
      };
      for (const host of [inputHost, sendHost, optionsHost, body])
        for (const type of ['click', 'pointerdown', 'pointerup', 'keydown', 'keyup'])
          host.addEventListener(type, (e) => e.stopPropagation());
      mounted.set(root, {
        update(active: boolean) {
          connected = active;
          if (!active) {
            showStatus('请连接课堂服务；API在服务窗口绑定');
            return;
          }
          void refresh();
        },
      });
    }
  }
  return {
    update(connected: boolean) {
      mount();
      for (const [root, item] of mounted) {
        if (!root.isConnected) mounted.delete(root);
        else item.update(connected);
      }
    },
  };
}
