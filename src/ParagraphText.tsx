import {FontSelect} from './LocalFonts';
import {ColorInput} from './ColorInput';
import { useLocalFonts } from './LocalFonts';
import { NumberField } from './NumberField';
import { createPortal } from 'react-dom';
import {
  formatText,
  sliceText,
  joinText,
  reconcileText,
  styleAt,
  type TextStyle,
} from './textRuns';
import { useLayoutEffect, useRef, useEffect, useState } from 'react';
import { paragraphMarkup, paragraphPatch, paragraphDefaults, type Paragraph } from './paragraphs';
import type { CanvasElement } from './model';
import {textEffectNames,type TextEffectKind} from './textAnimation';
export function ParagraphText({
  element,
  editing,
  onChange,
  onFinish,
  onRange,
  onUndo,
  onTextAnimation,
  fonts = [],
}: {
  element: CanvasElement;
  editing: boolean;
  fonts?: string[];
  onChange: (props: Partial<CanvasElement['props']>) => void;
  onFinish: () => void;
  onRange?: (start: number, end: number) => void;
  onUndo?: (redo: boolean) => void;
  onTextAnimation?: (kind:TextEffectKind,range:{start:number;text:string})=>void;
}) {
  const localFonts = useLocalFonts();
  const node = useRef<HTMLDivElement>(null),
    current = useRef(element.props.paragraphs!);
  current.current = element.props.paragraphs?.length ? element.props.paragraphs : [{...paragraphDefaults,text:''}];
  const [overflow, setOverflow] = useState(false);
  const composing = useRef(false);
  const toolbarOwnsSelection = useRef(false);
  type TextSelection = { start: number; end: number; a: number; b: number };
  const remembered = useRef<TextSelection | undefined>(undefined);
  const [selectedText, setSelectedText] = useState('');
  const [localStyle, setLocalStyle] = useState<TextStyle>({});
  function textSelection(): TextSelection | undefined {
    const sel = window.getSelection();
    if (
      !sel?.rangeCount ||
      !node.current?.contains(sel.anchorNode) ||
      !node.current.contains(sel.focusNode)
    )
      return;
    const range = sel.getRangeAt(0),
      blocks = Array.from(node.current.querySelectorAll('[data-paragraph-text]'));
    const locate = (container: Node, pos: number, last: boolean) => {
      let i = blocks.findIndex((b) => b.contains(container));
      if (i < 0)
        return {
          i: last ? current.current.length - 1 : 0,
          offset: last ? current.current.at(-1)!.text.length : 0,
        };
      const r = document.createRange();
      r.selectNodeContents(blocks[i]);
      r.setEnd(container, pos);
      return { i, offset: r.toString().length };
    };
    const a = locate(range.startContainer, range.startOffset, false),
      b = locate(range.endContainer, range.endOffset, true);
    return { start: a.i, end: b.i, a: a.offset, b: b.offset };
  }
  function restoreSelection(v: TextSelection) {
    if (!node.current) return;
    const point = (i: number, offset: number): [Node, number] => {
      const blocks = node.current!.querySelectorAll('[data-paragraph-text]');
      const root = blocks[Math.max(0,Math.min(i,blocks.length-1))] ?? node.current!;
      offset=Math.max(0,offset);
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n: Node | null;
      while ((n = w.nextNode())) {
        if (offset <= n.textContent!.length) return [n, offset];
        offset -= n.textContent!.length;
      }
      return [root, root.childNodes.length];
    };
    const r = document.createRange();
    r.setStart(...point(v.start, v.a));
    r.setEnd(...point(v.end, v.b));
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(r);
  }
  function applyStyle(patch: TextStyle | null) {
    const v = remembered.current;
    if (!v || !selectedText || composing.current) return;
    const next = current.current.map((p, i) =>
      i < v.start || i > v.end
        ? p
        : formatText(p, i === v.start ? v.a : 0, i === v.end ? v.b : p.text.length, patch),
    );
    const restore = document.activeElement === node.current;
    current.current = next;
    node.current!.innerHTML = paragraphMarkup(next, element.props.underline);
    onChange(paragraphPatch(next));
    if (restore) restoreSelection(v);
    setLocalStyle(patch === null ? {} : { ...localStyle, ...patch });
  }

  const selection = () => {
    const s = window.getSelection();
    if (
      !s?.rangeCount ||
      !node.current?.contains(s.anchorNode) ||
      !node.current.contains(s.focusNode)
    )
      return;
    const block = (n: Node | null) =>
      (n?.nodeType === 1 ? (n as Element) : n?.parentElement)?.closest<HTMLElement>(
        '[data-paragraph]',
      );
    const a = block(s.anchorNode),
      b = block(s.focusNode);
    if (!a || !b) return { s, start: 0, end: current.current.length - 1 };
    return {
      s,
      start: Math.min(Number(a.dataset.paragraph), Number(b.dataset.paragraph)),
      end: Math.max(Number(a.dataset.paragraph), Number(b.dataset.paragraph)),
    };
  };
  const caret = (i: number, offset: number) => {
    const text = node.current?.querySelectorAll('[data-paragraph-text]')[i];
    if (!text) return;
    const w = document.createTreeWalker(text, NodeFilter.SHOW_TEXT);
    let n = w.nextNode(),
      left = offset;
    const r = document.createRange();
    r.selectNodeContents(text);
    r.collapse(false);
    while (n) {
      if (left <= (n.textContent?.length ?? 0)) {
        r.setStart(n, left);
        r.collapse(true);
        break;
      }
      left -= n.textContent?.length ?? 0;
      n = w.nextNode();
    }
    const s = window.getSelection();
    s?.removeAllRanges();
    s?.addRange(r);
  };
  useLayoutEffect(() => {
    if (composing.current) return;
    if (
      node.current &&
      node.current.innerHTML !== paragraphMarkup(current.current, element.props.underline)
    ) {
      const sel = document.activeElement === node.current ? textSelection() : undefined;
      node.current.innerHTML = paragraphMarkup(current.current, element.props.underline);
      if (sel) restoreSelection(sel);
    }
  }, [element.props.paragraphs, element.props.underline]);
  useLayoutEffect(() => {
    if (editing) {
      node.current?.focus();
      caret(current.current.length - 1, current.current.at(-1)!.text.length);
    }
  }, [editing]);
  useEffect(() => {
    const update = () => {
      if (
        document.activeElement !== node.current ||
        (toolbarOwnsSelection.current && window.getSelection()?.isCollapsed)
      )
        return;
      const r = selection();
      if (r) onRange?.(r.start, r.end);
      const v = textSelection();
      remembered.current = v;
      setSelectedText(window.getSelection()?.toString() ?? '');
      if (v) setLocalStyle(styleAt(current.current[v.start], v.a));
    };
    document.addEventListener('selectionchange', update);
    return () => document.removeEventListener('selectionchange', update);
  }, [onRange]);
  useEffect(() => {
    const n = node.current;
    if (!n) return;
    const update = () =>
      setOverflow(
        n.scrollHeight >
          element.height -
            Math.min(element.props.textLayout?.top ?? 0, element.height / 2) -
            Math.min(element.props.textLayout?.bottom ?? 0, element.height / 2) +
            0.5,
      );
    const observer = new ResizeObserver(update);
    observer.observe(n);
    update();
    return () => observer.disconnect();
  }, [element]);
  function replaceSelection(text: string, soft = false) {
    const found = selection();
    if (!found) return;
    const { s, start, end } = found,
      r = s.getRangeAt(0);
    const offset = (index: number, container: Node, pos: number) => {
      if (container === node.current) return pos === 0 ? 0 : current.current[index].text.length;
      const range = document.createRange();
      range.selectNodeContents(node.current!.querySelectorAll('[data-paragraph-text]')[index] ?? node.current!);
      try {
        range.setEnd(container, pos);
      } catch {}
      return range.toString().length;
    };
    const a = offset(start, r.startContainer, r.startOffset),
      b = offset(end, r.endContainer, r.endOffset),
      old = current.current;
    const chunks = soft ? [text] : text.split('\n'),
      prefix = old[start].text.slice(0, a),
      suffix = old[end].text.slice(b);
    const inherited = styleAt(old[start], Math.max(0, a - (a === b ? 1 : 0)));
    const inserted = chunks.map((t, i) =>
      joinText([
        sliceText(old[start], 0, i === 0 ? a : 0),
        {
          ...old[start],
          text: t,
          runs:
            t && Object.keys(inherited).length
              ? [{ start: 0, end: t.length, style: inherited }]
              : undefined,
        },
        sliceText(
          old[end],
          i === chunks.length - 1 ? b : old[end].text.length,
          old[end].text.length,
        ),
      ]),
    );
    const next = [...old.slice(0, start), ...inserted, ...old.slice(end + 1)];
    current.current = next;
    node.current!.innerHTML = paragraphMarkup(next, element.props.underline);
    onChange(paragraphPatch(next));
    caret(
      start + inserted.length - 1,
      (inserted.length === 1 ? prefix.length : 0) + chunks.at(-1)!.length,
    );
  }
  const inputHandler = useRef((event: InputEvent) => {});
  inputHandler.current = (event) => {
    if (composing.current || event.isComposing) return;
    if (event.inputType === 'insertText' && event.data !== null) {
      event.preventDefault();
      replaceSelection(event.data, true);
    }
    if (event.inputType.startsWith('delete')) {
      const found = selection();
      if (!found) return;
      event.preventDefault();
      if (found.s.isCollapsed) {
        found.s.modify(
          'extend',
          event.inputType.includes('Backward') ? 'backward' : 'forward',
          event.inputType.includes('Word') ? 'word' : 'character',
        );
      }
      replaceSelection('', true);
    }
  };
  useEffect(() => {
    const n = node.current!;
    const handler = (e: Event) => inputHandler.current(e as InputEvent);
    n.addEventListener('beforeinput', handler);
    return () => n.removeEventListener('beforeinput', handler);
  }, []);
  return (
    <>
      {editing &&
        createPortal(
          <div
            className="local-text-toolbar"
            role="toolbar"
            aria-label="局部文字样式"
            onPointerDown={(e) => {
              toolbarOwnsSelection.current = true;
              e.stopPropagation();
            }}
            onFocusCapture={() => {
              toolbarOwnsSelection.current = true;
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.target as HTMLInputElement).type === 'number')
                e.preventDefault();
              e.stopPropagation();
            }}
            style={{
              position: 'fixed',
              left: '50%',
              transform: 'translateX(-50%)',
              width: 'max-content',
              bottom: 40,
              zIndex: 1000,
              background: '#fff',
              color: '#17233d',
              border: '1px solid #aab6c8',
              borderRadius: 8,
              padding: 10,
              boxShadow: '0 3px 16px #0003',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
              maxWidth: 'calc(100vw - 32px)',
              flexWrap: 'wrap',
            }}
          >
            <span>
              {selectedText ? `已选 ${selectedText.length} 字` : '请选中要设置样式的文字'}
            </span>
            {onTextAnimation&&<label>选区动画<select aria-label="为画布选中文字添加动画" value="" disabled={!selectedText||(element.animations?.length??0)>=100} onChange={e=>{
              const v=remembered.current;
              if(!v||!e.target.value)return;
              const pars=current.current,offset=(i:number,n:number)=>pars.slice(0,i).reduce((t,p)=>t+p.text.length+1,n);
              const start=offset(v.start,v.a),end=offset(v.end,v.b);
              const text=pars.map(p=>p.text).join('\n').slice(start,end);
              if(text)onTextAnimation(e.target.value as TextEffectKind,{start,text});
            }}><option value="">添加效果…</option>{Object.entries(textEffectNames).map(([v,t])=><option key={v} value={v}>{t}</option>)}</select></label>}
            <label>
              局部字体
<FontSelect label="局部字体" disabled={!selectedText} value={localStyle.fontFamily ?? element.props.fontFamily} extra={fonts} onChange={v=>applyStyle({fontFamily:v})}/>
            </label>
            <fieldset
              disabled={!selectedText}
              style={{ border: 0, padding: 0, margin: 0, width: 80 }}
            >
              <NumberField
                label="局部字号"
                value={
                  localStyle.fontSize ??
                  current.current[remembered.current?.start ?? 0]?.fontSize ??
                  element.props.fontSize
                }
                min={8}
                max={240}
                onChange={(fontSize) => applyStyle({ fontSize })}
              />
            </fieldset>
            <fieldset disabled={!selectedText} style={{border:0,padding:0,margin:0,width:100}}>
              <NumberField commitOnBlur label="局部字间距 px" value={localStyle.letterSpacing??current.current[remembered.current?.start??0]?.letterSpacing??0} min={-100} max={1000} step={.1} onChange={letterSpacing=>applyStyle({letterSpacing})}/>
            </fieldset>
            <label>
              局部颜色
              <ColorInput
                aria-label="局部颜色"
                type="color"
                disabled={!selectedText}
                value={localStyle.color ?? element.props.color}
                onChange={(e) => applyStyle({ color: e.target.value })}
              />
            </label>
            {(['bold', 'italic', 'underline'] as const).map((key, i) => (
              <button
                key={key}
                disabled={!selectedText}
                aria-pressed={localStyle[key] ?? element.props[key]}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => applyStyle({ [key]: !(localStyle[key] ?? element.props[key]) })}
              >
                {['局部加粗', '局部斜体', '局部下划线'][i]}
              </button>
            ))}
            <button
              disabled={!selectedText}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => applyStyle(null)}
            >
              清除局部格式
            </button>
            <button onClick={onFinish}>完成文字编辑</button>
          </div>,
          document.body,
        )}
      <div
        ref={node}
        className="paragraph-text"
        contentEditable={editing}
        suppressContentEditableWarning
        onPointerDown={() => {
          toolbarOwnsSelection.current = false;
        }}
        onCompositionStart={() => {
          composing.current = true;
        }}
        onCompositionEnd={() => {
          composing.current = false;
          const spans = node.current!.querySelectorAll<HTMLElement>('[data-paragraph-text]');
          onChange(
            paragraphPatch(
              spans.length
                ? Array.from(spans, (n, i) =>
                    reconcileText(
                      current.current[Math.min(i, current.current.length - 1)],
                      n.innerText,
                    ),
                  )
                : [reconcileText(current.current[0], node.current!.innerText)],
            ),
          );
        }}
        onBlur={(e) => {
          if (!(e.relatedTarget as HTMLElement | null)?.closest('.inspector, .local-text-toolbar'))
            onFinish();
        }}
        onInput={() => {
          if (composing.current) return;
          const spans = node.current!.querySelectorAll<HTMLElement>('[data-paragraph-text]');
          const next = spans.length
            ? Array.from(spans, (n, i) =>
                reconcileText(
                  current.current[Math.min(i, current.current.length - 1)],
                  n.innerText.replace(/\r/g, ''),
                ),
              )
            : node
                .current!.innerText.split('\n')
                .map((text) => reconcileText(current.current[0], text));
          onChange(paragraphPatch(next));
        }}
        onPaste={(e) => {
          e.preventDefault();
          replaceSelection(e.clipboardData.getData('text/plain').replace(/\r\n?/g, '\n'));
        }}
        onKeyDown={(e) => {
          toolbarOwnsSelection.current = false;
          // Candidate selection keys belong to the IME, including browsers that
          // report keyCode 229 instead of setting isComposing on the final key.
          if (composing.current || e.nativeEvent.isComposing || e.keyCode === 229) {
            e.stopPropagation();
            return;
          }
          if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
            e.preventDefault();
            e.stopPropagation();
            const key = ({ b: 'bold', i: 'italic', u: 'underline' } as const)[
              e.key.toLowerCase() as 'b' | 'i' | 'u'
            ];
            applyStyle({ [key]: !(localStyle[key] ?? element.props[key]) });
            return;
          }
          if ((e.ctrlKey || e.metaKey) && ['z', 'y'].includes(e.key.toLowerCase())) {
            e.preventDefault();
            e.stopPropagation();
            onFinish();
            onUndo?.(e.key.toLowerCase() === 'y' || e.shiftKey);
            return;
          }
          if (e.key === 'Escape') {
            e.preventDefault();
            e.stopPropagation();
            onFinish();
            return;
          }
          const r = selection();
          if (!r) return;
          const p = current.current[r.start];
          if (e.key === 'Enter') {
            e.preventDefault();
            if (!e.shiftKey && p.list !== 'none' && !p.text) {
              const next = current.current.map((p, i) =>
                i === r.start ? { ...p, list: 'none' as const, level: 0 } : p,
              );
              onChange(paragraphPatch(next));
            } else replaceSelection('\n', e.shiftKey);
          }
          if (e.key === 'Tab' && p.list !== 'none') {
            e.preventDefault();
            onChange(
              paragraphPatch(
                current.current.map((p, i) =>
                  i >= r.start && i <= r.end
                    ? {
                        ...p,
                        level: Math.max(0, Math.min(2, p.level + (e.shiftKey ? -1 : 1))),
                        list: e.shiftKey && p.level === 0 ? 'none' : p.list,
                      }
                    : p,
                ),
              ),
            );
          }
        }}
      />
      {overflow && !editing && (
        <span className="text-overflow-warning" title="文字超出文本框，导出将按边界裁切">
          文字溢出
        </span>
      )}
    </>
  );
}
