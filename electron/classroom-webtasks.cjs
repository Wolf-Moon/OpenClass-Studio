const { randomBytes } = require('node:crypto');
function websiteTasks(now = Date.now) {
  const jobs = new Map(), tickets = new Map();
  function clear(id) {
    clearTimeout(jobs.get(id)?.timer);jobs.delete(id);
    for (const [key,ticket] of tickets) if(ticket.id===id) tickets.delete(key);
  }
  function prune() {
    for(const [id,job] of jobs) if(job.until<=now()) clear(id);
    for(const [key,t] of tickets) if(t.until<=now()) tickets.delete(key);
  }
  function url(value) {
    const u=new URL(value);
    if(u.protocol!=='https:'||u.username||u.password||u.href.length>2048) throw Error('网站地址需要使用 HTTPS');
    return u.href;
  }
  function prepare(input) {
    prune();
    const {username,password}=input;
    if(![username,password].every(x=>typeof x==='string'&&x.length>0&&x.length<=256)) throw Error('请填写该学生的账号和密码');
    const steps=String(input.steps||'').trim().split(/\r?\n/).map(line=>{
      const field=/^(填写|选择)\s+(.{1,128}?)\s+=>\s+(.+)$/.exec(line.trim());
      if(field){
        const [,action,label,raw]=field;
        if(action==='填写'&&(raw==='{账号}'||raw==='{密码}'))return {action:raw.slice(1,-1),label};
        if(action==='选择'&&['勾选','取消勾选','选中单选项'].includes(raw))return {action,label,control:raw==='选中单选项'?'radio':'checkbox',checked:raw!=='取消勾选'};
        let value=raw;
        if(raw.startsWith('"')){try{value=JSON.parse(raw);}catch{throw Error('填写或选择的内容格式有误');}}
        if(typeof value!=='string'||value.length>1024)throw Error('填写或选择的内容最多 1024 字');
        return {action,label,value};
      }
      const m=/^(账号|密码|点击|核对账号|手动登录)\s+(.{1,128})$/.exec(line.trim());
      if(!m) throw Error('每行填写一步，例如：填写 用户名 => {账号}、选择 年级 => 六年级、点击 登录');
      if(m[1]==='手动登录')return {action:'核对账号',label:m[2].trim(),waitForStudent:true};
      return {action:m[1],label:m[2].trim()};
    });
    if(steps.slice(0,-1).some(s=>s.waitForStudent))throw Error('核对账号或手动登录必须放在最后一步');
    if(steps.length>20||!steps.some(s=>s.action==='账号')||!steps.some(s=>s.action==='密码')||(steps.at(-1).action!=='核对账号'||!steps.at(-1).label.includes('{账号}'))) throw Error('流程需要填写账号和密码，最后一步必须核对账号');
    if(steps.at(-1).waitForStudent&&steps.slice(steps.findLastIndex(s=>s.action==='密码')+1,-1).some(s=>s.action==='点击'))throw Error('手动登录由学生点击登录。请移除填写密码后的点击步骤');
    const login=url(input.login), activity=input.activity?url(input.activity):'';
    return {username,password,login,activity,steps};
  }
  function set(id,data){
    clear(id);
    jobs.set(id,{timer:setTimeout(()=>clear(id),600000).unref(),until:now()+10*60_000,data});
  }
  return {assign(id,input){set(id,prepare(input));},assignBatch(common, rows){
    if(!Array.isArray(rows)||!rows.length||rows.length>200)throw Error('每批支持 1 至 200 名学生');
    const ids=new Set(),accounts=new Set();
    const prepared=rows.map(row=>{
      if(!row||typeof row.participantId!=='string'||ids.has(row.participantId)||accounts.has(row.username))throw Error('名单存在重复学生或网站账号');
      ids.add(row.participantId);accounts.add(row.username);
      return [row.participantId,prepare({...common,username:row.username,password:row.password})];
    });
    for(const [id,data] of prepared)set(id,data);
    return {count:prepared.length};
  }, clearAll(){for(const id of jobs.keys())clear(id);tickets.clear();}, pending(id){prune();return jobs.has(id);},
    issue(id){prune();if(!jobs.has(id))throw Error('任务已结束，请教师重新下发');
      for(const [key,t] of tickets) if(t.id===id) tickets.delete(key);
      const key=randomBytes(32).toString('hex');tickets.set(key,{id,until:now()+60000});return key;},
    redeem(key){prune();const t=tickets.get(key);if(!t)throw Error('链接已失效，请返回课堂重新领取');
      const data=jobs.get(t.id).data;clear(t.id);return data;}
  };
}
module.exports={websiteTasks};
