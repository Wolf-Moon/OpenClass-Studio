import {hiddenScrollbarStyle} from './scrollbars';
import {webFitScript} from './webFit';
import {createContext,useContext,useEffect,useState,useRef} from 'react';
export function previewError(error:unknown){const message=String(error);if(/ERR_INVALID_URL/.test(message))return '网页首帧加载失败：请重启更新后的 OpenClass 后重试';if(/data:|base64,/i.test(message))return '网页首帧生成失败，请重新打开工程后重试';return message.slice(0,180);}
export const HtmlPreviewParameters=createContext<Record<string,unknown>>({});
export function previewDocument(html:string,parameters:Record<string,unknown>,assets:Record<string,string>){
 const context=JSON.stringify({role:'preview',parameters,assets,objects:[]}).replace(/</g,'\\u003c');
 return `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none';script-src 'unsafe-inline' data: blob:;style-src 'unsafe-inline' data:;img-src data: blob:;font-src data:;media-src data: blob:;connect-src data: blob:;frame-src 'none';form-action 'none';base-uri 'none'"><meta name="viewport" content="width=device-width,initial-scale=1"><script>
 (()=>{const timers=new Set(),frames=new Set(),timeout=window.setTimeout.bind(window),interval=window.setInterval.bind(window),raf=window.requestAnimationFrame.bind(window);let frozen=false;window.setTimeout=(fn,ms,...args)=>{if(frozen)return 0;const id=timeout(fn,ms,...args);timers.add(id);return id};window.setInterval=(fn,ms,...args)=>{if(frozen)return 0;const id=interval(fn,ms,...args);timers.add(id);return id};window.requestAnimationFrame=fn=>{if(frozen)return 0;const id=raf(fn);frames.add(id);return id};const state={};window.OpenClass={request:async(type,p={})=>{if(type==='context')return ${context};if(type==='stateRead')return state[p.key]??null;if(type==='stateWrite'){state[p.key]=p.value;return true;}if(type==='variableRead')return null;throw Error('编辑预览不执行课堂操作');},on:()=>()=>{}};addEventListener('load',()=>{document.querySelectorAll('audio,video').forEach(m=>{m.muted=true;m.pause()});timeout(()=>{frozen=true;timers.forEach(id=>{clearTimeout(id);clearInterval(id)});frames.forEach(cancelAnimationFrame);document.getAnimations().forEach(a=>a.pause());},700);});})();<\/script>${html}`;
}
export function HtmlFirstFrame({src,width=960,height=540,assets={},autoFit=false,hideScrollbars=false,title='网页首帧预览'}:{src?:string;width?:number;height?:number;assets?:Record<string,string>;title?:string;autoFit?:boolean;hideScrollbars?:boolean}){
 const host=useRef<HTMLDivElement>(null),[visible,setVisible]=useState(false);
 useEffect(()=>{const observer=new IntersectionObserver(entries=>setVisible(entries.some(e=>e.isIntersecting)),{rootMargin:'80px'});if(host.current)observer.observe(host.current);return()=>observer.disconnect();},[]);
 const parameters=useContext(HtmlPreviewParameters),[image,setImage]=useState(''),[document,setDocument]=useState(''),[error,setError]=useState('');
 const serialized=JSON.stringify(parameters),assetText=JSON.stringify(assets);
 useEffect(()=>{let active=true;setImage('');setDocument('');setError('');if(!src||!visible)return;
  if(!src.startsWith('data:text/html')){setError('外部网页请在放映中查看');return;}
  const timer=setTimeout(()=>{void fetch(src).then(r=>r.text()).then(async text=>{const html=previewDocument((autoFit?webFitScript:'')+text+(hideScrollbars?hiddenScrollbarStyle:''),JSON.parse(serialized),JSON.parse(assetText));if(window.openclass?.htmlPreview){const result=await window.openclass.htmlPreview({html,width:Math.min(4096,Math.max(1,Math.round(width))),height:Math.min(4096,Math.max(1,Math.round(height)))});if(active)setImage(result);}else if(active)setDocument(html);}).catch(e=>{if(active)setError(previewError(e));});},200);return()=>{active=false;clearTimeout(timer);};
 },[src,width,height,serialized,assetText,visible,autoFit,hideScrollbars]);
 const style={width:'100%',height:'100%',border:0,pointerEvents:'none' as const,display:'block',background:'white'};
 const content=image?<img alt={title} src={image} draggable={false} style={{...style,objectFit:'fill'}}/>:document?<iframe title={title} srcDoc={document} sandbox="allow-scripts" tabIndex={-1} style={style}/>:<span role={error?'status':undefined} style={{display:'block',fontSize:14,lineHeight:1.5,overflowWrap:'anywhere',maxHeight:'100%',overflow:'hidden'}}>{error|| (src?'正在生成网页首帧…':'请绑定HTML网页')}</span>;
 return <div ref={host} style={{width:'100%',height:'100%',pointerEvents:'none'}}>{content}</div>;
}
