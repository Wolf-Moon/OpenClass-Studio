import {useState} from 'react';
import {createPortal} from 'react-dom';
import type {EditorState} from './store';
import {selectionExportDocument,fastExportIssue} from './selectionExport';
export function SelectionExportDialog({state,kind,onClose}:{state:EditorState;kind:'image'|'video';onClose:()=>void}){
 const [sequence,setSequence]=useState('main'),[seconds,setSeconds]=useState(10),[full,setFull]=useState(kind==='video'),[busy,setBusy]=useState(false),[message,setMessage]=useState('');
 const [mode,setMode]=useState<'realtime'|'fast'>('realtime');
 const issue=fastExportIssue(state.project,state.slideId);
 const slide=state.project.slides.find(s=>s.id===state.slideId)!;
 async function save(){setBusy(true);setMessage(mode==='fast'?'正在快速导出，完成后还原正常速度，请稍候…':'正在生成，视频按实际时长录制，请稍候…');try{
  if(!window.openclass?.saveSelection)throw Error('请在最新 Electron 桌面版中使用此功能');
  const result=await window.openclass.saveSelection({...selectionExportDocument(state.project,state.slideId,state.selection,kind,sequence,full,mode),kind,seconds});
  setMessage(result.status==='ok'?'已保存：'+result.path:result.status==='cancel'?'已取消':result.message);
 }catch(e){setMessage(e instanceof Error?e.message:String(e));}finally{setBusy(false);}}
 return createPortal(<div style={{position:'fixed',inset:0,zIndex:100000,background:'#0006',display:'grid',placeItems:'center'}}><section role="dialog" aria-modal="true" aria-label={kind==='image'?'保存为图片':'保存为视频'} style={{background:'white',padding:24,borderRadius:12,width:520,maxHeight:'90vh',overflow:'auto'}}>
 <h2>{kind==='image'?'保存为图片（PNG）':'保存为视频（MP4）'}</h2><p>导出已选中的 {state.selection.length} 个元素，不改变原课件。最大输出 {mode==='fast'?'1280×720':'1920×1080'}。</p>
 <label><input type="checkbox" checked={full} disabled={busy} onChange={e=>setFull(e.target.checked)}/>使用整页范围（仅显示已选元素）</label>
 {kind==='video'&&<><p><label>导出模式 <select disabled={busy} value={mode} onChange={e=>setMode(e.target.value as 'realtime'|'fast')}><option value="realtime">实时录制（兼容性优先）</option><option value="fast" disabled={!!issue}>快速导出（2 倍 / 720p / 24帧，试验）</option></select></label></p><small>{issue||'快速模式加速运行后还原正常时长；支持普通元素、原生音视频和字幕。实际耗时受电脑性能影响，复杂画面可能掉帧，遇到不同步请用实时模式。'}</small><p><label>动画序列 <select disabled={busy} value={sequence} onChange={e=>setSequence(e.target.value)}><option value="main">主要序列</option><option value="none">不播放动画，只播放媒体和字幕</option>{slide.sequences?.sub.map(s=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label></p>
 <p><label>录制时长（秒） <input type="number" min={1} max={300} disabled={busy} value={seconds} onChange={e=>setSeconds(Number(e.target.value))}/></label></p>
 <p>“单击开始”自动接续；其余延时、同时播放和顺序保持。无播放动画的所选音视频从开头播放；有播放动画的媒体按序列启动。请同时选中视频和字幕组件。</p><small>录制到设定时长停止，循环不会无限等待。支持原生音视频声音；嵌入网页内部的声音不采集。图片保留透明背景，视频空白处为白色。动画超出所选范围时请使用整页范围。</small></>}
 <p role="status">{message}</p><div style={{display:'flex',gap:8,justifyContent:'flex-end'}}><button disabled={busy} onClick={onClose}>关闭</button>{busy?<button onClick={()=>void window.openclass?.cancelSelectionExport?.()}>取消导出</button>:<button onClick={()=>void save()}>选择保存位置并导出</button>}</div>
 </section></div>,document.body);
}
