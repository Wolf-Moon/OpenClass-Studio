// Runs inside the sandboxed document so fixed-size content can be measured.
export function fitEmbeddedDocument(){
  const root=document.documentElement;
  let scheduled=false;
  function fit(){
    scheduled=false;
    if(!document.body || !innerWidth || !innerHeight)return;
    root.style.zoom='1';
    const width=Math.max(root.scrollWidth,document.body.scrollWidth);
    const height=Math.max(root.scrollHeight,document.body.scrollHeight);
    root.style.zoom=String(Math.min(1,innerWidth/Math.max(1,width),innerHeight/Math.max(1,height)));
  }
  function schedule(){
    if(!scheduled){scheduled=true;requestAnimationFrame(fit);}
  }
  addEventListener('resize',schedule);
  addEventListener('load',schedule,true);
  const observe=()=>{
    schedule();
    new MutationObserver(schedule).observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['style','class','hidden']});
    document.fonts?.ready.then(schedule);
  };
  if(document.readyState==='loading')addEventListener('DOMContentLoaded',observe,{once:true});
  else observe();
}
export const webFitScript='<script>('+fitEmbeddedDocument.toString()+')();<\/script>';
