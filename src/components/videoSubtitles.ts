export type SubtitleSettings = {
  videoId?: string;
  clockMode?: 'media' | 'continuous';
  theme?: string;
  fontFamily?:string;
  align?:'left'|'center'|'right';
  vertical?:'top'|'middle'|'bottom';
  lineHeightMode?:'multiple'|'fixed';
  lineHeight?:number;
  letterSpacing?:number;
  padding?:number;
  effect?: string;
  size?: number;
  cues?: { start:number; end:number; text:string }[];
};

// Serialized into the offline player. Legacy mode follows media time; continuous mode survives loops.
export function mountVideoSubtitles(scene:HTMLElement,root:HTMLElement,settings:SubtitleSettings){
  const display=root.querySelector<HTMLElement>('[data-local="caption"]');
  if(!display)return ()=>{};
  const videos=Array.from(scene.querySelectorAll<HTMLVideoElement>('[data-type="video"] .media-content > video'));
  const video=settings.videoId
    ? videos.find(v=>v.closest<HTMLElement>('[data-object]')?.dataset.object===settings.videoId)
    : videos[0];
  root.style.pointerEvents='none';
  display.replaceChildren();
  if(!video)return ()=>{};
  const cues=(settings.cues??[]).filter(c=>Number.isFinite(c.start)&&c.end>c.start&&typeof c.text==='string').sort((a,b)=>a.start-b.start);
  const ktv=settings.theme==='ktv',rpg=settings.theme==='rpg';
  const effect=settings.effect==='auto'||!settings.effect?(ktv?'karaoke':rpg?'type':'cut'):settings.effect;
  Object.assign(display.style,{display:'flex',alignItems:'center',justifyContent:rpg?'flex-start':'center',textAlign:rpg?'left':'center',whiteSpace:'pre-wrap',fontSize:(settings.size??42)+'px',lineHeight:'1.22',fontFamily:rpg?'"Microsoft YaHei",monospace':'"Microsoft YaHei",sans-serif',fontWeight:'bold',color:ktv?'#fff0fb':'white'});
  Object.assign(display.style,{
    fontFamily:settings.fontFamily||display.style.fontFamily,
    textAlign:settings.align??(rpg?'left':'center'),
    justifyContent:settings.align==='left'?'flex-start':settings.align==='right'?'flex-end':settings.align==='center'?'center':rpg?'flex-start':'center',
    alignItems:settings.vertical==='top'?'flex-start':settings.vertical==='bottom'?'flex-end':'center',
    lineHeight:settings.lineHeightMode==='fixed'?(settings.lineHeight??48)+'px':String(settings.lineHeight??1.22),
    padding:(settings.padding??0)+'px',boxSizing:'border-box'
  });
  function bind(video:HTMLVideoElement,container:HTMLElement){
  const line=document.createElement('span');
  line.style.cssText='max-width:100%;overflow-wrap:anywhere;filter:drop-shadow(0 1px 2px #111)';
  line.style.color=ktv?'#ffefb8':rpg?'#fff1cd':'#ffffff';
  if(settings.letterSpacing!==undefined)line.style.letterSpacing=settings.letterSpacing+'px';
  else if(rpg)line.style.letterSpacing='.04em';
  line.style.textShadow=ktv?'1px 2px 2px #73256c':rpg?'2px 2px #263559':'-1px -1px #171717,1px -1px #171717,-1px 1px #171717,1px 1px #171717';
  container.append(line);
  let index=-2,units:string[]=[],count=-1,frame=0;
  let elapsed=0,last=performance.now(),running=!video.paused&&!video.ended,rate=video.playbackRate;
  function sync(){
    const now=performance.now();
    if(running)elapsed+=Math.max(0,now-last)/1000*rate;
    last=now;running=!video.paused&&!video.ended;rate=video.playbackRate;
    const t=settings.clockMode==='continuous'?elapsed:video.currentTime;
    let i=cues.length-1;
    while(i>=0 && !(cues[i].start<=t && t<cues[i].end))i--;
    if(video!.ended&&settings.clockMode!=='continuous')i=-1;
    if(i!==index){
      index=i;count=-1;units=Array.from(i<0?'':cues[i].text);
      line.textContent=effect==='type'?'':units.join('');
    }
    if(i<0)return;
    const cue=cues[i],duration=cue.end-cue.start,progress=Math.min(1,Math.max(0,(t-cue.start)/duration));
    if(effect==='fade'){
      const fade=Math.min(.32,duration/3);
      line.style.opacity=String(Math.min(1,(t-cue.start)/fade,(cue.end-t)/fade));
    }else if(effect==='type'){
      const next=Math.min(units.length,1+Math.floor(progress*units.length/.75));
      if(next!==count){count=next;line.textContent=units.slice(0,count).join('');}
    }else if(effect==='karaoke'){
      const pct=(progress*100).toFixed(2)+'%';
      line.style.backgroundImage='linear-gradient(to right,#ffda48 '+pct+',#fff '+pct+')';
      line.style.backgroundClip='text';line.style.color='transparent';line.style.textShadow='none';
    }
  }
  function refresh(){
    cancelAnimationFrame(frame);sync();
    if(!video!.paused&&!video!.ended)frame=requestAnimationFrame(refresh);
  }
  const events=['loadedmetadata','play','pause','timeupdate','seeking','seeked','ended','emptied','ratechange'];
  for(const event of events)video.addEventListener(event,refresh);
  refresh();
  return ()=>{cancelAnimationFrame(frame);for(const event of events)video.removeEventListener(event,refresh);line.remove();};
  }
  const stop=bind(video,display);
  function popup(event:Event){
    const {player,host,cleanup}=(event as CustomEvent).detail;
    const overlay=document.createElement('div');
    overlay.style.cssText=display!.style.cssText;
    Object.assign(overlay.style,{position:'absolute',pointerEvents:'none',left:'4%',width:'92%',top:'auto',bottom:'12%',height:'auto',minHeight:'1.3em',fontSize:'min('+ (settings.size??42)+'px,5vw)',zIndex:'2'});
    host.append(overlay);
    const unbind=bind(player,overlay);
    cleanup.push(()=>{unbind();overlay.remove();});
  }
  video.addEventListener('openclass-subtitle-popup',popup);
  return ()=>{stop();video.removeEventListener('openclass-subtitle-popup',popup);};
}
