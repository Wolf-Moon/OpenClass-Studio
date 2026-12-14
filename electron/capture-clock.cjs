// Only installed in an isolated, opt-in fast export window. Never affects the editor or saved HTML.
exports.installCaptureClock=function installCaptureClock(speed){
 const now=performance.now.bind(performance),origin=now();
 Object.defineProperty(performance,'now',{value:()=>origin+(now()-origin)*speed});
 const raf=window.requestAnimationFrame.bind(window);
 window.requestAnimationFrame=callback=>raf(time=>callback(origin+(time-origin)*speed));
 const timeout=window.setTimeout.bind(window),interval=window.setInterval.bind(window);
 window.setTimeout=(callback,delay,...args)=>timeout(callback,Number(delay||0)/speed,...args);
 window.setInterval=(callback,delay,...args)=>interval(callback,Number(delay||0)/speed,...args);
 const dateNow=Date.now.bind(Date),dateOrigin=dateNow();Date.now=()=>dateOrigin+(dateNow()-dateOrigin)*speed;
 for(const key of ['playbackRate','defaultPlaybackRate']){
  const descriptor=Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype,key);
  Object.defineProperty(HTMLMediaElement.prototype,key,{...descriptor,get(){return descriptor.get.call(this)/speed;},set(value){descriptor.set.call(this,Number(value)*speed);}});
 }
 // Native defaults are still 1; initialize every new media node once, before its first play.
 const scaledAnimations=new WeakSet();
 const scaleAnimation=a=>{if(!scaledAnimations.has(a)){scaledAnimations.add(a);a.updatePlaybackRate(a.playbackRate*speed);}return a;};
 const animate=Element.prototype.animate;
 Element.prototype.animate=function(...args){return scaleAnimation(animate.apply(this,args));};
 document.addEventListener('openclass-capture-start',()=>queueMicrotask(()=>document.getAnimations().forEach(scaleAnimation)));
 const initialized=new WeakSet(),nativePlay=HTMLMediaElement.prototype.play;
 HTMLMediaElement.prototype.play=function(){
  if(!initialized.has(this)){
   initialized.add(this);
   // applyMediaSettings already sets a logical rate on OpenClass native media.
   if(!this.dataset.playbackRate)this.playbackRate=1;
   this.preservesPitch=true;
  }
  return nativePlay.call(this);
 };
};
