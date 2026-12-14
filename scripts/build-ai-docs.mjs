// Render local Markdown documentation without a network or a runtime dependency.
import {readFile,writeFile,mkdir,readdir,cp} from 'node:fs/promises';
import path from 'node:path';
import JSZip from 'jszip';
import {rolldown} from 'rolldown';
const source='docs/ai',dest='public/ai-help';
const checker=await rolldown({input:'scripts/check-authoring.mjs',platform:'node'});
try{await checker.write({file:source+'/examples/authoring/check-authoring.cjs',format:'cjs',comments:{legal:true}});}
finally{await checker.close();}
await mkdir(dest,{recursive:true});
const escape=s=>s.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const inline=s=>escape(s).replace(/`([^`]+)`/g,'<code>$1</code>').replace(/\[([^\]]+)\]\(([^)]+)\)/g,(_,label,url)=>`<a href="${url.replace(/\.md(?=#|$)/,'.html')}">${label}</a>`);
function render(md){
 const lines=md.split(/\r?\n/);let html='',code=false,table=false,list=false;
 const close=()=>{if(table){html+='</tbody></table></div>';table=false;}if(list){html+='</ul>';list=false;}};
 for(const line of lines){
  if(line.startsWith('```')){close();html+=code?'</code></pre>':'<pre><code>';code=!code;continue;}
  if(code){html+=escape(line)+'\n';continue;}
  if(line.startsWith('|')){if(!table){close();html+='<div class="table"><table><tbody>';table=true;}if(/^\|[\s:|\-]+$/.test(line))continue;html+='<tr>'+line.split('|').slice(1,-1).map(c=>'<td>'+inline(c.trim())+'</td>').join('')+'</tr>';continue;}
  if(/^[-\d]+[.)]? /.test(line)){if(table)close();if(!list){html+='<ul>';list=true;}html+='<li>'+inline(line.replace(/^[-\d]+[.)]? /,''))+'</li>';continue;}
  close();if(!line.trim())continue;
  const heading=/^(#{1,4}) (.*)/.exec(line);html+=heading?`<h${heading[1].length}>${inline(heading[2])}</h${heading[1].length}>`:'<p>'+inline(line)+'</p>';
 }close();return html;
}
for(const name of await readdir(source))if(name.endsWith('.md')){
 const body=render(await readFile(path.join(source,name),'utf8'));
 await writeFile(path.join(dest,name.replace(/\.md$/,'.html')),`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>OpenClass Studio AI 使用文档</title><style>body{margin:0;background:#f4f7fc;color:#24354b;font:16px/1.85 system-ui,"Microsoft YaHei",sans-serif}nav{background:#17385e;color:white;padding:14px 5%;position:sticky;top:0}nav a{color:white;margin-right:20px}main{max-width:1000px;margin:24px auto;padding:28px;background:white;border-radius:12px}h1,h2,h3{color:#143b67;line-height:1.4}h2{margin-top:32px}a{color:#145ac7}pre{background:#edf2f8;padding:16px;overflow:auto;font-size:14px}code{overflow-wrap:anywhere}.table{overflow:auto}table{border-collapse:collapse;width:100%}td{border:1px solid #d5dfed;padding:10px;vertical-align:top}tr:first-child{background:#eaf1fc;font-weight:bold}p,li{overflow-wrap:anywhere}@media(max-width:700px){main{margin:8px;padding:16px}nav{position:static}}</style><nav><a href="index.html">文档首页</a><a href="teacher.html">教师指南</a><a href="agent.html">Agent手册</a><a href="examples.html">案例集</a><a href="authoring.html">组件与动画创作</a></nav><main>${body}</main></html>`);
}
for(const dir of ['references','examples'])await cp(path.join(source,dir),path.join(dest,dir),{recursive:true});
await mkdir('outputs/ai-guide',{recursive:true});await cp(source,'outputs/ai-guide/docs',{recursive:true});await cp(dest,'outputs/ai-guide/html',{recursive:true});
// Update the existing named Skill; delivery copies are generated, not independent variants.
const skill=path.resolve('outputs/skill-build');
await cp('agent-skill',skill,{recursive:true});
await mkdir(path.join(skill,'references'),{recursive:true});
for(const name of await readdir(source))if(name.endsWith('.md'))await cp(path.join(source,name),path.join(skill,'references',name));
await cp(path.join(source,'references/tool-contract.json'),path.join(skill,'references/tool-contract.json'));
await cp(path.join(source,'references/components.json'),path.join(skill,'references/components.json'));
await cp(path.join(source,'references'),path.join(skill,'references/references'),{recursive:true});
await cp(path.join(source,'examples'),path.join(skill,'references/examples'),{recursive:true});
for(const old of ['capability-contract.md','host-install.md','panorama.md','resource-binding.md','safety.md','workflows.md'])await writeFile(path.join(skill,'references',old),'# 当前操作说明\n\n原版内容已由当前源码重新核对。请阅读 [Agent 操作手册](agent.md)、[完整命令](commands.md) 和 [案例集](examples.md)。以实时 capabilities 为准。\n');
await cp(skill,'outputs/ai-guide/openclass-studio',{recursive:true});
const zip=new JSZip();
async function add(dir,prefix='',target=zip){for(const e of await readdir(dir,{withFileTypes:true})){const rel=prefix+e.name;if(e.isDirectory())await add(path.join(dir,e.name),rel+'/',target);else target.file(rel,await readFile(path.join(dir,e.name)));}}
await add('outputs/ai-guide');
await writeFile('outputs/OpenClass-Studio-AI使用文档-20261208.zip',await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
const skillZip=new JSZip();await add(skill,'openclass-studio/',skillZip);
await writeFile('outputs/openclass-studio-skill-1.19.0.zip',await skillZip.generateAsync({type:'nodebuffer',compression:'DEFLATE'}));
console.log('Built offline AI documentation for browser, Electron and delivery.');
