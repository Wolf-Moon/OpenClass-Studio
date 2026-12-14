import { webFitScript } from './webFit.js';
import { webFrameLayout } from './webFrame.js';
import { hiddenScrollbarStyle } from './scrollbars.js';
import { createComponentCapture } from '../components/capture.js';
import { configurePopup } from '../popup.js';
import type { TeachingWidget } from './widgets';
/** Host-owned renderer; embedded HTML always stays in an opaque sandbox. */
export function mountTeachingWidgets(
  scene: HTMLElement,
  resources: string[],
  hooks: { previewWeb?: boolean; trigger?: (id: string) => boolean; navigate?: (id: string) => void; componentSessionState?: (scope: string, operation: string, payload: any) => unknown } = {},
  popupUI: typeof configurePopup = configurePopup,
  captureFactory: typeof createComponentCapture = createComponentCapture,
  fitScript=webFitScript,
  scrollbarStyle=hiddenScrollbarStyle,
  frameLayout = webFrameLayout,
) {
  const dispose: (() => void)[] = [];
  const abort = new AbortController();
  const randomToken = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  // Older projects store the generated loader inside the asset. Only update its
  // script at playback, leaving the saved files and their embedded scripts intact.
  function compatibleLoader(html: string) {
    if (typeof crypto.randomUUID === 'function') return html;
    const header = html.slice(0, 1024);
    if (!header.includes('<script type="application/json" id="web-package">') &&
        !header.includes('<script type="application/json" id="oci-config">')) return html;
    // This function itself is embedded inside an inline player script.
    const endTag = String.fromCharCode(60) + '/script>';
    const boundary = endTag + '<script>';
    const start = html.indexOf(boundary);
    if (start < 0 || !html.endsWith(endTag)) return html;
    const offset = start + boundary.length;
    const script = html.slice(offset);
    if (!script.includes('crypto.randomUUID()') || script.indexOf(endTag) !== script.length - endTag.length) return html;
    return html.slice(0, offset) + script.split('crypto.randomUUID()').join('(' + randomToken.toString() + ')()');
  }
  for (const host of scene.querySelectorAll<HTMLElement>('[data-teaching-widget]')) {
    const {
      widget: w,
      resource,
      speechResource,
      bridgeResources,
    } = JSON.parse(host.dataset.teachingWidget!) as {
      widget: TeachingWidget;
      resource?: number;
      speechResource?: number;
      bridgeResources?: Record<string, number>;
    };
    if (w.kind === 'table' || w.kind === 'chart') continue;
    const layout = w.kind === 'web' ? frameLayout(w) : undefined;
    // This is the parsed playback copy. Keep authored skins intact in the project.
    if (layout?.hidden) w.appearance = undefined;
    const root = document.createElement('div');
    root.className = 'teaching-widget';
    host.append(root);
    if (layout) {
      Object.assign(root.style, layout.surface);
      if (layout.hidden) root.dataset.hideWebFrame = 'true';
    } else {
      root.style.cssText =
        'width:100%;height:100%;box-sizing:border-box;display:flex;flex-direction:column;gap:12px;background:#f7fbff;color:#183047;border:2px solid #78a6c8;border-radius:18px;padding:22px;overflow:auto;font:24px Arial,"Microsoft YaHei",sans-serif;text-align:left;white-space:pre-wrap';
    }
    const applyPart = (n: HTMLElement, part: 'title' | 'body' | 'button' | 'description') => {
      const st = { ...w.textStyles?.[part], ...w.appearance?.parts[part]?.text };
      n.dataset.widgetPart = part;
      const look = w.appearance?.parts[part];
      if (look) {
        if (look.align) n.style.textAlign = look.align;
        if (look.vertical && !['IFRAME', 'INPUT', 'BUTTON'].includes(n.tagName)) {
          n.style.display = 'flex';
          n.style.flexDirection = 'column';
          n.style.justifyContent =
            look.vertical === 'middle'
              ? 'center'
              : look.vertical === 'bottom'
                ? 'flex-end'
                : 'flex-start';
        }
        if (look.background) n.style.background = look.background;
        if (look.borderColor) n.style.borderColor = look.borderColor;
        if (look.borderWidth !== undefined) {
          n.style.borderWidth = look.borderWidth + 'px';
          n.style.borderStyle = 'solid';
        }
        if (look.radius !== undefined) n.style.borderRadius = look.radius + 'px';
        if (look.opacity !== undefined) n.style.opacity = String(look.opacity);
        if (look.visible === false) n.hidden = true;
      }
      if (part === 'description' && w.showDescription === false) n.hidden = true;
      if (st) {
        if (st.fontFamily) n.style.fontFamily = JSON.stringify(st.fontFamily);
        if (st.fontSize) n.style.fontSize = st.fontSize + 'px';
        if (st.color) n.style.color = st.color;
        if (st.bold !== undefined) n.style.fontWeight = st.bold ? 'bold' : 'normal';
        if (st.italic !== undefined) n.style.fontStyle = st.italic ? 'italic' : 'normal';
        if (st.underline !== undefined)
          n.style.textDecoration = st.underline ? 'underline' : 'none';
      }
    };
    const make = <K extends keyof HTMLElementTagNameMap>(tag: K, text = '') => {
      const n = document.createElement(tag);
      n.textContent = text;
      const part =
        tag === 'strong'
          ? 'title'
          : tag === 'button'
            ? 'button'
            : tag === 'small'
              ? 'description'
              : 'body';
      applyPart(n, part);
      root.append(n);
      return n;
    };
    const heading = make('strong', w.title);
    heading.style.fontSize = (w.textStyles?.title?.fontSize ?? 30) + 'px';
    if (w.showTitle === false) heading.remove();
    let timer: ReturnType<typeof setInterval> | undefined;
    let recognition: any;
    let stopped = false;
    const output = make('div');
    output.setAttribute('aria-live', 'polite');
    output.style.cssText = 'flex:1;min-height:40px;overflow:auto;line-height:1.5';
    const button = (label: string, action: () => void, control?: string) => {
      const b = make('button', label);
      b.type = 'button';
      if (control) b.dataset.widgetControl = control;
      b.style.cssText =
        'font:inherit;padding:12px 18px;border:1px solid #729ec0;border-radius:10px;background:#e7f1fa;color:#173953;cursor:pointer';
      b.addEventListener('click', action, { signal: abort.signal });
      return b;
    };
    const clear = () => {
      clearInterval(timer);
      timer = undefined;
    };
    const speak = (text: string) => {
      clear();
      output.textContent = '';
      if (!w.typewriter) {
        output.textContent = text;
        return;
      }
      const chars = Array.from(text);
      let i = 0;
      timer = setInterval(() => {
        output.textContent += chars[i++] ?? '';
        if (i >= chars.length) clear();
      }, 30);
    };
    if (w.kind === 'dialogue' || w.kind === 'tasks') {
      let index = w.kind === 'dialogue' ? 0 : -1;
      const show = () => {
        if (index >= 0) speak(w.lines[index] ?? '');
      };
      show();
      const next = button(w.button, () => {
        if (timer) {
          clear();
          output.textContent = w.lines[index] ?? '';
          return;
        }
        if (index + 1 < w.lines.length) index++;
        else if (w.loop) index = 0;
        else {
          next.disabled = true;
          return;
        }
        show();
        if (!w.loop && index === w.lines.length - 1) next.disabled = true;
      });
      next.dataset.widgetControl = 'next';
      const restart = button('重新开始', () => {
        index = w.kind === 'dialogue' ? 0 : -1;
        clear();
        output.textContent = '';
        next.disabled = false;
        show();
      });
      restart.dataset.widgetControl = 'restart';
    } else if (w.kind === 'media') {
      if (w.showDescription === false) output.hidden = true;
      output.textContent =
        resource === undefined
          ? '视频占位：在对象属性中选择素材后即可播放。'
          : '点击下方按钮打开媒体';
      let modal: HTMLDialogElement | undefined;
      const close = () => {
        modal?.querySelectorAll('audio,video').forEach((n) => (n as HTMLMediaElement).pause());
        modal?.remove();
        modal = undefined;
      };
      const openMedia = button(w.button, () => {
        close();
        modal = document.createElement('dialog');
        modal.style.cssText =
          'max-width:85vw;max-height:85vh;background:#101b2d;color:white;border:0;border-radius:14px;padding:16px';
        const closeButton = document.createElement('button');
        closeButton.textContent = '关闭媒体';
        closeButton.onclick = close;
        applyPart(closeButton, 'button');

        const src = resource === undefined ? undefined : resources[resource];
        if (src) {
          const kind = src.startsWith('data:audio/')
            ? 'audio'
            : src.startsWith('data:video/')
              ? 'video'
              : 'img';
          const media = document.createElement(kind);
          media.src = src;
          media.style.cssText = w.popup
            ? 'display:block;width:100%;height:calc(100% - 10px);object-fit:contain'
            : kind === 'audio'
              ? 'display:block;width:320px;height:54px'
              : 'display:block;max-width:80vw;max-height:75vh;width:800px';
          if (media instanceof HTMLMediaElement) {
            media.controls = true;
            media.autoplay = true;
          }
          modal.append(media);
        } else {
          const p = document.createElement('p');
          p.textContent = '视频占位符：请在编辑器中绑定本地视频。';
          applyPart(p, 'description');
          modal.append(p);
        }
        document.body.append(modal);
        const requestClose = popupUI(modal, close, w.popup);
        modal.addEventListener('cancel', (e) => {
      if (e.target !== e.currentTarget) return;
          e.preventDefault();
          requestClose();
        });
        modal.showModal();
      });
      dispose.push(close);
      openMedia.dataset.widgetControl = 'openMedia';
    } else if (w.kind === 'eliza') {
      output.textContent = '我是规则程序 ELIZA 的教学简化版。输入一句话，观察关键词如何决定回答。';
      const input = make('input');
      input.dataset.widgetControl = 'input';
      input.placeholder = '输入一句话';
      input.setAttribute('aria-label', '对ELIZA说');
      input.maxLength = 1000;
      input.style.cssText = 'font:inherit;padding:12px;width:100%;box-sizing:border-box';
      const trace = make('small');
      trace.style.color = '#506b80';
      const submit = () => {
        const text = input.value.trim();
        if (!text) return;
        const rule = w.rules.find((r) =>
          text.toLocaleLowerCase().includes(r.keyword.toLocaleLowerCase()),
        );
        const at = rule ? text.toLocaleLowerCase().indexOf(rule.keyword.toLocaleLowerCase()) : -1;
        const reply = rule
          ? rule.reply.replaceAll('{rest}', text.slice(at + rule.keyword.length) || '这件事')
          : w.fallback;
        output.textContent = `你：${text}\nELIZA：${reply}`;
        trace.textContent = rule
          ? `命中关键词「${rule.keyword}」→ 使用对应模板；这不是理解或推理。`
          : '没有命中关键词 → 使用默认回答。';
        input.value = '';
      };
      button('发送', submit, 'send');
      input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.isComposing) submit();
        e.stopPropagation();
      });
      const voice = button('本机语音输入', async () => {
        if (speechResource !== undefined && (window as any).Vosk) {
          await startOfflineVoice();
          return;
        }
        const Speech = (window as any).SpeechRecognition ?? (window as any).webkitSpeechRecognition;
        if (
          !Speech ||
          !('processLocally' in Speech.prototype) ||
          typeof Speech.available !== 'function'
        ) {
          trace.textContent = '本环境不支持本机中文识别，请键盘输入；不会发送音频到云端。';
          return;
        }
        try {
          const available = await Speech.available({ langs: ['zh-CN'], processLocally: true });
          if (stopped) return;
          if (available !== 'available') {
            trace.textContent =
              '本机中文语言包不可用，请键盘输入。需在支持的浏览器中预先安装语言包。';
            return;
          }
          recognition?.abort();
          recognition = new Speech();
          recognition.processLocally = true;
          recognition.lang = 'zh-CN';
          recognition.interimResults = false;
          recognition.onresult = (e: any) => {
            input.value = e.results[0][0].transcript;
            trace.textContent = '本机识别完成，请检查文字后发送。';
            voice.disabled = false;
          };
          recognition.onerror = () => {
            trace.textContent = '本机语音识别不可用或麦克风权限未授予，请键盘输入。';
            voice.disabled = false;
          };
          recognition.onend = () => {
            voice.disabled = false;
          };
          recognition.start();
          voice.disabled = true;
          trace.textContent = '正在本机识别…';
        } catch {
          trace.textContent = '本机识别检查失败，请键盘输入。';
        }
      });
      let model: any,
        recognizer: any,
        audio: AudioContext | undefined,
        stream: MediaStream | undefined,
        processor: ScriptProcessorNode | undefined,
        modelURL: string | undefined;
      const stopRecording = () => {
        processor?.disconnect();
        processor = undefined;
        stream?.getTracks().forEach((t) => t.stop());
        stream = undefined;
        void audio?.close();
        audio = undefined;
        voice.disabled = false;
        recognizer?.retrieveFinalResult();
      };
      const startOfflineVoice = async () => {
        if (stream) {
          stopRecording();
          return;
        }
        voice.disabled = true;
        try {
          trace.textContent = '正在加载内嵌中文模型，首次需要稍候…';
          if (!model) {
            const src = resources[speechResource!];
            const pending = new (window as any).Vosk.Model(src, -1);
            model = pending;
            await new Promise<void>((resolve, reject) => {
              const timeout = setTimeout(() => {
                pending.terminate();
                reject(Error('模型加载超时'));
              }, 60000);
              pending.on('load', (message: any) => {
                clearTimeout(timeout);
                message.result ? resolve() : reject(Error('模型加载失败'));
              });
              pending.on('error', (message: any) => {
                clearTimeout(timeout);
                reject(Error(message.error || '模型加载失败'));
              });
            });
          }
          if (stopped) {
            model?.terminate();
            return;
          }
          stream = await navigator.mediaDevices.getUserMedia({
            audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true },
            video: false,
          });
          if (stopped) {
            stream.getTracks().forEach((t) => t.stop());
            return;
          }
          audio = new AudioContext();
          recognizer?.remove();
          recognizer = new model.KaldiRecognizer(audio.sampleRate);
          recognizer.on('result', (event: any) => {
            if (!stopped && event.result.text) {
              input.value += event.result.text.replaceAll(' ', '');
              trace.textContent = '已在本机识别，请停止录音并检查文字后发送。';
            }
          });
          processor = audio.createScriptProcessor(4096, 1, 1);
          processor.onaudioprocess = (e) => recognizer.acceptWaveform(e.inputBuffer);
          const source = audio.createMediaStreamSource(stream);
          source.connect(processor);
          processor.connect(audio.destination);
          await audio.resume();
          trace.textContent = '本机识别中…点击停止录音结束';
          voice.disabled = false;
        } catch (e) {
          model?.terminate();
          model = undefined;
          stopRecording();
          trace.textContent =
            '离线识别未启动：' + String(e) + '。请检查麦克风权限，或使用键盘输入。';
        }
      };
      voice.dataset.widgetControl = 'voice';
      if (speechResource !== undefined) button('停止录音', stopRecording, 'stopRecording');
      dispose.push(() => {
        stopRecording();
        recognizer?.remove();
        model?.terminate();
        if (modelURL) URL.revokeObjectURL(modelURL);
      });
    } else if (w.kind === 'web' && layout) {
      output.remove();
      if (!layout.title) heading.remove();
      if (layout.description) make('small', layout.help);
      const iframe = make('iframe');
      iframe.title = w.title;
      iframe.dataset.widgetControl = 'frame';
      if (w.allowNavigation) iframe.name = 'openclass-browse-' + randomToken();
      iframe.setAttribute(
        'sandbox',
        'allow-scripts allow-downloads' + (w.allowNavigation ? ' allow-forms' : ''),
      );
      iframe.style.cssText = 'display:block;box-sizing:border-box;width:100%;flex:1;min-width:0;min-height:0;border:0;background:transparent';
      iframe.referrerPolicy = 'no-referrer';
      if (resource === undefined && w.url) {
        try {
          if (new URL(w.url).origin === 'https://player.bilibili.com') {
            iframe.setAttribute('sandbox', iframe.getAttribute('sandbox') + ' allow-same-origin');
            iframe.allow = 'autoplay; fullscreen; encrypted-media; picture-in-picture';
            iframe.allowFullscreen = true;
          }
        } catch {}
      }
      // Only native desktop browsing exposes this toolbar; regular exported
      // iframes cannot read a cross-origin page's history or current location.
      const navigation = document.createElement('form');
      navigation.hidden = true;
      navigation.setAttribute('aria-label', '网页浏览工具栏');
      navigation.style.cssText =
        'display:none;align-items:center;gap:5px;flex-wrap:wrap;font:14px Arial;white-space:normal';
      root.insertBefore(navigation, iframe);
      let serial = 0;
      const command = (op: string, url?: string) => {
        iframe.dataset.browserCommand = JSON.stringify({ seq: ++serial, op, url });
      };
      const navButton = (label: string, op: string) => {
        const b = document.createElement('button');
        b.type = 'button';

        b.textContent = label;
        b.setAttribute('aria-label', label);
        b.style.cssText = 'font:inherit;padding:5px 8px';
        b.addEventListener('click', () => command(op), { signal: abort.signal });
        navigation.append(b);
        return b;
      };
      const back = navButton('后退', 'back'),
        forward = navButton('前进', 'forward');
      navButton('刷新', 'reload');
      navButton('停止加载', 'stop');
      const address = document.createElement('input');
      address.type = 'text';
      address.setAttribute('aria-label', '网页地址');
      address.value = w.url ?? '';
      address.style.cssText = 'min-width:100px;flex:1;font:inherit;padding:5px';
      navigation.append(address);
      const go = document.createElement('button');
      go.type = 'submit';
      go.textContent = '转到';
      navigation.append(go);
      const status = document.createElement('small');
      status.style.cssText = 'width:100%;color:#8b4f00';
      navigation.append(status);
      navigation.addEventListener(
        'submit',
        (event) => {
          event.preventDefault();
          try {
            const raw = address.value.trim();
            const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(raw) ? raw : 'https://' + raw);
            if (!['http:', 'https:'].includes(url.protocol)) throw Error();
            command('navigate', url.href);
          } catch {
            status.textContent = '请输入有效的HTTP或HTTPS网址';
          }
        },
        { signal: abort.signal },
      );
      const syncBrowser = () => {
        const active = iframe.dataset.nativeBrowser === 'true';
        navigation.hidden = !active;
        navigation.style.display = active ? 'flex' : 'none';
        try {
          const state = JSON.parse(iframe.dataset.browserState ?? '{}');
          back.disabled = !state.back;
          forward.disabled = !state.forward;
          if (document.activeElement !== address && state.url) address.value = state.url;
          status.textContent = state.error
            ? '网页加载失败：' + state.error
            : state.loading
              ? '正在加载…'
              : '';
        } catch {}
      };
      const browserObserver = new MutationObserver(syncBrowser);
      browserObserver.observe(iframe, {
        attributes: true,
        attributeFilter: ['data-native-browser', 'data-browser-state'],
      });
      dispose.push(() => browserObserver.disconnect());

      if (hooks.previewWeb) {
        // The editor supplies the isolated first frame after measuring the layout.
        if (!w.assetId && w.url && layout.description) make('small', layout.warning);
      } else if (resource !== undefined) {
        const token = randomToken();
        let bridgeActive = false;
        let presentationEnabled = false;
        const setPresentationControl = (enabled: boolean) => {
          presentationEnabled = enabled;
          if(enabled) host.dataset.presentationControl = 'true';
          else delete host.dataset.presentationControl;
          scene.dispatchEvent(new CustomEvent('openclass-presentation-control-change', {bubbles:true}));
        };
        const presentationNext = (event: Event) => {
          if(event.defaultPrevented || !bridgeActive || !presentationEnabled || !host.getClientRects().length || getComputedStyle(host).visibility === 'hidden' || host.closest('[data-interaction-hidden="true"]')) return;
          event.preventDefault();
          iframe.contentWindow?.postMessage({channel:'openclass.event.v1',event:{type:'presentationNext'}},'*');
        };
        scene.addEventListener('openclass-presentation-next', presentationNext);
        dispose.push(()=>{scene.removeEventListener('openclass-presentation-next',presentationNext);setPresentationControl(false);});
        let documentVersion = 0;
        const revokeBridge = () => {
          documentVersion++;
          bridgeActive = false;
          setPresentationControl(false);
        };
        iframe.addEventListener('load', revokeBridge);
        dispose.push(() => iframe.removeEventListener('load', revokeBridge));
        let requestWindow = performance.now(),
          requestCount = 0;
        const capture=captureFactory();
        dispose.push(()=>capture.dispose());
        const message = (event: MessageEvent) => {
          const m = event.data;
          if (
            event.source !== iframe.contentWindow ||
            !m ||
            m.channel !== 'openclass.v1' ||
            m.token !== token ||
            typeof m.id !== 'string' ||
            m.id.length > 100
          )
            return;
          bridgeActive = true;
          if (performance.now() - requestWindow > 1000) {
            requestWindow = performance.now();
            requestCount = 0;
          }
          if (++requestCount > 120) return;
          let result: unknown = true,
            error: string | undefined;
          try {
            const payload = m.payload ?? {},
              objects = Array.from(scene.querySelectorAll<HTMLElement>('[data-object]'));
            const node = objects.find((n) => n.dataset.object === payload.targetId);
            if (m.type === 'ai.ask') {
              if (!w.networkCapabilities?.includes('network.aiAsk.v1')) throw Error('组件未声明 network.aiAsk.v1');
              const version = documentVersion;
              const reply = (result?: unknown, error?: string) => {
                if (version === documentVersion && !abort.signal.aborted)
                  iframe.contentWindow?.postMessage({channel:'openclass.v1',id:m.id,result,error}, '*');
              };
              const handled = !host.dispatchEvent(new CustomEvent('openclass-html-ai-ask', {
                bubbles:true, cancelable:true, detail:{payload,reply},
              }));
              if (!handled) throw Error('此环境未提供教师课堂模型服务');
              return;
            }
            if(m.type==='capture') {
              void capture.invoke(payload).then(result=>iframe.contentWindow?.postMessage({channel:'openclass.v1',id:m.id,result},'*')).catch(e=>iframe.contentWindow?.postMessage({channel:'openclass.v1',id:m.id,error:String(e)},'*'));
              return;
            }
            if (m.type === 'context')
              result = {
                role: document.getElementById('viewport')?.dataset.projectionToken ? 'student' : 'teacher',
                instanceId: host.closest<HTMLElement>('[data-component]')?.dataset.object ?? host.dataset.object,
                parameters: (() => {const parent = host.closest<HTMLElement>('[data-component]');if(!parent)return {};const c=JSON.parse(parent.dataset.component!);return {...Object.fromEntries(c.definition.parameters.map((p:any)=>[p.key,p.default])),...c.values};})(),
                objects: objects.map((n) => ({ id: n.dataset.object, type: n.dataset.type })),
                assets: Object.fromEntries(
                  Object.entries(bridgeResources ?? {}).map(([id, i]) => [id, resources[i]]),
                ),
              };
            else if (m.type === 'presentationControl') {
              if(typeof payload.enabled !== 'boolean') throw Error('enabled 必须为布尔值');
              setPresentationControl(payload.enabled);
            }
            else if (m.type === 'presentationNext') {
              if(scene.getClientRects().length && getComputedStyle(scene).visibility !== 'hidden') document.dispatchEvent(new KeyboardEvent('keydown',{key:'PageDown',bubbles:true}));
            }
            else if (['stateRead', 'stateWrite', 'stateDelete', 'stateClear'].includes(m.type)) {
              if (!hooks.componentSessionState) throw Error('当前环境未提供组件会话状态');
              const id = host.dataset.object;
              if (!id || !scene.dataset.slide) throw Error('组件实例标识缺失');
              result = hooks.componentSessionState(JSON.stringify([scene.dataset.slide, id]), m.type, payload);
            }
            else if (['show', 'hide', 'toggle'].includes(m.type)) {
              if (!node) throw Error('对象不存在');
              const hidden = node.dataset.interactionHidden === 'true';
              node.dataset.interactionHidden = String(
                m.type === 'hide' || (m.type === 'toggle' && !hidden),
              );
            } else if (m.type === 'media') {
              const media = node?.querySelector('audio,video') as HTMLMediaElement | undefined;
              if (!media) throw Error('媒体不存在');
              if (payload.command === 'play') void media.play().catch(() => {});
              else if (payload.command === 'pause') media.pause();
              else if (payload.command === 'stop') {
                media.pause();
                media.currentTime = 0;
              } else throw Error('媒体命令无效');
            } else if (m.type === 'animation') {
              if (typeof payload.animationId !== 'string' || !hooks.trigger?.(payload.animationId))
                throw Error('动画不可用');
            } else if (m.type === 'network') {
              // Only this local-resource branch has a bridge; external URLs never receive it.
              if (!w.networkCapabilities?.length) {
                if(['activity.publish','activity.setView'].includes(payload.operation)){
                  let warning=root.querySelector<HTMLElement>('[data-publication-warning]');
                  if(!warning){warning=document.createElement('small');warning.dataset.publicationWarning='';warning.setAttribute('role','alert');root.prepend(warning);}
                  warning.textContent='发布请求未发送：本地网页未声明联网权限，无法确认学生页状态。';
                }
                throw Error('本地HTML未声明联网权限');
              }
              const reply = (result?: unknown, error?: string) => {
                if (bridgeActive && !abort.signal.aborted)
                  iframe.contentWindow?.postMessage(
                    { channel: 'openclass.v1', id: m.id, result, error },
                    '*',
                  );
              };
              host.dispatchEvent(
                new CustomEvent('openclass-network-request', {
                  bubbles: true,
                  detail: {
                    viewProblem: payload.operation==='activity.setView' && typeof m.viewIssue?.message==='string' ? m.viewIssue.message.slice(0,1000) : undefined,
                    operation: payload.operation,
                    payload: payload.payload,
                    resolve: (r: unknown) => reply(r),
                    reject: (e: unknown) => reply(undefined, String(e)),
                  },
                }),
              );
              return;
            } else if (m.type === 'variableRead' || m.type === 'variableUpdate') {
              const request: any = { type: m.type, payload };
              scene.dispatchEvent(new CustomEvent('openclass-data-command', { detail: request }));
              if (request.error || !request.handled) throw Error(request.error ?? '变量系统不可用');
              result = request.result;
            } else if (m.type === 'sequence') {
              if (
                typeof payload.sequenceId !== 'string' ||
                !hooks.trigger?.('sequence:' + payload.sequenceId)
              )
                throw Error('子序列不可用');
            } else if (m.type === 'panorama') {
              const host = node?.querySelector<HTMLElement>('[data-panorama-host]');
              if (!host) throw Error('目标不是全景组件');
              const request: any = { command: payload.command, payload: payload.parameters ?? {} };
              host.dispatchEvent(
                new CustomEvent('openclass-panorama-command', { detail: request }),
              );
              if (request.error || !request.handled) throw Error(request.error ?? '全景未加载');
              result = request.result ?? true;
            } else if (m.type === 'navigate') {
              if (typeof payload.slideId !== 'string') throw Error('页ID无效');
              hooks.navigate?.(payload.slideId);
            } else if (m.type === 'popupMedia' || m.type === 'popupPage') {
              const resource = bridgeResources?.[payload.assetId];
              if (m.type === 'popupMedia' && resource === undefined) throw Error('弹窗素材未授权');
              scene.dispatchEvent(
                new CustomEvent('openclass-popup', {
                  bubbles: true,
                  detail:
                    m.type === 'popupMedia'
                      ? { type: 'media', resource, popup: payload.popup }
                      : { type: 'pagePopup', target: payload.slideId, popup: payload.popup },
                }),
              );
            } else if (m.type === 'modelReady') {
              const target = host.closest<HTMLElement>('[data-type="component"]');
              iframe.dataset.model3dReady='true';
              if(target){
                const ids:string[]=target.dataset.model3dPending?JSON.parse(target.dataset.model3dPending):target.dataset.model3dView?[target.dataset.model3dView]:[];
                delete target.dataset.model3dPending;
                for(const viewId of ids)iframe.contentWindow?.postMessage({channel:'openclass.model3d.focus',viewId},'*');
              }
            } else if (m.type === 'modelPoint') {
              if(typeof payload.viewId !== 'string' || payload.viewId.length > 128) throw Error('观察点无效');
              host.dispatchEvent(new CustomEvent('openclass-model-point',{bubbles:true,detail:{type:'modelPoint',viewId:payload.viewId}}));
            } else if (m.type === 'signal') {
              if (
                typeof payload.name !== 'string' ||
                payload.name.length > 100 ||
                JSON.stringify(payload.value ?? null).length > 4096
              )
                throw Error('消息无效');
              scene.dispatchEvent(
                new CustomEvent('openclass-signal', {
                  detail: { type: 'signal', name: payload.name, value: payload.value },
                }),
              );
            } else throw Error('未知通信动作');
          } catch (e) {
            error = String(e);
          }
          if(m.type === 'context' && !error && typeof (window as any).openclassLoadResource === 'function') {
            const context = result as {assets: Record<string,string>};
            void Promise.all(Object.entries(context.assets).map(async ([id,src])=>[id,await (window as any).openclassLoadResource(src)]))
              .then(entries=>{if(!stopped)iframe.contentWindow?.postMessage({channel:'openclass.v1',id:m.id,result:{...context,assets:Object.fromEntries(entries)}},'*');})
              .catch(e=>iframe.contentWindow?.postMessage({channel:'openclass.v1',id:m.id,error:String(e)},'*'));
            return;
          }
          iframe.contentWindow?.postMessage(
            { channel: 'openclass.v1', id: m.id, result, error },
            '*',
          );
        };
        const relay = (event: Event) =>
          bridgeActive &&
          iframe.contentWindow?.postMessage(
            { channel: 'openclass.event.v1', event: (event as CustomEvent).detail },
            '*',
          );
        window.addEventListener('message', message);
        scene.addEventListener('openclass-signal', relay);
        scene.addEventListener('openclass-panorama-event', relay);
        host.addEventListener('openclass-network-event', relay);
        const objectEvent = (event: Event) => {
          const n = (event.target as HTMLElement)?.closest<HTMLElement>('[data-object]');
          if (n && bridgeActive)
            iframe.contentWindow?.postMessage(
              {
                channel: 'openclass.event.v1',
                event: {
                  type: event.type === 'ended' ? 'mediaEnded' : 'click',
                  targetId: n.dataset.object,
                },
              },
              '*',
            );
        };
        scene.addEventListener('click', objectEvent);
        scene.addEventListener('ended', objectEvent, true);
        dispose.push(() => {
          host.dispatchEvent(new CustomEvent('openclass-network-dispose', { bubbles: true }));
          window.removeEventListener('message', message);
          scene.removeEventListener('openclass-signal', relay);
          scene.removeEventListener('openclass-panorama-event', relay);
          host.removeEventListener('openclass-network-event', relay);
          scene.removeEventListener('click', objectEvent);
          scene.removeEventListener('ended', objectEvent, true);
        });
        // Serialized into the component realm, before postMessage attempts structured cloning.
        function checkViewParameters(parameters:unknown){
          const invalid=(path:string,hint:string):never=>{throw Object.assign(Error(path+'：'+hint),{code:'VIEW_PARAMETERS_INVALID',path});};
          const ancestors=new Set<object>();
          function visit(value:unknown,path:string,depth:number){
            if(depth>10)invalid(path,'嵌套超过 10 层');
            if(value===null||typeof value==='boolean'||(typeof value==='number'&&Number.isFinite(value)))return;
            if(typeof value==='string'){if(value.length>10000)invalid(path,'文字超过 10000 个字符');return;}
            if(!value||typeof value!=='object')return invalid(path,'请传入可保存为 JSON 的值');
            if(value instanceof Node)invalid(path,'传入了网页节点；请取控件的 value 或文字内容');
            if(!Array.isArray(value)&&Object.getPrototypeOf(value)!==Object.prototype&&Object.getPrototypeOf(value)!==null)invalid(path,'请使用普通 JSON 对象');
            if(ancestors.has(value))invalid(path,'存在循环引用');
            const keys=Object.keys(value);
            if(keys.length>1000)invalid(path,'单个数组或对象超过 1000 项');
            ancestors.add(value);
            for(const key of keys){
              const child=Array.isArray(value)?path+'['+key+']':/^[A-Za-z_$][\w$]*$/.test(key)?path+'.'+key:path+'['+JSON.stringify(key)+']';
              if(['__proto__','constructor','prototype'].includes(key))invalid(child,'不支持此字段名');
              visit((value as Record<string,unknown>)[key],child,depth+1);
            }
            ancestors.delete(value);
          }
          if(!parameters||typeof parameters!=='object'||Array.isArray(parameters))invalid('parameters','须传入 JSON 对象；没有公开参数可传 {}');
          visit(parameters,'parameters',0);
          if(new TextEncoder().encode(JSON.stringify(parameters)).byteLength>16384)invalid('parameters','公开参数超过 16 KiB，请使用课堂素材接口传递媒体');
        }
        const sdk = `<script>(()=>{let seq=0;const pending=new Map(),listeners=new Set();window.OpenClass={request:(type,payload={})=>new Promise((resolve,reject)=>{const id=String(++seq);const timeout=setTimeout(()=>{pending.delete(id);reject(Error('宿主响应超时'));},type==='ai.ask'||(type==='network'&&payload.operation==='slides.start')?200000:type==='network'&&['activity.publish','activity.setView'].includes(payload?.operation)?25000:5000);let issue;if(type==='network'&&payload?.operation==='activity.setView'){try{(${checkViewParameters.toString()})(payload.payload?.parameters);}catch(e){issue={code:'VIEW_PARAMETERS_INVALID',path:e.path||'parameters',message:e.message};payload={operation:'activity.setView',payload:{id:typeof payload.payload?.id==='string'?payload.payload.id:''}};}}pending.set(id,{resolve,reject,timeout,issue});try{parent.postMessage({channel:'openclass.v1',token:${JSON.stringify(token)},id,type,payload,viewIssue:issue},'*');}catch(e){pending.delete(id);clearTimeout(timeout);reject(e);}}),on:fn=>{listeners.add(fn);return()=>listeners.delete(fn);}};addEventListener('message',e=>{if(e.source!==parent)return;const m=e.data;if(m?.channel==='openclass.event.v1')listeners.forEach(fn=>fn(m.event));if(m?.channel!=='openclass.v1')return;const p=pending.get(m.id);if(p){clearTimeout(p.timeout);pending.delete(m.id);m.error?p.reject(Object.assign(Error(m.error),p.issue?{code:p.issue.code,path:p.issue.path}:{})):p.resolve(m.result);}});addEventListener('load',()=>{OpenClass.request('context').catch(()=>{});});})();<\/script>`;
        const src = resources[resource];
        const loading = make('small', '正在加载离线网页…');
        loading.style.position = 'absolute';
        const decode = fetch(src, { signal: abort.signal }).then((response) => response.text());
        const csp = (externalOrigins:string) => `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data: ${externalOrigins}; style-src 'unsafe-inline' data: blob: ${externalOrigins}; img-src data: blob: ${externalOrigins}; media-src data: blob: ${externalOrigins}; font-src data: blob: ${externalOrigins}; connect-src data: blob:; worker-src blob: data:; frame-src data: blob:${w.allowNavigation ? ' https: http:' : ''}; form-action ${w.allowNavigation ? 'https: http:' : "'none'"}; base-uri 'none'">`;
        void decode
          .then((html) => {
            if (stopped || abort.signal.aborted) return;
            html = compatibleLoader(html);
            const navigation = w.allowNavigation
              ? `<script>(()=>{addEventListener('click',e=>{const a=e.target?.closest?.('a[href]');if(!a||a.hasAttribute('download'))return;if(['_blank','_top','_parent'].includes(a.target.toLowerCase())||a.target&&!['_self'].includes(a.target.toLowerCase()))a.target='_self';},true);addEventListener('submit',e=>{if(e.target instanceof HTMLFormElement)e.target.target='_self';},true);window.open=(url)=>{if(url){try{const next=new URL(String(url),location.href);if(['http:','https:'].includes(next.protocol)||String(url).startsWith('#'))location.assign(next.href);}catch{}}return null;};})();<\/script>`
              : '';
            let externalOrigins='';
            try {const config=JSON.parse(new DOMParser().parseFromString(html,'text/html').getElementById('oci-config')?.textContent||'null');externalOrigins=[...new Set(Object.values(config?.files||{}).flatMap((f:any)=>{try{const u=new URL(f.src);return f.external&&['http:','https:'].includes(u.protocol)?[u.origin]:[];}catch{return [];}}))].join(' ');}catch{}
            iframe.srcdoc = '<!doctype html><meta charset="utf-8">' + csp(externalOrigins) + sdk + ((window as any).ocProjectionSnapshotScript || '') + navigation + (w.autoFitWeb?fitScript:'') + html + (w.hideScrollbars?scrollbarStyle:'');
            loading.remove();
          })
          .catch((error) => {
            if (!abort.signal.aborted) loading.textContent = '离线网页加载失败：' + String(error);
          });
      } else if (w.url) {
        iframe.src = w.url;
        if (layout.description) make('small', layout.warning).style.color = '#8b4f00';
      } else {
        iframe.remove();
        make('p', '在对象属性中导入单文件HTML，或设置外部网页地址。');
      }
      dispose.push(() => {
        iframe.src = 'about:blank';
        iframe.remove();
      });
    }
    // Apply part typography after built-in layout defaults (which use cssText).
    for (const node of root.querySelectorAll<HTMLElement>('[data-widget-part]')) {
      applyPart(node, node.dataset.widgetPart as 'title' | 'body' | 'button' | 'description');
    }
    if (w.appearance) {
      root.style.position = 'relative';
      root.style.padding = '0';
      for (const [part, box] of Object.entries(w.appearance.parts)) {
        const nodes = Array.from(root.children).filter(
          (n) => (n as HTMLElement).dataset.widgetPart === part,
        );
        if (!nodes.length) continue;
        const region = document.createElement('div');
        region.dataset.widgetRegion = part;
        region.style.cssText =
          'position:absolute;box-sizing:border-box;display:flex;flex-direction:column;gap:4px;overflow:auto;min-width:0;min-height:0';
        Object.assign(region.style, {
          justifyContent:
            box.vertical === 'middle'
              ? 'center'
              : box.vertical === 'bottom'
                ? 'flex-end'
                : 'flex-start',
          left: box.x + '%',
          top: box.y + '%',
          width: box.width + '%',
          height: box.height + '%',
          padding: box.padding ? `${box.padding.top}px ${box.padding.right}px ${box.padding.bottom}px ${box.padding.left}px` : undefined,
          borderStyle: box.borderStyle,
          boxShadow: box.shadow === 'offset' ? `4px 4px 0 ${box.borderColor ?? '#24364b'}` : box.shadow === 'soft' ? '0 5px 16px #17233d22' : box.shadow === 'none' ? 'none' : undefined,

        });
        if (
          box.visible === false ||
          (part === 'title' && w.showTitle === false) ||
          (part === 'description' && w.showDescription === false)
        )
          region.hidden = true;
        if (region.hidden) region.style.display = 'none';
        for (const n of nodes) region.append(n);
        root.append(region);
      }
    }
    // Prevent widget input from consuming the presentation timeline.
    root.addEventListener('click', (e) => e.stopPropagation(), { signal: abort.signal });
    root.addEventListener('keydown', (e) => e.stopPropagation(), { signal: abort.signal });
    dispose.push(() => {
      stopped = true;
      clear();
      recognition?.abort();
      root.remove();
    });
  }
  return () => {
    abort.abort();
    dispose.forEach((fn) => fn());
  };
}
