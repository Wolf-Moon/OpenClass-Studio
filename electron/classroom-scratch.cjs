// Team membership is task-local. Never mutate the classroom roster.
const JSZip = require('jszip');
const {randomUUID} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const fail=(message,status=400)=>{throw Object.assign(Error(message),{status})};
const copy=v=>JSON.parse(JSON.stringify(v));
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function unpack(bytes){
  if(bytes.length>64*1024*1024)fail('Scratch工程超过64MB');
  const zip=await JSZip.loadAsync(bytes);let total=0;
  const entries=Object.values(zip.files).filter(f=>!f.dir);
  if(entries.length>5000)fail('工程文件过多');
  for(const f of entries){total+=f._data?.uncompressedSize||0;if(total>128*1024*1024)fail('工程解压后超过128MB');}
  const f=zip.file('project.json');if(!f||f._data.uncompressedSize>8*1024*1024)fail('缺少有效project.json');
  let project=JSON.parse(await f.async('string'));
  if(!Array.isArray(project.targets)&&project.objName)project=require('./scratch2-native.cjs').project(project);
  if(!Array.isArray(project.targets))fail('请先在编辑器中将Scratch 2工程转换为sb3再提交');
  if(project.targets.length>300||project.targets.filter(t=>t.isStage).length!==1)fail('角色或舞台结构无效');
  const names=new Set();for(const t of project.targets){if(typeof t.name!=='string'||names.has(t.name))fail('角色名称重复或无效');names.add(t.name);}
  if(project.extensionURLs && Object.values(project.extensionURLs).some(url=>!require('./scratch-library.cjs').extensionAllowed(url)))fail('课堂工程仅支持已收录的TurboWarp官方扩展');
  return {zip,project};
}
function createScratchTasks(transfers,roster,now=Date.now){
  const tasks=new Map();let queue=Promise.resolve();
  const teacher=a=>{if(a!=='teacher')fail('仅教师可执行',403)};
  const text=(v)=>{if(typeof v!=='string'||!v.trim()||v.length>120)fail('名称无效');return v.trim()};
  const read=(actor,id)=>{const f=transfers.invoke(actor,'file.status',{id});if(!f.complete||f.size>64*1024*1024)fail('工程未传完或超过64MB');const parts=[];for(let offset=0;offset<f.size;offset+=1048576)parts.push(Buffer.from(transfers.invoke(actor,'file.read',{id,offset,length:1048576}).base64,'base64'));return Buffer.concat(parts)};
  const publish=(bytes,name,recipients=['teacher'])=>{const f=transfers.invoke('teacher','file.begin',{requestId:randomUUID(),name,mime:name.endsWith('.sb2')?'application/x.scratch.sb2':name.endsWith('.zip')?'application/zip':'application/x.scratch.sb3',size:bytes.length,channel:'scratch',recipients});for(let offset=0;offset<bytes.length;offset+=1048576)transfers.invoke('teacher','file.append',{id:f.id,offset,base64:bytes.subarray(offset,offset+1048576).toString('base64')});return transfers.invoke('teacher','file.finish',{id:f.id}).id};
  const identity=(a,t)=>{const m=roster.select(a);if(t.mode==='individual')return {key:'individual:'+a,name:m.studentName,groupId:m.groupId};if(t.mode==='class')return {key:'class',name:'全班共创',groupId:m.groupId};if(t.mode==='teams'){const team=t.teams.find(x=>x.groupIds.includes(m.groupId));if(!team)fail('教师尚未将本组分配到创作大组',403);return {key:team.id,name:team.name,groupId:m.groupId}}return {key:m.groupId,name:m.groupName,groupId:m.groupId}};
  const fileName=(owner,title,engine)=>[owner,title].map(v=>String(v||'作品').replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').slice(0,80)||'作品').join('-')+(engine==='scratch2-native'?'.sb2':'.sb3');
  const view=t=>({id:t.id,title:t.title,engine:t.engine,mode:t.mode,card:t.card,preload:t.preload,autoAccept:t.autoAccept,allowNew:t.allowNew,teams:t.teams,protected:t.protected,assignments:t.assignments,leaders:t.leaders,leaderDelete:t.leaderDelete,starter:t.starter,revision:t.revision});
  const work=(t,key,name)=>{if(!t.works.has(key))t.works.set(key,{key,name,fileId:t.starter,revision:0,title:t.title,history:[],locks:new Map()});return t.works.get(key)};
  const independent=(t,w)=>t.mode==='individual'||t.mode==='groups'&&roster.list('teacher').filter(m=>m.groupId===w.key).length===1;
  const permitted=(a,t,w,name,forCopy=false)=>{
    let info;try{info=identity(a,t)}catch{return false}
    const replica=t.replicas.get(w.key+':'+name),source=replica?.source||name;
    if(t.protected.includes(name)||t.protected.includes(source))return false;
    if(independent(t,w))return !forCopy;
    const assigned=t.assignments[name]||t.assignments[source];
    if(assigned&&assigned!==info.groupId)return false;
    const owner=t.owners.get(w.key+':'+name);
    if(owner&&owner.owner!==a)return false;
    if(forCopy)return !replica;
    if(owner)return true;
    const leader=t.leaders[assigned||info.groupId];
    return !leader||leader===a;
  };
  const signal=t=>transfers.emit('scratch.permissions',{taskId:t.id,revision:t.revision},['*']);
  async function invoke(a,op,p={}){
    if(op==='scratch.resource'){if(typeof p.url==='string'&&p.url.startsWith('oc-scratch2:')){const name=p.url.slice(12);if(!/^(?:mediaLibrary\.json|[a-f0-9]{32}\.(?:svg|png|jpg|jpeg|gif|wav|mp3|json))$/.test(name))fail('无效Scratch2素材');return {data:'data:application/octet-stream;base64,'+fs.readFileSync(path.join(__dirname,'../dist/teaching/scratch2-native/media',name)).toString('base64')};}return {data:require('./scratch-library.cjs').read(p.url)};}
    if(op==='scratch.editor'){if(!['turbowarp','scratch3','scratch2','scratch2-native'].includes(p.engine))fail('编辑环境无效');const file=p.engine==='scratch2-native'?'scratch2-native.html':p.engine==='turbowarp'?'turbowarp.html':'scratch.html';return {html:fs.readFileSync(path.join(__dirname,'../dist/teaching',file),'utf8'),compatibility:p.engine==='scratch2'?'Scratch 2文件兼容模式；编辑和保存为Scratch 3格式':''};}
    if(op==='scratch.list')return [...tasks.values()].map(view);
    if(typeof p.id!=='string'||!/^[\w.-]{1,80}$/.test(p.id))fail('任务编号无效');
    if(op==='scratch.configure'){
      teacher(a);const old=tasks.get(p.id);if(old)return view(old);
      if(tasks.size>=10)fail('最多同时开启10项Scratch任务');
      if(!['turbowarp','scratch3','scratch2','scratch2-native'].includes(p.engine||'turbowarp')||!['individual','groups','teams','class'].includes(p.mode||'groups'))fail('任务模式无效');
      if(p.engine==='scratch2-native'&&(p.mode||'individual')!=='individual')fail('原版 Scratch 2 当前仅支持个人独立作品，请选择个人独立模式');
      const t={id:p.id,title:text(p.title||'Scratch创作'),engine:p.engine||'turbowarp',mode:p.mode||'groups',card:p.card||'scratch',preload:p.preload!==false,autoAccept:p.autoAccept!==false,allowNew:true,teams:[],protected:[],assignments:{},leaders:{},leaderDelete:false,owners:new Map(),replicas:new Map(),sourceCache:new Map(),revision:0,works:new Map(),pending:new Map()};
      tasks.set(p.id,t);return view(t);
    }
    const t=tasks.get(p.id);if(!t)fail('任务未开启',404);
    if(op==='scratch.configureTeams'){
      teacher(a);if([...t.works.values()].some(w=>w.history.length||w.revision>0))fail('已有提交，保留原任务并新建任务后调整大组，避免覆盖成果',409);
      if(!Array.isArray(p.teams)||p.teams.length>200)fail('大组列表无效');
      const used=new Set(),ids=new Set(),valid=new Set(roster.list('teacher').map(m=>m.groupId));
      const teams=p.teams.map(x=>{if(typeof x.id!=='string'||!/^[\w.-]{1,80}$/.test(x.id)||ids.has(x.id))fail('大组编号无效');ids.add(x.id);text(x.name);if(!Array.isArray(x.groupIds)||!x.groupIds.length)fail('大组须包含小组');for(const g of x.groupIds){if(used.has(g)||!valid.has(g))fail('小组重复归属或不存在');used.add(g)}return {id:x.id,name:x.name,groupIds:[...x.groupIds]}});
      t.teams=teams;t.works.clear();t.revision++;return view(t);
    }
    if(op==='scratch.policy'){
      teacher(a);if(!Array.isArray(p.protected)||p.protected.some(x=>typeof x!=='string')||p.protected.length>300)fail('保护列表无效');
      if(!p.assignments||typeof p.assignments!=='object'||Array.isArray(p.assignments))fail('角色分配无效');
      for(const [name,group]of Object.entries(p.assignments)){text(name);if(typeof group!=='string')fail('分配小组无效');}
      const leaders=p.leaders||{};for(const [group,student]of Object.entries(leaders)){if(student&&!roster.list('teacher').some(m=>m.id===student&&m.groupId===group))fail('组长须为本组成员');}
      t.leaderDelete=t.mode!=='individual'&&p.leaderDelete===true;t.leaders=t.mode==='individual'?{}:copy(leaders);t.protected=[...p.protected];t.assignments=t.mode==='individual'?{}:copy(p.assignments);t.autoAccept=p.autoAccept!==false;t.allowNew=p.allowNew!==false;t.revision++;for(const w of t.works.values())for(const [name,lock]of w.locks)if(!permitted(lock.actor,t,w,name))w.locks.delete(name);signal(t);return view(t);
    }
    if(op==='scratch.bind'){
      teacher(a);if([...t.works.values()].some(w=>w.history.length))fail('已有作品，请新建任务更换起始工程',409);
      const bytes=read(a,p.fileId);const parsed=await unpack(bytes);if(!!parsed.project.nativeSB2!==(t.engine==='scratch2-native'))fail('工程格式与编辑器不匹配，原版Scratch2请绑定SB2，其他模式请先转换为SB3');t.template=Object.fromEntries(parsed.project.targets.map(x=>[x.name,Object.keys(x.blocks||{})]));t.starter=publish(bytes,t.engine==='scratch2-native'?'起始工程.sb2':'起始工程.sb3',['*']);t.works.clear();t.revision++;return view(t);
    }
    if(op==='scratch.submissions'){teacher(a);return {works:[...t.works.values()].map(w=>({...w,title:w.title||t.title,displayName:w.name+' / '+(w.title||t.title),downloadName:fileName(w.name,w.title||t.title,t.engine),locks:undefined})),pending:[...t.pending.values()].map(x=>({id:x.id,key:x.key,name:x.name,studentName:x.studentName,time:x.time,fileId:x.fileId,title:x.title,downloadName:x.downloadName}))};}
    if(op==='scratch.export'){
      teacher(a);const zip=new JSZip();const manifest=[];let i=0;
      for(const w of t.works.values()){if(!w.fileId||!w.history.length)continue;const name=String(w.name).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_');zip.file(`${++i}-${name}/${fileName(w.name,w.title||t.title,t.engine)}`,read('teacher',w.fileId));manifest.push({team:w.name,revision:w.revision,history:w.history});}
      zip.file('提交清单.json',JSON.stringify(manifest,null,2));const bytes=await zip.generateAsync({type:'nodebuffer'});return {fileId:publish(bytes,'Scratch作品.zip'),name:'Scratch作品.zip'};
    }
    if(op==='scratch.open'){
      const info=a==='teacher'?{key:p.key||'class',name:p.key||'全班共创'}:identity(a,t);const w=a==='teacher'&&p.key==='preview'?{key:'preview',name:'起始工程',fileId:t.starter,revision:0,locks:new Map()}:work(t,info.key,info.name);if(a!=='teacher')w.name=info.name;
      if(w.fileId)transfers.invoke('teacher','file.publish',{id:w.fileId,recipients:roster.list('teacher').filter(m=>{try{return identity(m.id,t).key===w.key}catch{return false}}).map(m=>m.id)});
      const names=w.fileId?(await unpack(read('teacher',w.fileId))).project.targets.map(x=>({name:x.name,isStage:x.isStage})):[];
      return {...view(t),key:w.key,name:w.name,fileId:w.fileId,workRevision:w.revision,workTitle:w.title||t.title,downloadName:fileName(w.name,w.title||t.title,t.engine),targets:names,locks:[...w.locks.values()].filter(x=>x.until>now()),replicas:[...t.replicas.values()].filter(r=>r.key===w.key),groupId:info.groupId,owners:Object.fromEntries([...t.owners].filter(([k])=>k.startsWith(w.key+':')).map(([k,v])=>[k.slice(w.key.length+1),v]))};
    }
    if(op==='scratch.access'){
      if(a==='teacher')fail('学生接口');const info=identity(a,t),w=work(t,info.key,info.name);
      const targets=w.fileId?(await unpack(read('teacher',w.fileId))).project.targets.map(x=>({name:x.name,isStage:x.isStage})):[];
      return {...view(t),independent:independent(t,w),template:independent(t,w)?t.template||{}:{},groupId:info.groupId,key:w.key,workRevision:w.revision,targets,locks:[...w.locks.values()].filter(l=>l.until>now()),owners:Object.fromEntries([...t.owners].filter(([k])=>k.startsWith(w.key+':')).map(([k,v])=>[k.slice(w.key.length+1),v])),replicas:[...t.replicas.values()].filter(r=>r.key===w.key),
        copyable:targets.filter(x=>!x.isStage&&permitted(a,t,w,x.name,true)).map(x=>x.name),
        originalEditable:targets.filter(x=>!independent(t,w)&&!t.owners.has(w.key+':'+x.name)&&permitted(a,t,w,x.name)).map(x=>x.name),
        editable:targets.filter(x=>permitted(a,t,w,x.name)&&(independent(t,w)||t.owners.get(w.key+':'+x.name)?.owner===a||w.locks.get(x.name)?.actor===a&&w.locks.get(x.name).until>now())).map(x=>x.name)};
    }
    if(t.engine==='scratch2-native'&&['scratch.catalog','scratch.source','scratch.fork','scratch.deleteRole','scratch.claim','scratch.release'].includes(op))fail('原版 Scratch 2 当前为个人独立编辑，不支持共创角色操作');
    if(op==='scratch.catalog'){
      const rows=[];for(const w of t.works.values()){if(!w.fileId)continue;const {project}=await unpack(read('teacher',w.fileId));rows.push({key:w.key,name:w.name,targets:project.targets.map(x=>({name:x.name,isStage:x.isStage,costumes:(x.costumes||[]).map(c=>({name:c.name})),scripts:Object.values(x.blocks||{}).filter(b=>b.topLevel&&!b.shadow).map(b=>({id:b.id||Object.entries(x.blocks).find(([,v])=>v===b)?.[0],opcode:b.opcode}))}))});}return rows;
    }
    if(op==='scratch.source'){
      const w=t.works.get(p.key);if(!w?.fileId)fail('工程不存在');const {zip,project}=await unpack(read('teacher',w.fileId));const target=project.targets.find(x=>x.name===p.target);if(!target)fail('角色不存在');
      if(p.kind==='costume'&&a!=='teacher'){const info=identity(a,t),group=t.owners.get(w.key+':'+target.name)?.groupId||t.assignments[target.name]||(t.mode==='groups'?w.key:undefined);if(info.key!==w.key||group&&group!==info.groupId)fail('只能复制本组造型',403);}
      const cacheKey=w.key+':'+w.revision+':'+target.name;if(t.sourceCache.has(cacheKey))return {fileId:t.sourceCache.get(cacheKey)};
      const sprite=copy(target),stage=project.targets.find(x=>x.isStage);sprite.isStage=false;sprite.name='只读来源-'+target.name;sprite.variables={...(stage.variables||{}),...(sprite.variables||{})};sprite.lists={...(stage.lists||{}),...(sprite.lists||{})};
      const out=new JSZip();out.file('sprite.json',JSON.stringify(sprite));for(const asset of [...(sprite.costumes||[]),...(sprite.sounds||[])]){const name=asset.md5ext||`${asset.assetId}.${asset.dataFormat}`;const file=zip.file(name);if(file)out.file(name,await file.async('nodebuffer'));}
      const fileId=publish(await out.generateAsync({type:'nodebuffer'}),'代码来源.sprite3',['*']);t.sourceCache.set(cacheKey,fileId);
      while(t.sourceCache.size>24){const oldest=t.sourceCache.keys().next().value;try{transfers.invoke('teacher','file.remove',{id:t.sourceCache.get(oldest)})}catch{}t.sourceCache.delete(oldest)}return {fileId};
    }
    if(op==='scratch.fork'){
      if(a==='teacher')fail('请选择学生身份');const info=identity(a,t),w=work(t,info.key,info.name);if(!w.fileId)fail('请先绑定工程');
      if(!permitted(a,t,w,p.target,true))fail('本组不可领取该角色',403);if(p.revision!==undefined&&p.revision!==w.revision)fail('工程已有更新，请先保存草稿并刷新',409);
      const {zip,project}=await unpack(read('teacher',w.fileId));const source=project.targets.find(x=>x.name===p.target&&!x.isStage);if(!source)fail('只能为普通角色创建个人副本');
      const existing=[...t.replicas.values()].find(r=>r.key===w.key&&r.owner===a&&r.source===p.target);if(existing)return {name:existing.name};
      const name=source.name.slice(0,70)+'（'+roster.select(a).studentName+'副本 '+randomUUID().slice(0,4)+'）';const replica=copy(source);replica.name=name;project.targets.push(replica);zip.file('project.json',JSON.stringify(project));w.fileId=publish(await zip.generateAsync({type:'nodebuffer'}),fileName(info.name,w.title||t.title));w.revision++;
      t.owners.set(w.key+':'+name,{owner:a,groupId:info.groupId});t.replicas.set(w.key+':'+name,{key:w.key,name,source:source.name,owner:a,groupId:info.groupId});t.assignments[name]=info.groupId;
      const sprite=copy(replica);sprite.isStage=false;const stage=project.targets.find(x=>x.isStage);sprite.variables={...(stage.variables||{}),...(sprite.variables||{})};sprite.lists={...(stage.lists||{}),...(sprite.lists||{})};
      const out=new JSZip();out.file('sprite.json',JSON.stringify(sprite));for(const asset of [...(sprite.costumes||[]),...(sprite.sounds||[])]){const file=asset.md5ext||asset.assetId+'.'+asset.dataFormat;if(zip.file(file))out.file(file,await zip.file(file).async('nodebuffer'))}
      const spriteFileId=publish(await out.generateAsync({type:'nodebuffer'}),name+'.sprite3',[a]);signal(t);return {name,spriteFileId,revision:w.revision};
    }
    if(op==='scratch.deleteRole'){
      const info=a==='teacher'?{key:p.key}:identity(a,t),w=t.works.get(info.key);if(!w?.fileId)fail('工程不存在');
      const {zip,project}=await unpack(read('teacher',w.fileId));const target=project.targets.find(x=>x.name===p.target);if(!target)fail('角色不存在');
      if(target.isStage||t.protected.includes(target.name)||a!=='teacher'&&independent(t,w)&&Object.hasOwn(t.template||{},target.name))fail('舞台或教师保护的角色不可删除',403);
      const owner=t.owners.get(w.key+':'+target.name),group=owner?.groupId||t.assignments[target.name]||(t.mode==='groups'?w.key:undefined);
      if(a!=='teacher'&&owner?.owner!==a&&!(t.leaderDelete&&group===info.groupId&&t.leaders[group]===a))fail('只能删除自己的角色；本组他人角色须由启用删除权限的组长删除',403);
      if(p.revision!==w.revision)fail('工程已更新，请刷新后删除',409);
      if([...w.locks.values()].some(l=>l.target===target.name&&l.until>now()&&l.actor!==a))fail('成员仍在编辑，请先交接角色',409);
      project.targets=project.targets.filter(x=>x.name!==target.name);zip.file('project.json',JSON.stringify(project));w.fileId=publish(await zip.generateAsync({type:'nodebuffer'}),fileName(w.name,w.title||t.title,t.engine));w.revision++;
      t.replicas.delete(w.key+':'+target.name);t.owners.delete(w.key+':'+target.name);w.locks.delete(target.name);signal(t);return {revision:w.revision};
    }
    if(op==='scratch.accept'){
      teacher(a);const item=t.pending.get(p.submissionId);if(!item)fail('提交不存在');await commit(item.actor,t,item.payload,true);t.pending.delete(p.submissionId);return {accepted:true};
    }
    if(op==='scratch.claim'||op==='scratch.release'||op==='scratch.heartbeat'){
      if(t.mode==='individual')fail('个人独立作品无需领取或分配角色');
      if(a==='teacher'&&op!=='scratch.release')fail('教师无需领取学生编辑权');
      const info=a==='teacher'?{key:p.key}:identity(a,t),w=work(t,info.key,info.name);const target=text(p.target);const lock=w.locks.get(target);
      if(op==='scratch.release'){if(a!=='teacher'&&lock?.actor!==a)fail('无权释放他人的角色',403);w.locks.delete(target);signal(t);return {released:true};}
      if(t.protected.includes(target)||t.assignments[target]&&t.assignments[target]!==info.groupId)fail('本角色不可编辑',403);
      const replica=t.replicas.get(w.key+':'+target);if(replica&&replica.owner!==a)fail('这是其他组员的个人副本',403);
      const owner=t.owners.get(w.key+':'+target);if(owner&&owner.owner!==a)fail('这是其他同学的角色，不可编辑',403);
      if(!permitted(a,t,w,target))fail('只有指定组长可编辑原角色，或权限已撤销',403);
      if(lock&&lock.until>now()&&lock.actor!==a)fail('该角色正在由其他同学编辑',409);
      if(op==='scratch.heartbeat'&&(!lock||lock.actor!==a||lock.until<=now()))fail('编辑权已过期，请重新领取',409);
      const next={target,actor:a,studentName:roster.select(a).studentName,until:now()+30000};w.locks.set(target,next);if(op==='scratch.claim')signal(t);return next;
    }
    if(op==='scratch.submit'){
      if(a==='teacher')fail('教师请绑定起始工程');
      if(!t.autoAccept&&!['groups','individual'].includes(t.mode)){
        const info=identity(a,t);const f=transfers.invoke(a,'file.status',{id:p.fileId});if(f.owner!==a)fail('不是本人上传的文件',403);await unpack(read(a,p.fileId));
        if(t.pending.size>=200)fail('待审核提交已满');const key=randomUUID();t.pending.set(key,{id:key,key:info.key,name:info.name,title:text(p.title||t.title),downloadName:fileName(info.name,p.title||t.title,t.engine),studentName:roster.select(a).studentName,actor:a,payload:copy(p),time:now(),fileId:p.fileId});return {pending:true};
      }
      return commit(a,t,p,false);
    }
    fail('未知Scratch操作');
  }
  async function commit(a,t,p,approved){
    const info=identity(a,t),w=work(t,info.key,info.name);if(p.revision!==w.revision)fail('共同工程已有更新，请保留本地草稿，重新打开后合入',409);
    const f=transfers.invoke(a,'file.status',{id:p.fileId});if(f.owner!==a)fail('只能提交本人上传的文件',403);
    const incoming=await unpack(read(a,p.fileId));if(!!incoming.project.nativeSB2!==(t.engine==='scratch2-native'))fail('提交文件格式与任务不匹配');let output=incoming;
    const previous=w.fileId?(await unpack(read('teacher',w.fileId))).project:null;
    if(t.engine==='scratch2-native'){require('./scratch2-native.cjs').validateSubmission(incoming.project,previous||incoming.project,t.template,t.protected,t.allowNew);const title=text(p.title||w.title||t.title);const fileId=publish(read(a,p.fileId),fileName(info.name,title,t.engine));w.fileId=fileId;w.title=title;w.name=info.name;w.revision++;w.history.push({fileId,time:now(),studentName:roster.select(a).studentName,revision:w.revision});if(w.history.length>30)w.history.shift();transfers.emit('scratch.submitted',{taskId:t.id,team:info.name,revision:w.revision},['*']);return {fileId,revision:w.revision};}
    if(independent(t,w))for(const [name,ids]of Object.entries(t.template||{})){const target=incoming.project.targets.find(x=>x.name===name);if(!target||ids.some(id=>!Object.hasOwn(target.blocks||{},id)))fail('不能删除教师模板中的角色或预置积木',403);}
    // Uploads cannot bypass explicit role deletion permissions, including independent groups.
    if(previous)for(const target of previous.targets)if(!incoming.project.targets.some(x=>x.name===target.name))fail('请使用删除角色入口；提交不能删除或改名已有角色',403);
    if(w.fileId){
      const base=await unpack(read('teacher',w.fileId));const allowed=new Set(base.project.targets.filter(x=>permitted(a,t,w,x.name)&&(independent(t,w)||t.owners.get(w.key+':'+x.name)?.owner===a||w.locks.get(x.name)?.actor===a&&w.locks.get(x.name).until>now())).map(x=>x.name));
      for(const name of p.targets||[])if(!allowed.has(name))fail('提交角色没有有效编辑权：'+name,403);
      const next=copy(base.project);
      for(let i=0;i<next.targets.length;i++){
        const target=next.targets[i],fresh=incoming.project.targets.find(x=>x.name===target.name);
        if(allowed.has(target.name)){if(!fresh)fail('暂不允许通过提交删除或改名角色');next.targets[i]=copy(fresh);}
      }
      for(const target of incoming.project.targets.filter(x=>!base.project.targets.some(y=>y.name===x.name))){if(!t.allowNew)fail('教师禁止新增角色',403);next.targets.push(copy(target));}
      // Add shared definitions, but never silently overwrite another group's definitions/initial values.
      const stage=next.targets.find(x=>x.isStage),old=base.project.targets.find(x=>x.isStage),fresh=incoming.project.targets.find(x=>x.isStage);
      for(const kind of allowed.has(stage.name)?[]:['variables','lists','broadcasts']){
        stage[kind]=copy(old[kind]||{});
        for(const [id,value]of Object.entries(fresh[kind]||{})){
          if(id in stage[kind]){if(!same(stage[kind][id],value))fail('共享数据发生修改，请使用新名称或由教师处理：'+(kind==='broadcasts'?value:value[0]),409);continue;}
          const name=kind==='broadcasts'?value:value[0];const clash=Object.entries(stage[kind]).find(([,v])=>(kind==='broadcasts'?v:v[0])===name);
          if(clash){if(kind!=='broadcasts')fail('存在同名共享定义，请刷新后使用已有项：'+name,409);const replace=v=>{if(Array.isArray(v)){for(let i=0;i<v.length;i++)if(v[i]===id)v[i]=clash[0];else replace(v[i]);}else if(v&&typeof v==='object'){for(const x of Object.values(v))replace(x)}};for(const target of next.targets)replace(target.blocks);continue;}
          stage[kind][id]=value;
        }
      }
      next.extensions=[...new Set([...(base.project.extensions||[]),...(incoming.project.extensions||[])])];
      base.zip.file('project.json',JSON.stringify(next));
      for(const target of next.targets)for(const asset of [...(target.costumes||[]),...(target.sounds||[])]){const name=asset.md5ext||`${asset.assetId}.${asset.dataFormat}`;if(!base.zip.file(name)){const file=incoming.zip.file(name);if(!file)fail('素材缺失：'+name);base.zip.file(name,await file.async('nodebuffer'));}}
      output={zip:base.zip,project:next};
    }else if(!['groups','individual'].includes(t.mode))fail('共创任务必须先绑定起始工程');
    const bytes=await output.zip.generateAsync({type:'nodebuffer',compression:'DEFLATE'});
    for(const target of output.project.targets)if(!target.isStage&&!previous?.targets.some(x=>x.name===target.name))t.owners.set(w.key+':'+target.name,{owner:a,groupId:info.groupId});
    const title=text(p.title||w.title||t.title);const fileId=publish(bytes,fileName(info.name,title,t.engine));w.fileId=fileId;w.title=title;w.name=info.name;w.revision++;
    w.history.push({fileId,time:now(),studentName:roster.select(a).studentName,groupName:roster.select(a).groupName,revision:w.revision});
    if(w.history.length>30)w.history.shift();
    transfers.emit('scratch.submitted',{taskId:t.id,team:info.name,revision:w.revision,studentName:roster.select(a).studentName},['*']);return {fileId,revision:w.revision};
  }
  return {clear:()=>tasks.clear(),describe:()=>[...tasks.values()].map(view),invoke(a,op,p){const run=queue.then(()=>invoke(a,op,p));queue=run.catch(()=>{});return run;}};
}
module.exports={createScratchTasks,unpack};
