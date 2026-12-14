import {StageControls} from './stageOptions';
import {useMemo,useRef,useState} from 'react';
import {embeddedPages,pageTitle} from './componentPages';
import {applyPages,previewAssets,type CurrentCourse,type readLivePages} from './liveProject';
import {PackagePageEditor,type PageBuffer} from './PackagePageEditor';
import {createPreviewClassroom} from './offlineClassroom';
import './packageEditor.css';

export function LivePageEditor({course,parts,onClose}:{
  course:CurrentCourse; parts:ReturnType<typeof readLivePages>; onClose:()=>void;
}){
  const [drafts,setDrafts]=useState<Record<string,string>>({});
  const [root,setRoot]=useState(0),[child,setChild]=useState(-1);
  const buffer=useRef<PageBuffer>(null);
  const [revision,setRevision]=useState(0);
  const [notice,setNotice]=useState('');
  const part=parts[root],source=drafts[part.id]??part.html;
  const children=useMemo(()=>embeddedPages(source),[source]);
  const childLabels=useMemo(()=>children.map(c=>pageTitle(c.html)),[children]);
  const original=child<0?source:children[child].html;
  const [samples,setSamples]=useState(true);
  const classroom=useMemo(()=>createPreviewClassroom(),[course]);
  const stages=part.stages;
  const [stageIndex,setStageIndex]=useState(part.initialStage),[local,setLocal]=useState(true);
  const stage=stages[stageIndex],rule=stages.length>1?stage.rule:undefined;
  const assets=useMemo(() => async()=>previewAssets(course.project,stage),[course,stage]);
  const student=(child>=0&&/activity\.setView/.test(source))||part.path.at(-1)==='studentHtml';
  const request=useMemo(()=>classroom(stage.parameters,assets,student,samples,stage,original,source),[classroom,stage,assets,student,samples,original,source]);
  function snapshot(){
    const page=buffer.current?.getHTML()??original;
    if(page===original)return drafts;
    return {...drafts,[part.id]:child<0?page:children[child].replace(page)};
  }
  function select(next:number,sub:number,index=next===root?stageIndex:parts[next].initialStage,scope=next===root?local:true){
    try{
    const nextDrafts=snapshot(),p=parts[next],raw=nextDrafts[p.id]??p.html;
    const nested=sub>=0?embeddedPages(raw)[sub]:null;
    setStageIndex(index);setLocal(scope);
    setDrafts(nextDrafts);setRoot(next);setChild(nested?sub:-1);setRevision(n=>n+1);setNotice('');
    }catch(e){setNotice(String(e));}
  }
  function save(){
    try{
      const next=applyPages(course.project,parts,snapshot());
      if(next===course.project){setNotice('还没有修改网页。');return;}
      course.apply(course.project,next);
    }catch(e){setNotice('应用失败：'+String(e));}
  }
  const teacher=/activity\.setView/.test(source);
  return <main className="ocpkg"><header><h1>编辑当前课件的网页</h1><span>{course.name}</span></header>
    <aside><h2>组件网页</h2><select aria-label="选择组件网页" value={root} onChange={e=>select(+e.target.value,-1)}>{parts.map((p,i)=><option key={p.id} value={i}>{p.label}</option>)}</select>
    <StageControls stages={stages} index={stageIndex} local={local} change={(i,scope)=>select(root,child,i,scope)}/>
    <button aria-pressed={child<0} onClick={()=>select(root,-1)}>{teacher?'教师端':'主页面'}</button>
    {children.map((c,i)=><button key={i} aria-pressed={child===i} onClick={()=>select(root,i)}>{teacher&&children.length===1?'学生端':('内嵌页面 '+(i+1))}{childLabels[i]?' · '+childLabels[i]:''}</button>)}
    {part.uses.size>1&&<div className="ocpkg-warning">这份网页由 {part.uses.size} 个对象共用。{[...part.uses].map(label=><p key={label}>{label}</p>)}</div>}
    <label><input type="checkbox" checked={samples} onChange={e=>setSamples(e.target.checked)}/>预览示例学生作品</label><small>仅在本机预演。可在学生端试填提交，再切回教师端读取。关闭示例只显示本次试填的数据。</small>
    <small>切换阶段保留草稿。源码、题库和素材替换属于共用内容。课堂发布和提交请在 OpenClass 中验证。</small></aside>
    <PackagePageEditor key={revision} initial={original} rule={local?rule:undefined} staged={!!rule} buffer={buffer} classroom={request}/>
    <footer><span role="status">{notice||'应用后可撤销。保存课件后才会写入文件。'}</span><button onClick={()=>{
      try{
        const changed=snapshot();
        if(!parts.some(p=>Object.hasOwn(changed,p.id)&&changed[p.id]!==p.html)||confirm('放弃尚未应用的网页修改？'))onClose();
      }catch(e){if(confirm('无法读取当前编辑内容。仍要放弃修改吗？'))onClose();}
    }}>返回</button><button className="primary" onClick={save}>应用到当前课件</button></footer>
  </main>;
}
