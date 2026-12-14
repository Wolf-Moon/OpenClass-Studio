import type { EffectSettings } from './catalog.js';
import { transitionShader } from './shader.js';

/** All dependencies injected: same implementation runs in Electron and file:// exports. */
export function createTransitionRenderer(
  shaderFactory: typeof transitionShader = transitionShader,
) {
  const kinds =
    'dissolve burn ink brush shape strips tiles scan shutters diaphragm vortex ripple liquid cloth lens fold curl fisheye shatter puzzle tileFlip cards curtain depth pixel mosaic glitch contour luminance defocus particles sand warp echoes ribbons'.split(
      ' ',
    );
  function image(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve, reject) => {
      const im = new Image(),
        timer = setTimeout(() => reject(Error('转场画面准备超时')), 4000);
      im.onload = () => {
        clearTimeout(timer);
        resolve(im);
      };
      im.onerror = () => {
        clearTimeout(timer);
        reject(Error('无法准备转场画面'));
      };
      im.src = src;
    });
  }
  function snapshot(node: HTMLElement): Promise<CanvasImageSource> {
    try {
      if (node.querySelector('iframe,webview')) throw Error('网页组件使用兼容淡入淡出');
      const copy = node.cloneNode(true) as HTMLElement;
      const originals = [node, ...node.querySelectorAll('*')],
        clones = [copy, ...copy.querySelectorAll('*')];
      if (originals.length > 5000) throw Error('复杂页面使用兼容淡入淡出');
      originals.forEach((source, i) => {
        const target = clones[i] as HTMLElement,
          computed = getComputedStyle(source);
        if (target.style)
          for (let k = 0; k < computed.length; k++) {
            const key = computed[k];
            // The canvas already centers the slide. In serialized SVG, logical insets
            // can override left/top and shift the entire snapshot a second time.
            if (i === 0 && key.startsWith('inset-')) continue;
            target.style.setProperty(key, computed.getPropertyValue(key));
          }
        target.removeAttribute('hidden');
        if (source instanceof HTMLCanvasElement || source instanceof HTMLVideoElement) {
          const c = document.createElement('canvas');
          c.width = source instanceof HTMLVideoElement ? source.videoWidth : source.width;
          c.height = source instanceof HTMLVideoElement ? source.videoHeight : source.height;
          if (!c.width || !c.height) throw Error('媒体尚未就绪，使用兼容淡入淡出');
          c.getContext('2d')!.drawImage(source, 0, 0);
          const img = document.createElement('img');
          img.src = c.toDataURL();
          img.style.cssText = target.style.cssText;
          target.replaceWith(img);
          c.width = c.height = 0;
        }
      });
      copy.style.transform = 'none';
      copy.style.position = 'relative';
      copy.style.margin = '0';
      copy.style.left = '0';
      copy.style.top = '0';
      copy.style.right = 'auto';
      copy.style.bottom = 'auto';
      copy.style.visibility = 'visible';
      copy.style.opacity = '1';
      copy.style.display = 'block';
      copy.querySelectorAll('script,style,audio').forEach((n) => n.remove());
      const fontStyle = document.createElement('style');
      fontStyle.textContent = Array.from(document.styleSheets)
        .flatMap((sheet) => {
          try {
            return Array.from(sheet.cssRules)
              .filter((r) => r.type === CSSRule.FONT_FACE_RULE)
              .map((r) => r.cssText);
          } catch {
            return [];
          }
        })
        .join('\n');
      copy.prepend(fontStyle);
      const w = node.clientWidth,
        h = node.clientHeight;
      const xml = new XMLSerializer().serializeToString(copy);
      // data SVG, never Blob SVG: Chromium permits foreignObject texture readback for data URLs.
      const ratio = Math.min(1, 1920 / Math.max(w, h));
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${Math.max(1, Math.round(w * ratio))}" height="${Math.max(1, Math.round(h * ratio))}" viewBox="0 0 ${w} ${h}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
      return image('data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg));
    } catch (e) {
      return Promise.reject(e);
    }
  }
  function play(
    host: HTMLElement,
    old: Promise<CanvasImageSource>,
    next: Promise<CanvasImageSource>,
    settings: EffectSettings,
    duration: number,
    bounds?: HTMLElement,
    ease: (p: number) => number = (p) => p,
  ) {
    let cancelled = false,
      raf = 0,
      gl: WebGLRenderingContext | null = null,
      program: WebGLProgram | null = null,
      buffer: WebGLBuffer | null = null;
    let position = 0,
      paused = false,
      last = 0,
      ready = false;
    let finish!: () => void;
    const finished = new Promise<void>((r) => (finish = r));
    const canvas = document.createElement('canvas');
    canvas.dataset.transitionMechanism = settings.kind;
    const weak =
      (navigator.hardwareConcurrency || 4) <= 4 || ((navigator as any).deviceMemory ?? 8) <= 4;
    const low = settings.quality === 'low' || (settings.quality !== 'high' && weak),
      limit = low ? 960 : 1920;
    const width = bounds?.clientWidth ?? host.clientWidth,
      height = bounds?.clientHeight ?? host.clientHeight;
    canvas.width = Math.max(1, Math.round(width * Math.min(1, limit / Math.max(width, height))));
    canvas.height = Math.max(1, Math.round(height * Math.min(1, limit / Math.max(width, height))));
    canvas.style.cssText =
      'position:absolute;pointer-events:none;z-index:30;transform-origin:top left;';
    canvas.style.width = width + 'px';
    canvas.style.height = height + 'px';
    canvas.style.left = bounds?.style.left || (bounds?.offsetLeft ?? 0) + 'px';
    canvas.style.top = bounds?.style.top || (bounds?.offsetTop ?? 0) + 'px';
    canvas.style.transform = bounds?.style.transform ?? '';
    const textures: WebGLTexture[] = [],
      shaders: WebGLShader[] = [];
    let failure: string | undefined;
    function cleanup() {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      cancelAnimationFrame(raf);
      textures.forEach((t) => gl?.deleteTexture(t));
      shaders.forEach((s) => gl?.deleteShader(s));
      if (buffer) gl?.deleteBuffer(buffer);
      if (program) gl?.deleteProgram(program);
      gl?.getExtension('WEBGL_lose_context')?.loseContext();
      gl = null;
      canvas.remove();
      finish();
    }
    function draw() {
      if (!gl || !program) return;
      const t = position / duration;
      const p =
        settings.easing === 'ease-in'
          ? t * t
          : settings.easing === 'ease-out'
            ? 1 - (1 - t) * (1 - t)
            : settings.easing === 'ease-in-out'
              ? t * t * (3 - 2 * t)
              : settings.easing === 'linear'
                ? t
                : ease(t);
      gl.uniform1f(gl.getUniformLocation(program, 'progress'), Math.min(1, Math.max(0, p)));
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    const controller = {
      finished,
      get failure() {
        return failure;
      },
      get ready() {
        return ready;
      },
      get position() {
        return position;
      },
      duration,
      seek(t: number) {
        position = Math.max(0, Math.min(duration, t));
        draw();
      },
      pause() {
        paused = true;
      },
      play() {
        paused = false;
        last = performance.now();
      },
      cancel() {
        cancelled = true;
        cleanup();
      },
      canvas,
    };
    function onContextLost(e: Event) {
      e.preventDefault();
      failure = '图形上下文丢失';
      controller.cancel();
    }
    canvas.addEventListener('webglcontextlost', onContextLost);
    void (async () => {
      try {
        const [a, b] = await Promise.all([old, next]);
        if (cancelled) return;
        gl = canvas.getContext('webgl', {
          alpha: false,
          antialias: false,
          depth: false,
          preserveDrawingBuffer: true,
        });
        if (!gl) throw Error('WebGL不可用');
        const compile = (type: number, src: string) => {
          const s = gl!.createShader(type)!;
          shaders.push(s);
          gl!.shaderSource(s, src);
          gl!.compileShader(s);
          if (!gl!.getShaderParameter(s, gl!.COMPILE_STATUS))
            throw Error(gl!.getShaderInfoLog(s) || '着色器编译失败');
          return s;
        };
        program = gl.createProgram()!;
        gl.attachShader(
          program,
          compile(
            gl.VERTEX_SHADER,
            'attribute vec2 point;varying vec2 uv;void main(){uv=vec2((point.x+1.)*.5,(1.-point.y)*.5);gl_Position=vec4(point,0,1);}',
          ),
        );
        gl.attachShader(program, compile(gl.FRAGMENT_SHADER, shaderFactory()));
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error('转场着色器链接失败');
        gl.useProgram(program);
        buffer = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(
          gl.ARRAY_BUFFER,
          new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
          gl.STATIC_DRAW,
        );
        const attr = gl.getAttribLocation(program, 'point');
        gl.enableVertexAttribArray(attr);
        gl.vertexAttribPointer(attr, 2, gl.FLOAT, false, 0, 0);
        const mask = document.createElement('canvas');
        mask.width = 512;
        mask.height = 512;
        const ctx = mask.getContext('2d')!;
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, 512, 512);
        if (settings.kind === 'brush') {
          // Travel-time map: paint broad overlapping strokes, then fill any missed area at completion.
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, 512, 512);
          const path = settings.path ?? [
            [0, 15],
            [100, 15],
            [100, 50],
            [0, 50],
            [0, 85],
            [100, 85],
          ];
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.lineWidth = 24 + (settings.intensity ?? 50) * 2;
          for (let i = 1; i < path.length; i++)
            for (let k = 0; k < 32; k++) {
              const t = k / 32,
                u = (k + 1) / 32;
              const v = Math.round(((i - 1 + t) / (path.length - 1)) * 0.93 * 255);
              ctx.strokeStyle = `rgb(${v},${v},${v})`;
              ctx.beginPath();
              ctx.moveTo(
                (path[i - 1][0] * (1 - t) + path[i][0] * t) * 5.12,
                (path[i - 1][1] * (1 - t) + path[i][1] * t) * 5.12,
              );
              ctx.lineTo(
                (path[i - 1][0] * (1 - u) + path[i][0] * u) * 5.12,
                (path[i - 1][1] * (1 - u) + path[i][1] * u) * 5.12,
              );
              ctx.stroke();
            }
        } else if (settings.shape === 'image' && settings.mask) {
          ctx.drawImage(await image(settings.mask), 0, 0, 512, 512);
        } else {
          ctx.fillStyle = '#fff';
          ctx.font = 'bold 120px sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(settings.text || '下一页', 256, 256, 480);
        }
        if (cancelled) return;
        for (const [i, source] of [a, b, mask].entries()) {
          const texture = gl.createTexture()!;
          textures.push(texture);
          gl.activeTexture(gl.TEXTURE0 + i);
          gl.bindTexture(gl.TEXTURE_2D, texture);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
          // Bound texture memory independently of the original canvas/image dimensions.
          const scaled = document.createElement('canvas');
          scaled.width = canvas.width;
          scaled.height = canvas.height;
          scaled.getContext('2d')!.drawImage(source, 0, 0, scaled.width, scaled.height);
          gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, scaled);
          scaled.width = scaled.height = 0;
          gl.uniform1i(
            gl.getUniformLocation(program, ['oldImage', 'newImage', 'shapeImage'][i]),
            i,
          );
        }
        const set = (name: string, n: number) =>
          gl!.uniform1f(gl!.getUniformLocation(program!, name), n);
        set('mode', kinds.indexOf(settings.kind));
        set('intensity', settings.intensity ?? 50);
        set('count', settings.count ?? 12);
        set('softness', settings.softness ?? 10);
        set('angle', (((settings.angle ?? 0) + (settings.reverse ? 180 : 0)) * Math.PI) / 180);
        set('stagger', (settings.stagger ?? 35) / 100);
        set('seed', settings.seed ?? 1);
        set('reverse', settings.reverse ? 1 : 0);
        set(
          'shapeKind',
          ['circle', 'diamond', 'star', 'text', 'image'].indexOf(settings.shape ?? 'circle'),
        );
        gl.uniform2f(
          gl.getUniformLocation(program, 'center'),
          (settings.x ?? 50) / 100,
          (settings.y ?? 50) / 100,
        );
        gl.uniform2f(gl.getUniformLocation(program, 'resolution'), canvas.width, canvas.height);
        set('tintAlpha',settings.color==='transparent'?0:1);
        const c = settings.color==='transparent'?'#000000':settings.color ?? '#ffd173';
        gl.uniform3f(
          gl.getUniformLocation(program, 'tint'),
          parseInt(c.slice(1, 3), 16) / 255,
          parseInt(c.slice(3, 5), 16) / 255,
          parseInt(c.slice(5, 7), 16) / 255,
        );
        gl.viewport(0, 0, canvas.width, canvas.height);
        draw();
        host.append(canvas);
        ready = true;
        last = performance.now();
        const tick = (now: number) => {
          if (cancelled) return;
          if (!paused) position = Math.min(duration, position + now - last);
          last = now;
          if (!paused) draw();
          if (position >= duration && !paused) {
            cleanup();
            return;
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      } catch (e) {
        failure = String(e);
        cleanup();
      }
    })();
    return controller;
  }
  return { snapshot, play };
}
