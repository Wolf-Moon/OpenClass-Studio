import type {createScratchWorkspace} from './scratchWorkspace.js';
export function createScratchRuntime(makeWorkspace:typeof createScratchWorkspace,client:any,connect:()=>void){
  const workspace=makeWorkspace(client,true),mounted=new Map<HTMLElement,any>();
  const visible=(el:HTMLElement)=>el.getBoundingClientRect().width>0&&getComputedStyle(el).visibility!=='hidden';
  function mount(){
    for(const [el]of mounted)if(!el.isConnected)mounted.delete(el);
    for(const root of document.querySelectorAll<HTMLElement>('[data-component]')){
      if(mounted.has(root)||!visible(root))continue;const config=JSON.parse(root.dataset.component!);if(!config.definition.requiredCapabilities?.includes('network.scratch.v1'))continue;
      const values={...Object.fromEntries(config.definition.parameters.map((p:any)=>[p.key,p.default])),...config.values};
      const gallery=root.querySelector<HTMLElement>('[data-local="gallery"]'),status=root.querySelector<HTMLElement>('[data-local="connection"]'),connection=root.querySelector<HTMLElement>('[data-local="connect"]');if(!gallery||!status||!connection)continue;
      const button=document.createElement('button');button.textContent='连接课堂 / 二维码';button.style.cssText='width:100%;height:100%;font:inherit;color:inherit';button.onclick=connect;connection.replaceChildren(button);
      const area=document.createElement('div');area.style.cssText='position:absolute;inset:0;overflow:auto;display:flex;gap:8px;flex-wrap:wrap;align-content:start;padding:8px';gallery.replaceChildren(area);
      const manage=document.createElement('button');manage.textContent='打开Scratch作品与管理';area.append(manage);let session='',busy=false,task:any;
      for(const event of ['click','pointerdown','pointerup','keydown','wheel'])root.addEventListener(event,e=>e.stopPropagation());
      manage.onclick=()=>{if(task)void workspace.open(task);else connect()};
      mounted.set(root,{async update(next:string){if(!visible(root))return;if(!next){session='';task=undefined;status.textContent='请连接课堂';return}if(busy)return;busy=true;try{
        if(session!==next){status.textContent='准备Scratch任务…';task=await client.request('scratch.configure',{id:values.taskId,title:values.title,engine:values.engine,mode:values.mode,card:values.card,preload:values.preload,autoAccept:values.autoAccept});
          if(!task.starter&&config.scratchResource!==undefined){const src=JSON.parse(document.getElementById('resources')!.textContent!)[config.scratchResource];const blob=await (await fetch(src)).blob();const bytes=await workspace.convert(blob,values.engine);const f=await client.upload(new Blob([bytes]),{name:values.engine==='scratch2-native'?'起始工程.sb2':'起始工程.sb3',channel:'scratch.'+values.taskId});task=await client.request('scratch.bind',{id:values.taskId,fileId:f.id});}
          task.collectionKey='component:'+root.dataset.object;task.allowSaveData=values.allowSaveData===true;
          session=next;
        }
        const data=await client.request('scratch.submissions',{id:values.taskId});status.textContent='Scratch · '+data.works.filter((w:any)=>w.history.length).length+'份作品';
        area.querySelectorAll('[data-work]').forEach(n=>n.remove());for(const w of data.works.filter((w:any)=>w.history.length)){const b=document.createElement('button');b.dataset.work=w.key;b.textContent=(values.card==='file'?'📄 ':'🐱 ')+(w.displayName||w.name)+' · v'+w.revision;b.onclick=()=>void workspace.open(task,w.key);area.append(b)}
      }catch(e){status.textContent=String(e)}finally{busy=false}}});
    }
  }
  return {update(session:string){mount();for(const [el,item]of mounted)if(visible(el))void item.update(session);if(!session)workspace.close()},hasVisible(){mount();return [...mounted.keys()].some(visible)}};
}
