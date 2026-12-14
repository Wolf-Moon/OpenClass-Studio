import { dataURL } from '../projectValidation';
const media = /\.(png|jpe?g|gif|webp|svg|avif|bmp|ico|mp3|wav|ogg|mp4|webm|woff2?|ttf|otf)(?:[?#]|$)/i;
const remote = /^https?:\/\//i;
export function inspectHtmlResources(html: string) {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const resources = new Map<string, string>(), unsupported = new Set<string>();
  const add = (url: string, kind: string) => { if(remote.test(url)&&resources.get(url)!=='css')resources.set(url,kind); };
  const walk = (root: Document | DocumentFragment) => {
    root.querySelectorAll('img[src],source[src],video[src],audio[src],video[poster]').forEach(e=>{
      for(const a of ['src','poster'])if(e.hasAttribute(a))add(e.getAttribute(a)!,e.tagName==='IMG'||a==='poster'?'image':'media');
    });
    root.querySelectorAll('link[href]').forEach(e=>{const u=e.getAttribute('href')!;if(e.getAttribute('rel')==='stylesheet')add(u,'css');});
    root.querySelectorAll('script[src]').forEach(e=>{const u=e.getAttribute('src')!;if(remote.test(u)&&!e.hasAttribute('data-fx-resource-runtime'))unsupported.add(u);});
    root.querySelectorAll('template').forEach(e=>walk(e.content));
  };walk(doc);
  for(const m of html.matchAll(/https?:\/\/[^\s"'`<>\\)（）]+/gi))if(media.test(m[0]))add(m[0].replace(/&amp;/g,'&'),'media');
  for(const m of html.matchAll(/url\(\s*["']?(https?:\/\/[^\s"')]+)["']?\s*\)/gi))add(m[1],'media');
  for(const m of html.matchAll(/@import\s+(?:url\(\s*)?["']?(https?:\/\/[^\s"')<>]+)["']?/gi))add(m[1].replace(/&amp;/g,'&'),'css');
  return {resources:[...resources].map(([url,kind])=>({url,kind})),unsupported:[...unsupported],platform:!!doc.querySelector('[data-fx-resource-runtime]')};
}
export function stripPlatformRuntime(html: string) {
  // Only the known provider bootstrap; never remove the lesson's own scripts.
  return html.replace(/<script\b[^>]*\bdata-fx-resource-runtime\s*=\s*["']2["'][^>]*>[\s\S]*?<\/script\s*>/gi,'');
}
const types:Record<string,string>={png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',webp:'image/webp',svg:'image/svg+xml',avif:'image/avif',bmp:'image/bmp',ico:'image/x-icon',mp3:'audio/mpeg',wav:'audio/wav',ogg:'audio/ogg',mp4:'video/mp4',webm:'video/webm',woff:'font/woff',woff2:'font/woff2',ttf:'font/ttf',otf:'font/otf'};
export async function completeHtmlResources(html:string, download:(url:string)=>Promise<{bytes?:Uint8Array;name?:string;url?:string}>, removePlatform:boolean, progress:(message:string)=>void=()=>{}, transform?:(src:string,bytes:Uint8Array,mime:string)=>Promise<string>) {
  let result=removePlatform?stripPlatformRuntime(html):html;
  const failures:string[]=[],cache=new Map<string,string>(),visiting=new Set<string>();
  let count=0;
  const load=async(url:string,kind:string,depth=0):Promise<string>=>{
    if(cache.has(url))return cache.get(url)!;
    if(depth>8||visiting.has(url))throw Error('样式依赖过深或循环');
    if(++count>200)throw Error('资源超过200项，请分批处理');
    visiting.add(url);progress('正在补齐：'+url);
    try{
      const file=await download(url);if(!file.bytes)throw Error('未取得文件内容');
      const bytes=new Uint8Array(file.bytes);
      let src:string;
      if(kind==='css'||/\.css$/i.test(file.name||'')){
        let css=new TextDecoder().decode(bytes);
        if(/^\s*(?:<!doctype|<html)/i.test(css))throw Error('返回的是网页，不是样式文件');
        const matches=[...css.matchAll(/(?:(@import\s+)?url\(\s*["']?([^"')\s]+)["']?\s*\)|@import\s+["']([^"']+)["'])/gi)];
        for(const m of matches){const ref=m[2]||m[3];if(/^(data:|blob:|#)/i.test(ref))continue;const absolute=new URL(ref,file.url||url).href;const nested=await load(absolute,m[1]||m[3]||/\.css(?:[?#]|$)/i.test(ref)?'css':'media',depth+1);css=css.split(ref).join(nested);}
        src=dataURL(new TextEncoder().encode(css),'text/css');
      }else{
        const extension=(file.name||new URL(url).pathname).split('.').at(-1)!.toLowerCase();
        const mime=types[extension];if(!mime)throw Error('无法识别素材类型，请选择本地文件补齐');
        if(/^\s*(?:<!doctype|<html)/i.test(new TextDecoder().decode(bytes.subarray(0,200))))throw Error('服务返回登录或错误网页，不是素材');
        src=dataURL(bytes,mime);
        if(transform)src=await transform(src,bytes,mime);
      }
      cache.set(url,src);return src;
    }finally{visiting.delete(url);}
  };
  for(const {url,kind} of inspectHtmlResources(result).resources.sort((a,b)=>b.url.length-a.url.length)){
    try{const src=await load(url,kind);result=result.split(url).join(src).split(url.replace(/&/g,'&amp;')).join(src);}
    catch(e){failures.push(url+'：'+String(e));}
  }
  return {html:result,failures,count:cache.size};
}
