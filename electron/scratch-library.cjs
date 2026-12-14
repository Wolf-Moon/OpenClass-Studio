const fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'../dist/teaching/scratch-library');
let manifest;
const entries=()=>manifest||(manifest=JSON.parse(fs.readFileSync(path.join(root,'manifest.json'),'utf8')));
function canonical(value){
 const u=new URL(value);
 if(['assets.scratch.mit.edu','cdn.assets.scratch.mit.edu'].includes(u.hostname)&&/^\/internalapi\/asset\/[a-f0-9]{32}\.[a-z0-9]+\/get\/?$/.test(u.pathname))return 'https://assets.scratch.mit.edu'+u.pathname.replace(/\/?$/,'/');
 if(u.origin==='https://extensions.turbowarp.org'&&!u.search&&!u.hash)return u.href;
 throw Error('不是本地Scratch资源库中的地址');
}
function read(url){const key=canonical(url),entry=entries()[key];if(!entry)throw Error('本地资源库尚未包含：'+key);if(!/^[a-f0-9]{64}$/.test(entry.file))throw Error('无效资源索引');const suffix=(key.match(/\.(svg|png|jpg|jpeg|gif|wav|mp3|json|js|wasm|woff2?)(?:\/get\/)?$/)||[])[1];const mime={svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',wav:'audio/wav',mp3:'audio/mpeg',json:'application/json',js:'text/javascript',wasm:'application/wasm',woff:'font/woff',woff2:'font/woff2'}[suffix]||'application/octet-stream';return 'data:'+mime+';base64,'+fs.readFileSync(path.join(root,entry.file)).toString('base64');}
function extensionAllowed(url){try{const key=canonical(url);return key.startsWith('https://extensions.turbowarp.org/')&&key.endsWith('.js')&&!!entries()[key]}catch{return false}}
module.exports={read,extensionAllowed};
