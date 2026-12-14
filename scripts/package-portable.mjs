import { cp, mkdir, readFile, writeFile, readdir, stat, realpath } from 'node:fs/promises';
import { createReadStream, createWriteStream } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pipeline } from 'node:stream/promises';
import JSZip from 'jszip';


const root = fileURLToPath(new URL('../', import.meta.url));
const metadata = JSON.parse(await readFile(path.join(root, 'package.json'), 'utf8'));
if (process.platform !== 'win32' || process.arch !== 'x64')
  throw Error('This release script requires Windows x64 and its installed Electron runtime.');
const suffix = process.env.OPENCLASS_RELEASE_SUFFIX ?? '';
if (suffix && !/^[a-zA-Z0-9-]+$/.test(suffix)) throw Error('Invalid release suffix');
const name = `OpenClass-Studio-${metadata.version}${suffix ? '-' + suffix : ''}-win-x64`;
// A fresh staging directory avoids deleting or modifying an older release or user documents.
const staging = path.join(root, 'work', `release-${Date.now()}`);
const portable = path.join(staging, name);
const app = path.join(portable, 'resources', 'app');
await mkdir(staging, { recursive: true });
await cp(path.join(root, 'node_modules/electron/dist'), portable, {
  recursive: true,
  filter: (source) => !source.endsWith('default_app.asar') && !source.endsWith('electron.exe'),
});
await cp(
  path.join(root, 'node_modules/electron/dist/electron.exe'),
  path.join(portable, 'OpenClass Studio.exe'),
);
await mkdir(app, { recursive: true });
for (const directory of ['electron', 'dist', 'dist-io'])
  await cp(path.join(root, directory), path.join(app, directory), { recursive: true });
await cp(path.join(root, 'vendor/font-subset'), path.join(app, 'vendor/font-subset'), { recursive: true });
await mkdir(path.join(app, 'scripts'), { recursive: true });
await cp(path.join(root, 'scripts/agent-mcp.mjs'), path.join(app, 'scripts/agent-mcp.mjs'));

const runtimePackages = new Map();
const modulesRoot = await realpath(path.join(root, "node_modules"));
async function includeDependency(name, parent) {
  const require = createRequire(path.join(parent, 'package.json'));
  const manifest = require.resolve(`${name}/package.json`);
  const directory = path.dirname(manifest);
  if (runtimePackages.has(directory)) return;
  const relative = path.relative(modulesRoot, directory);
  if (relative.startsWith('..') || path.isAbsolute(relative))
    throw Error('Dependency outside node_modules');
  const info = JSON.parse(await readFile(manifest, 'utf8'));
  runtimePackages.set(directory, {
    name: info.name,
    version: info.version,
    license: info.license,
    path: relative,
  });
  await cp(directory, path.join(app, 'node_modules', relative), {
    recursive: true,
    filter: (source) => !path.relative(directory, source).split(path.sep).includes('node_modules'),
  });
  for (const dependency of Object.keys(info.dependencies ?? {}))
    await includeDependency(dependency, directory);
}
await includeDependency('jszip', root);
// Author-side rehearsal uses the installed Chrome/Edge, with its driver shipped offline.
await includeDependency('playwright-core', root);
const jszip = JSON.parse(
  await readFile(path.join(root, 'node_modules/jszip/package.json'), 'utf8'),
);
await writeFile(
  path.join(app, 'package.json'),
  JSON.stringify(
    {
      name: metadata.name,
      productName: 'OpenClass Studio',
      version: metadata.version,
      main: 'electron/main.cjs',
      type: 'module',
      private: true,
      dependencies: { jszip: jszip.version },
    },
    null,
    2,
  ),
);
// Separate portable launchers: opening the editor does not start the classroom server.
await writeFile(path.join(portable,'启动编辑器.cmd'),'@echo off\r\nstart "" "%~dp0OpenClass Studio.exe"\r\n','ascii');
await writeFile(path.join(portable,'启动课堂服务器.cmd'),'@echo off\r\nstart "" "%~dp0OpenClass Studio.exe" --classroom-host\r\n','ascii');
await writeFile(path.join(portable,'联网版启动说明.txt'),'编辑课件：双击“启动编辑器.cmd”或OpenClass Studio.exe。\r\n课堂服务器：单独双击“启动课堂服务器.cmd”，打开课堂服务窗口；它不会打开编辑器。\r\n二者是独立进程及配置目录，可分别启动、退出。课堂使用时保持服务器窗口运行；导出的HTML配对服务器并开启课堂即可，无需打开编辑器。\r\n关闭编辑器不会关闭已单独启动的课堂服务；关闭课堂服务将中断学生连接。\r\n请完整解压，不能只复制exe。数独包在examples/sudoku中，需手动导入，未自动加入内置库。\r\n','utf8');
const licenses = path.join(portable, 'licenses');
await mkdir(licenses);
await cp(
  path.join(root, 'node_modules/pannellum/COPYING'),
  path.join(licenses, 'Pannellum-LICENSE.txt'),
);
for (const name of ['react', 'react-dom', 'scheduler']) {
  await cp(
    path.join(root, 'node_modules', name, 'LICENSE'),
    path.join(licenses, `${name}-LICENSE.txt`),
  );
}
await writeFile(
  path.join(portable, 'THIRD-PARTY-NOTICES.txt'),
  'Electron and Chromium notices: LICENSE and LICENSES.chromium.html.\n' +
    'Bundled renderer notices: licenses/. Runtime dependency notices remain alongside each package in resources/app/node_modules/.\n' +
    'JSZip is used under its MIT license option.\n\n' +
    [...runtimePackages.values()].map((p) => `${p.name} ${p.version} — ${p.license}`).join('\n') +
    '\n',
);
await cp(path.join(root,'distribution'),portable,{recursive:true});
await cp(path.join(root,'licenses'),licenses,{recursive:true});
await cp(path.join(root,'public/ai-help'),path.join(portable,'AI使用文档'),{recursive:true});
await cp(path.join(root,'outputs/ai-guide/openclass-studio'),path.join(portable,'Agent Skill/openclass-studio'),{recursive:true});
await cp(path.join(root,'README.md'),path.join(portable,'使用说明.md'));
await cp(path.join(root,'LICENSE.md'),path.join(portable,'OpenClass-LICENSE.md'));

async function files(directory, prefix = '') {
  const result = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const relative = path.join(prefix, entry.name);
    if (entry.isDirectory())
      result.push(...(await files(path.join(directory, entry.name), relative)));
    else if (entry.isFile()) result.push(relative);
    else throw Error(`Unsupported release entry: ${relative}`);
  }
  return result.sort();
}
async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
const inventory = [];
for (const relative of await files(portable)) {
  const file = path.join(portable, relative);
  inventory.push({
    path: relative.replaceAll('\\', '/'),
    bytes: (await stat(file)).size,
    sha256: await digest(file),
  });
}
const manifest = {
  product: 'OpenClass Studio',
  version: metadata.version,
  platform: 'win32',
  arch: 'x64',
  electron: (await readFile(path.join(portable, 'version'), 'utf8')).trim(),
  runtimePackages: [...runtimePackages.values()],
  files: inventory,
};
await writeFile(path.join(portable, 'release-manifest.json'), JSON.stringify(manifest, null, 2));
const zip = new JSZip();
for (const relative of await files(portable))
  zip.file(
    `${name}/${relative.replaceAll('\\', '/')}`,
    createReadStream(path.join(portable, relative)),
    { date: new Date('2026-01-01T00:00:00Z') },
  );
const archive = path.join(root, 'outputs', `${name}-portable.zip`);
await pipeline(
  zip.generateNodeStream({
    streamFiles: true,
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  }),
  createWriteStream(archive),
);
const hash = await digest(archive);
await writeFile(`${archive}.sha256`, `${hash}  ${path.basename(archive)}\n`);
await writeFile(
  path.join(root, `outputs/${name}-发布清单.json`),
  JSON.stringify(
    {
      ...manifest,
      archive: path.basename(archive),
      archiveBytes: (await stat(archive)).size,
      archiveSHA256: hash,
    },
    null,
    2,
  ),
);
await writeFile(
  path.join(root, 'work/portable-location.json'),
  JSON.stringify({ portable, archive }, null, 2),
);
console.log(JSON.stringify({ portable, archive, bytes: (await stat(archive)).size, sha256: hash }));
