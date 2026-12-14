function parseWebsiteRoster(text, delimiter) {
  text=text.replace(/^\uFEFF/,'');
  if(!delimiter)delimiter=text.split(/\r?\n/,1)[0].includes('\t')?'\t':',';
  const rows=[];let row=[],cell='',quoted=false,closed=false;
  function finishRow(){row.push(cell);if(row.some(value=>value!==''))rows.push(row);row=[];cell='';closed=false;}
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c!=='"')cell+=c;else if(text[i+1]==='"'){cell+='"';i++;}else{quoted=false;closed=true;}continue;}
    if(c===delimiter){row.push(cell);cell='';closed=false;}
    else if(c==='\r'||c==='\n'){if(c==='\r'&&text[i+1]==='\n')i++;finishRow();}
    else if(c==='"'&&!cell&&!closed)quoted=true;
    else if(closed)throw Error('引号后需要分隔符，请检查名单格式');
    else cell+=c;
  }
  if(quoted)throw Error('名单中有未闭合的引号');
  finishRow();
  if(['课堂学生','学生姓名','姓名'].includes(rows[0]?.[0]?.trim())&&['账号','网站账号'].includes(rows[0]?.[1]?.trim()))rows.shift();
  if(!rows.length||rows.length>200)throw Error('每批支持 1 至 200 名学生');
  return rows.map((r,i)=>{
    if(r.length!==3||!r[0].trim()||!r[1].trim()||!r[2])throw Error('第 '+(i+1)+' 行需要三列：课堂学生、网站账号、密码');
    return {name:r[0].trim(),username:r[1],password:r[2]};
  });
}
if(typeof module!=='undefined')module.exports={parseWebsiteRoster};
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',()=>{
  const panel=document.createElement('section');
  panel.innerHTML='<h3>录制登录步骤</h3><p>使用独立浏览窗口。选择下面的操作，再到网页点选目标；点选只记录该步，需要翻页时再正常点击网页。演示密码不会写入流程。</p><button type="button" data-open>打开录制窗口</button> <label>填写内容来源<select data-source><option value="账号">该生账号</option><option value="密码">该生密码</option><option value="填写">统一内容</option></select></label><label>统一填写内容或下拉选项文字<textarea data-value rows="2"></textarea></label><button type="button" data-action="填写">填写</button> <button type="button" data-action="点击">点击</button> <label>选择的目标状态<select data-selection><option value="选择">下拉选项</option><option>勾选</option><option>取消勾选</option><option>选中单选项</option></select></label><button type="button" data-action="选择">选择</button><p>填写适用于单行、多行、富文本和日期框；点击适用于按钮和链接；用选择设置复选框、单选项或下拉选项。</p><label>用于识别登录结果的示例账号<input data-sample autocomplete="off"></label><button type="button" data-action="核对账号">选登录成功后的账号文字</button> <button type="button" data-action="手动登录">学生手动验证并登录</button><p>有验证码时，只录制账号和密码框。自行完成一次示范登录，再用“学生手动验证并登录”点选登录后显示的本人账号。</p><button type="button" data-undo>撤销录制一步</button> <button type="button" data-use>采用录制步骤</button> <button type="button" data-close>关闭录制窗口</button><ol></ol><p role="status"></p>';
  webTaskPanel.append(panel);
  const steps=[],list=panel.querySelector('ol'),status=panel.querySelector('[role=status]');
  const redraw=()=>list.replaceChildren(...steps.map(line=>{const li=document.createElement('li');li.textContent=line;return li;}));
  panel.onclick=async e=>{
    const btn=e.target.closest('button');if(!btn)return;
    try{
      if(btn.hasAttribute('data-open')){
        if(steps.length&&!confirm('重新录制会清除本次尚未采用的步骤，继续吗？'))return;
        await window.classroomHost.manage('website.recordOpen',{login:webForm.elements.login.value});steps.length=0;redraw();status.textContent='录制窗口已打开。回到此处选择要录制的操作。';
      }else if(btn.dataset.action){
        if(steps.length>=20)throw Error('最多录制 20 步');
        const sample=panel.querySelector('[data-sample]').value;
        const manual=btn.dataset.action==='手动登录';
        const operation=btn.dataset.action;
        const action=manual?'核对账号':operation==='填写'?panel.querySelector('[data-source]').value:operation==='选择'?panel.querySelector('[data-selection]').value:operation;
        const content=panel.querySelector('[data-value]').value;
        if(action==='选择'&&!content.trim())throw Error('请先填写要选择的选项文字');
        if(action==='核对账号'&&!sample)throw Error('请填入演示账号，用于生成每位学生自己的账号核对规则');
        status.textContent='请到录制窗口点选目标';
        const picked=await window.classroomHost.manage('website.recordPick',{action,sample:action==='核对账号'?sample:'',activity:webForm.elements.activity.value});
        const label=picked.line.slice(action.length+1);
        let line=picked.line;
        if(operation==='填写'||operation==='选择'){
          const value=action==='账号'||action==='密码'?'{'+action+'}':operation==='选择'&&action!=='选择'?action:JSON.stringify(content);
          line=operation+' '+label+' => '+value;
        }else if(manual)line='手动登录 '+label;
        steps.push(line);redraw();status.textContent='已记录。可继续演示、点选下一步，或采用录制步骤。';
      }else if(btn.hasAttribute('data-undo')){steps.pop();redraw();}
      else if(btn.hasAttribute('data-use')){
        if(!steps.some(x=>x.endsWith(' => {账号}'))||!steps.some(x=>x.endsWith(' => {密码}'))||!/^(核对账号|手动登录) /.test(steps.at(-1)||''))throw Error('需要账号框、密码框，且最后一步须核对账号');
        webForm.elements.steps.value=steps.join('\n');status.textContent='录制步骤已用于本次个人及批量下发。';
      }else if(btn.hasAttribute('data-close')){await window.classroomHost.manage('website.recordClose');status.textContent='录制窗口已关闭。';}
    }catch(err){status.textContent=err.message;}
  };
  const saveFlow=document.createElement('button'),loadFlow=document.createElement('label'),flowFile=document.createElement('input');
  saveFlow.textContent='保存当前流程';loadFlow.textContent='载入已保存流程';flowFile.type='file';flowFile.accept='.json';loadFlow.append(flowFile);panel.append(saveFlow,loadFlow);
  saveFlow.onclick=()=>{
    if(!webForm.elements.login.reportValidity())return;
    const template={format:'openclass.website-flow.v1',login:webForm.elements.login.value,activity:webForm.elements.activity.value,steps:webForm.elements.steps.value};
    const url=URL.createObjectURL(new Blob([JSON.stringify(template,null,2)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='网站登录流程.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  };
  flowFile.onchange=async()=>{
    try{const f=flowFile.files?.[0];if(!f)return;if(f.size>32768)throw Error('流程文件过大');
      const t=JSON.parse(await f.text());
      if(t?.format!=='openclass.website-flow.v1'||typeof t.steps!=='string'||typeof t.login!=='string'||typeof t.activity!=='string'||[t.login,...(t.activity?[t.activity]:[])].some(u=>new URL(u).protocol!=='https:'))throw Error('无效的网站登录流程');
      webForm.elements.login.value=t.login;webForm.elements.activity.value=t.activity;webForm.elements.steps.value=t.steps;status.textContent='已载入流程，可预览名单后下发。';
    }catch(err){status.textContent=err.message;}finally{flowFile.value='';}
  };
  const batch=document.createElement('section');
  batch.innerHTML='<h3>整班批量下发</h3><p>从 Excel 复制三列：课堂学生、网站账号、密码。按课堂姓名匹配，也可以逐行指定在线学生。全班共用上方的登录页、活动网址和步骤。</p><label>粘贴三列名单<input data-paste type="password" autocomplete="new-password" placeholder="点击这里，粘贴 Excel 单元格"></label><label>或导入 UTF-8 CSV / TSV 文件<input type="file" accept=".csv,.tsv,.txt"></label><button data-preview>重新匹配在线学生</button> <button data-clear>清空名单</button><div data-rows></div><button data-send disabled>确认批量下发</button><p role="status"></p>';
  webTaskPanel.append(batch);
  const host=batch.querySelector('[data-rows]'),note=batch.querySelector('[role=status]'),send=batch.querySelector('[data-send]');
  let roster=[],sending=false;
  const online=()=>Array.from(webMembers.options).filter(o=>o.value);
  function reset(){roster=[];host.replaceChildren();send.disabled=true;batch.querySelector('[type=file]').value='';}
  function preview(){
    const opts=online();host.replaceChildren();
    for(const r of roster){
      const label=document.createElement('label'),select=document.createElement('select');
      label.append(document.createTextNode(r.name+' · '+r.username+' → '),select);
      select.append(new Option('请选择在线学生',''),...opts.map(o=>new Option(o.text,o.value)));
      const same=opts.filter(o=>o.dataset.studentName===r.name);
      select.value=r.id&&opts.some(o=>o.value===r.id)?r.id:same.length===1?same[0].value:'';
      r.id=select.value;select.onchange=()=>{r.id=select.value;check();};
      host.append(label);
    }
    check();
  }
  function check(){
    const ids=new Set(),accounts=new Set();let problem='';
    for(const r of roster){
      if(!r.id)problem='请为每行指定在线学生';
      else if(ids.has(r.id))problem='同一名课堂学生被选中多次';
      else if(accounts.has(r.username))problem='名单中有重复的网站账号，请修正后重新导入';
      ids.add(r.id);accounts.add(r.username);
    }
    send.disabled=sending||!roster.length||!!problem;
    note.textContent=problem||('已匹配 '+roster.length+' 名学生');
  }
  function importText(text,sep){reset();try{roster=parseWebsiteRoster(text,sep);preview();}catch(err){note.textContent=err.message;}}
  batch.querySelector('[data-paste]').onpaste=e=>{e.preventDefault();importText(e.clipboardData.getData('text/plain'));};
  batch.querySelector('[type=file]').onchange=async e=>{const f=e.target.files?.[0];if(!f)return;try{if(f.size>524288)throw Error('名单文件超过 512 KB');importText(await f.text(),f.name.endsWith('.tsv')?'\t':undefined);}catch(err){reset();note.textContent=err.message;}};
  batch.querySelector('[data-preview]').onclick=preview;
  batch.querySelector('[data-clear]').onclick=()=>{reset();note.textContent='名单已清空';};
  send.onclick=async()=>{
    check();if(send.disabled)return;
    if(!webForm.elements.login.reportValidity()||!webForm.elements.activity.reportValidity())return;
    if(!confirm('按当前预览将 '+roster.length+' 份账号分发给对应学生？已有待领取任务会被替换。'))return;
    sending=true;send.disabled=true;
    try{const result=await window.classroomHost.manage('website.assignBatch',{login:webForm.elements.login.value,activity:webForm.elements.activity.value,steps:webForm.elements.steps.value,rows:roster.map(r=>({participantId:r.id,username:r.username,password:r.password}))});
      reset();note.textContent='已下发 '+result.count+' 份个人任务，名单已从本页清空。';
    }catch(err){note.textContent=err.message;}finally{sending=false;send.disabled=!roster.length;}
  };
});
if(typeof document!=='undefined')document.addEventListener('DOMContentLoaded',async()=>{
  const manage=(op,payload)=>window.classroomHost.manage('website.'+op,payload);
  const enabled=await manage('sourceAvailable').catch(()=>null);
  if(!enabled?.available)return;
  const box=document.createElement('section'),load=document.createElement('button'),send=document.createElement('button'),note=document.createElement('p');
  load.textContent='读取学迹班级账号';send.textContent='确认按学迹名单下发';send.disabled=true;
  box.append(load,send,note);webTaskPanel.append(box);let preview;
  load.onclick=async()=>{send.disabled=true;preview=null;load.disabled=true;
    try{preview=await manage('sourceList',{login:webForm.elements.login.value});
      note.replaceChildren(...preview.rows.map(row=>{const line=document.createElement('div');line.textContent=(Array.from(webMembers.options).find(o=>o.value===row.participantId)?.text||'学生已离线')+' → '+row.accountLabel;return line;}));
      send.disabled=!preview.rows.length;
    }catch(e){note.textContent=e.message;}finally{load.disabled=false;}
  };
  send.onclick=async()=>{
    if(!preview||!confirm('确认将学迹账号下发给预览中的 '+preview.rows.length+' 名学生？'))return;
    send.disabled=true;
    try{const result=await manage('sourceAssign',{id:preview.id,login:webForm.elements.login.value,steps:webForm.elements.steps.value,activity:webForm.elements.activity.value});note.textContent='已下发 '+result.count+' 份学迹账号任务';}
    catch(e){note.textContent=e.message;}finally{preview=null;}
  };
});
