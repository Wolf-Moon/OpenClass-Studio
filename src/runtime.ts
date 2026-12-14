import {applyMediaVolume} from './mediaVolume.js';
import { createComponentSessionState } from './components/sessionState.js';
import { createComponentCapture } from './components/capture.js';
import { mountSlideNavigator, slideNavigatorCSS } from './slideNavigator.js';
import { skinStyle, skinMediaMarkup } from './appearanceSkin.js';
import { applyWidgetSkins } from './widgetSkins.js';
import { createTransitionRenderer } from './transitions/renderer.js';
import { transitionShader } from './transitions/shader.js';
import { advancedPanorama } from './panorama/advancedRuntime.js';
import { mountBackgroundAudio } from './backgroundAudio.js';
import { mountMediaSegment } from './mediaSegment.js';
import { hostDataRuntime } from './hostData.js';
import { componentDataKernel } from './components/data.js';
import { configurePopup, validatePopup } from './popup.js';
import { mountMediaEnd } from './mediaEnd.js';
import {hiddenScrollbarStyle} from './teaching/scrollbars.js';
import {webFitScript} from './teaching/webFit.js';
import {mountVideoSubtitles} from './components/videoSubtitles.js';
import { mountTeachingWidgets } from './teaching/widgetRuntime.js';
import { webFrameLayout } from './teaching/webFrame.js';
import { mountTeachingState } from './teaching/stateRuntime.js';
import { mountPlaybackDrag } from './teaching/dragRuntime.js';
import { dropGeometry } from './teaching/dropRegions.js';
import { mountTextInteractions } from './interactions.js';
import { mountComponents } from './components/runtime.js';
import { mountPanorama } from './panorama/runtime.js';
import { animationKernel } from './animationCore.js';
import { createAnimationPlayer } from './animationPlayer.js';
import { transitionFrames, animateMorph } from './animationTransitions.js';
// Trusted, self-contained classic script. No project data is interpolated into executable code.
export const runtimeScript = `(() => {
  'use strict';
  const componentSessionState=(${createComponentSessionState.toString()})();
  const core=(${animationKernel.toString()})();
  const makePlayer=${createAnimationPlayer.toString()};
  const componentDataKernel=${componentDataKernel.toString()};
  const configurePopup=${configurePopup.toString()};
  const validatePopup=${validatePopup.toString()};
  const mountComponentsRuntime=(a,b,c,d,e,f,g)=>(${mountComponents.toString()})(a,b,c,d,e,f,{...g,readHostVariable:name=>{const data=pageData.get(a);if(!data)return undefined;try{return data.evaluate({variable:name});}catch{return undefined;}}},configurePopup,componentDataKernel,${mountVideoSubtitles.toString()});
  const transitionShader=${transitionShader.toString()};
  const createTransitionRenderer=${createTransitionRenderer.toString()};
  const transitionEffects=createTransitionRenderer(transitionShader);
  let effectPlayer;
  const advancedPanorama=(...args)=>(${advancedPanorama.toString()})(...args,transitionEffects);
  const mountPano=(a,b,c,d,e)=>(${mountPanorama.toString()})(a,b,c,d,{...e,evaluateCondition:expr=>{try{return pageData.get(a.closest('.scene'))?.evaluate(expr)===true;}catch{return false;}}},configurePopup,advancedPanorama,applyMediaVolume,mountSegment);
  const dropGeometry=(${dropGeometry.toString()})();
  const mountDrag=(scene,navigate,announce,teaching)=>(${mountPlaybackDrag.toString()})(scene,navigate,announce,{dropped:id=>teaching?.dropped(id),canDrop:(id,targetId)=>{
    if(teaching?.canDrop(id)===false)return false;
    const node=Array.from(scene.querySelectorAll('[data-object]')).find(n=>n.dataset.object===id);try{return (node?.openclassDropGuards??[]).every(g=>g(targetId));}catch{return false;}
  }},dropGeometry);
  const mountTeaching=${mountTeachingState.toString()};
  let teaching;
  const skinStyle=${skinStyle.toString()};
  const skinMediaMarkup=${skinMediaMarkup.toString()};
  const mountWidgets=(a,b,c)=>{const dispose=(${mountTeachingWidgets.toString()})(a,b,{...c,componentSessionState,refreshData,data:(()=>{const data=pageData.get(a)??hostData.page(JSON.parse(a.dataset.variables??'[]'));pageData.set(a,data);if(!dataHistory.has(a))dataHistory.set(a,[]);queueMicrotask(refreshData);return data;})()},configurePopup,${createComponentCapture.toString()},${JSON.stringify(webFitScript).replace(/</g,'\\u003c')},${JSON.stringify(hiddenScrollbarStyle)},${webFrameLayout.toString()});(${applyWidgetSkins.toString()})(a,b,skinStyle,skinMediaMarkup);return dispose;};
  let disposeWidgets=()=>{};
  const hostData=(${hostDataRuntime.toString()})(componentDataKernel,JSON.parse(document.getElementById('global-variables')?.textContent??'[]'));
  const pageData=new WeakMap(),dataHistory=new WeakMap();
  document.addEventListener('openclass-read-page-state',event=>{const request=event.detail;const scene=Array.from(document.querySelectorAll('.scene')).find(s=>s.dataset.slide===request.slideId);if(!scene)return;const data=pageData.get(scene);request.result=data?{...data.snapshot(),status:'运行状态'}:{...hostData.page(JSON.parse(scene.dataset.variables||'[]')).snapshot(),status:'尚未运行，变量为初始值'};});
  function refreshData(){for(const scene of document.querySelectorAll('.scene')){const data=pageData.get(scene);if(!data)continue;scene.dispatchEvent(new Event('openclass-host-data-changed'));for(const n of scene.querySelectorAll('[data-variable-text]')){try{const value=data.evaluate({variable:n.dataset.variableText}),text=typeof value==='object'?JSON.stringify(value):String(value),parts=n.querySelectorAll('[data-paragraph-text]');if(parts.length)parts.forEach((p,i)=>p.textContent=i?'':text);}catch(e){status.textContent=String(e);}}}}

  const mountEnd=(a,b,c)=>{const data=hostData.page(JSON.parse(a.dataset.variables??'[]'));pageData.set(a,data);dataHistory.set(a,[]);queueMicrotask(refreshData);const command=event=>{event.stopPropagation();const request=event.detail;try{if(request.type==='variableRead')request.result=data.evaluate({variable:request.payload.variable});else if(request.type==='variableUpdate'){data.update({...request.payload,type:'updateData'});refreshData();request.result=true;}else throw Error('未知变量命令');request.handled=true;}catch(e){request.error=String(e);}};a.addEventListener('openclass-data-command',command);const dispose=(${mountMediaEnd.toString()})(a,b,{...c,navigateRelative:type=>{const target=type==='back'?sources.pop():adjacent(type==='previous'?-1:1);if(target!==undefined)show(target);},refreshData,data},configurePopup,applyMediaVolume,mountSegment);return()=>{dispose();a.removeEventListener('openclass-data-command',command);};};
  let disposeEnd=()=>{};
  let disposeDrag=()=>{};
  let disposeComponents=()=>{}, disposeTextInteractions=()=>{};
  const mountText=${mountTextInteractions.toString()};
  const frames=${transitionFrames.toString()};
  const morphObjects=${animateMorph.toString()};
  let player, transitioning=false;
  const restoreSceneState=new WeakMap();
  function captureSceneAppearance(scene){const saved=Array.from(scene.querySelectorAll('*')).map(n=>[n,n.getAttribute('style'),n.hasAttribute('hidden'),n.inert]);return()=>{for(const [n,style,hidden,inert] of saved){if(style===null)n.removeAttribute('style');else n.setAttribute('style',style);n.toggleAttribute('hidden',hidden);n.inert=inert;}};}
  const resources = JSON.parse(document.getElementById('resources').textContent).map(src=>typeof src==='string'&&src.startsWith('./assets/')?new URL(src,document.baseURI).href:src);
  function hydrateResources(root){root.querySelectorAll('[data-resource]').forEach(image => {
    if(image.hasAttribute('src'))return;
    image.src = resources[Number(image.dataset.resource)];
  });root.querySelectorAll('video[data-skin-media]').forEach(v=>{v.muted=true;v.play().catch(()=>{});});}
  document.addEventListener('click',event=>{
    const button=event.target.closest?.('.media-crop-toggle');
    if(!button)return;
    const media=button.previousElementSibling?.querySelector('audio,video');
    if(!media)return;
    event.stopPropagation();
    if(media.paused)void media.play().catch(()=>{status.textContent='媒体播放失败，请检查素材';});
    else media.pause();
  },true);
  const applyMediaVolume=(${applyMediaVolume.toString()});
  function applyMediaSettings(media){
    const volume=Number(media.dataset.volume??1),rate=Number(media.dataset.playbackRate??1);
    applyMediaVolume(media,volume);
    media.defaultPlaybackRate=Number.isFinite(rate)?Math.max(.25,Math.min(4,rate)):1;
    media.playbackRate=media.defaultPlaybackRate;
  }
  document.querySelectorAll('audio[data-volume],video[data-volume]').forEach(applyMediaSettings);
  const mountSegment=${mountMediaSegment.toString()};
  document.querySelectorAll('audio[data-segment],video[data-segment]').forEach(m=>mountSegment(m,JSON.parse(m.dataset.segment??'null')));
  document.querySelectorAll('audio,video').forEach(media=>media.addEventListener('error',()=>{document.getElementById('status').textContent='此浏览器无法播放媒体，请使用兼容编码的文件';}));
  function mountMediaControls(media,host=media.closest('.media-content')??media.parentElement){
    const mode=media.dataset.controls??'always';
    const toggle=host.classList.contains('media-content')?host.nextElementSibling:null;
    const cropToggle=toggle?.classList.contains('media-crop-toggle')?toggle:null;
    if(cropToggle)host=host.parentElement;
    const setVisible=visible=>{media.controls=visible;if(cropToggle)cropToggle.hidden=!visible;};
    if(mode==='always'||mode==='hidden'){setVisible(mode==='always');return;}
    let inside=false,focused=false;
    const sync=()=>{setVisible(inside||focused||(mode==='hover'&&media.paused));};
    host.addEventListener('pointerenter',()=>{inside=true;sync();});
    host.addEventListener('pointerleave',()=>{inside=false;sync();});
    host.addEventListener('focusin',()=>{focused=true;sync();});
    host.addEventListener('focusout',()=>{focused=false;sync();});
    media.addEventListener('play',sync);media.addEventListener('pause',sync);media.addEventListener('ended',sync);sync();
  }
  document.querySelectorAll('audio[data-controls],video[data-controls]').forEach(media=>mountMediaControls(media));
  const backgroundAudio=(${mountBackgroundAudio.toString()})(document, message=>document.getElementById('status').textContent=message);
  const slides = Array.from(document.querySelectorAll('.scene'));
  const singleProjection=slides.length===1&&!!document.getElementById('viewport')?.dataset.projectionToken;
  let preloadTimer, preloadGeneration=0, warmImages=[], finishPreload;
  function cancelPreload(){clearTimeout(preloadTimer);preloadGeneration++;finishPreload?.();finishPreload=undefined;warmImages.forEach(image=>{image.onload=image.onerror=null;image.src='';});warmImages=[];}
  function preloadNext(){
    cancelPreload();
    const nextIndex=adjacent(1);if(nextIndex===undefined)return;
    const generation=preloadGeneration;
    // Yield to current-page layout and input. Only warm the next visible page,
    // sequentially; never create a second panorama WebGL viewer in advance.
    preloadTimer=setTimeout(async()=>{
      const target=slides[nextIndex];
      const sources=new Set(Array.from(target.querySelectorAll('img[data-resource]')).map(n=>resources[Number(n.dataset.resource)]));
      target.querySelectorAll('[data-component]').forEach(n=>{try{const data=JSON.parse(n.dataset.component);const tour=data.values?.tour;if(data.definition?.requiredCapabilities?.includes('panorama.v1')&&tour){const first=tour.scenes.find(s=>s.id===tour.initialSceneId);sources.add(resources[data.panoramaResources?.[first?.assetId]]);}}catch{}});
      let pixels=0;
      for(const src of sources){
        if(generation!==preloadGeneration||pixels>=8*1024*1024)break;
        if(typeof src!=='string'||!src.startsWith('data:image/'))continue;
        const image=new Image();image.decoding='async';warmImages.push(image);
        await new Promise(resolve=>{finishPreload=resolve;image.onload=image.onerror=resolve;image.src=src;});
        if(generation!==preloadGeneration)break;
        finishPreload=undefined;
        pixels+=image.naturalWidth*image.naturalHeight;
        await new Promise(resolve=>setTimeout(resolve,0));
      }
    },350);
  }

  const viewport = document.getElementById('viewport');
  const previous = document.getElementById('previous');
  const next = document.getElementById('next');
  const counter = document.getElementById('counter');
  const fullscreen = document.getElementById('fullscreen');
  const status = document.getElementById('status');
  const stopLoops=document.createElement('button');stopLoops.textContent='停止循环动画';stopLoops.type='button';next.after(stopLoops);stopLoops.addEventListener('click',()=>player?.stopLoops());
  const sequence=slides.map((s,i)=>s.dataset.hidden==='true'?-1:i).filter(i=>i>=0);
  const requestedStart=slides.findIndex(s=>s.dataset.slide===document.body.dataset.startSlide&&s.dataset.hidden!=='true');
  let index = requestedStart>=0?requestedStart:sequence[0]??0, animations=[], revision=0, step=0;
  const slideNavigator=(${mountSlideNavigator.toString()})(slides,resources,counter,()=>index,target=>{sources.push(index);show(target);});
  function adjacent(direction){return direction>0?sequence.find(i=>i>index):sequence.filter(i=>i<index).at(-1);}
  function steps(){return [...new Set(Array.from(slides[index].querySelectorAll('[data-step]')).map(n=>Number(n.dataset.step)).filter(n=>n>0))].sort((a,b)=>a-b);}
  function controls(){stopLoops.hidden=!Array.from(slides[index].querySelectorAll('[data-animations]')).some(n=>{try{return JSON.parse(n.dataset.animations).some(a=>a.repeatForever);}catch{return false;}});previous.disabled=adjacent(-1)===undefined&&step===0&&!player?.canRetreat;next.disabled=adjacent(1)===undefined&&step>=steps().length&&!player?.pending&&!slides[index].querySelector('[data-presentation-control="true"]');}
  function reveal(reset=false){const values=steps(),limit=values[step-1]??0;slides[index].querySelectorAll('[data-step]').forEach(n=>{if(reset)delete n.dataset.interactionHidden;const visible=Number(n.dataset.step)<=limit&&(n.dataset.interactionHidden!==undefined?n.dataset.interactionHidden!=='true':n.dataset.initialHidden!=='true'),was=n.style.visibility==='hidden';n.style.visibility=visible?'':'hidden';n.inert=!visible;if(!reset&&visible&&was&&n.dataset.effect==='fade'&&!motion.checked){const a=n.animate([{opacity:0},{opacity:getComputedStyle(n).opacity}],{duration:Number(n.dataset.revealDuration),easing:'ease-out'});animations.push(a);a.onfinish=()=>{animations=animations.filter(x=>x!==a);};}});controls();}
  function advance(){if(transitioning)return;if(!slides[index].dispatchEvent(new CustomEvent("openclass-presentation-next",{cancelable:true})))return;if(step<steps().length){step++;reveal();if(step>=steps().length){if(player)player.reset();else player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);}}else if((()=>{const data=pageData.get(slides[index]),before=data?.snapshot();if(!player?.advance())return false;const history=dataHistory.get(slides[index])??[];history.push(before);dataHistory.set(slides[index],history);return true;})()){controls();}else{const target=adjacent(1);if(target!==undefined)show(target);}}
  function retreat(){if(transitioning)return;if(player?.retreat()){const data=pageData.get(slides[index]),before=dataHistory.get(slides[index])?.pop();if(data&&before){data.restore(before);refreshData();}controls();return;}if(step>0){player?.dispose();player=undefined;step--;reveal(true);return;}const target=adjacent(-1);if(target!==undefined)show(target);}

  const sources=[];
  const motion=document.getElementById('disable-motion');
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let motionOverridden=false;
  motion.checked=reduced.matches;
  const motionNotice=document.createElement('button');motionNotice.type='button';motionNotice.id='enable-motion';motionNotice.textContent='系统已减少动画 · 开启动画';motion.parentElement.after(motionNotice);
  const syncMotionNotice=()=>{motionNotice.hidden=!reduced.matches||!motion.checked;motion.title=motion.checked?'当前跳过进入动画和翻页效果，取消勾选可恢复':'当前播放进入动画和翻页效果';};
  syncMotionNotice();
  motionNotice.addEventListener('click',()=>{motion.checked=false;motion.dispatchEvent(new Event('change'));});
  function stopAnimation(){effectPlayer?.cancel();effectPlayer=undefined;transitioning=false;revision++;animations.forEach(a=>a.cancel());animations=[];slides.forEach((s,i)=>{s.style.opacity='';s.style.clipPath='';s.style.zIndex='';s.hidden=i!==index;s.inert=i!==index;});}
  motion.addEventListener('change',()=>{motionOverridden=true;syncMotionNotice();stopAnimation();if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);});
  reduced.addEventListener('change',()=>{if(motionOverridden){syncMotionNotice();return;}motion.checked=reduced.matches;syncMotionNotice();stopAnimation();if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);});
  function fit() {
    if (!viewport.clientWidth || !viewport.clientHeight) return;
    for (const scene of slides.filter(s=>!s.hidden)) {
    const width = Number(scene.dataset.width), height = Number(scene.dataset.height);
    const scale = Math.min(viewport.clientWidth / width, viewport.clientHeight / height);
    scene.style.transform = 'scale(' + scale + ')';
    scene.style.left = (viewport.clientWidth - width * scale) / 2 + 'px';
    scene.style.top = (viewport.clientHeight - height * scale) / 2 + 'px';
    }
  }
  const actionPopups=new Set();
  function openPopup(a,sourceObject){
    if(!a||!['media','pagePopup'].includes(a.type))return;if(a.type==='pagePopup'&&!popupSource(a.target??a.targetId))return;try{if(a.popup)validatePopup(a.popup);}catch{return;}
    const modal=document.createElement('dialog');modal.setAttribute('aria-label','课件弹窗');modal.style.cssText='max-width:90vw;max-height:90vh;padding:16px;border-radius:12px;background:white;color:#17233d';
    const host=document.createElement('div');host.style.cssText='position:relative;width:70vw;height:65vh';modal.append(host);document.body.append(modal);modal.showModal();let disposePage,disposeSegment;
    const subtitleCleanup=[];
    const cleanup=()=>{for(const release of subtitleCleanup.splice(0))release();disposePage?.();disposeSegment?.();modal.querySelectorAll('audio,video').forEach(m=>{m.pause();applyMediaVolume(m,0,true);});modal.remove();actionPopups.delete(cleanup);};actionPopups.add(cleanup);
    if(a.type==='pagePopup')disposePage=popupPage(a.target??a.targetId,host);
    else{const src=a.src??resources[a.resource];if(!src||!['data:image/','data:audio/','data:video/'].some(prefix=>src.startsWith(prefix))){cleanup();return;}const tag=src.startsWith('data:image/')?'img':src.startsWith('data:audio/')?'audio':'video';const media=document.createElement(tag);media.src=src;media.style.cssText='width:100%;height:100%;object-fit:contain';if(tag!=='img')media.controls=true;host.append(media);}
    const requestClose=configurePopup(modal,cleanup,a.popup);if(a.type==='media'){
      const player=host.querySelector('audio,video');
      if(player){const source=sourceObject?.querySelector('audio,video');player.dataset.controls=source?.dataset.controls??'always';player.dataset.volume=String(a.popup?.mediaVolume??source?.dataset.volume??1);player.dataset.playbackRate=source?.dataset.playbackRate??'1';applyMediaSettings(player);disposeSegment=mountSegment(player,a.popup?.mediaSegment??JSON.parse(source?.dataset.segment??'null'));mountMediaControls(player,host);}
      if(player?.tagName==='VIDEO')sourceObject?.querySelector('.media-content > video')?.dispatchEvent(new CustomEvent('openclass-subtitle-popup',{detail:{player,host,cleanup:subtitleCleanup}}));
      player?.play().catch(()=>{});
    }modal.oncancel=e=>{if(e.target!==modal)return;e.preventDefault();requestClose();};return cleanup;
  }
  document.addEventListener('openclass-popup',event=>{if(event.target instanceof HTMLElement&&!event.target.closest('[hidden]'))openPopup(event.detail,event.target);});
  function popupSource(id){return slides.find(s=>s.dataset.slide===id) || Array.from(document.querySelectorAll("template[data-popup-slide]")).find(t=>t.dataset.popupSlide===id)?.content.firstElementChild;}
  function popupPage(id,host) {
    const source=popupSource(id);
    if(!source)return;
    const clone=source.cloneNode(true);
    clone.querySelectorAll('audio[data-volume],video[data-volume]').forEach(applyMediaSettings);
    clone.querySelectorAll('audio[data-controls],video[data-controls]').forEach(media=>mountMediaControls(media));
    const segmentDisposers=Array.from(clone.querySelectorAll('audio[data-segment],video[data-segment]')).map(m=>mountSegment(m,JSON.parse(m.dataset.segment??'null')));
    clone.hidden=false;clone.inert=false;clone.removeAttribute('id');
    clone.querySelectorAll('[id]').forEach(n=>n.removeAttribute('id'));
    clone.style.cssText='position:absolute;transform-origin:top left;width:'+source.dataset.width+'px;height:'+source.dataset.height+'px;background:'+(source.style.background || getComputedStyle(source).background)+';';
    host.append(clone);
    hydrateResources(clone);
    const resize=()=>{const scale=Math.min(host.clientWidth/Number(source.dataset.width),host.clientHeight/Number(source.dataset.height));clone.style.transform='scale('+scale+')';};
    resize();const observer=new ResizeObserver(resize);observer.observe(host);
    const p=makePlayer(clone,core);
    const textDispose=mountText(clone,(id,restart)=>p.trigger(id,restart));
    const widgetsDispose=mountWidgets(clone,resources,{trigger:id=>p.trigger(id),navigate:navigateFromPopup});
    const componentsDispose=mountComponentsRuntime(clone,navigateFromPopup,makePlayer,core,mountPano,resources,{triggerAnimation:id=>p.trigger(id),animationRunning:id=>p.isRunning(id),popupPage});
    function navigateFromPopup(id){const i=slides.findIndex(s=>s.dataset.slide===id);if(i>=0){sources.push(index);show(i);}}
    const click=e=>{if(!e.target.closest('[data-component],[data-action],button,a,audio,video,input,select'))p.advance();};
    let remountedCleanup;let disposed=false;const teachingDispose=mountTeaching(clone,()=>{dispose();remountedCleanup=popupPage(id,host);},()=>{});const dragDispose=mountDrag(clone,navigateFromPopup,()=>{},teachingDispose);const endDispose=mountEnd(clone,resources,{trigger:(id,restart)=>p.trigger(id,restart),running:id=>p.isRunning(id),navigate:navigateFromPopup,popupPage,report:()=>{}});
    const clonedAction=event=>{const n=event.target.closest?.('[data-action]');if(n){event.stopPropagation();activate(n);}};clone.addEventListener('click',clonedAction);clone.addEventListener('keydown',event=>{if((event.key==='Enter'||event.key===' ')&&event.target.closest?.('[data-action]')){event.preventDefault();clonedAction(event);}});
    clone.addEventListener('click',click);
    function dispose(){if(disposed)return;disposed=true;observer.disconnect();textDispose();componentsDispose();widgetsDispose();dragDispose();teachingDispose.dispose();endDispose();segmentDisposers.forEach(fn=>fn());p.dispose();clone.querySelectorAll('audio,video').forEach(m=>m.pause());clone.remove();}
    return ()=>{dispose();remountedCleanup?.();};
  }
  function show(target,initial=false) {
    if(singleProjection&&!initial)return;
    slideNavigator.close();
    cancelPreload();
    let oldEffectFrame;
    if(!initial&&target!==index&&!motion.checked&&slides[target]?.dataset.transition==='effect') { oldEffectFrame=transitionEffects.snapshot(slides[index]);oldEffectFrame.catch(()=>{}); }
    for(const cleanup of [...actionPopups])cleanup();
    const keepNavigationFocus=document.activeElement===previous||document.activeElement===next;
    const focusCurrent=()=>{if(!keepNavigationFocus) slides[index].focus({preventScroll:true});};
    slides[index].querySelectorAll('audio,video').forEach(media=>{if(media.dataset.backgroundAudio!=='true')media.pause();});
    const outgoingAppearance=captureSceneAppearance(slides[index]);
    disposeEnd();disposeWidgets();disposeDrag();teaching?.dispose();teaching=undefined;disposeTextInteractions();disposeComponents();player?.dispose(true);player=undefined;
    restoreSceneState.set(slides[index],captureSceneAppearance(slides[index]));outgoingAppearance();const before=index;stopAnimation();
    index = Math.max(0, Math.min(slides.length - 1, target));
    restoreSceneState.get(slides[index])?.();restoreSceneState.delete(slides[index]);
    hydrateResources(slides[index]);
    backgroundAudio.enter(slides[index]);
    slides.forEach((scene, i) => { scene.hidden = i !== index; scene.inert = i !== index; });
    step=0;reveal(true);
    // Apply entrance visibility before DOM transitions or effect snapshots, without starting timers.
    player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls,true);
    counter.textContent = (sequence.includes(index)?String(sequence.indexOf(index)+1):'隐藏页') + ' / ' + sequence.length;
    document.title = slides[index].getAttribute('aria-label') + ' — OpenClass';
    fit();
    document.querySelectorAll('[data-action]').forEach(n=>{const a=JSON.parse(n.dataset.action);const disabled=a.type==='back'&&!sources.length||a.type==='previous'&&adjacent(-1)===undefined||a.type==='next'&&adjacent(1)===undefined;n.setAttribute('aria-disabled',String(disabled));n.title=disabled?'当前没有可用的跳转目标':'';});
    if(!initial&&index!==before) focusCurrent();
    const begin=()=>{disposeEnd=mountEnd(slides[index],resources,{trigger:(id,restart)=>{if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);return player.trigger(id,restart);},running:id=>player?.isRunning(id)??false,navigate:id=>{const target=slides.findIndex(s=>s.dataset.slide===id);if(target>=0){sources.push(index);show(target);}},popupPage,report:s=>status.textContent=s});disposeWidgets=mountWidgets(slides[index],resources,{trigger:id=>{if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);return player.trigger(id);},navigate:id=>{const target=slides.findIndex(s=>s.dataset.slide===id);if(target>=0){sources.push(index);show(target);}}});teaching=mountTeaching(slides[index],()=>show(index,true),s=>status.textContent=s);disposeDrag=mountDrag(slides[index],id=>{const target=slides.findIndex(s=>s.dataset.slide===id);if(target>=0){sources.push(index);show(target);}},s=>status.textContent=s,teaching);disposeTextInteractions=mountText(slides[index],(id,restart)=>{if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);return player.trigger(id,restart);});disposeComponents=mountComponentsRuntime(slides[index],id=>{const target=slides.findIndex(s=>s.dataset.slide===id);if(target>=0){sources.push(index);show(target);}},makePlayer,core,mountPano,resources,{triggerAnimation:id=>{if(!player)player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);return player.trigger(id);},animationRunning:id=>player?.isRunning(id)??false,popupPage});if(!steps().length&&document.body.dataset.capture!=='true')player.reset();controls();};
    const kind=slides[index].dataset.transition;
    if(!initial&&index!==before&&kind!=='none'&&!motion.checked){
      transitioning=true;const token=revision,old=slides[before],current=slides[index];old.hidden=false;old.inert=true;current.inert=true;old.style.zIndex=kind==='uncover'?'1':'0';current.style.zIndex=kind==='uncover'?'0':'1';fit();
      if(kind==='effect'){
        const done=()=>{if(token===revision){old.hidden=true;old.style.zIndex='';current.style.zIndex='';current.inert=false;current.style.opacity='';transitioning=false;effectPlayer=undefined;begin();focusCurrent();}};
        effectPlayer=transitionEffects.play(current.parentElement,oldEffectFrame||transitionEffects.snapshot(old),transitionEffects.snapshot(current),JSON.parse(current.dataset.effectTransition),Number(current.dataset.duration),current,p=>core.ease(JSON.parse(current.dataset.easing||'{"type":"linear"}'),p));
        current.style.opacity='0';
        const active=effectPlayer;
        active.finished.then(()=>{if(token!==revision)return;if(active.failure){status.textContent='使用兼容淡入淡出：'+active.failure;const a=current.animate([{opacity:0},{opacity:1}],{duration:300});animations=[a];a.onfinish=done;}else done();});
      }else{
      const f=frames(kind,current.dataset.direction,current.style.transform,core,JSON.parse(current.dataset.easing||'{"type":"linear"}'),JSON.parse(current.dataset.customTransition||'null'));
      const options={duration:Number(current.dataset.duration),easing:'linear'};
      const outgoing=old.animate(f.outgoing,options),incoming=current.animate(f.incoming,options);animations=[outgoing,incoming];
      if(kind==='morph')animations.push(...morphObjects(old,current,f.incoming,options));
      incoming.onfinish=()=>{if(token===revision){old.hidden=true;old.style.zIndex='';current.style.zIndex='';current.inert=false;animations=[];transitioning=false;begin();focusCurrent();}};
      }
    }else begin();
    preloadNext();
  }

  function activate(node){const a=JSON.parse(node.dataset.action);if(node.getAttribute('aria-disabled')==='true')return;
    if(a.type==='page'){const target=slides.findIndex(s=>s.dataset.slide===a.target);if(target>=0){sources.push(index);show(target);slides[index].focus({preventScroll:true});}}
    if(a.type==='media'||a.type==='pagePopup')openPopup(a);
    if(a.type==='back'&&sources.length){show(sources.pop());slides[index].focus({preventScroll:true});}
    if(a.type==='previous'&&adjacent(-1)!==undefined)show(adjacent(-1));if(a.type==='next'&&adjacent(1)!==undefined)show(adjacent(1));
    if(!singleProjection&&a.type==='url'&&['https:','http:'].includes(new URL(a.url).protocol))window.open(a.url,'_blank','noopener,noreferrer');
  }
  document.querySelectorAll('[data-action]').forEach(node=>{node.addEventListener('click',e=>{e.stopPropagation();activate(node);});node.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();e.stopPropagation();activate(node);}});});
  previous.addEventListener('click', retreat);
  next.addEventListener('click', advance);
  document.addEventListener('openclass-presentation-control-change',controls);
  viewport.addEventListener('click',event=>{if(!event.target.closest?.('[data-teaching-widget],[data-teaching-click],[data-playback-drag],[data-component],[data-action],audio,video,input,select,textarea,button,a'))advance();});
  // Standard USB/Bluetooth presentation remotes emit PageUp/PageDown. Capture
  // before component handlers, but preserve typing and embedded app ownership.
  document.addEventListener('keydown', event => {
    if (!['PageDown','PageUp'].includes(event.key) || event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.target.closest?.('input,select,textarea,[contenteditable=true],dialog')) return;
    event.preventDefault(); event.stopPropagation();
    if (!event.repeat) (event.key==='PageDown'?advance:retreat)();
  }, true);
  document.addEventListener('keydown', (event) => {
    if (event.repeat || event.altKey || event.ctrlKey || event.metaKey || event.isComposing || event.target.closest?.('input,select,textarea,audio,video,[contenteditable=true],dialog')) return;
    // Preserve Space/Enter activation for focused buttons (including fullscreen).
    if (event.key === ' ' && event.target instanceof HTMLButtonElement) return;
    let target;
    if (event.key === 'ArrowRight' || event.key === 'ArrowDown' || event.key === ' ') {event.preventDefault();advance();return;}
    if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') {event.preventDefault();retreat();return;}
    if (event.key === 'Home') target = sequence[0];
    if (event.key === 'End') target = sequence.at(-1);
    if (target !== undefined) { event.preventDefault(); show(target); }
    if (event.key === 'Escape' && document.fullscreenElement) {
      document.exitFullscreen().catch(() => { status.textContent = '请使用浏览器菜单退出全屏'; });
    }
  });
  fullscreen.hidden = !document.fullscreenEnabled;
  let hostedFullscreen = false;
  addEventListener('message', event => {
    if (window.parent !== window && event.source === window.parent && event.data?.channel === 'openclass-playback-fullscreen') {
      hostedFullscreen = event.data.active === true;
      fullscreen.textContent = hostedFullscreen || document.fullscreenElement ? '退出全屏' : '全屏';
    }
  });
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else if (hostedFullscreen) window.parent.postMessage({channel:'openclass-playback-fullscreen-exit'}, '*');
      else await document.documentElement.requestFullscreen();
      status.textContent = '';
    } catch { status.textContent = '无法进入全屏，可使用浏览器全屏菜单'; }
  });
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = hostedFullscreen || document.fullscreenElement ? '退出全屏' : '全屏';
    fit();
  });
  addEventListener('resize', fit);
  new ResizeObserver(fit).observe(viewport);
  const ensurePreview=()=>{if(!player){step=steps().length;reveal(true);player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);}};
  window.openclassPlayback={page:id=>{const i=slides.findIndex(s=>s.dataset.slide===id);if(i>=0)show(i,true);},transitionTo:id=>{const i=slides.findIndex(s=>s.dataset.slide===id);if(i>=0)show(i);},seek:t=>{if(effectPlayer){effectPlayer.pause();effectPlayer.seek(t);return;}ensurePreview();player.seek(t);},play:()=>{if(effectPlayer){effectPlayer.play();return;}ensurePreview();player.play();},pause:()=>{effectPlayer?.pause();player?.pause();},stop:()=>{player?.dispose();player=makePlayer(slides[index],core,s=>status.textContent=s,()=>motion.checked,controls);player.pause();player.dispose();},duration:()=>effectPlayer?.duration??player?.duration??0,position:()=>effectPlayer?.position??player?.position??0};
  show(index,true);
  if(document.body.dataset.capture==='true')document.addEventListener('openclass-capture-start',()=>player?.reset(),{once:true});
})();`;

export const runtimeCSS = slideNavigatorCSS + `html,body{margin:0;width:100%;height:100%;overflow:hidden;background:#151c2c;color:#fff;font-family:Arial,"Microsoft YaHei",sans-serif}#viewport{position:absolute;inset:0 0 48px;overflow:hidden}#viewport .scene{position:absolute;outline:none}#viewport .scene[hidden]{display:none}.navigation{position:absolute;bottom:0;left:0;right:0;height:48px;display:flex;align-items:center;justify-content:center;gap:12px;background:#151c2c}.navigation button{font:inherit;font-size:14px;color:#fff;background:#283752;border:1px solid #72829e;border-radius:5px;padding:5px 10px;cursor:pointer}.navigation button:disabled{opacity:.4;cursor:default}.navigation button:focus-visible{outline:2px solid #fff;outline-offset:2px}.object[role=button]{cursor:pointer}.object[role=button]:focus-visible{outline:4px solid #f59e0b;outline-offset:3px}.motion-control{font-size:12px}#counter{min-width:58px;text-align:center;font-size:14px}#status{position:absolute;bottom:50px;background:#151c2c;color:#fff;font-size:14px}#status:empty{display:none}`;
