const adminToken=location.hash.slice(1)||sessionStorage.getItem('openclass-admin-token')||'';
if(adminToken)sessionStorage.setItem('openclass-admin-token',adminToken);
history.replaceState(null,'',location.pathname);
async function admin(kind,operation,payload){
 const r=await fetch('/admin',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+adminToken},body:JSON.stringify({kind,operation,payload})});
 const data=await r.json();if(!r.ok)throw Error(data.error||'服务请求失败');return data;
}
window.classroomHost={
 ai:(operation,payload)=>admin('ai',operation,payload),
 manage:(operation,payload)=>admin('manage',operation,payload),
 copy:async()=>{const data=await admin('pairing');try{await navigator.clipboard.writeText(data.value);}catch{const box=document.createElement('textarea');box.value=data.value;document.body.append(box);box.select();const ok=document.execCommand('copy');box.remove();if(!ok)throw Error('请从下方文本框手动复制教师连接码');}},
 open:async()=>{document.getElementById('status').textContent='请双击打开本地导出的HTML，在“联网课堂”中粘贴教师连接码。';return false;}
};
document.addEventListener('DOMContentLoaded',async()=>{
 document.getElementById('open').textContent='如何打开HTML课件';
 const input=document.createElement('input');input.readOnly=true;input.setAttribute('aria-label','教师连接码');
 input.onclick=()=>input.select();document.getElementById('status').after(input);
 try{input.value=(await admin('pairing')).value;}catch(e){document.getElementById('status').textContent=e.message;}
});
