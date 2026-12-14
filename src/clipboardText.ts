/** Also serialized into exported courseware; keep free of external references. */
export async function copyPlainText(text: string): Promise<void> {
  if(!text)throw Error('没有可复制的内容');
  try { if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(text);return;} }catch{}
  const focus=document.activeElement as HTMLElement|null;
  const selection=window.getSelection(),ranges:Range[]=[];
  if(selection)for(let i=0;i<selection.rangeCount;i++)ranges.push(selection.getRangeAt(i).cloneRange());
  const field=document.createElement('textarea');field.value=text;field.readOnly=true;
  field.style.cssText='position:fixed;left:0;top:0;width:1px;height:1px;opacity:0';
  (focus?.closest('dialog[open]')||document.querySelector('dialog[open]')||document.body).append(field);
  field.focus();field.select();
  try{if(!document.execCommand('copy'))throw Error('复制未成功，请选中文字后按 Ctrl+C');}
  finally{field.remove();focus?.focus({preventScroll:true});if(selection){selection.removeAllRanges();for(const r of ranges)selection.addRange(r);}}
}
