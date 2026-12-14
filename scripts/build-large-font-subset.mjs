import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';

// harfbuzzjs 1.6.4 ships a fixed 65 MiB heap. Build a separate 256 MiB
// variant for large fonts, leaving the original module and small jobs alone.
const root = new URL('../vendor/font-subset/', import.meta.url);
const wasm = await readFile(new URL('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm', root));
const loader = await readFile(new URL('node_modules/subset-font/index.js', root), 'utf8');
const moduleName = 'harfbuzzjs/dist/harfbuzz-subset.wasm';
// Memory section (5), length 6, one memory, min/max 1040 pages, encoded as ULEB128.
const section = Buffer.from([5, 6, 1, 1, 0x90, 8, 0x90, 8]);
const offset = wasm.indexOf(section);
if (createHash('sha256').update(wasm).digest('hex') !==
    '62415fe6bad92ef16f3e5d2dbed6c66a4adec7f5a59c6d27084811c92cce1ba5' ||
    offset < 0 || offset !== wasm.lastIndexOf(section) || !loader.includes(moduleName)) {
  throw Error('字体精简依赖版本已更改，请复核 HarfBuzz 的内存配置');
}
wasm.set([0x80, 0x20, 0x80, 0x20], offset + 4); // 4096 pages, same section length
if (!WebAssembly.validate(wasm)) throw Error('大字体精简模块无效');
await writeFile(new URL('large-subset.wasm', root), wasm);
await writeFile(new URL('large-subset.cjs', root),
  '// Generated from subset-font. See node_modules/subset-font/LICENSE.\n' +
  loader.replace(moduleName, './large-subset.wasm'));
