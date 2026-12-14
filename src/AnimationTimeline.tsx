import { animationCore, type AnimationConfig } from './animationCore';
import { objectLabel } from './displayNames';
import type { CanvasElement } from './model';
import type { AnimationReference } from './sequences';
import './animationTimeline.css';

export function AnimationTimeline({entries,all,main,onDelay}:{entries:AnimationReference[];all:{a:AnimationConfig;e:CanvasElement}[];main:boolean;onDelay:(index:number,delay:number)=>void}){
  const rows=entries.map((entry,i)=>({entry,item:all.find(row=>row.a.id===entry.animationId),i}));
  const configs=rows.flatMap(({entry,item,i})=>item?[{...item.a,id:entry.id,order:i,delay:entry.delay,duration:entry.duration??item.a.duration,trigger:!main&&i===0?'click' as const:entry.trigger}]:[]);
  const warnings:string[]=[];
  const scheduled=animationCore.schedule(configs,message=>warnings.push(message));
  const stepIds=[...new Set(scheduled.map(s=>s.step))];
  const seconds=(ms:number)=>Number((ms/1000).toFixed(3))+' 秒';
  if(!entries.length)return <p>此序列还没有动画。</p>;
  return <section className="oc-timeline" aria-label="动画时间轴"><h4>动画时间轴</h4>
    {stepIds.map(step=>{
      const items=scheduled.filter(item=>item.step===step);
      const range=Math.max(1000,...items.map(item=>item.end));
      return <div className="oc-time-group" key={step}>
        <div className="oc-time-row"><strong>{!main?'触发子序列后':step?'第 '+step+' 次单击后':'进入页面后'}</strong>
          <div className="oc-time-ruler">{[0,1,2,3,4].map(i=><span key={i}>{seconds(range*i/4)}</span>)}</div></div>
        {items.map(({a,start,end})=>{
          const row=rows[a.order],label=objectLabel(row.item!.e)+' · '+a.name;
          return <div className="oc-time-row" key={a.id}><span title={label}>{label}</span>
            <div className="oc-time-track"><button type="button" className="oc-time-bar" disabled={row.item!.e.locked} aria-label={label+'，'+seconds(start)+'开始'} title={seconds(start)+' 开始，'+(a.repeatForever?'持续循环':seconds(end)+' 结束')+'。拖动调整延时，方向键微调。'}
              style={{left:(start/range*100)+'%',width:((end-start)/range*100)+'%'}}
              onPointerDown={ev=>{
                if(ev.button!==0)return;
                const bar=ev.currentTarget,left=ev.clientX,width=bar.parentElement!.clientWidth;
                bar.setPointerCapture(ev.pointerId);
                const reset=()=>{bar.style.translate='';bar.onpointermove=null;bar.onpointerup=null;bar.onpointercancel=null;};
                bar.onpointermove=e=>{bar.style.translate=Math.max(-a.delay/range*width,e.clientX-left)+'px 0';};
                bar.onpointercancel=reset;
                bar.onpointerup=e=>{reset();if(Math.abs(e.clientX-left)>3)onDelay(row.i,Math.max(0,Math.min(60000,Math.round((a.delay+(e.clientX-left)/width*range)/100)*100)));};
              }} onKeyDown={ev=>{if(ev.key==='ArrowLeft'||ev.key==='ArrowRight'){ev.preventDefault();onDelay(row.i,Math.min(60000,Math.max(0,a.delay+(ev.key==='ArrowLeft'?-100:100))));}}}>
              {a.repeatForever?'循环 ∞':seconds(end-start)}</button></div></div>
        })}
      </div>})}
    {warnings.map((w,i)=><small key={i}>{w}</small>)}
  </section>;
}
