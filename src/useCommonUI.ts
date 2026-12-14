import {useEffect} from 'react';
import {readEditorUI} from './CommonUISettings';
import {commonUIVariables} from './commonUI';
import './commonUI.css';
export function useCommonUI(){useEffect(()=>{
 const style=document.createElement('style');document.head.append(style);let current=readEditorUI(),timer:ReturnType<typeof setTimeout>;
 const scan=()=>{
  document.querySelectorAll<HTMLElement>('dialog,[role="dialog"],.ai-panel,.manual-ai-panel,.lesson-planner-panel,.inspector').forEach(surface=>{
   surface.classList.add('common-ui-surface');surface.dataset.closePosition=current.closePosition;
   surface.querySelectorAll<HTMLButtonElement>('button').forEach(button=>{
    if(button.closest('dialog,[role="dialog"],.ai-panel,.manual-ai-panel,.lesson-planner-panel,.inspector')!==surface)return;
    const label=button.getAttribute('aria-label')||button.textContent?.trim()||'';
    if((/^关闭|^取消动画编辑|^取消裁剪/.test(label)||(button.textContent?.trim()==='×'&&!!button.parentElement?.querySelector(':scope > h2,:scope > h3,:scope > strong')))&&!label.startsWith('预览')){
     button.classList.add('common-ui-close');button.dataset.closeSymbol=current.closeSymbol;
     if(!button.getAttribute('aria-label'))button.setAttribute('aria-label',label||'关闭窗口');
     const parent=button.parentElement;if(parent&&parent!==surface&&(parent.tagName==='HEADER'||parent.querySelector(':scope > h2,:scope > h3,:scope > strong')))parent.classList.add('common-ui-toolbar');
    }
   });
   if(!surface.classList.contains('inspector'))surface.querySelectorAll<HTMLElement>(':scope > header,:scope > section > header').forEach(n=>n.classList.add('common-ui-toolbar'));
  });
 };
 const update=()=>{current=readEditorUI();style.textContent=`:root{${commonUIVariables(current,'editor')}}`;scan();};
 const observer=new MutationObserver(()=>{clearTimeout(timer);timer=setTimeout(scan,30);});observer.observe(document.body,{childList:true,subtree:true});window.addEventListener('openclass-ui-style',update);update();
 return()=>{observer.disconnect();clearTimeout(timer);window.removeEventListener('openclass-ui-style',update);style.remove();};
},[]);}
