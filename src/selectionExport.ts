import type {Project} from './model';
import {exportHTML} from './exporter';
import {boundAnimationIds} from './animationOperations';
import {reference} from './sequences';

export function fastExportIssue(source:Project,slideId:string){
 const slide=source.slides.find(s=>s.id===slideId)!;
 for(const e of slide.elements){
  if(e.type==='teaching')return '本页含教学或网页组件，请使用实时模式';
  if(e.type==='component'&&!(e.props.component as {definitionId?:string}|undefined)?.definitionId?.startsWith('user.video-subtitles@'))return '本页含全景或其他交互组件，请使用实时模式';
  if(e.animations?.some(a=>a.mediaAction==='popup'))return '本页含媒体弹窗动画，请使用实时模式';
 }
 return '';
}
export function selectionExportDocument(source:Project,slideId:string,ids:string[],kind:'image'|'video',sequence='main',fullPage=false,mode:'realtime'|'fast'='realtime'){
 if(mode==='fast'){const issue=fastExportIssue(source,slideId);if(issue)throw Error(issue);}
 const project=structuredClone(source),slide=project.slides.find(s=>s.id===slideId)!;
 if(project.schemaVersion<14)project.schemaVersion=14;
 const selected=slide.elements.filter(e=>ids.includes(e.id));
 if(!selected.length)throw Error('请先选中要保存的元素');
 const corners=selected.flatMap(e=>{const r=e.rotation*Math.PI/180,c=Math.cos(r),s=Math.sin(r);return [-1,1].flatMap(x=>[-1,1].map(y=>({x:e.x+e.width/2+x*e.width/2*c-y*e.height/2*s,y:e.y+e.height/2+x*e.width/2*s+y*e.height/2*c})));});
 const x=fullPage?0:Math.floor(Math.min(...corners.map(p=>p.x))),y=fullPage?0:Math.floor(Math.min(...corners.map(p=>p.y)));
 const width=fullPage?project.canvas.width:Math.ceil(Math.max(...corners.map(p=>p.x)))-x,height=fullPage?project.canvas.height:Math.ceil(Math.max(...corners.map(p=>p.y)))-y;
 const bound=boundAnimationIds(slide);
 const entries=sequence==='none'?[]:sequence==='main'?(slide.sequences?.main??slide.elements.flatMap(e=>e.animations??[]).filter(a=>!bound.has(a.id)).sort((a,b)=>a.order-b.order).map(reference)):(slide.sequences?.sub.find(s=>s.id===sequence)?.entries??[]);
 // Work on a copy. Preserve all IDs and dependencies, but hide non-selected visuals.
 slide.sequences={version:1,main:kind==='image'?[]:entries.map((r,i)=>({...r,trigger:i===0?'with':r.trigger==='click'?'after':r.trigger})),sub:slide.sequences?.sub??[]};
 for(const e of slide.elements){e.reveal=undefined;}

 slide.hidden=false;
 const scale=Math.min(1,(mode==='fast'?1280:1920)/width,(mode==='fast'?720:1080)/height);
 const outWidth=Math.max(2,Math.ceil(width*scale/2)*2),outHeight=Math.max(2,Math.ceil(height*scale/2)*2);
 const hidden=slide.elements.filter(e=>!ids.includes(e.id)).map(e=>'.scene > [data-object='+JSON.stringify(e.id)+']').join(',');
 const css=`html,body{margin:0!important;background:${kind==='image'?'transparent':'#fff'}!important;overflow:hidden!important}.navigation{display:none!important}#viewport{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important}.scene{transform:scale(${scale})!important;left:${-x*scale}px!important;top:${-y*scale}px!important;background:transparent!important;overflow:visible!important}.scene > :not(.object){visibility:hidden!important}${hidden?hidden+'{visibility:hidden!important;opacity:0!important;pointer-events:none!important}':''}audio,video{pointer-events:none}video::-webkit-media-controls{display:none!important}`;
 let html=exportHTML(project,slideId).replace('<body ','<body data-capture="true" ').replace('</head>','<style>'+css+'</style></head>');
 if(kind==='image')html=html.replace(/data-animations="[^"]*"/g,'data-animations="[]"').replace(/data-sequences="[^"]*"/g,'data-sequences="null"');
 return {html,width:outWidth,height:outHeight,mediaIds:ids,mode};
}
