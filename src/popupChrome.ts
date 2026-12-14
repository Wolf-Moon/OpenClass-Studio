/** Self-contained for offline exports. Only host dialog chrome, never iframe content. */
export function mountPopupChrome(){
 let pending=false;
 const scan=()=>{pending=false;const css=getComputedStyle(document.documentElement),left=css.getPropertyValue('--oc-popup-side').trim()==='left',symbol=css.getPropertyValue('--oc-popup-symbol').trim()||'×';
  document.querySelectorAll<HTMLDialogElement>('dialog').forEach(dialog=>{
   if(dialog.querySelector('[data-popup-controls]'))return;
   dialog.querySelectorAll<HTMLButtonElement>('button').forEach(button=>{
    if(button.closest('dialog')!==dialog)return;
    const label=button.getAttribute('aria-label')||'';
    if(!/^关闭/.test(label))return;
    button.classList.add('oc-popup-close');button.dataset.closeSymbol=symbol;button.dataset.closeSide=left?'left':'right';
    const head=button.parentElement;if(head&&head!==dialog&&(head.tagName==='HEADER'||head.querySelector(':scope > h2,:scope > h3,:scope > strong'))){head.classList.add('oc-popup-toolbar');head.dataset.closeSide=left?'left':'right';}
   });
  });
 };
 const observer=new MutationObserver(()=>{if(!pending){pending=true;queueMicrotask(scan);}});observer.observe(document.body,{childList:true,subtree:true});scan();
 return ()=>observer.disconnect();
}
export const popupChromeCSS=`
.oc-popup-toolbar{position:sticky!important;top:0;z-index:20;display:flex!important;align-items:center;gap:8px;flex-shrink:0}
.oc-popup-close{font-size:0!important;position:sticky!important;top:0;z-index:21;min-width:var(--oc-popup-width,44px)!important;width:var(--oc-popup-width,44px)!important;height:var(--oc-popup-size,44px)!important;min-height:var(--oc-popup-size,44px)!important;border-radius:var(--oc-popup-radius,8px)!important;background:var(--oc-popup-background,#fff)!important;color:var(--oc-popup-color,#23324b)!important;padding:0!important;flex:none;order:99;margin-left:auto!important;float:right}
.oc-popup-close{border:var(--oc-popup-border,1px solid #c6d3e4)!important;box-shadow:var(--oc-popup-shadow,none);display:inline-grid!important;place-items:center;box-sizing:border-box;line-height:1;align-self:center;overflow:hidden}
.oc-popup-close::after{content:attr(data-close-symbol);font:22px/1 Arial,sans-serif;grid-area:1/1;display:var(--oc-popup-close-symbol-display,block)}
.oc-popup-close::before{content:'';grid-area:1/1;width:100%;height:100%;background:var(--oc-popup-close-image,none) center/contain no-repeat;pointer-events:none}
.oc-popup-close[data-close-side=left]{order:-1;margin-left:0!important;margin-right:auto!important;float:left}
`;
