/** Shared teacher/student UI. Serialized into exports and served to students; no external dependencies. */
export function createScratchWorkspace(client:any,teacher:boolean,installActivitySnapshot?:()=>unknown, openClassroomDialog:(dialog:HTMLDialogElement)=>void = window.OpenClassPopups?.showModal ?? (dialog => dialog.showModal())){
  // randomUUID is unavailable on ordinary LAN HTTP; getRandomValues remains available.
  const randomId=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
  const cache=new Map<string,Promise<any>>();let dialog:HTMLDialogElement|undefined,disposeEditor=()=>{},unsubscribe=()=>{},timer:any,activeTask='';let reportNotice=(message:string)=>{};
  let saveBeforeSuspend=async()=>{};
  const req=(op:string,p:any={})=>client.request('scratch.'+op,p);
  const editor=(engine:string)=>{if(!cache.has(engine))cache.set(engine,req('editor',{engine}).catch((e:any)=>{cache.delete(engine);throw e}));return cache.get(engine)!};
  const node=(tag:string,text='',parent?:HTMLElement)=>{const e=document.createElement(tag);e.textContent=text;parent?.append(e);return e};
  const download=(blob:Blob,name:string)=>{const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000)};
  async function frame(host:HTMLElement,engine:string){
    const source=await editor(engine),iframe=document.createElement('iframe');iframe.title='Scratch工程编辑器';iframe.sandbox.add('allow-scripts','allow-downloads');iframe.style.cssText='width:100%;height:100%;border:0';
    const calls=new Map<string,{resolve:(v:any)=>void,reject:(e:any)=>void,timer:any}>();
    let targetsChanged:(targets:any[])=>void=()=>{};const token=randomId();let readyResolve:()=>void;const ready=new Promise<void>(r=>readyResolve=r);
    function resourceBridge(key:string){
      const pending=new Map<string,any>(),cached=new Map<string,Promise<string>>();let serial=0;
      const known=(v:any)=>typeof v==='string'&&/^https:\/\/(?:(?:cdn\.)?assets\.scratch\.mit\.edu\/internalapi\/asset\/|extensions\.turbowarp\.org\/)/.test(v);
      const resolve=(url:string)=>{if(!cached.has(url))cached.set(url,new Promise<string>((resolve,reject)=>{const id=String(++serial);const timeout=setTimeout(()=>{pending.delete(id);reject(Error('资源加载超时'))},60000);pending.set(id,{resolve,reject,timeout});parent.postMessage({scratch:key,resource:id,url},'*')}));return cached.get(url)!};
      (window as any).ocScratchResource=resolve;
      addEventListener('message',e=>{if(e.source!==parent||e.data?.scratch!==key||!e.data.resourceResult)return;const p=pending.get(e.data.resourceResult);if(!p)return;pending.delete(e.data.resourceResult);clearTimeout(p.timeout);e.data.error?p.reject(Error(e.data.error)):p.resolve(e.data.data)});
      const nativeFetch=window.fetch.bind(window);window.fetch=(input:any,init?:any)=>known(typeof input==='string'?input:input?.url)?resolve(typeof input==='string'?input:input.url).then(url=>nativeFetch(url,init)):nativeFetch(input,init);
      const open=XMLHttpRequest.prototype.open,send=XMLHttpRequest.prototype.send;
      XMLHttpRequest.prototype.open=function(method:string,url:string,...rest:any[]){(this as any).ocLibrary=known(url)?{method,url,rest}:null;return (open as any).call(this,method,known(url)?'data:application/octet-stream,':url,...rest)};
      XMLHttpRequest.prototype.send=function(body?:any){const r=(this as any).ocLibrary;if(!r)return send.call(this,body);const type=this.responseType,timeout=this.timeout;resolve(r.url).then(url=>{(open as any).call(this,r.method,url,...r.rest);this.responseType=type;this.timeout=timeout;send.call(this,body)}).catch(error=>{console.error(error);this.dispatchEvent(new ProgressEvent('error'));this.dispatchEvent(new ProgressEvent('loadend'))})};
      const latest=new WeakMap<object,string>();
      const lazy=new Map<Element,()=>void>();
      const observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting){observer.unobserve(entry.target);const run=lazy.get(entry.target);lazy.delete(entry.target);run?.()}},{rootMargin:'200px'});
      for(const prototype of [HTMLImageElement.prototype,HTMLScriptElement.prototype,HTMLAudioElement.prototype]){
        const d=Object.getOwnPropertyDescriptor(prototype,'src');if(!d?.set)continue;
        Object.defineProperty(prototype,'src',{...d,set(value:string){latest.set(this,value);if(!known(value))return d.set!.call(this,value);const load=()=>resolve(value).then(url=>{if(latest.get(this)===value)d.set!.call(this,url)}).catch(error=>{console.error(error);this.dispatchEvent(new Event('error'))});if(this instanceof HTMLImageElement&&this.loading==='lazy'){lazy.set(this,load);observer.observe(this)}else void load()}});
      }
      const set=Element.prototype.setAttribute;
      Element.prototype.setAttribute=function(name:string,value:string){if(name==='src'&&known(value)){(this as any).src=value;return;}return set.call(this,name,value)};
    }
    function nativeAdapter(key:string){
      const w=window as any;const send=(value:any)=>parent.postMessage({scratch:key,...value},'*');let original=new Set<string>(),last='',timer:any;let allowed:string[]|null=null;
      const call=(name:string,value?:any)=>w.ocNativeCall(name,value);
      w.OCresource=(id:number,name:string)=>send({resource:'native-'+id,url:'oc-scratch2:'+name});
      const targets=()=>call('OCtargets').map((t:any)=>({...t,local:!original.has(t.name)}));
      const waitLoaded=async()=>{const end=Date.now()+30000;while(!call('OCloaded')){if(Date.now()>end)throw Error('SB2加载失败或超时');await new Promise(r=>setTimeout(r,100));}};
      const encode=(buffer:ArrayBuffer)=>{let s='';for(const b of new Uint8Array(buffer))s+=String.fromCharCode(b);return btoa(s)};
      const decode=(b64:string)=>Uint8Array.from(atob(b64),c=>c.charCodeAt(0)).buffer;
      w.ocNativeReady.then(()=>{send({ready:true});timer=setInterval(()=>{try{const value=targets(),next=JSON.stringify(value);if(next!==last){last=next;send({targets:value});}}catch{}},500)}).catch((e:any)=>send({notice:String(e)}));
      addEventListener('message',async e=>{const m=e.data;if(e.source!==parent||m?.scratch!==key)return;if(m.resourceResult){w.ocNativeCall('OCresourceDone',Number(m.resourceResult.replace('native-','')),m.error?'':String(m.data).split(',')[1]);return;}if(!m.id)return;try{await w.ocNativeReady;let value:any=true;
        switch(m.op){
          case 'load':call('OCload',encode(m.value));await waitLoaded();original=new Set(call('OCtargets').map((t:any)=>t.name));break;
          case 'save':call('OCstop');value=decode(call('OCsave'));break;
          case 'snapshot':value=decode(call('OCsave'));break;
          case 'run':call('OCrun');break;
          case 'stop':call('OCstop');break;
          case 'target':call('OCtarget',m.value);break;
          case 'targets':value=targets();break;
          case 'projectLock':call('OClock',m.value);break;
          case 'restrict':allowed=m.value;call('OCrestrict',allowed);break;
          case 'permissions':call('OCpermissions',m.value);break;
          case 'submitted':original=new Set(call('OCtargets').map((t:any)=>t.name));break;
          case 'debug':if(m.value!==null)throw Error('原版Scratch2目前仅支持个人独立作品');break;
          case 'deleteLocal':if(original.has(m.value)||!call('OCdelete',m.value))throw Error('不能删除该角色');break;
          case 'thumbnail':value=(document.querySelector('ruffle-player')?.shadowRoot?.querySelector('canvas') as HTMLCanvasElement)?.toDataURL('image/png');if(!value)throw Error('原版Scratch2暂未提供缩略图，请使用文件图标');break;
          default:throw Error('原版Scratch2暂不支持此共创操作');
        }send({id:m.id,value});
      }catch(error){send({id:m.id,error:String(error)})}});
      addEventListener('pagehide',()=>{clearInterval(timer);try{call('OCstop')}catch{}});
    }
    function adapter(key:string){
      const w=window as any;let vm:any;let allowed:string[]|null=null,debug:string[]|null=null;let initialValues:any,projectLocked=false,hostLoading=false,addingSprite=false,newSpritesAllowed=true;let template:Record<string,string[]>={};const localTargets=new Set<string>();const temporary=new Set<string>(),guarded=new WeakSet<object>();
      const editable=(t:any)=>allowed===null||!!t&&allowed.includes(t.getName());
      const refreshReadOnly=()=>{if(!vm)return;document.body.classList.toggle('oc-scratch-readonly',!editable(vm.editingTarget));for(const t of vm.runtime.targets){if(guarded.has(t.blocks))continue;guarded.add(t.blocks);const listen=t.blocks.blocklyListen.bind(t.blocks);t.blocks.blocklyListen=(event:any)=>{if(!hostLoading&&event.recordUndo!==false&&event.type==='delete'&&(event.ids||[event.blockId]).some((id:string)=>template[t.getName()]?.includes(id))){send({notice:'教师模板预置积木不可删除，可以添加新积木'});setTimeout(()=>vm.emitWorkspaceUpdate(),0);return;}if(!hostLoading&&!editable(t)&&!String(event.type).startsWith('var_')&&!['dragOutside','endDrag'].includes(event.type)){return;}return listen(event)};} };
      // Keep the native drag-to-sprite copy gesture. Only the visual workspace moves;
      // the guarded VM remains authoritative and restores the source after release.
      let readonlyDrag=false,restoreTimer:any;
      const restoreSource=()=>{if(!readonlyDrag)return;readonlyDrag=false;clearTimeout(restoreTimer);restoreTimer=setTimeout(()=>vm?.emitWorkspaceUpdate(),50)};
      const stopReadOnly=(event:Event)=>{
        if(editable(vm?.editingTarget))return;
        const el=event.target as Element;
        const inBlocks=el?.closest?.('.blocklySvg,.blocklyWidgetDiv,.blocklyDropDownDiv,[class*="gui_tab-panel"]');
        if(!inBlocks)return;
        // Workspace navigation is not a project edit. Let Blockly handle blank
        // canvas dragging, zoom controls and scrollbars, including touch gestures.
        if(['pointerdown','mousedown','touchstart'].includes(event.type)&&el.closest('.blocklySvg')&&!el.closest('.blocklyBlockCanvas,.blocklyFlyout,.blocklyEditableText'))return;
        if(['pointerdown','mousedown','touchstart'].includes(event.type)&&el.closest('.blocklyBlockCanvas')&&!el.closest('.blocklyEditableText')){readonlyDrag=true;return;}
        if(['pointerdown','mousedown','touchstart','contextmenu','keydown','beforeinput','dblclick'].includes(event.type)){event.preventDefault();event.stopImmediatePropagation();}
      };
      for(const type of ['pointerdown','mousedown','touchstart','contextmenu','keydown','beforeinput','dblclick'])document.addEventListener(type,stopReadOnly,{capture:true,passive:false});
      for(const type of ['pointerup','mouseup','touchend','pointercancel','touchcancel','drop'])document.addEventListener(type,restoreSource,true);
      addEventListener('blur',restoreSource);
      const send=(value:any)=>parent.postMessage({scratch:key,...value},'*');
      const projectInput=(el:Element|null)=>el instanceof HTMLInputElement&&el.type==='file'&&(el.id==='open'||/\.sb[23]?\b/i.test(el.accept));
      const blockProjectUI=()=>{
        if(!projectLocked)return;document.body.classList.add('oc-scratch-project-locked');
        for(const input of Array.from(document.querySelectorAll('input[type=file]')))if(projectInput(input)){(input as HTMLInputElement).disabled=true;const row=input.closest('li,[role=menuitem],label') as HTMLElement|null;if(row&&row.dataset.ocProjectBlocked!=='1'){row.dataset.ocProjectBlocked='1';row.style.setProperty('display','none','important');}}
        for(const row of Array.from(document.querySelectorAll('li,[role=menuitem]')) as HTMLElement[]){const label=row.textContent?.trim()||'';if(/^(从电脑中上传|从电脑中加载|从电脑中打开|上传作品|新建作品|新作品|新建项目|Load from your computer|Open from computer|New)(?:\s|$)/i.test(label)&&row.dataset.ocProjectBlocked!=='1'){row.dataset.ocProjectBlocked='1';row.style.setProperty('display','none','important');}}
      };
      new MutationObserver(blockProjectUI).observe(document.documentElement,{childList:true,subtree:true});
      for(const type of ['click','change'])document.addEventListener(type,event=>{if(projectLocked&&projectInput(event.target as Element)){event.preventDefault();event.stopImmediatePropagation();}},true);
      document.addEventListener('keydown',event=>{if(projectLocked&&(event.ctrlKey||event.metaKey)&&['o','n'].includes(event.key.toLowerCase())){event.preventDefault();event.stopImmediatePropagation();}},true);
      document.addEventListener('drop',event=>{if(projectLocked&&Array.from(event.dataTransfer?.files||[]).some(file=>/\.sb[23]?$/i.test(file.name))){event.preventDefault();event.stopImmediatePropagation();send({notice:'本课堂只能使用教师绑定的工程'});}},true);

      const wait=setInterval(()=>{vm=w.scratchVM||w.vm;if(vm?.runtime?.targets?.length && vm.renderer?.canvas){clearInterval(wait);
        if(vm.extensionManager?.securityManager?.rewriteExtensionURL){
          const security=vm.extensionManager.securityManager,original=security.rewriteExtensionURL.bind(security);
          security.rewriteExtensionURL=(url:string)=>url.startsWith('https://extensions.turbowarp.org/')?w.ocScratchResource(url):original(url);
        }
        const load=vm.loadProject.bind(vm);vm.loadProject=(data:any)=>{if(projectLocked&&!hostLoading)return Promise.reject(Error('本课堂只能打开教师绑定工程或本组已有作品'));return load(data)};
        const remove=vm.deleteSprite.bind(vm);vm.deleteSprite=(id:string)=>{if(projectLocked&&!temporary.has(id)){send({notice:'课堂角色请使用上方“删除所选角色”；他人或保护角色不可删除'});return ()=>Promise.resolve();}return remove(id)};
        const select=vm.setEditingTarget.bind(vm);vm.setEditingTarget=(id:string)=>{select(id);refreshReadOnly()};vm.on('targetsUpdate',()=>{refreshReadOnly();send({targets:vm.runtime.targets.filter((t:any)=>t.isOriginal&&!temporary.has(t.id)&&!w.ocCopyImport).map((t:any)=>({name:t.getName(),isStage:t.isStage,local:localTargets.has(t.id)}))})});
        const style=document.createElement('style');style.textContent='.oc-scratch-project-locked #toolbar{display:none!important}.oc-scratch-project-locked #scratch{height:100%!important}.oc-scratch-readonly .blocklyFlyout{pointer-events:none!important}.oc-scratch-readonly [class*="gui_tab-panel"]{opacity:.75}.oc-scratch-readonly:after{content:"只读角色 · 可拖到自己的角色复制，松手后来源复原";position:fixed;left:12px;bottom:12px;z-index:99999;background:#fff2ca;color:#684500;padding:8px;border-radius:6px;pointer-events:none}';document.head.append(style);
        const add=vm.addSprite.bind(vm);vm.addSprite=async(data:any)=>{if(projectLocked&&!hostLoading&&!w.ocCopyImport&&!newSpritesAllowed)throw Error('教师已禁止新增角色');const before=new Set(vm.runtime.targets);let result;addingSprite=true;try{result=await add(data)}finally{addingSprite=false;}if(projectLocked&&allowed!==null&&!w.ocCopyImport)for(const t of vm.runtime.targets)if(t.isOriginal&&!before.has(t)){allowed.push(t.getName());localTargets.add(t.id);}refreshReadOnly();vm.emitTargetsUpdate();return result};
        const share=vm.shareBlocksToTarget.bind(vm);
        vm.shareBlocksToTarget=(blocks:any,destinationId:string,...args:any[])=>{
          if(!editable(vm.runtime.getTargetById(destinationId))){send({notice:'只能复制到有编辑权限的角色'});return Promise.resolve();}
          return share(blocks,destinationId,...args);
        };
        const spriteInfo=vm.postSpriteInfo?.bind(vm);
        if(spriteInfo)vm.postSpriteInfo=(data:any)=>{if(!editable(vm.editingTarget)){send({notice:'他人或保护角色不可修改'});return;}return spriteInfo(data)};
        const rename=vm.renameSprite?.bind(vm);
        if(rename)vm.renameSprite=(id:string,name:string)=>{if(projectLocked&&!hostLoading&&!addingSprite){send({notice:'课堂已有角色请保留名称，以维持角色归属'});return;}return rename(id,name)};
        const runtime=vm.runtime, push=runtime._pushThread.bind(runtime);
        runtime._pushThread=(block:any,target:any,options:any)=>{const thread=push(block,target,options);if(debug!==null&&!debug.includes(target.getName())&&!options?.updateMonitor)runtime._stopThread(thread);return thread};
        const green=vm.greenFlag.bind(vm);vm.greenFlag=()=>{initialValues=runtime.targets.filter((t:any)=>t.isOriginal).map((t:any)=>({id:t.id,values:Object.fromEntries(Object.entries(t.variables).map(([id,v]:any)=>[id,JSON.parse(JSON.stringify(v.value))]))}));green()};
        const mobileStyle=document.createElement('style');mobileStyle.textContent=`
          .blocklySvg{touch-action:none}
          @media(max-width:1024px){
            html,body{min-width:0!important;overflow:hidden!important}
            [class*="gui_page-wrapper"],[class*="gui_tab-panel"],[class*="gui_blocks-wrapper"]{min-width:0!important}
            [class*="blocks_blocks"],.injectionDiv{min-width:0!important;max-width:100%!important}
            body.oc-mobile-palette-hidden .blocklyFlyout,body.oc-mobile-palette-hidden .blocklyToolboxDiv{display:none!important}
            [class*="gui_body-wrapper"]{min-width:0!important}
            [class*="gui_editor-wrapper"]{min-width:0!important}
            body.oc-mobile-code [class*="gui_stage-and-target-wrapper"]{display:none!important}
            body.oc-mobile-stage [class*="gui_editor-wrapper"]{display:none!important}
            body.oc-mobile-stage [class*="gui_stage-and-target-wrapper"]{flex:1!important;min-width:0!important;max-width:100%!important}
            .oc-scratch-readonly:after{font-size:11px;padding:3px;bottom:2px;left:2px;max-width:90%;}
          }`;
        document.head.append(mobileStyle);document.body.classList.add('oc-mobile-code');
        send({ready:true});}},100);
      addEventListener('message',async e=>{if(e.source!==parent||e.data?.scratch!==key)return;const m=e.data;try{
        let value:any;
        if(m.op==='mobileView'){document.body.classList.toggle('oc-mobile-stage',m.value==='stage');document.body.classList.toggle('oc-mobile-code',m.value!=='stage');await new Promise<void>(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));window.dispatchEvent(new Event('resize'));if(m.value==='stage')vm.renderer?.draw?.();value=true;}
        if(m.op==='mobilePalette'){document.body.classList.toggle('oc-mobile-palette-hidden',!m.value);window.dispatchEvent(new Event('resize'));value=true;}
        if(m.op==='permissions'){newSpritesAllowed=m.value.allowNew!==false;template=m.value.template||{};value=true;}
        if(m.op==='projectLock'){projectLocked=!!m.value;blockProjectUI();value=true;}
        if(m.op==='load'){hostLoading=true;try{await vm.loadProject(m.value);vm.start();vm.stopAll();vm.emitTargetsUpdate();value=true;}finally{hostLoading=false;}}
        if(m.op==='importOwned'){w.ocCopyImport=true;const before=new Set(vm.runtime.targets);try{await vm.addSprite(m.value.bytes)}finally{w.ocCopyImport=false}const t=vm.runtime.targets.find((t:any)=>t.isOriginal&&!before.has(t));if(t){allowed?.push(t.getName());vm.setEditingTarget(t.id)}value=true;}
        if(m.op==='submitted'){localTargets.clear();value=true;}
        if(m.op==='deleteApproved'){const t=vm.runtime.targets.find((t:any)=>t.isOriginal&&t.getName()===m.value);if(t){temporary.add(t.id);try{vm.deleteSprite(t.id);localTargets.delete(t.id)}finally{temporary.delete(t.id)}}value=true;}
        if(m.op==='deleteLocal'){const t=vm.runtime.targets.find((t:any)=>t.getName()===m.value);if(!t||!localTargets.has(t.id)||!editable(t))throw Error('不是本人尚未提交的角色');temporary.add(t.id);try{vm.deleteSprite(t.id);localTargets.delete(t.id)}finally{temporary.delete(t.id)}value=true;}
        if(m.op==='snapshot'){value=await (await vm.saveProjectSb3()).arrayBuffer();}
        if(m.op==='save'){vm.stopAll();for(const item of initialValues||[]){const t=vm.runtime.getTargetById(item.id);for(const [id,v]of Object.entries(item.values))if(t?.variables[id])t.variables[id].value=v;}initialValues=undefined;value=await (await vm.saveProjectSb3()).arrayBuffer();}
        if(m.op==='run'){vm.greenFlag();value=true;}
        if(m.op==='stop'){vm.stopAll();value=true;}
        if(m.op==='targets')value=vm.runtime.targets.filter((x:any)=>x.isOriginal).map((x:any)=>({name:x.getName(),isStage:x.isStage}));
        if(m.op==='target'){const t=vm.runtime.targets.find((x:any)=>x.isOriginal&&x.getName()===m.value);if(t)vm.setEditingTarget(t.id);}
        if(m.op==='thumbnail')value=vm.renderer?.canvas?.toDataURL('image/png');
        if(m.op==='debug'){const next=m.value===null?null:[...new Set<string>(m.value)].sort();if(JSON.stringify(debug)!==JSON.stringify(next)){vm.stopAll();debug=next;}value=true;}
        if(m.op==='copyScript'||m.op==='copyCostume'){
          const destination=vm.runtime.targets.find((t:any)=>t.isOriginal&&t.getName()===m.value.target);if(!destination||allowed!==null&&!allowed.includes(destination.getName()))throw Error('请先领取目标角色的编辑权');
          const before=new Set(vm.runtime.targets);w.ocCopyImport=true;try{await vm.addSprite(m.value.bytes)}finally{w.ocCopyImport=false;}const source=vm.runtime.targets.find((t:any)=>t.isOriginal&&!before.has(t));if(!source)throw Error('无法读取来源角色');temporary.add(source.id);
          try{if(m.op==='copyCostume'){const permissions=allowed;try{allowed=null;vm.setEditingTarget(source.id);await vm.shareCostumeToTarget(m.value.index,destination.id);value=true;}finally{allowed=permissions;vm.setEditingTarget(destination.id);vm.emitTargetsUpdate();} }else{const ids=new Set<string>();const visit=(id:string)=>{if(!id||ids.has(id))return;const b=source.blocks.getBlock(id);if(!b)return;ids.add(id);visit(b.next);for(const input of Object.values(b.inputs||{}) as any[]){visit(input.block);visit(input.shadow)}};
            // Import may regenerate block IDs; match the source top-level stack by its index.
            const scripts=source.blocks.getScripts();visit(scripts[m.value.index]);const blocks=[...ids].map(id=>JSON.parse(JSON.stringify(source.blocks.getBlock(id))));if(!blocks.length)throw Error('代码段不存在');await vm.shareBlocksToTarget(blocks,destination.id,source.id);vm.setEditingTarget(destination.id);vm.emitWorkspaceUpdate();value=true;}
          }finally{vm.deleteSprite(source.id);temporary.delete(source.id);refreshReadOnly()}
        }
        if(m.op==='inspectSource'){
          const before=new Set(vm.runtime.targets);await vm.addSprite(m.value);const source=vm.runtime.targets.find((t:any)=>t.isOriginal&&!before.has(t));if(!source)throw Error('无法读取来源代码');
          vm.setEditingTarget(source.id);vm.emitWorkspaceUpdate();await new Promise(r=>setTimeout(r,250));
          const canvas=document.querySelector('svg.blocklySvg .blocklyBlockCanvas');value=[];
          if(canvas)for(const group of Array.from(canvas.children) as SVGGraphicsElement[]){if(!group.classList.contains('blocklyDraggable'))continue;const clone=group.cloneNode(true) as SVGGraphicsElement;const box=group.getBBox();const original=[group,...Array.from(group.querySelectorAll('*'))],copies=[clone,...Array.from(clone.querySelectorAll('*'))];for(let i=0;i<original.length;i++){const css=getComputedStyle(original[i]);(copies[i] as HTMLElement).style.cssText=['fill','stroke','stroke-width','font-family','font-size','font-weight'].map(k=>k+':'+css.getPropertyValue(k)).join(';');}clone.removeAttribute('transform');const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.setAttribute('xmlns','http://www.w3.org/2000/svg');svg.setAttribute('viewBox',`${box.x-4} ${box.y-4} ${box.width+8} ${box.height+8}`);svg.setAttribute('width',String(box.width+8));svg.setAttribute('height',String(box.height+8));svg.append(clone);value.push('data:image/svg+xml;base64,'+btoa(unescape(encodeURIComponent(new XMLSerializer().serializeToString(svg)))));}
        }
        if(m.op==='restrict'){
          allowed=m.value;refreshReadOnly();
        }
        send({id:m.id,value});
      }catch(error){console.error(error);send({id:m.id,error:String(error)})}});
      addEventListener('pagehide',()=>{clearInterval(wait);vm?.stopAll()});
    }
    const listener=(e:MessageEvent)=>{if(e.source!==iframe.contentWindow||e.data?.scratch!==token)return;if(e.data.resource){req('resource',{url:e.data.url}).then((result:any)=>iframe.contentWindow?.postMessage({scratch:token,resourceResult:e.data.resource,data:result.data},'*')).catch((error:any)=>iframe.contentWindow?.postMessage({scratch:token,resourceResult:e.data.resource,error:String(error)},'*'));return;}if(e.data.ready)readyResolve();if(e.data.notice)reportNotice(e.data.notice);if(e.data.targets)targetsChanged(e.data.targets);const call=calls.get(e.data.id);if(call){clearTimeout(call.timer);calls.delete(e.data.id);e.data.error?call.reject(Error(e.data.error)):call.resolve(e.data.value)}};
    window.addEventListener('message',listener);
    iframe.srcdoc=engine==='scratch2-native'?source.html.replace(/<\/html>\s*$/i,'')+'<script>('+nativeAdapter.toString()+')('+JSON.stringify(token)+')<\/script></html>':source.html.replace('<script>','<script>('+resourceBridge.toString()+')('+JSON.stringify(token)+');<\/script><script>').replace(/<\/html>\s*$/i,'')+'<script>('+adapter.toString()+')('+JSON.stringify(token)+')<\/script></html>';
    if(!teacher&&installActivitySnapshot){iframe.srcdoc+='<script>('+installActivitySnapshot.toString()+')();<'+ '/script>'; }
    host.replaceChildren(iframe);
    let readyTimeout:any;await Promise.race([ready,new Promise<void>((_,reject)=>{readyTimeout=setTimeout(()=>reject(Error('编辑器未能启动，请检查运行库')),30000)})]).catch(e=>{window.removeEventListener('message',listener);iframe.remove();throw e}).finally(()=>clearTimeout(readyTimeout));
    const invoke=(op:string,value?:any)=>new Promise<any>((resolve,reject)=>{const id=randomId();calls.set(id,{resolve,reject,timer:setTimeout(()=>{calls.delete(id);reject(Error('编辑器响应超时，请先下载草稿再重试'))},60000)});iframe.contentWindow?.postMessage({scratch:token,id,op,value},'*')});
    return {invoke,onTargets:(callback:(targets:any[])=>void)=>{targetsChanged=callback},dispose:()=>{window.removeEventListener('message',listener);for(const c of calls.values()){clearTimeout(c.timer);c.reject(Error('编辑器已关闭'))}calls.clear();iframe.remove()},compatibility:source.compatibility};
  }
  const draftDB=()=>new Promise<IDBDatabase>((resolve,reject)=>{const r=indexedDB.open('openclass-scratch-drafts',1);r.onupgradeneeded=()=>r.result.createObjectStore('drafts');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});
  async function draft(key:string,value?:any){const db=await draftDB();try{return await new Promise<any>((resolve,reject)=>{const tx=db.transaction('drafts',value===undefined?'readonly':'readwrite'),store=tx.objectStore('drafts');const r=value===undefined?store.get(key):value===null?store.delete(key):store.put(value,key);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});}finally{db.close()}}
  async function open(task:any,key?:string){
    close();activeTask=task.id;
    const modal=document.createElement('dialog');dialog=modal;modal.setAttribute('aria-label','Scratch联网创作');modal.className='oc-scratch-workspace';modal.style.cssText='width:96vw;max-width:none;height:94vh;max-height:none;padding:0;background:#f5f7fc;color:#17233d;border:1px solid #9bb0ce;border-radius:10px';
    const css=node('style','',modal);css.textContent='.oc-scratch-workspace [hidden]{display:none!important}.oc-scratch-workspace button{width:auto;margin:0;padding:6px 10px;font:14px sans-serif;min-height:32px}.oc-scratch-workspace select,.oc-scratch-workspace input{width:auto;max-width:240px;margin:0;padding:4px;font:14px sans-serif}.oc-scratch-workspace label{margin:4px;font:14px sans-serif}';
    const shell=node('div','',modal);shell.style.cssText='height:100%;display:flex;flex-direction:column';const top=node('header','',shell);top.style.cssText='display:flex;gap:8px;align-items:center;flex-wrap:wrap;padding:8px;border-bottom:1px solid #ccd5e5;background:#e8eef9;flex-shrink:0';node('strong',task.title,top);
    const status=node('span','准备中…',top);status.setAttribute('role','status');reportNotice=message=>status.textContent=message;const x=node('button','×',top) as HTMLButtonElement;x.setAttribute('aria-label','关闭Scratch');x.style.cssText='margin-left:auto;font-size:26px;min-width:40px;min-height:40px';x.onclick=close;
    const controls=node('div','',shell);controls.style.cssText='padding:8px;display:flex;gap:8px;flex-wrap:wrap';const content=node('div','',shell);content.style.cssText='position:relative;flex:1;min-height:0;overflow:auto';
    controls.className='oc-scratch-controls';
    css.textContent+=`.oc-scratch-mobile{display:none}
      @media(max-width:1024px){
        dialog.oc-scratch-workspace{width:100vw!important;height:100dvh!important;max-height:100dvh!important;margin:0;border:0!important;border-radius:0!important}
        .oc-scratch-workspace header{flex-wrap:nowrap!important;padding:4px!important}
        .oc-scratch-workspace header strong{max-width:35%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
        .oc-scratch-workspace header [role=status]{font-size:12px;flex:1;max-height:34px;overflow:auto}
        .oc-scratch-workspace button,.oc-scratch-workspace select,.oc-scratch-workspace input{min-height:44px;font-size:16px;box-sizing:border-box}
        .oc-scratch-controls{padding:4px!important;gap:4px!important;max-height:35dvh;overflow:auto;flex-shrink:0}
        .oc-scratch-controls:not(.oc-expanded)>:not(.oc-primary):not(.oc-scratch-mobile){display:none!important}
        .oc-scratch-workspace .oc-scratch-mobile{display:inline-block}
        .oc-scratch-workspace .oc-scratch-copy-drawer{left:0!important}
      }`;
    for(const e of ['click','pointerdown','pointerup','keydown','keyup','wheel'])modal.addEventListener(e,event=>event.stopPropagation());modal.oncancel=e=>{if(e.target!==modal)return;e.preventDefault();close()};document.body.append(modal);openClassroomDialog(modal);
    const button=(label:string,action:()=>any,parent=controls)=>{const b=node('button',label,parent) as HTMLButtonElement;if(teacher&&label.startsWith('下载'))b.hidden=task.allowSaveData!==true;b.onclick=async()=>{b.disabled=true;try{await action()}catch(e){status.textContent=String(e)}finally{b.disabled=(b as any).canUse?!((b as any).canUse()):false}};return b};
    const checkSaving=async()=>{if(!teacher)return;const permissions=await client.request('collection.list',{});if(!permissions.find((r:any)=>r.key===task.collectionKey)?.allowSaveData)throw Error('请先在该组件的属性设置中开启“允许保存数据”');};
    const saveFile=async(id:string,name:string)=>{await checkSaving();download(await client.download(id),name)};
    let workTitle='';
    const downloadName=()=>[info.name,workTitle||task.title].map(v=>String(v).replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').slice(0,80)).join('-')+(task.engine==='scratch2-native'?'.sb2':'.sb3');
    let roleSelect:HTMLSelectElement|undefined,roleDelete:HTMLButtonElement|undefined;let localNames=new Set<string>();let edit:any,info:any,claims=new Set<string>(),saving=false;const context=await client.request('context',{});
    const draftKey=context.sessionId+':'+task.id+':'+(context.participantId||'teacher');
    const upload=async(file:Blob)=>client.upload(file,{name:downloadName(),channel:'scratch.'+task.id});
    async function start(workKey?:string){
      disposeEditor();clearInterval(timer);unsubscribe();unsubscribe=()=>{};claims.clear();localNames.clear();roleSelect=undefined;roleDelete=undefined;content.replaceChildren();status.textContent='加载工程与编辑器…';
      info=await req('open',{id:task.id,key:workKey});workTitle=info.workTitle||task.title;if(!teacher&&!info.fileId)throw Error('教师尚未绑定起始工程，请等待教师设置完成');
      const host=node('div','',content);host.style.cssText='height:100%;min-height:0';edit=await frame(host,task.engine);disposeEditor=edit.dispose;
      if(info.fileId)await edit.invoke('load',await (await client.download(info.fileId)).arrayBuffer());
      if(!teacher){const saved=await draft(draftKey).catch(()=>null);if(saved&&saved.key===info.key&&confirm('此设备有未提交草稿，是否恢复？')){await edit.invoke('load',saved.bytes);info.workRevision=saved.revision;workTitle=saved.title||workTitle;}}
      if(!teacher){await edit.invoke('projectLock',true);await edit.invoke('restrict',[]);}
      saveBeforeSuspend=async()=>{if(!teacher){await edit.invoke('stop');await draft(draftKey,{bytes:await edit.invoke('snapshot'),title:workTitle,revision:info.workRevision,key:info.key});}};
      status.textContent=info.name+' / '+workTitle+' · '+(edit.compatibility||'已就绪');
      controls.replaceChildren();
      controls.classList.remove('oc-expanded');
      if(task.engine!=='scratch2-native'){
        let stage=false;
        const view=button('查看舞台',async()=>{stage=!stage;await edit.invoke('mobileView',stage?'stage':'code');view.textContent=stage?'返回积木':'查看舞台'});view.className='oc-scratch-mobile';
        let palette=true;const paletteButton=button('收起积木库',async()=>{palette=!palette;await edit.invoke('mobilePalette',palette);paletteButton.textContent=palette?'收起积木库':'展开积木库'});paletteButton.className='oc-scratch-mobile';
      }
      const more=button('更多操作',()=>{const expanded=controls.classList.toggle('oc-expanded');more.textContent=expanded?'收起操作':'更多操作';more.setAttribute('aria-expanded',String(expanded))});more.className='oc-scratch-mobile';more.setAttribute('aria-expanded','false');
      button('下载当前工程',async()=>{await checkSaving();download(new Blob([await edit.invoke('save')]),downloadName())});
      button('运行',()=>edit.invoke('run')).className='oc-primary';button('停止',()=>edit.invoke('stop')).className='oc-primary';
      if(teacher){button('返回作品与管理',manage);return;}
      const canDelete=(name:string)=>{if(info.independent&&Object.hasOwn(info.template||{},name)||info.protected.includes(name)||info.targets.some((t:any)=>t.name===name&&t.isStage))return false;const owner=info.owners?.[name],group=owner?.groupId||info.assignments[name]||(task.mode==='groups'?info.groupId:undefined);return localNames.has(name)||owner?.owner===context.participantId||!!(info.leaderDelete&&group===info.groupId&&info.leaders?.[group]===context.participantId)};
      const canEdit=(name:string)=>info.allowNew!==false&&localNames.has(name)||info.editable?.includes(name);
      await edit.invoke('restrict',[]);
      const titleInput=document.createElement('input');titleInput.setAttribute('aria-label','作品名称');titleInput.maxLength=120;titleInput.value=workTitle;titleInput.oninput=()=>workTitle=titleInput.value.trim();controls.append(node('label','作品名称'));controls.append(titleInput);
      let debugMode='self';const applyDebug=async()=>{const targets=await edit.invoke('targets');const names=task.mode==='individual'?null:debugMode==='team'?null:debugMode==='group'?targets.filter((t:any)=>info.assignments[t.name]===info.groupId||info.replicas?.some((r:any)=>r.name===t.name&&r.groupId===info.groupId)||claims.has(t.name)).map((t:any)=>t.name):targets.filter((t:any)=>canEdit(t.name)).map((t:any)=>t.name);await edit.invoke('debug',names)};
      const debugSelect=document.createElement('select');debugSelect.setAttribute('aria-label','调试范围');[['self','个人角色调试（默认）'],['group','小组调试'],['team','大组调试']].forEach(([v,n])=>debugSelect.add(new Option(n,v)));debugSelect.onchange=()=>{debugMode=debugSelect.value;void applyDebug()};debugSelect.hidden=task.mode==='individual';controls.append(debugSelect);await applyDebug();
      const submit=async()=>{if(saving)return;saving=true;try{const bytes=await edit.invoke('save');await draft(draftKey,{bytes,title:workTitle,revision:info.workRevision,key:info.key});const f=await upload(new Blob([bytes]));const result=await req('submit',{id:task.id,fileId:f.id,title:workTitle||task.title,revision:info.workRevision,targets:[...claims]});if(!result.pending){info.workRevision=result.revision;for(const name of localNames)info.owners[name]={owner:context.participantId,groupId:info.groupId};localNames.clear();await edit.invoke('submitted');await draft(draftKey,null)}status.textContent=result.pending?'已提交，等待教师审核':'已提交作品';}finally{saving=false}};
      button('提交作品',submit).className='oc-primary';
      const target=document.createElement('select');target.setAttribute('aria-label','角色选择');controls.append(target);roleSelect=target;
      const roleStatus=node('span','',controls);roleStatus.setAttribute('role','note');
      const lockedByOther=(name:string)=>info.locks?.find((l:any)=>l.target===name&&l.actor!==context.participantId);
      let copyButton:HTMLButtonElement,originalButton:HTMLButtonElement,releaseButton:HTMLButtonElement;
      const refreshButtons=()=>{
        if(!copyButton)return;
        copyButton.hidden=originalButton.hidden=releaseButton.hidden=!!info.independent;
        copyButton.disabled=!info.copyable?.includes(target.value);
        originalButton.disabled=!info.originalEditable?.includes(target.value)||!!lockedByOther(target.value)||claims.has(target.value);
        releaseButton.disabled=!claims.has(target.value);
        if(roleDelete)roleDelete.disabled=!canDelete(target.value);
        const replica=info.replicas?.find((r:any)=>r.name===target.value),lock=info.locks?.find((l:any)=>l.target===target.value);
        roleStatus.textContent=info.independent?'独立作品 · 可直接编辑；模板角色和预置积木不可删除':replica?(replica.owner===context.participantId?'我的个人副本':'他人的个人副本 · 只读'):lock?'原角色当前编辑者：'+lock.studentName:info.originalEditable?.includes(target.value)?'原角色 · 可申请独占编辑':'原角色 · 仅查看/复制';
      };
      const renderTargets=(targets:any[])=>{
        for(const t of targets)if(t.local)localNames.add(t.name);
        for(const name of localNames)if(!targets.some(t=>t.name===name))localNames.delete(name);
        const selected=target.value;target.replaceChildren();
        for(const t of targets){const replica=info.replicas?.find((r:any)=>r.name===t.name);const label=t.name+(t.isStage?'（舞台）':replica?(replica.owner===context.participantId?' · 我的副本':' · 他人副本'):'');target.add(new Option(label,t.name));}
        if(targets.some(t=>t.name===selected))target.value=selected;refreshButtons();
      };
      let syncing=false,syncAgain=false;
      const syncAccess=async()=>{
        if(syncing){syncAgain=true;return;}syncing=true;
        try{
          const next=await req('access',{id:task.id});if(next.key!==info.key){await edit.invoke('restrict',[]);await draft(draftKey,{bytes:await edit.invoke('snapshot'),title:workTitle,revision:info.workRevision,key:info.key});await start();return;}const revoked=(info.editable||[]).filter((name:string)=>!next.editable.includes(name));
          // Keep the local project revision: remote changes must still produce a merge conflict.
          const localRevision=info.workRevision;Object.assign(info,next);info.workRevision=localRevision;
          claims=new Set(next.locks.filter((l:any)=>l.actor===context.participantId&&next.editable.includes(l.target)).map((l:any)=>l.target));
          await edit.invoke('permissions',{allowNew:next.allowNew,template:next.template});await edit.invoke('restrict',[...next.editable,...(next.allowNew?[...localNames]:[])]);await applyDebug();renderTargets(await edit.invoke('targets'));
          if(revoked.length){await edit.invoke('stop');await draft(draftKey,{bytes:await edit.invoke('snapshot'),title:workTitle,revision:info.workRevision,key:info.key});status.textContent='权限已更新，已停止编辑：'+revoked.join('、')+'；未提交内容已保留为草稿';}
        }finally{syncing=false;if(syncAgain){syncAgain=false;void syncAccess().catch(e=>status.textContent=String(e))}}
      };
      copyButton=button('领取角色（创建个人副本）',async()=>{
        await draft(draftKey,{bytes:await edit.invoke('snapshot'),title:workTitle,revision:info.workRevision,key:info.key});
        const result=await req('fork',{id:task.id,target:target.value,revision:info.workRevision});
        if(result.spriteFileId){await edit.invoke('importOwned',{bytes:await (await client.download(result.spriteFileId)).arrayBuffer()});info.workRevision=result.revision;}
        await syncAccess();target.value=result.name;await edit.invoke('target',result.name);refreshButtons();status.textContent='正在编辑我的副本：'+result.name;
      });(copyButton as any).canUse=()=>!!info.copyable?.includes(target.value);
      originalButton=button('编辑原角色（整合）',async()=>{await req('claim',{id:task.id,target:target.value});await syncAccess();await edit.invoke('target',target.value);status.textContent='正在独占编辑原角色：'+target.value});(originalButton as any).canUse=()=>!!info.originalEditable?.includes(target.value)&&!lockedByOther(target.value)&&!claims.has(target.value);
      releaseButton=button('释放原角色',async()=>{await req('release',{id:task.id,target:target.value});await syncAccess();status.textContent='已释放原角色的编辑权'});(releaseButton as any).canUse=()=>claims.has(target.value);
      roleDelete=button('删除所选角色',async()=>{if(localNames.has(target.value)){await edit.invoke('deleteLocal',target.value);refreshButtons();return;}const name=target.value;const result=await req('deleteRole',{id:task.id,target:name,revision:info.workRevision});await edit.invoke('deleteApproved',name);info.workRevision=result.revision;await syncAccess();await draft(draftKey,{bytes:await edit.invoke('snapshot'),title:workTitle,revision:info.workRevision,key:info.key});status.textContent='已删除角色，其他未提交内容已保留'});(roleDelete as any).canUse=()=>canDelete(target.value);
      if(task.engine==='scratch2-native')roleDelete.hidden=true;
      target.addEventListener('change',()=>{refreshButtons();void edit.invoke('target',target.value)});
      edit.onTargets(renderTargets);await syncAccess();
      unsubscribe=client.subscribe((event:any)=>{if(event.type==='scratch.permissions'&&event.taskId===task.id||event.type==='group.changed'||event.type==='events.reset')void syncAccess().catch(async(error:any)=>{await edit.invoke('restrict',[]);status.textContent='权限同步失败，已暂时停止编辑：'+String(error)})});
      if(task.engine!=='scratch2-native')button('浏览代码与造型 / 拖拽复制',async()=>{
        const catalog=await req('catalog',{id:task.id});const drawer=node('section','',content);drawer.className='oc-scratch-copy-drawer';drawer.style.cssText='position:absolute;inset:0 0 0 55%;z-index:4;background:#fff;border:2px solid #7597ca;padding:12px;overflow:auto';button('关闭代码浏览',()=>drawer.remove(),drawer);node('p','来源只读。人人可以拖拽复制代码和本组造型到已领取的角色；不会改变来源，无需组长权限。',drawer);
        const drop=node('div','拖放目标角色',drawer);drop.style.cssText='position:sticky;top:0;z-index:2;background:white;padding:10px 0;border-bottom:1px solid #ccd';const own=(await edit.invoke('targets')).filter((t:any)=>canEdit(t.name));
        for(const t of own){const destination=node('button',t.name,drop);destination.ondragover=e=>e.preventDefault();destination.ondrop=async e=>{e.preventDefault();try{const source=JSON.parse(e.dataTransfer!.getData('application/openclass-scratch'));const f=await req('source',{id:task.id,key:source.key,target:source.target,kind:source.kind||'script'});await edit.invoke(source.kind==='costume'?'copyCostume':'copyScript',{bytes:await (await client.download(f.fileId)).arrayBuffer(),target:t.name,index:source.index});status.textContent=(source.kind==='costume'?'造型':'代码')+'已复制到 '+t.name}catch(error){status.textContent=String(error)}};}
        for(const group of catalog){node('h4',group.name,drawer);for(const t of group.targets){node('h4',t.name,drawer);const cards:HTMLElement[]=[];if(group.key===info.key&&(!info.assignments[t.name]||info.assignments[t.name]===info.groupId))for(const [index,costume]of (t.costumes||[]).entries()){const card=node('div','造型：'+costume.name,drawer);card.draggable=true;card.style.cssText='padding:10px;background:#dff2ef;cursor:grab';card.ondragstart=e=>e.dataTransfer!.setData('application/openclass-scratch',JSON.stringify({kind:'costume',key:group.key,target:t.name,index}));}t.scripts.forEach((script:any,index:number)=>{const card=node('div','↳ '+script.opcode+' · 代码段 '+(index+1),drawer);cards.push(card);card.dataset.kind='script';card.draggable=true;card.style.cssText='padding:10px;margin:6px;background:#e9e1fa;border-radius:6px;cursor:grab';card.ondragstart=e=>e.dataTransfer!.setData('application/openclass-scratch',JSON.stringify({key:group.key,target:t.name,index}));});if(cards.length)button('查看 '+t.name+' 的积木',async()=>{const file=await req('source',{id:task.id,key:group.key,target:t.name});const h=document.createElement('div');h.style.cssText='position:fixed;left:-20000px;width:1200px;height:800px';document.body.append(h);let f:any;try{f=await frame(h,task.engine);const images=await f.invoke('inspectSource',await (await client.download(file.fileId)).arrayBuffer());images.forEach((src:string,i:number)=>{if(!cards[i])return;const img=new Image();img.src=src;img.draggable=false;img.style.cssText='max-width:100%;height:auto';cards[i].replaceChildren(img)});status.textContent='只读积木已加载，可拖拽代码段复制'}finally{f?.dispose();h.remove()}},drawer);}}
      });
      button('刷新共同工程',async()=>{if(confirm('将重新加载服务器工程。未提交内容请先下载保存，继续吗？')){await draft(draftKey,null);await start()}});
      let ticks=0;timer=setInterval(async()=>{try{for(const target of claims)await req('heartbeat',{id:task.id,target});await syncAccess();if(++ticks%2===0&&!saving){const bytes=await edit.invoke('snapshot');await draft(draftKey,{bytes,title:workTitle,revision:info.workRevision,key:info.key});}}catch(e){await edit.invoke('restrict',[]);status.textContent='编辑权校验失败，已停止编辑：'+String(e)}},10000);
    }
    async function manage(){
      disposeEditor();clearInterval(timer);controls.replaceChildren();content.replaceChildren();content.style.padding='12px';
      const data=await req('submissions',{id:task.id});status.textContent='已提交 '+data.works.filter((w:any)=>w.history.length).length+' 份工程';
      button('刷新作品',manage);button('下载全部ZIP',async()=>{status.textContent='正在打包…';const result=await req('export',{id:task.id});await saveFile(result.fileId,result.name);status.textContent='已交给浏览器下载'});
      button(task.mode==='individual'?'作品保护设置':'共创分工与保护',policy);
      for(const w of data.works){const row=node('section','',content);row.style.cssText='display:inline-flex;flex-direction:column;border:1px solid #b7c6dc;margin:8px;padding:12px;min-width:180px;gap:8px';node('strong',(task.card==='file'?'📄 ':'🐱 ')+(w.displayName||w.name),row);node('span',w.history.length?'最新提交 v'+w.revision:'尚未提交',row);button('打开作品',()=>start(w.key),row);if(w.fileId)button('下载工程',()=>saveFile(w.fileId,w.downloadName||w.name+'.sb3'),row);
        if(task.engine!=='scratch2-native'&&task.card==='thumbnail'&&w.fileId)button('生成缩略图',async()=>{const host=node('div','',row);host.style.cssText='width:480px;height:360px';const f=await frame(host,task.engine);try{await f.invoke('load',await (await client.download(w.fileId)).arrayBuffer());const src=await f.invoke('thumbnail');const img=new Image();img.src=src;img.style.cssText='width:180px;height:135px;object-fit:contain';row.prepend(img)}finally{f.dispose();host.remove()}},row);
      }
      for(const p of data.pending){const row=node('div',p.name+' / '+(p.title||task.title)+' / '+p.studentName+' 待审核 ',content);button('下载待审核工程',()=>saveFile(p.fileId,p.downloadName||p.name+'-待审核.sb3'),row);button('接收提交',async()=>{await req('accept',{id:task.id,submissionId:p.id});await manage()},row);}
      if(!data.works.length)node('p','学生进入后自动打开自己的作品；首次进入使用教师绑定的起始工程。',content);
    }
    async function policy(){
      const current=(await req('list',{})).find((item:any)=>item.id===task.id);if(current)task={...current,collectionKey:task.collectionKey,allowSaveData:task.allowSaveData};
      const roster=await client.request('roster.list',{});const groups=[...new Map(roster.map((m:any)=>[m.groupId,m.groupName])).entries()] as [string,string][];
      content.replaceChildren();controls.replaceChildren();button('返回作品',manage);
      if(task.mode==='teams'){
        node('h3','大组（仅本任务，不改变课堂分组）',content);const inputs:HTMLInputElement[]=[];
        for(const [id,name]of groups){const label=node('label',name+' → ',content);label.style.display='block';const input=document.createElement('input');input.setAttribute('aria-label',name+'所属大组');input.dataset.group=id;input.value=task.teams?.find((x:any)=>x.groupIds.includes(id))?.name||'';inputs.push(input);label.append(input)}
        button('保存大组',async()=>{const names=new Map<string,any>();for(const i of inputs){if(!i.value.trim())continue;const name=i.value.trim();if(!names.has(name))names.set(name,{id:task.teams?.find((x:any)=>x.name===name)?.id||randomId(),name,groupIds:[]});names.get(name).groupIds.push(i.dataset.group)}task=await req('configureTeams',{id:task.id,teams:[...names.values()]});status.textContent='大组已保存'},content);
      }
      const leaders={...task.leaders};if(task.mode!=='individual'){node('h3','各小组组长（可选授予本组角色删除权）',content);for(const [groupId,name]of groups){const row=node('label',name+' ',content);row.style.display='block';const select=document.createElement('select');select.setAttribute('aria-label',name+'组长');select.add(new Option('未指定',''));roster.filter((m:any)=>m.groupId===groupId).forEach((m:any)=>select.add(new Option(m.name,m.id)));select.value=leaders[groupId]||'';select.onchange=()=>leaders[groupId]=select.value;row.append(select);}}
      const openInfo=await req('open',{id:task.id,key:'preview'});node('h3','角色与舞台权限',content);const protectedNames=new Set<string>(task.protected||[]),assignments={...task.assignments};
      for(const target of openInfo.targets){const row=node('div','',content);const label=node('label','保护 '+target.name+' ',row);const check=document.createElement('input');check.type='checkbox';check.checked=protectedNames.has(target.name);check.onchange=()=>check.checked?protectedNames.add(target.name):protectedNames.delete(target.name);label.prepend(check);if(task.mode==='individual')continue;const select=document.createElement('select');select.setAttribute('aria-label',target.name+'负责小组');select.add(new Option('任意小组可领取',''));groups.forEach(([id,name])=>select.add(new Option(name,id)));select.value=assignments[target.name]||'';select.onchange=()=>{assignments[target.name]=select.value};row.append(select);}
      let leaderDelete=task.leaderDelete===true,allowNew=task.allowNew!==false,autoAccept=task.autoAccept!==false;for(const [name,value,set]of [['允许组长删除本组其他成员角色（默认关闭）',leaderDelete,(v:boolean)=>leaderDelete=v],['允许新增角色',allowNew,(v:boolean)=>allowNew=v],['自动接收共创提交',autoAccept,(v:boolean)=>autoAccept=v]] as const){if(task.mode==='individual'&&name!=='允许新增角色')continue;const l=node('label',name,content);l.style.display='block';const c=document.createElement('input');c.type='checkbox';c.checked=value;c.onchange=()=>set(c.checked);l.prepend(c)}
      button('保存权限',async()=>{task=await req('policy',{id:task.id,protected:[...protectedNames],assignments,leaders,leaderDelete,allowNew,autoAccept});status.textContent='权限已保存'},content);
    }
    try{if(teacher&&!key)await manage();else await start(key)}catch(e){status.textContent=String(e)}
  }
  function close(){clearInterval(timer);unsubscribe();unsubscribe=()=>{};disposeEditor();disposeEditor=()=>{};saveBeforeSuspend=async()=>{};dialog?.remove();dialog=undefined;activeTask='';}
  window.addEventListener('pagehide',close);
  return {open,close,async suspend(){try{await saveBeforeSuspend();}finally{close();}},setAvailable(ids:string[]){if(!dialog)return;if(!ids.includes(activeTask)){if(dialog.open)dialog.close();}else if(!dialog.open)openClassroomDialog(dialog);},async convert(blob:Blob,engine:string){if(engine==='scratch2-native')return blob.arrayBuffer();const h=document.createElement('div');h.style.cssText='position:fixed;left:-20000px;width:1024px;height:768px';document.body.append(h);const f=await frame(h,engine);try{await f.invoke('load',await blob.arrayBuffer());return await f.invoke('save')}finally{f.dispose();h.remove()}},preload:(engine:string)=>editor(engine),active:()=>activeTask};
}

