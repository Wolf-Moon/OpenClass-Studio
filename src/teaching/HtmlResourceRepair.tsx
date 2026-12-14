import { transcode, type CompressionLevel } from '../exportCompression';
import { useEffect, useMemo, useRef, useState } from 'react';
import { dataURL, LIMITS } from '../projectValidation';
import { completeHtmlResources, inspectHtmlResources } from './htmlResources';
export function HtmlResourceRepair({src,onApply,maxBytes=LIMITS.total}:{src?:string;onApply:(src:string)=>unknown;maxBytes?:number}) {
  const [html,setHtml]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[directory,setDirectory]=useState(''),[removePlatform,setRemovePlatform]=useState(true);
  const [compressImages,setCompressImages]=useState(false),[compressMedia,setCompressMedia]=useState(false),[level,setLevel]=useState<CompressionLevel>('balanced');
  const abort=useRef<AbortController|null>(null);
  const current=useRef(src),alive=useRef(true);current.current=src;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;abort.current?.abort();};},[]);
  useEffect(()=>{let active=true;setHtml('');if(src?.startsWith('data:text/html'))void fetch(src).then(r=>r.text()).then(h=>{if(active)setHtml(h);}).catch(e=>{if(active)setMessage(String(e));});return()=>{active=false;};},[src]);
  useEffect(()=>{void window.openclass?.htmlResources?.('directory').then(r=>{if(alive.current)setDirectory(r.directory);}).catch(()=>{});},[]);
  const analysis=useMemo(()=>inspectHtmlResources(html),[html]);
  if(!src)return null;
  const apply=(text:string)=>{
    const bytes=new TextEncoder().encode(text);if(bytes.length>maxBytes)throw Error(`补齐后的网页为 ${(bytes.length/1024/1024).toFixed(1)} MiB，超过 ${Math.round(maxBytes/1024/1024)} MiB 限制，请先压缩素材`);
    const result=onApply(dataURL(bytes,'text/html'));if(typeof result==='string')throw Error(result);
  };
  const complete=async()=>{
    const origin=src,controller=new AbortController();abort.current=controller;setBusy(true);setMessage('开始检查下载目录…');
    let before=0,after=0,compressed=0;const notes:string[]=[];
    const transform=async(source:string,bytes:Uint8Array,mime:string)=>{
      if(controller.signal.aborted)throw Error('已取消补齐');
      const image=compressImages&&['image/png','image/jpeg','image/webp'].includes(mime);
      const media=compressMedia&&/^(audio|video)\//.test(mime);
      if(!image&&!media)return source;
      before+=bytes.length;let output=source,size=bytes.length;
      const binary=image?new TextDecoder('latin1').decode(bytes):'';
      if(image&&(binary.includes('acTL')||binary.includes('ANIM')))notes.push('动态图像保留原文件');
      else try{
        if(media&&!window.openclass?.nativeMedia)throw Error('音视频压缩需要Electron的FFmpeg');
        const candidate=await transcode(source,level,controller.signal,n=>{if(alive.current)setMessage(`正在压缩素材 ${Math.round(n*100)}%`);});
        const candidateSize=(await (await fetch(candidate)).blob()).size;
        if(candidateSize<bytes.length){output=candidate;size=candidateSize;compressed++;}
      }catch(e){if(controller.signal.aborted)throw e;notes.push('压缩失败，保留原素材：'+String(e));}
      after+=size;return output;
    };
    try{
      const result=await completeHtmlResources(html,async(url)=>{if(controller.signal.aborted)throw Error('已取消补齐');const api=window.openclass?.htmlResources;if(!api)throw Error('直接下载需在新版Electron中使用，可逐项选择本地文件');const r=await api('download',url);if(alive.current)setDirectory(r.directory);return r;},removePlatform,m=>{if(alive.current)setMessage(m);},transform);
      if(controller.signal.aborted)throw Error('已取消补齐，工程保持不变');
      if(!alive.current||current.current!==origin)return;
      apply(result.html);
      setMessage(`已补齐${result.count}项。`+(before?`压缩 ${compressed} 项：${(before/1048576).toFixed(2)} → ${(after/1048576).toFixed(2)} MiB。`:'')+(notes.length?'\n'+[...new Set(notes)].join('\n')+'\n':'')+(result.failures.length?'仍未完成：\n'+result.failures.join('\n'):'请在放映中核验图片及交互。'));
    }catch(e){if(alive.current)setMessage(String(e));}finally{if(alive.current)setBusy(false);}
  };
  return <><fieldset disabled={busy} aria-label="网页资源补齐">
    <legend>网页资源检查与补齐</legend>
    <p>{analysis.resources.length?`待补齐 ${analysis.resources.length} 项远程资源`:'未发现可静态识别的远程图片、媒体或样式资源'}</p>
    {analysis.platform&&<label><input type="checkbox" checked={removePlatform} onChange={e=>setRemovePlatform(e.target.checked)}/>补齐时移除飞象平台运行脚本及跳转配置（保留教学交互）</label>}
    <p>下载目录：{directory||'使用Electron默认下载目录'}</p>
    <button type="button" disabled={!window.openclass?.htmlResources} onClick={async()=>{try{const r=await window.openclass!.htmlResources!('choose');setDirectory(r.directory);}catch(e){setMessage(String(e));}}}>选择资源下载目录</button>
    <label><input type="checkbox" checked={compressImages} onChange={e=>setCompressImages(e.target.checked)}/>下载时压缩图片后导入</label>
    <label><input type="checkbox" checked={compressMedia} onChange={e=>setCompressMedia(e.target.checked)}/>下载时压缩音视频后导入（Electron / FFmpeg）</label>
    {(compressImages||compressMedia)&&<label>素材压缩等级<select aria-label="素材压缩等级" value={level} onChange={e=>setLevel(e.target.value as CompressionLevel)}><option value="light">轻度（较清晰）</option><option value="balanced">均衡</option><option value="small">较小体积</option></select></label>}
    <p>压缩只用于本次导入，下载目录保留原素材；GIF、动画图片、矢量图与字体保持原样。压缩后更大或压缩失败时保留原素材并提示。</p>
    <button type="button" disabled={!analysis.resources.length&&!analysis.platform} onClick={()=>void complete()}>下载并补齐网页资源</button>
    <p>重复地址统一替换，包括脚本中的图片地址；已下载资源自动复用缓存。不会下载外部执行脚本。动态拼接地址仍需网页作者处理。</p>
    {analysis.unsupported.length>0&&<p role="alert">以下外部脚本仍会被隔离限制阻止，请使用离线网页包提供：{analysis.unsupported.join('、')}</p>}
    <details><summary>待补齐资源列表 / 手动补齐</summary>{analysis.resources.map(r=><label key={r.url} style={{display:'block',overflowWrap:'anywhere'}}>{r.url}<input type="file" aria-label={'手动补齐 '+r.url} ref={n=>{if(n)n.oncancel=e=>e.stopPropagation();}} onChange={async e=>{const f=e.target.files?.[0];e.target.value='';if(!f)return;const origin=src;try{if(f.size>maxBytes)throw Error('素材过大');const bytes=new Uint8Array(await f.arrayBuffer());const result=await completeHtmlResources(html,async url=>{if(url!==r.url)throw Error('待处理');return {bytes,name:f.name,url};},false);if(alive.current&&current.current===origin)apply(result.html);}catch(err){setMessage(String(err));}}}/></label>)}</details>
    <p role="status" style={{whiteSpace:'pre-wrap'}}>{message}</p>
  </fieldset>{busy&&<button type="button" onClick={()=>{abort.current?.abort();setMessage('正在取消…');}}>取消下载补齐</button>}</>;
}
