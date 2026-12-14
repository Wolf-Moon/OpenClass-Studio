const {randomUUID}=require('node:crypto');
function websiteAccountSource(provider,scopeNow,publish){
  let preview;
  function scope(login){
    const u=new URL(login),s=scopeNow();
    if(u.protocol!=='https:'||u.username||u.password)throw Error('登录页须使用 HTTPS');
    if(!provider||!s?.traceSessionId||!s.classroomSessionId)throw Error('需要已绑定学迹的 HTTPS 课堂及账号来源');
    return {...s,origin:u.origin};
  }
  const same=(a,b)=>a.origin===b.origin&&a.traceSessionId===b.traceSessionId&&a.classroomSessionId===b.classroomSessionId;
  return {available:()=>!!provider,
    async list({login}){
      preview=undefined;const current=scope(login);let list;
      try{list=await provider.listAccounts(current);}catch{throw Error('学迹账号列表读取失败');}
      if(!same(current,scope(login))||!Array.isArray(list)||list.length>200)throw Error('课堂已改变或名单无效');
      const ids=new Set(),refs=new Set();
      const rows=list.map(r=>{
        if(!r||![r.ref,r.participantId,r.accountLabel].every(v=>typeof v==='string'&&v.length&&v.length<=256)||!current.participants.some(p=>p.id===r.participantId)||refs.has(r.ref)||ids.has(r.participantId))throw Error('学迹账号与在线学生的对应关系未确认');
        refs.add(r.ref);ids.add(r.participantId);return {ref:r.ref,participantId:r.participantId,accountLabel:r.accountLabel};
      });
      preview={id:randomUUID(),until:Date.now()+120000,current,rows};
      return {id:preview.id,rows:rows.map(r=>({participantId:r.participantId,accountLabel:r.accountLabel}))};
    },
    async assign({id,login,steps,activity}){
      const p=preview;preview=undefined;
      if(!p||p.id!==id||p.until<Date.now()||!p.rows.length||!same(p.current,scope(login)))throw Error('请重新读取学迹名单');
      let data;try{data=await provider.resolveAccounts(p.current,p.rows.map(({ref,participantId})=>({ref,participantId})));}catch{throw Error('学迹未授权本次账号下发');}
      if(!Array.isArray(data)||data.length!==p.rows.length||p.until<Date.now()||!same(p.current,scope(login)))throw Error('学迹授权或课堂已变更');
      const rows=p.rows.map(r=>{
        const a=data.find(a=>a?.ref===r.ref);
        if(!a||a.participantId!==r.participantId||a.origin!==p.current.origin||a.accountLabel!==r.accountLabel)throw Error('账号授权与预览不一致，请重新读取');
        return {participantId:r.participantId,username:a.username,password:a.password};
      });
      return publish({login,steps,activity,rows});
    }
  };
}
module.exports={websiteAccountSource};
