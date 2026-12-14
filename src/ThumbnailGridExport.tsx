import {useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import type {Project} from './model';
import {thumbnailPages,thumbnailDocument,validateThumbnailGrid,composeThumbnailGrid,type GridSettings} from './thumbnailGrid';
export function ThumbnailGridExport({project,slideId,onClose}:{project:Project;slideId:string;onClose:()=>void}){
 const dialog=useRef<HTMLDialogElement>(null),cancelled=useRef(false);
 const [scope,setScope]=useState('all'),[range,setRange]=useState('1-'+project.slides.length),[settings,setSettings]=useState<GridSettings>({rows:Math.ceil(project.slides.length/3),columns:3,width:2400,height:1600,labels:true});
 const [busy,setBusy]=useState(false),[message,setMessage]=useState(''),[result,setResult]=useState<{key:string;png:string}|null>(null);
 useEffect(()=>{dialog.current?.showModal();},[]);
 let indices:number[]=[],problem='';
 try{indices=scope==='all'?project.slides.map((_,i)=>i):scope==='current'?[project.slides.findIndex(s=>s.id===slideId)]:thumbnailPages(range,project.slides.length);validateThumbnailGrid(settings,indices.length);}catch(e){problem=(e as Error).message;}
 const key=JSON.stringify([indices,settings]);
 async function generate(save:boolean){
  setBusy(true);cancelled.current=false;setMessage('正在准备缩略图…');
  try{
   const api=window.openclass;if(!api?.renderSlideThumbnail||!api.saveThumbnailGrid)throw Error('请在最新 Electron 桌面版中使用缩略图导出');
   validateThumbnailGrid(settings,indices.length);
   let png=result?.key===key?result.png:'';
   if(!png){
    const images:{src:string;label:string}[]=[];
    const scale=Math.min(4096/project.canvas.width,4096/project.canvas.height,settings.width/settings.columns/project.canvas.width,settings.height/settings.rows/project.canvas.height);
    const width=Math.max(1,Math.ceil(project.canvas.width*scale)),height=Math.max(1,Math.ceil(project.canvas.height*scale));
    for(let i=0;i<indices.length;i++){
     if(cancelled.current)throw Error('已取消');
     setMessage('正在生成第 '+(i+1)+' / '+indices.length+' 张缩略图（课件第 '+(indices[i]+1)+' 页）…');
     const src=await api.renderSlideThumbnail({html:thumbnailDocument(project,indices[i]),width,height});
     images.push({src,label:(indices[i]+1)+'. '+project.slides[indices[i]].name});
    }
    if(cancelled.current)throw Error('已取消');setMessage('正在合成网格图片…');png=await composeThumbnailGrid(images,settings);
    if(cancelled.current)throw Error('已取消');setResult({key,png});
   }
   if(save){const saved=await api.saveThumbnailGrid(png);setMessage(saved.status==='ok'?'已保存：'+saved.path:saved.status==='cancel'?'已取消保存':saved.message);}
   else setMessage('预览已生成。导出文件为 '+settings.width+' × '+settings.height+' 像素。');
  }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}
 }
 return createPortal(<dialog ref={dialog} aria-label="导出课件缩略图" onCancel={e=>{e.preventDefault();if(busy)cancelled.current=true;else onClose();}} style={{width:780,maxWidth:'92vw',maxHeight:'90vh',overflow:'auto'}}>
 <h2>导出课件缩略图</h2><p>按课件页序从左到右、从上到下排列，保留页面比例，不拉伸。生成页面初始静态画面，不播放动画；全部页面包含隐藏页。</p>
 <fieldset disabled={busy} style={{border:0,padding:0,display:'grid',gap:12}}>
 <label>页面范围 <select value={scope} onChange={e=>setScope(e.target.value)}><option value="all">全部页面（{project.slides.length} 页）</option><option value="current">当前页面</option><option value="custom">自定义页码</option></select></label>
 {scope==='custom'&&<label>页码 <input aria-label="页码" value={range} onChange={e=>setRange(e.target.value)} placeholder="例如：1-3,5,8-10"/>（例如 1-3,5,8-10）</label>}
 <div style={{display:'flex',flexWrap:'wrap',gap:12}}>{([['rows','行数'],['columns','列数'],['width','总宽度（像素）'],['height','总高度（像素）']] as const).map(([name,label])=><label key={name}>{label} <input style={{width:100}} type="number" min={name==='rows'||name==='columns'?1:64} max={name==='rows'||name==='columns'?100:16384} value={settings[name]} onChange={e=>{setSettings({...settings,[name]:Number(e.target.value)});}}/></label>)}</div>
 <div><button onClick={()=>setSettings({...settings,rows:Math.max(1,Math.ceil(indices.length/Math.max(1,settings.columns)))})}>按列数自动计算行数</button> <label><input type="checkbox" checked={settings.labels} onChange={e=>setSettings({...settings,labels:e.target.checked})}/>显示原页码和页名</label></div>
 </fieldset><p>已选 {indices.length} 页 · 网格 {settings.rows*settings.columns} 格 · 多余格子留白。总图片最多 6400 万像素。</p>
 {problem&&<p role="alert">{problem}</p>}
 {result?.key===key&&<img alt="缩略图网格预览" src={result.png} style={{display:'block',width:'100%',maxHeight:'38vh',objectFit:'contain',background:'#e2e8f0'}}/>}
 <div style={{display:'flex',gap:8,marginTop:12}}><button disabled={busy||!!problem} onClick={()=>void generate(false)}>生成预览</button><button disabled={busy||!!problem} onClick={()=>void generate(true)}>导出 PNG 图片</button>{busy?<button onClick={()=>{cancelled.current=true;setMessage('正在取消，当前页面处理完毕后停止…');}}>取消生成</button>:<button onClick={onClose}>关闭</button>}</div><p role="status">{message}</p>
 </dialog>,document.body);
}
