import {ColorInput} from './ColorInput';
import {gradientCSS,gradientStops,type Gradient} from './gradient';
import {NumberField} from './NumberField';
export function GradientEditor({value,onChange}:{value:Gradient;onChange:(g:Gradient)=>void}){
 const stops=value.stops??gradientStops(value);
 const update=(patch:Partial<Gradient>)=>{const g={...value,...patch,version:2 as const};const sorted=gradientStops(g);onChange({...g,start:sorted[0].color,end:sorted.at(-1)!.color});};
 return <fieldset aria-label="渐变编辑"><legend>渐变设置</legend><label>渐变方式<select value={value.type??'linear'} onChange={e=>update({type:e.target.value as Gradient['type']})}><option value="linear">线性渐变</option><option value="radial">径向渐变</option><option value="conic">锥形渐变</option></select></label>
 <div aria-label="渐变预览" style={{height:64,background:gradientCSS({width:240,height:64,props:{gradient:value}} as any),border:'1px solid #aab'}}/>
 {value.type!=='radial'&&<NumberField label="渐变角度" value={value.angle} min={0} max={360} onChange={angle=>update({angle})}/>}
 {value.type&&value.type!=='linear'&&(['centerX','centerY'] as const).map((key,i)=><NumberField key={key} label={'渐变中心'+(i?'Y':'X')+' (%)'} value={(value[key]??.5)*100} min={0} max={100} onChange={v=>update({[key]:v/100})}/>)}
 {stops.map((s,i)=><div key={i} style={{display:'flex',gap:6,flexWrap:'wrap',alignItems:'center'}}><label>色标 {i+1}<ColorInput type="color" aria-label={'色标'+(i+1)+'颜色'} value={s.color} onChange={e=>update({stops:stops.map((x,j)=>j===i?{...x,color:e.target.value}:x)})}/></label><NumberField label={'色标'+(i+1)+'位置 (%)'} value={s.position*100} min={0} max={100} onChange={v=>update({stops:stops.map((x,j)=>j===i?{...x,position:v/100}:x)})}/><button type="button" disabled={stops.length<=2} onClick={()=>update({stops:stops.filter((_,j)=>j!==i)})}>删除色标 {i+1}</button></div>)}
 <button type="button" disabled={stops.length>=32} onClick={()=>{const sorted=gradientStops(value);let index=0;for(let i=1;i<sorted.length-1;i++)if(sorted[i+1].position-sorted[i].position>sorted[index+1].position-sorted[index].position)index=i;update({stops:[...stops,{color:sorted[index].color,position:(sorted[index].position+sorted[index+1].position)/2}]});}}>添加色标</button></fieldset>;
}
