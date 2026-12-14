import {SelectionExportDialog} from './SelectionExportDialog';
import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Action,EditorState} from './store';
import {copyPlainText} from './clipboardText';
export function EditorContextMenu({state,dispatch,onSlideClipboard}:{onSlideClipboard:(kind:'cut'|'copy'|'paste')=>void;state:EditorState;dispatch:(a:Action)=>void}){
 const [exportKind,setExportKind]=useState<'image'|'video'|null>(null);
 const current=useRef(state);current.current=state;
 const [menu,setMenu]=useState<{x:number;y:number;page:boolean;text:string}|null>(null);
 useEffect(()=>{
  const open=(e:MouseEvent)=>{const target=e.target as HTMLElement;if(target.closest('input,textarea,[contenteditable=true]'))return;
   const text=target.closest('.slide-list')?'':window.getSelection()?.toString()||'';
   const canvas=target.closest('.canvas-host'),slide=target.closest('.slide-row');if(!text&&!canvas&&!slide)return;
   if(!text&&document.querySelector('dialog[open]'))return;
   e.preventDefault();if(slide){const id=(slide as HTMLElement).dataset.slideId;if(id && !current.current.selectedSlideIds?.includes(id))dispatch({type:'slide.select',id});}
   else if(!text){const id=target.closest<HTMLElement>('[data-id]')?.dataset.id;if(id&&!current.current.selection.includes(id))dispatch({type:'selection.set',ids:[...current.current.selection,id]});}
   setMenu({x:Math.max(0,Math.min(e.clientX,innerWidth-220)),y:Math.max(0,Math.min(e.clientY,innerHeight-270)),page:!!slide,text});
  };
  const close=(e:Event)=>{if(!(e.target as HTMLElement).closest('[data-editor-context]'))setMenu(null);};
  const key=(e:KeyboardEvent)=>{if(e.key==='Escape')setMenu(null);};
  document.addEventListener('contextmenu',open);document.addEventListener('pointerdown',close,true);document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('contextmenu',open);document.removeEventListener('pointerdown',close,true);document.removeEventListener('keydown',key);};
 },[dispatch]);
 if(exportKind)return <SelectionExportDialog state={state} kind={exportKind} onClose={()=>setExportKind(null)}/>;
 if(!menu)return null;
 const action=(type:Action['type'])=>{dispatch({type} as Action);setMenu(null);};
 return createPortal(<div data-editor-context role="menu" aria-label="快捷操作" style={{position:'fixed',left:menu.x,top:menu.y,zIndex:2147483647,background:'white',border:'1px solid #9aa9bc',borderRadius:8,padding:6,display:'grid',minWidth:210,boxShadow:'0 4px 18px #0003'}}>
 {menu.text?<button role="menuitem" onClick={()=>{void copyPlainText(menu.text).catch(()=>{});setMenu(null);}}>复制选中文字</button>:menu.page?<>
 {([['cut','剪切页面　Ctrl+X'],['copy','复制页面　Ctrl+C'],['paste','粘贴页面　Ctrl+V']] as const).map(([kind,label])=><button role="menuitem" key={kind} onClick={()=>{setMenu(null);document.querySelector<HTMLElement>('.slide-list')?.focus({preventScroll:true});onSlideClipboard(kind);}}>{label}</button>)}
 <button role="menuitem" onClick={()=>action('slide.add')}>新增页　Ctrl+M</button><button role="menuitem" onClick={()=>action('slide.duplicate')}>创建页面副本　Ctrl+Shift+D</button><button role="menuitem" onClick={()=>action('slide.remove')}>删除页　Ctrl+Shift+Delete</button>
 </>:<>{([['elements.cut','剪切　Ctrl+X'],['elements.copy','复制　Ctrl+C'],['elements.paste','粘贴　Ctrl+V'],['elements.delete','删除对象　Delete']] as const).map(([type,label])=><button role="menuitem" key={type} disabled={type==='elements.paste'?false:!state.selection.length} onClick={()=>action(type)}>{label}</button>)}<button role="menuitem" disabled={!state.selection.length} onClick={()=>{setMenu(null);setExportKind('image');}}>保存为图片…</button><button role="menuitem" disabled={!state.selection.length} onClick={()=>{setMenu(null);setExportKind('video');}}>保存为视频…</button></>}
 </div>,menu.text?(document.querySelector('dialog[open]')||document.body):document.body);
}
