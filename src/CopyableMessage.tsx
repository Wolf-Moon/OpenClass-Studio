import {useState} from 'react';
import {copyPlainText} from './clipboardText';
export function CopyableMessage({message}:{message:string}){
 const [result,setResult]=useState('');
 return <div className="copyable-message"><p role="status" style={{userSelect:'text',whiteSpace:'pre-wrap'}}>{message}</p>{message&&<button type="button" onClick={()=>void copyPlainText(message).then(()=>setResult('已复制')).catch(e=>setResult(String(e)))}>复制提示信息</button>}<small aria-live="polite">{result}</small></div>;
}
