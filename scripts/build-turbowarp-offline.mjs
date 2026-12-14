import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
const root='work/scratch-network';
const mime=f=>({svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',mp3:'audio/mpeg',wav:'audio/wav',js:'text/javascript'})[f.split('.').pop()]||'application/octet-stream';
const data=f=>'data:'+mime(f)+';base64,'+fs.readFileSync(f).toString('base64');
// Paper's nested same-origin iframe is inaccessible inside our opaque sandbox.
// Use a hidden local measurement container; the outer sandbox and offline CSP remain intact.
const inline=s=>s.replace(/e\.exports=\(\)=>\(i\|\|\(i=document\.createElement\("iframe"\),i\.className="scratch-svg-renderer-sandbox"[\s\S]*?i\.contentDocument\.body\)/g,'e.exports=()=>(i||(i=document.createElement("div"),i.style.cssText="position:absolute;left:-10000px;top:-10000px;width:0;height:0;visibility:hidden;pointer-events:none",document.body.appendChild(i)),i)').replace(/m=\(t\|\|\(\(t=u\.createElement\("iframe"\)\)\.className="tw-paper-sandbox"[\s\S]*?t\.contentDocument\.body\)/g,'m=(t||(t=u.createElement("div"),t.style.cssText="position:absolute;left:-10000px;top:-10000px;width:0;height:0;visibility:hidden;pointer-events:none",u.body.appendChild(t)),t)').replaceAll('window.parent!==window','false').replace(/navigator\.serviceWorker\.register\([^)]+\)/g,'Promise.resolve()').replace(/(?:window\.)?location\.pathname/g, '"/editor"').replace(/\b\w+\.p\+"(static\/[^\"]+)"/g,(m,p)=>fs.existsSync(root+'/'+p)?JSON.stringify(data(root+'/'+p)):m).replace(/<\/script/gi,'<\\/script');
const scripts=[...fs.readFileSync(root+'/turbowarp.html','utf8').matchAll(/<script src="([^"]+)"/g)].map(m=>root+'/'+path.basename(m[1]));
// Pre-register webpack chunks: no runtime downloads or CDN access.
const chunks=JSON.parse(fs.readFileSync(root+'/chunks.json','utf8')).map(p=>root+'/'+p);
const blockAssets={};const visit=p=>{for(const f of fs.readdirSync(p,{withFileTypes:true})){const filename=p+'/'+f.name;if(f.isDirectory())visit(filename);else blockAssets[filename.slice(root.length+1)]=data(filename);}};visit(root+'/static/blocks-media');
const prefix=`<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'unsafe-inline' blob: data:; img-src blob: data:; media-src blob: data:; font-src blob: data:; connect-src blob: data:; worker-src blob: data:;"><style>html,body,#app{margin:0;height:100%;overflow:hidden}</style><div id="app"></div><script>
const ocBlockAssets=${JSON.stringify(blockAssets)};const ocResolve=v=>{if(typeof v!=='string')return v;const i=v.indexOf('static/blocks-media/');return i>=0?(ocBlockAssets[v.slice(i)]||v):v};
const ocSet=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){return ocSet.call(this,k,['src','href','xlink:href'].includes(k)?ocResolve(v):v)};const ocNS=Element.prototype.setAttributeNS;Element.prototype.setAttributeNS=function(ns,k,v){return ocNS.call(this,ns,k,['href','xlink:href'].includes(k)?ocResolve(v):v)};
try{navigator.storage.persist=async()=>false}catch{}
for(const key of ['localStorage','sessionStorage']){const items=new Map();try{void window[key].length}catch{Object.defineProperty(window,key,{value:{getItem:k=>items.get(k)||null,setItem:(k,v)=>items.set(k,String(v)),removeItem:k=>items.delete(k),clear:()=>items.clear()}})}}
Object.defineProperty(navigator,'language',{value:'zh-CN'});Object.defineProperty(navigator,'languages',{value:['zh-CN']});
for(const method of ['pushState','replaceState']){history[method]=()=>{}}
try{void document.cookie}catch{Object.defineProperty(document,'cookie',{get:()=>'',set:()=>{}})}
</script>`;
const html=prefix+[...scripts.slice(0,-1),...chunks,scripts.at(-1)].map(f=>'<script>'+inline(fs.readFileSync(f,'utf8'))+'</script>').join('')+'</html>';
fs.writeFileSync('public/teaching/turbowarp.html',html);
fs.mkdirSync('public/teaching/turbowarp-licenses',{recursive:true});
fs.writeFileSync('public/teaching/turbowarp-licenses/PROVENANCE.json',JSON.stringify({source:'https://turbowarp.org/editor',sourceCode:'https://github.com/TurboWarp/scratch-gui',retrieved:'2026-10-25',modifications:'Static resources and webpack chunks embedded; offline CSP; opaque-frame storage shim; fixed offline editor route and embed check; disabled service worker/history; Paper measurement uses hidden local container within outer sandbox.',sha256:createHash('sha256').update(html).digest('hex')},null,2));
console.log('TurboWarp offline bytes',Buffer.byteLength(html));
