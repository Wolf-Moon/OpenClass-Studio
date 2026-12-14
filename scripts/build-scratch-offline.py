"""Build a reproducible, self-contained Scratch GUI from the pinned official npm package.
Run after npm pack @scratch/scratch-gui-standalone@15.2.0 and extracting under work/scratch.
Upstream license and source tarball are retained next to this build's provenance.
"""
from pathlib import Path
import re, base64, mimetypes, json, hashlib, shutil
root = Path(__file__).resolve().parent.parent
dist = root / 'work/scratch/package/dist'
out = root / 'outputs'
def inline(code):
    def replace(m):
        p = dist / m.group(1).split('?')[0]
        if not p.is_file(): return m.group(0)
        mime = mimetypes.guess_type(p.name)[0] or 'application/octet-stream'
        return json.dumps('data:'+mime+';base64,'+base64.b64encode(p.read_bytes()).decode())
    return re.sub(r'\b\w+\.p\+"([^"]+)"', replace, code).replace('</script', '<\\/script')
chunks = []
for p in sorted((dist/'chunks').glob('*.js')):
    text = p.read_text(encoding='utf-8')
    if 'webpackChunkGUI' in text and (p.name.startswith('540.') or p.name.startswith('zh_CN-') or p.name.startswith('paper-url.') or p.name.startswith('paper-source.')): chunks.append(inline(text))
main = inline((dist/'scratch-gui-standalone.js').read_text(encoding='utf-8'))
setup = """
window.addEventListener('error',e=>{document.getElementById('status').textContent=e.message});
const state=new GUI.EditorState({locale:'zh-cn',showTelemetryModal:false});
const root=GUI.createStandaloneRoot(state,document.getElementById('scratch'));
GUI.setAppElement(document.getElementById('scratch'));
root.render({canSave:false,canCreateNew:true,canEditTitle:true,showComingSoon:false});
window.scratchState=state;
const vm=state.store.getState().scratchGui.vm;
window.scratchVM=vm;
vm.loadProject(GUI.buildDefaultProject()[0].data).then(()=>{vm.start();vm.emitTargetsUpdate();document.getElementById('status').textContent='离线编辑已就绪 · 支持本地sb3和素材导入'}).catch(e=>{document.getElementById('status').textContent=String(e)});
document.getElementById('open').onchange=async e=>{try{await vm.loadProject(await e.target.files[0].arrayBuffer());document.getElementById('status').textContent='已打开本地sb3'}catch(e){document.getElementById('status').textContent=String(e)}};
document.getElementById('save').onclick=async()=>{const blob=await vm.saveProjectSb3();const u=URL.createObjectURL(blob);const a=document.createElement('a');a.href=u;a.download='课堂作品.sb3';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000)};
addEventListener('pagehide',()=>{vm.stopAll();root.unmount()});
"""
html = '''<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>Scratch 离线课堂编辑器</title>
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob: data:; style-src 'unsafe-inline' data: blob:; img-src data: blob:; media-src data: blob:; font-src data: blob:; connect-src data: blob:; worker-src blob: data:; frame-src data: blob:">
<style>html,body{margin:0;height:100%;font:14px Arial}#toolbar{height:36px;display:flex;gap:12px;align-items:center;padding:0 8px;background:#e7eef9}#scratch{height:calc(100% - 36px)}button,input{font:inherit}</style>
<div id="toolbar"><label>打开sb3 <input id="open" type="file" accept=".sb3"></label><button id="save">下载sb3</button><span id="status">离线编辑 · 本地导入素材 · 不提供在线素材库/扩展</span></div><div id="scratch"></div>
'''
assets={}
for p in (dist/'static/blocks-media').rglob('*'):
    if p.is_file(): assets['static/blocks-media/'+p.relative_to(dist/'static/blocks-media').as_posix()]='data:'+(mimetypes.guess_type(p.name)[0] or 'application/octet-stream')+';base64,'+base64.b64encode(p.read_bytes()).decode()
patch = '''// Scratch preferences stay in this frame's memory when embedded in an opaque sandbox.
try{void document.cookie}catch(e){Object.defineProperty(document,'cookie',{get:()=>'',set:()=>{},configurable:true})}
for(const key of ['localStorage','sessionStorage']){try{void window[key].length}catch(e){const data=new Map();Object.defineProperty(window,key,{value:{getItem:k=>data.get(String(k))??null,setItem:(k,v)=>data.set(String(k),String(v)),removeItem:k=>data.delete(String(k)),clear:()=>data.clear(),key:i=>[...data.keys()][i]??null,get length(){return data.size}},configurable:true})}}
const localAssets=ASSETS;
const resolveAsset=v=>{if(typeof v!=='string')return v;const i=v.indexOf('static/blocks-media/');return i>=0?(localAssets[v.slice(i)]||v):v};
const imageSrc=Object.getOwnPropertyDescriptor(HTMLImageElement.prototype,'src');Object.defineProperty(HTMLImageElement.prototype,'src',{...imageSrc,set(v){imageSrc.set.call(this,resolveAsset(v))}});
const set=Element.prototype.setAttribute;Element.prototype.setAttribute=function(k,v){return set.call(this,k,['src','href','xlink:href'].includes(k)?resolveAsset(v):v)};
const setNS=Element.prototype.setAttributeNS;Element.prototype.setAttributeNS=function(ns,k,v){return setNS.call(this,ns,k,['href','xlink:href'].includes(k)?resolveAsset(v):v)};
const css=v=>v.replace(/url\\(["']?([^"')]+)["']?\\)/g,(m,p)=>'url("'+resolveAsset(p)+'")');
const insert=CSSStyleSheet.prototype.insertRule;CSSStyleSheet.prototype.insertRule=function(rule,index){return insert.call(this,css(rule),index)};
new MutationObserver(records=>{for(const r of records){const n=r.target.nodeType===3?r.target.parentNode:r.target;if(n?.tagName==='STYLE'){const c=css(n.textContent);if(c!==n.textContent)n.textContent=c}}}).observe(document.head,{subtree:true,childList:true,characterData:true});
'''.replace('ASSETS',json.dumps(assets))
html += '<script>'+patch+'</script>'
html += ''.join('<script>'+c+'</script>' for c in chunks)
html += '<script>'+main+'</script><script>'+setup+'</script></html>'
(out/'Scratch离线编辑器.html').write_text(html,encoding='utf-8')
license_dir=out/'scratch-licenses'; license_dir.mkdir(exist_ok=True)
for file in ['LICENSE','TRADEMARK']:
    shutil.copyfile(dist.parent/file, license_dir/file)
shutil.copyfile(dist/'scratch-gui-standalone.js.LICENSE.txt',license_dir/'bundled-LICENSE.txt')
(license_dir/'PROVENANCE.json').write_text(json.dumps({'package':'@scratch/scratch-gui-standalone','version':'15.2.0','source':'https://registry.npmjs.org/@scratch/scratch-gui-standalone/-/scratch-gui-standalone-15.2.0.tgz','sourceArchive':'../../work/scratch/scratch-scratch-gui-standalone-15.2.0.tgz','modification':'Asset URLs embedded as data URIs; local sb3 controls; offline CSP; upstream GUI code unchanged','sha256':hashlib.sha256(html.encode()).hexdigest()},indent=2),encoding='utf-8')
print('Scratch offline HTML bytes:',len(html.encode()))
