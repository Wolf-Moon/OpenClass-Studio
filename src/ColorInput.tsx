import {useRef,type InputHTMLAttributes,type ChangeEvent} from 'react';
/** Same change contract as an input; transparent is a real saved color value. */
export function ColorInput(props:InputHTMLAttributes<HTMLInputElement>){
 const ref=useRef<HTMLInputElement>(null);
 if(props.type!=='color')return <input {...props}/>;
 const transparent=props.value==='transparent';
 const change=(value:string)=>{const target={...ref.current,value,name:props.name||'',type:'color'} as HTMLInputElement;props.onChange?.({target,currentTarget:target} as ChangeEvent<HTMLInputElement>);};
 return <span style={{display:'inline-flex',alignItems:'center',gap:5,flexWrap:'nowrap',minWidth:0}}><input {...props} ref={ref} value={transparent?'#000000':props.value} style={{width:48,margin:0,flex:'0 0 48px',...props.style,opacity:transparent?.45:1}}/><button style={{margin:0,flex:'none',whiteSpace:'nowrap'}} type="button" disabled={props.disabled} aria-pressed={transparent} title="设为透明色" onClick={()=>change('transparent')}>透明</button></span>;
}
