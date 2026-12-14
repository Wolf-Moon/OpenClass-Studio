import {useEffect,useRef,useState,type RefObject} from 'react';
type Result={node:HTMLElement;label:string;path:string};
/** Search the actual property controls, including lazily mounted nested panels. */
export function InspectorSearch({root,identity}:{root:RefObject<HTMLDivElement|null>;identity:string}){
 const [query,setQuery]=useState(''),[results,setResults]=useState<Result[]>([]);
 const saved=useRef(new Map<HTMLDetailsElement,boolean>());
 useEffect(()=>{setQuery('');setResults([]);},[identity]);
 useEffect(()=>{
  const host=root.current;if(!host)return;
  const restore=()=>{saved.current.forEach((open,node)=>{if(node.isConnected)node.open=open;});saved.current.clear();host.querySelectorAll('.property-match').forEach(n=>n.classList.remove('property-match'));};
  if(!query.trim()){restore();setResults([]);return;}
  let timer:ReturnType<typeof setTimeout>;
  const scan=()=>{
   host.querySelectorAll<HTMLDetailsElement>('details').forEach(node=>{if(!saved.current.has(node))saved.current.set(node,node.open);if(!node.open)node.open=true;});
   const words=query.toLocaleLowerCase().trim().split(/\s+/);
   const hits:Result[]=[];
   host.querySelectorAll<HTMLElement>('label,summary,button').forEach(node=>{
    if(node.closest('dialog'))return;
    const clone=node.cloneNode(true) as HTMLElement;clone.querySelectorAll('select,input,textarea,small,button').forEach(n=>n.remove());
    const label=(node.getAttribute('aria-label')||clone.textContent||'').trim().replace(/\s+/g,' ');
    const path:string[]=[];let parent=node.parentElement;while(parent&&parent!==host){if(parent.tagName==='DETAILS'){const heading=parent.querySelector(':scope > summary')?.textContent?.trim();if(heading)path.unshift(heading);}parent=parent.parentElement;}
    if(label&&words.every(w=>(label+' '+path.join(' ')).toLocaleLowerCase().includes(w)))hits.push({node,label,path:path.join(' / ')});
   });
   setResults(hits);
  };
  const schedule=()=>{clearTimeout(timer);timer=setTimeout(scan,60);};
  const observer=new MutationObserver(schedule);observer.observe(host,{childList:true,subtree:true});
  scan();return()=>{observer.disconnect();clearTimeout(timer);};
 },[query,identity,root]);
 useEffect(()=>()=>{saved.current.forEach((open,node)=>{if(node.isConnected)node.open=open;});},[]);
 return <div className="inspector-search" data-inspector-search>
  <div className="inspector-search-row"><input type="search" aria-label="搜索属性" placeholder="搜索属性，如：圆角、变量、渐变" value={query} onChange={e=>setQuery(e.target.value)} onKeyDown={e=>{if(e.key==='Escape'){setQuery('');e.stopPropagation();}}}/>{query&&<button type="button" aria-label="清除属性搜索" onClick={()=>setQuery('')}>×</button>}</div>
  {query.trim()&&<div className="property-search-results" aria-label="属性搜索结果"><small role="status">{results.length?`找到 ${results.length} 项，点击定位`:'没有找到匹配属性；部分选项需先开启相应功能'}</small>{results.map((r,i)=><button type="button" key={i} onClick={()=>{root.current?.querySelectorAll('.property-match').forEach(n=>n.classList.remove('property-match'));r.node.classList.add('property-match');r.node.scrollIntoView({block:'center',behavior:'smooth'});const input=r.node.matches('button')?r.node:r.node.querySelector<HTMLElement>('input,select,textarea');input?.focus({preventScroll:true});}}><strong>{r.label}</strong>{r.path&&<small>{r.path}</small>}</button>)}</div>}
 </div>;
}
