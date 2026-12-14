import assert from 'node:assert/strict';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createHash, X509Certificate } from 'node:crypto';
import JSZip from 'jszip';

const root = fileURLToPath(new URL('../', import.meta.url));
const { portable, archive } = JSON.parse(
  await readFile(path.join(root, 'work/portable-location.json'), 'utf8'),
);
const manifest = JSON.parse(await readFile(path.join(portable, 'release-manifest.json'), 'utf8'));
const hash = (bytes) => createHash('sha256').update(bytes).digest('hex');
const archiveBytes = await readFile(archive);
const expectedHash = (await readFile(`${archive}.sha256`, 'utf8')).split(' ')[0];
assert.equal(hash(archiveBytes), expectedHash);
const zip = await JSZip.loadAsync(archiveBytes);
const prefix = `${path.basename(portable)}/`;
assert.deepEqual(
  JSON.parse(await zip.file(`${prefix}release-manifest.json`).async('string')),
  manifest,
);
for (const entry of manifest.files) {
  const item = zip.file(prefix + entry.path);
  assert.ok(item, `Missing archive entry: ${entry.path}`);
  const bytes = await item.async('nodebuffer');
  assert.equal(bytes.length, entry.bytes);
  assert.equal(hash(bytes), entry.sha256, entry.path);
  assert.equal(hash(await readFile(path.join(portable, entry.path))), entry.sha256);
}
const actualNames = Object.values(zip.files)
  .filter((file) => !file.dir)
  .map((file) => file.name)
  .sort();
assert.deepEqual(
  actualNames,
  [...manifest.files.map((file) => prefix + file.path), prefix + 'release-manifest.json'].sort(),
);
assert.ok(
  !actualNames.some((name) =>
    /default_app\.asar|node_modules\/(electron|vite|typescript|@playwright)\//.test(name),
  ),
);
const executable = await readFile(path.join(portable, 'OpenClass Studio.exe'));
assert.equal(executable.toString('ascii', 0, 2), 'MZ');
const pe = executable.readUInt32LE(0x3c);
assert.equal(executable.readUInt32LE(pe), 0x4550);
assert.equal(executable.readUInt16LE(pe + 4), 0x8664); // x64
const app = path.join(portable, 'resources/app');
for(const file of ['rehearse.mjs','rehearse-portable.cmd','rehearse-groups.json','check-authoring.cjs']){
  assert.ok(zip.file(prefix+'AI使用文档/examples/authoring/'+file),'Missing author tool: '+file);
}
assert.equal(typeof createRequire(path.join(app,'package.json'))('playwright-core').chromium.launch,'function');
const teacherHelp = await readFile(path.join(app, 'dist/teacher-help/index.html'), 'utf8');
assert.ok(teacherHelp.includes('教师操作手册') && teacherHelp.includes('选择窗格'), '教师手册缺少正文');
const packageJSON = JSON.parse(await readFile(path.join(app, 'package.json'), 'utf8'));
assert.equal(packageJSON.main, 'electron/main.cjs');
assert.equal(packageJSON.type, 'module');
for (const pkg of manifest.runtimePackages) {
  const directory = path.join(app, 'node_modules', pkg.path);
  const info = JSON.parse(await readFile(path.join(directory, 'package.json'), 'utf8'));
  const require = createRequire(path.join(directory, 'package.json'));
  assert.equal(info.version, pkg.version);
  for (const dependency of Object.keys(info.dependencies ?? {})) {
    const resolved = require.resolve(`${dependency}/package.json`);
    assert.ok(
      resolved.startsWith(path.join(app, 'node_modules') + path.sep),
      `External dependency: ${resolved}`,
    );
  }
}
const codec = await import(pathToFileURL(path.join(app, 'dist-io/projectIO.js')).href);
const sample = (
  await codec.unpackProject(await readFile(path.join(portable, 'examples/示例工程.ocproj')))
).project;
assert.equal(sample.slides.length, 1);
assert.ok(Object.keys(sample.assets).length >= 1);
const require = createRequire(path.join(app, 'package.json'));
const { createDocumentService } = require('./electron/document-service.cjs');
const work = path.join(root, 'work/portable-verification');
await mkdir(work, { recursive: true });
const target = path.join(work, '发布包往返.ocproj');
const service = createDocumentService({
  codec,
  pickOpen: async () => target,
  pickSave: async () => target,
});
const saved = await service.save({ project: sample, saveAs: true });
assert.equal(saved.status, 'ok');
const opened = await service.open();
assert.equal(opened.status, 'ok');
assert.deepEqual(opened.project, sample);
const html = await readFile(path.join(portable, 'examples/示例课件.html'), 'utf8');
assert.equal((html.match(/class="scene"/g) ?? []).length, sample.slides.length);
const componentCodec = await import(
  pathToFileURL(path.join(app, 'dist-io/components/packageIO.js')).href
);
const sudoku=await componentCodec.unpackComponent(await readFile(path.join(portable,'examples/sudoku/数独侦探.occomp')));
assert.equal(sudoku.definition.componentId,'user.sudoku-detective');
assert.equal(sudoku.definition.componentVersion,'1.1.0');
const labeler=await componentCodec.unpackComponent(await readFile(path.join(portable,'examples/image-labeler/图片标注与分类.occomp')));
assert.equal(labeler.definition.componentId,'user.image-labeler');
const extraComponents=JSON.parse(await readFile(path.join(portable,'组件包/组件清单.json'),'utf8'));
const {builtInComponents}=await import(pathToFileURL(path.join(app,'dist-io/components/builtins.js')).href);
const observer=builtInComponents().find(c=>c.definition.componentId==='user.model-viewer');
assert.equal(observer?.definition.componentVersion,'1.4.1');
const bundledViewer=await componentCodec.unpackComponent(await readFile(path.join(portable,'组件包/3D模型观察台.occomp')));
assert.deepEqual(observer.definition,bundledViewer.definition);
assert.deepEqual(observer.assets,bundledViewer.assets);
for(const file of ['OpenClass-LICENSE.md','AI使用文档/panorama-hotspots.html','AI使用文档/model3d.html','Agent Skill/openclass-studio/references/model3d.md','examples/model3d/model3d-project.json','examples/model3d/model3d-plan.mjs']){
  assert.ok(zip.file(prefix+file),'缺少 3D 制作资料 '+file);
}
for(const entry of extraComponents){
 const pack=await componentCodec.unpackComponent(await readFile(path.join(portable,'组件包',entry.file)));
 assert.equal(pack.definition.componentId,entry.id);
 assert.equal(pack.definition.componentVersion,entry.version);
}
assert.ok(!manifest.files.some(f=>/\.(cer|key|crt|pfx|pem|p12)$|(^|\/)\.env($|\.)/i.test(f.path)));
assert.ok(!manifest.files.some(f=>/(?:server-key|ca-key)\.pem$/i.test(f.path)));
for(const mode of ['主程序','HTTP服务器','HTTPS服务器'])assert.ok((await readFile(path.join(portable,'启动'+mode+'.cmd'),'utf8')).includes('OpenClass Studio.exe'));
assert.ok((await readFile(path.join(app,'electron/classroom-activities.cjs'),'utf8')).includes('activity.resourceSet'));
assert.ok((await readFile(path.join(app,'electron/classroom/student-activity-views.js'),'utf8')).includes('createComponentCapture'));

assert.ok((await readFile(path.join(portable,'启动课堂服务器.cmd'),'utf8')).includes('--classroom-host'));
assert.ok(!(await readFile(path.join(portable,'启动编辑器.cmd'),'utf8')).includes('--classroom-host'));
for(const file of ['electron/classroom/student-activity-views.js','electron/classroom-host.cjs','dist-io/network/aiChatRuntime.js'])assert.ok(manifest.files.some(f=>f.path==='resources/app/'+file),file);
const result = {
  checkedAt: new Date().toISOString(),
  status: 'passed',
  archiveSHA256: expectedHash,
  verifiedFiles: manifest.files.length,
  runtimePackages: manifest.runtimePackages.length,
  executable: 'Windows x64 PE',
  checks: [
    'ZIP entries and every SHA256 match',
    'No development runtime dependencies',
    'All runtime dependencies resolve inside package',
    'Bundled codec and file service save/open sample identically',
    'Network examples, manual-install sudoku package and separate launchers included',
  ],
  limitation:
    'Static package verification and Node-hosted codec/service test; not proof of native GUI startup or a separate no-Node computer.',
};
await writeFile(
  path.join(root, `outputs/OpenClass-Studio-${manifest.version}-包验证结果.json`),
  JSON.stringify(result, null, 2),
);
console.log(JSON.stringify(result));
