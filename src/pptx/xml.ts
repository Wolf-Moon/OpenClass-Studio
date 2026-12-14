import JSZip from 'jszip';
import { inspectArchive, readEntry } from '../projectIO';
export const ns = 'http://schemas.openxmlformats.org';
export const namespaces = `xmlns:a="${ns}/drawingml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships" xmlns:p="${ns}/presentationml/2006/main"`;
export const xml = (s: string) => '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' + s;
export const escape = (v: unknown) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[c]!,
  );
export const children = (e: Element | Document | undefined | null, name?: string): Element[] =>
  e ? Array.from(e.children).filter((n) => !name || n.localName === name) : [];
export const child = (e: Element | Document | undefined | null, name: string) =>
  children(e, name)[0];
export const all = (e: Element | Document | undefined | null, name: string): Element[] =>
  e ? Array.from(e.getElementsByTagName('*')).filter((n) => n.localName === name) : [];
export const first = (e: Element | Document | undefined | null, name: string) => all(e, name)[0];
export const attr = (e: Element | undefined | null, key: string, fallback = '') =>
  e?.getAttribute(key) ?? fallback;
export const number = (e: Element | undefined | null, key: string, fallback = 0) => {
  const s = e?.getAttribute(key);
  const n = s === null || s === undefined ? fallback : Number(s);
  return Number.isFinite(n) ? n : fallback;
};
export const rid = (e: Element | undefined | null, key = 'id') =>
  Array.from(e?.attributes ?? []).find((a) => a.localName === key && a.prefix !== null)?.value ??
  '';
export function parse(s: string) {
  if (/<!DOCTYPE|<!ENTITY/i.test(s)) throw Error('PPTX不允许DTD或实体定义');
  const d = new DOMParser().parseFromString(s, 'application/xml');
  if (d.getElementsByTagName('parsererror').length) throw Error('PPTX XML损坏');
  return d;
}
export function resolvePart(base: string, target: string) {
  if (/^[a-z]+:|^\/\//i.test(target) || target.includes('\\')) throw Error('不安全的内部关系');
  const parts = target.startsWith('/') ? [] : base.split('/').slice(0, -1);
  for (const p of target.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') {
      if (!parts.length) throw Error('关系超出包根目录');
      parts.pop();
    } else parts.push(p);
  }
  return parts.join('/');
}
export interface Relation {
  id: string;
  type: string;
  target: string;
  external: boolean;
}
export interface Issue {
  page: number;
  object?: string;
  level: 'approximation' | 'unsupported' | 'info';
  message: string;
}
export async function openPackage(bytes: Uint8Array) {
  const inventory = inspectArchive(bytes, 'pptx'),
    zip = await JSZip.loadAsync(bytes),
    cache = new Map<string, Uint8Array>();
  const read = async (name: string) => {
    let b = cache.get(name);
    if (!b) {
      const e = inventory.get(name);
      if (!e) throw Error('PPTX缺少部件：' + name);
      b = await readEntry(zip, name, e);
      cache.set(name, b);
    }
    return b;
  };
  const document = async (name: string) =>
    parse(new TextDecoder('utf-8', { fatal: true }).decode(await read(name)));
  const relations = async (part: string) => {
    const bits = part.split('/'),
      file = bits.pop()!;
    const name = [...bits, '_rels', file + '.rels'].join('/');
    if (!inventory.has(name)) return [];
    return all(await document(name), 'Relationship').map((e) => ({
      id: attr(e, 'Id'),
      type: attr(e, 'Type').split('/').pop()!,
      target:
        attr(e, 'TargetMode') === 'External'
          ? attr(e, 'Target')
          : resolvePart(part, attr(e, 'Target')),
      external: attr(e, 'TargetMode') === 'External',
    }));
  };
  return { zip, inventory, read, document, relations };
}
export function relationships(
  items: { id: string; type: string; target: string; external?: boolean }[],
) {
  return xml(
    `<Relationships xmlns="${ns}/package/2006/relationships">${items.map((r) => `<Relationship Id="${escape(r.id)}" Type="${ns}/officeDocument/2006/relationships/${escape(r.type)}" Target="${escape(r.target)}"${r.external ? ' TargetMode="External"' : ''}/>`).join('')}</Relationships>`,
  );
}
