document.getElementById('copy').onclick = async () => {
  try { await window.classroomHost.copy(); document.getElementById('status').textContent = '教师连接码已复制。请只粘贴到自己的导出课件中，不要发给学生。'; } catch(e) { document.getElementById('status').textContent='复制失败：'+String(e); }
};
document.getElementById('open').onclick = async () => {
  try { if (await window.classroomHost.open()) document.getElementById('status').textContent = '已打开课件并复制教师连接码。请在课件的“联网课堂”中粘贴。'; }
  catch (e) { document.getElementById('status').textContent = String(e); }
};
const rosterRows = new Map();
let refreshingRoster = false;
async function refreshRoster() {
  if (refreshingRoster) return;
  refreshingRoster = true;
  const status = document.getElementById('roster-status');
  try {
    const state = await window.classroomHost.manage('status');
    const members = state.participants || [];
    syncWebMembers(members);
    status.textContent = state.active ? '在线 ' + members.filter(m=>m.online).length + ' / ' + members.length : '请先在课件中开启课堂。';
    for (const [id,row] of rosterRows) if(!members.some(m=>m.id===id)){row.host.remove();rosterRows.delete(id);}
    document.getElementById('group-names').replaceChildren(...[...new Set(members.map(m=>m.groupName))].map(name=>new Option(name)));
    for(const m of members){
      let row=rosterRows.get(m.id);
      if(!row){
        const host=document.createElement('div'),label=document.createElement('label'),input=document.createElement('input'),save=document.createElement('button'),remove=document.createElement('button');
        input.setAttribute('list','group-names');input.maxLength=80;input.setAttribute('aria-label',m.name+'的小组名称');save.textContent='设置分组';remove.textContent='清除断联学生';
        save.onclick=async()=>{try{await window.classroomHost.manage('group.assign',{participantId:m.id,groupName:input.value.trim()});await refreshRoster();}catch(e){status.textContent=String(e);}};
        remove.onclick=async()=>{try{await window.classroomHost.manage('roster.removeOffline',{participantId:m.id});await refreshRoster();}catch(e){status.textContent=String(e);}};
        host.append(label,input,save,remove);document.getElementById('roster').append(host);row={host,label,input,remove};rosterRows.set(m.id,row);
      }
      row.label.textContent=m.name+' · '+(m.online?'在线':'已断联')+' · 小组名称';
      if(document.activeElement!==row.input)row.input.value=m.groupName;
      row.remove.disabled=m.online;
    }
  } catch(e){status.textContent=String(e);} finally {refreshingRoster=false;}
}
void refreshRoster();setInterval(refreshRoster,2500);

async function modelConfig(){const r=await window.classroomHost.ai('config');if(r.ok){document.getElementById('ai-endpoint').value=r.data.endpoint;document.getElementById('ai-model').value=r.data.model;document.getElementById('ai-system-prompt').value=r.data.systemPrompt||'';document.getElementById('ai-status').textContent=r.data.keyConfigured?'API已绑定':'尚未绑定API';}}
void modelConfig();
document.getElementById('ai-save').onclick=async()=>{const status=document.getElementById('ai-status');try{const key=document.getElementById('ai-key').value;const r=await window.classroomHost.ai('configure',{endpoint:document.getElementById('ai-endpoint').value,model:document.getElementById('ai-model').value,provider:'compatible',systemPrompt:document.getElementById('ai-system-prompt').value,...(key?{key}:{})});if(!r.ok)throw Error(r.error.message);document.getElementById('ai-key').value='';await modelConfig();}catch(e){status.textContent=String(e);}};
const webTaskPanel=document.createElement('section');
webTaskPanel.id='server-web-tasks';
webTaskPanel.innerHTML='<h2>学生网站登录任务</h2><form><label>接收学生<select name="member" required></select></label><label>登录页 HTTPS 地址<input type="url" name="login" required></label><label>学生账号<input name="username" autocomplete="off" required></label><label>密码<input name="password" type="password" autocomplete="new-password" required></label><label>登录后活动网址（选填）<input type="url" name="activity"></label><label>按网页上显示的控件名称，每行一步<textarea name="steps" rows="5" required></textarea></label><small>最后填写登录成功后页面实际显示的账号文字，用 {账号} 代表该生账号。选定的学生将获得该账号的登录权限。</small><button type="submit">下发给所选学生</button><p role="status"></p></form>';
document.querySelector('main').append(webTaskPanel);
const webForm=webTaskPanel.querySelector('form'), webMembers=webForm.elements.member;
webForm.elements.steps.value='填写 用户名 => {账号}\n填写 密码 => {密码}\n点击 登录\n核对账号 {账号}';
function syncWebMembers(members){
 const active=members.filter(m=>m.online);const signature=JSON.stringify(active.map(m=>[m.id,m.name]));
 if(signature===webMembers.dataset.list)return;
 const selected=webMembers.value;webMembers.dataset.list=signature;
 webMembers.replaceChildren(new Option('请选择学生',''),...active.map(m=>{const option=new Option(m.name+' · '+m.id.slice(-6),m.id);option.dataset.studentName=m.name;return option;}));
 webMembers.value=active.some(m=>m.id===selected)?selected:'';
}
webForm.onsubmit=async e=>{
 e.preventDefault(); const values=Object.fromEntries(new FormData(webForm));const note=webForm.querySelector('[role=status]');
 if(!confirm('向 '+webMembers.selectedOptions[0].text+' 下发账号 '+values.username+' 的登录任务？'))return;
 try{await window.classroomHost.manage('website.assign',{...values,participantId:values.member});webForm.elements.password.value='';note.textContent='已下发。请学生在课堂页领取。';}
 catch(error){note.textContent=error.message;}
};
const aiActivityPanel=document.createElement('section');
aiActivityPanel.id='server-student-ai';
aiActivityPanel.innerHTML='<h2>学生小组 AI 授权</h2><label>当前活动<select data-activity></select></label><button data-refresh>读取已发布的小组活动</button><fieldset><legend>允许学生调用的能力</legend></fieldset><button data-apply disabled>保存本轮授权</button><p role="status"></p>';
document.querySelector('main').append(aiActivityPanel);
{
  const select=aiActivityPanel.querySelector('select'),save=aiActivityPanel.querySelector('[data-apply]'),note=aiActivityPanel.querySelector('[role=status]');
  const labels={text:'文本理解',vision:'图像理解',ocr:'文字识别',asr:'短录音转文字',tts:'文字转语音'};
  let rows=[];
  for(const [key,title] of Object.entries(labels)){
    const label=document.createElement('label'),box=document.createElement('input');
    box.type='checkbox';box.value=key;label.append(box,title);aiActivityPanel.querySelector('fieldset').append(label);
  }
  const boxes=[...aiActivityPanel.querySelectorAll('input')];
  select.onchange=()=>{
    const row=rows[select.selectedIndex];save.disabled=!row;
    for(const box of boxes)box.checked=!!row?.aiAllowed.includes(box.value);
  };
  aiActivityPanel.querySelector('[data-refresh]').onclick=async()=>{
    try{rows=await window.classroomHost.manage('studentAI.activities');select.replaceChildren(...rows.map(r=>new Option(r.title+' · '+r.id,r.id)));select.onchange();note.textContent=rows.length?'勾选后，本组提交的相应内容将发送到配置的模型服务。':'请先发布带学生界面的小组活动。';}
    catch(e){rows=[];select.replaceChildren();select.onchange();note.textContent=e.message;}
  };
  save.onclick=async()=>{
    const row=rows[select.selectedIndex];if(!row)return;
    const capabilities=boxes.filter(b=>b.checked).map(b=>b.value);
    try{await window.classroomHost.manage('studentAI.authorize',{id:row.id,runId:row.runId,capabilities});row.aiAllowed=capabilities;note.textContent='已保存本轮授权';}
    catch(e){note.textContent=e.message;}
  };
}
{
  const settings=document.createElement('details');
  settings.innerHTML='<summary>按能力设置模型服务</summary><label>能力<select><option value="text">文本理解</option><option value="vision">图像理解</option><option value="ocr">文字识别</option><option value="asr">短录音转文字</option><option value="tts">文字转语音</option></select></label><label>服务地址<input name="endpoint" placeholder="留空沿用服务器配置"></label><label>模型名称<input name="model"></label><label>声音（朗读用）<input name="voice"></label><label>服务密钥<input name="key" type="password" autocomplete="new-password"></label><button>保存能力配置</button><p role="status"></p>';
  aiActivityPanel.append(settings);
  const cap=settings.querySelector('select'),button=settings.querySelector('button'),message=settings.querySelector('p');
  const field=name=>settings.querySelector('[name='+name+']');
  const fileNote=document.createElement('p'),bindingNote=document.createElement('p');
  settings.querySelector('summary').after(fileNote,bindingNote);
  let readNumber=0;
  const load=async()=>{
    const capability=cap.value,number=++readNumber;
    button.disabled=true;bindingNote.textContent='正在读取配置…';message.textContent='';
    for(const name of ['endpoint','model','voice','key']){field(name).disabled=true;field(name).value='';}
    try{
      const r=await window.classroomHost.ai('studentBindingRead',{capability});if(number!==readNumber)return;
      if(!r.ok)throw Error(r.error?.message);
      const info=r.data.presetInfo;
      fileNote.textContent=info?(info.found?'已读取配置文件：':'未找到配置文件：')+info.path:'';
      bindingNote.textContent=r.data.usesTool?'当前使用按能力选择的 DeepSeek 专用工具':'当前模型：'+r.data.effectiveModel+'（'+r.data.source+'）';
      field('model').placeholder=r.data.usesTool?'留空使用专用工具':r.data.effectiveModel;
      field('endpoint').placeholder=r.data.effectiveEndpoint;
      for(const name of ['endpoint','model','voice'])field(name).value=r.data[name]||'';
      message.textContent=r.data.keyConfigured?'此能力已有可用密钥，留空保留。':'尚未配置此能力可用的密钥。';
      for(const name of ['endpoint','model','voice','key'])field(name).disabled=false;
      button.disabled=false;
    }catch(e){if(number===readNumber){bindingNote.textContent='';message.textContent=e.message;}}
  };
  settings.ontoggle=()=>{if(settings.open)void load();};cap.onchange=load;
  button.onclick=async()=>{
    button.disabled=true;cap.disabled=true;
    try{
      const r=await window.classroomHost.ai('studentBindingSave',{capability:cap.value,...Object.fromEntries(['endpoint','model','voice','key'].map(n=>[n,field(n).value]))});
      if(!r.ok)throw Error(r.error?.message);
      await load();if(!button.disabled)message.textContent='已保存能力配置';
    }catch(e){message.textContent=e.message;button.disabled=false;}finally{cap.disabled=false;}
  };
}
