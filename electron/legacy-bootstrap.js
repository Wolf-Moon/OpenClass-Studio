/* Only loaded by compatibility exports. Keep this bootstrap ES5 syntax. */
(function () {
  var w = window;
  // Local blob URLs may be treated as cross-origin WebGL textures by older engines.
  // Read the already-loaded panorama bytes directly; never weaken browser security.
  w.__openclassLegacyPanoramaImage=function(image,blob){var reader=new FileReader();reader.onload=function(){image.src=reader.result;};reader.onerror=function(){if(image.onerror)image.onerror(new Event('error'));};reader.readAsDataURL(blob);};
  if(!w.DOMMatrix&&(w.WebKitCSSMatrix||w.MSCSSMatrix))w.DOMMatrix=w.WebKitCSSMatrix||w.MSCSSMatrix;
  if(w.HTMLImageElement)add(HTMLImageElement.prototype,'decode',function(){var image=this;return new Promise(function(resolve,reject){if(image.complete){if(image.naturalWidth)resolve();else reject(Error('图片加载失败'));return;}var cleanup=function(){image.removeEventListener('load',loaded);image.removeEventListener('error',failed);},loaded=function(){cleanup();resolve();},failed=function(){cleanup();reject(Error('图片加载失败'));};image.addEventListener('load',loaded);image.addEventListener('error',failed);});});
  w.__openclassLegacySplitPipes=function(s){s=String(s);var result=[''];for(var i=0;i<s.length;i++){if(s[i]==='|'&&(i===0||s[i-1]!=='\\'))result.push('');else result[result.length-1]+=s[i];}return result;};
  function add(o, k, f) { if (!o[k]) Object.defineProperty(o, k, { configurable: true, writable: true, value: f }); }
  if(!('inset' in document.documentElement.style))Object.defineProperty(CSSStyleDeclaration.prototype,'inset',{configurable:true,get:function(){return [this.top,this.right,this.bottom,this.left].join(' ');},set:function(value){var parts=String(value).trim().match(/calc\([^)]*\)|var\([^)]*\)|\S+/g)||[];this.top=parts[0]||'';this.right=parts[1]||parts[0]||'';this.bottom=parts[2]||parts[0]||'';this.left=parts[3]||parts[1]||parts[0]||'';}});
  add(w, 'queueMicrotask', function (f) { Promise.resolve().then(f).catch(function(e){setTimeout(function(){throw e;},0);}); });
  add(Object, 'hasOwn', function(o,k){return Object.prototype.hasOwnProperty.call(o,k);});
  add(Object, 'entries', function(o){return Object.keys(o).map(function(k){return [k,o[k]];});});
  add(Object, 'values', function(o){return Object.keys(o).map(function(k){return o[k];});});
  add(Object, 'fromEntries', function(xs){var o={};Array.from(xs).forEach(function(x){Object.defineProperty(o,x[0],{value:x[1],enumerable:true,writable:true,configurable:true});});return o;});
  add(Array.prototype, 'includes', function(v,n){for(var i=(n||0)<0?Math.max(0,this.length+n):n||0;i<this.length;i++)if(this[i]===v||(this[i]!==this[i]&&v!==v))return true;return false;});
  add(Array.prototype, 'at', function(n){n=Math.trunc(n)||0;return this[n<0?this.length+n:n];});
  add(String.prototype, 'at', Array.prototype.at);
  add(Array.prototype, 'flat', function(n){n=n===undefined?1:Math.max(0,Math.trunc(n));return this.reduce(function(a,x){return a.concat(Array.isArray(x)&&n?x.flat(n-1):[x]);},[]);});
  add(Array.prototype, 'flatMap', function(f,t){return this.map(f,t).flat();});
  add(String.prototype, 'replaceAll', function(search,replacement){if(search instanceof RegExp){if(!search.global)throw TypeError('replaceAll requires global regex');return this.replace(search,replacement);}return this.replace(new RegExp(String(search).replace(/[.*+?^${}()|[\]\\]/g,'\\$&'),'g'),replacement);});
  add(String.prototype, 'matchAll', function(re){var r=new RegExp(re.source,re.flags),s=String(this),m;r.lastIndex=re.lastIndex;var it={next:function(){m=r.exec(s);if(m&&m[0]==='')r.lastIndex++;return {value:m,done:!m};}};it[Symbol.iterator]=function(){return this;};return it;});
  add(Promise.prototype, 'finally', function(f){var P=this.constructor;return this.then(function(v){return P.resolve(f()).then(function(){return v;});},function(e){return P.resolve(f()).then(function(){throw e;});});});
  add(Promise, 'allSettled', function(xs){return Promise.all(Array.from(xs).map(function(x){return Promise.resolve(x).then(function(v){return {status:'fulfilled',value:v};},function(e){return {status:'rejected',reason:e};});}));});
  add(w, 'structuredClone', function clone(v,seen){if(v===null||typeof v!=='object')return v;seen=seen||new Map();if(seen.has(v))return seen.get(v);if(v instanceof Date)return new Date(v);if(v instanceof ArrayBuffer)return v.slice(0);if(ArrayBuffer.isView(v))return new v.constructor(v);var r=v instanceof Map?new Map():v instanceof Set?new Set():Array.isArray(v)?[]:{};seen.set(v,r);if(v instanceof Map)v.forEach(function(x,k){r.set(clone(k,seen),clone(x,seen));});else if(v instanceof Set)v.forEach(function(x){r.add(clone(x,seen));});else Object.keys(v).forEach(function(k){Object.defineProperty(r,k,{value:clone(v[k],seen),enumerable:true,writable:true,configurable:true});});return r;});
  if(w.NodeList)add(NodeList.prototype,'forEach',Array.prototype.forEach);
  if(w.Element){
    add(Element.prototype,'matches',Element.prototype.msMatchesSelector||Element.prototype.webkitMatchesSelector);
    add(Element.prototype,'closest',function(s){var n=this;while(n&&n.nodeType===1){if(n.matches(s))return n;n=n.parentElement;}return null;});
    add(Element.prototype,'append',function(){for(var i=0;i<arguments.length;i++)this.appendChild(arguments[i] instanceof Node?arguments[i]:document.createTextNode(String(arguments[i])));});
    add(Element.prototype,'prepend',function(){for(var i=arguments.length-1;i>=0;i--)this.insertBefore(arguments[i] instanceof Node?arguments[i]:document.createTextNode(String(arguments[i])),this.firstChild);});
    add(Element.prototype,'replaceChildren',function(){while(this.firstChild)this.removeChild(this.firstChild);this.append.apply(this,arguments);});
    add(Element.prototype,'after',function(){if(!this.parentNode)return;var ref=this.nextSibling;for(var i=0;i<arguments.length;i++)this.parentNode.insertBefore(arguments[i] instanceof Node?arguments[i]:document.createTextNode(String(arguments[i])),ref);});
    add(Element.prototype,'before',function(){if(!this.parentNode)return;for(var i=0;i<arguments.length;i++)this.parentNode.insertBefore(arguments[i] instanceof Node?arguments[i]:document.createTextNode(String(arguments[i])),this);});
    add(Element.prototype,'remove',function(){if(this.parentNode)this.parentNode.removeChild(this);});
    add(Element.prototype,'toggleAttribute',function(k,f){var on=arguments.length>1?!!f:!this.hasAttribute(k);if(on)this.setAttribute(k,'');else this.removeAttribute(k);return on;});
  }
  if(!('isConnected' in Node.prototype))Object.defineProperty(Node.prototype,'isConnected',{get:function(){return document.documentElement.contains(this);}});
  if(!w.CSS)w.CSS={};add(w.CSS,'escape',function(s){return String(s).replace(/(^-?\d)|[^a-zA-Z0-9_-]/g,function(c){return '\\'+c.charCodeAt(0).toString(16)+' ';});});
  if(w.MediaQueryList){add(MediaQueryList.prototype,'addEventListener',function(t,f){if(t==='change')this.addListener(f);});add(MediaQueryList.prototype,'removeEventListener',function(t,f){if(t==='change')this.removeListener(f);});}
  if(!w.ResizeObserver)w.ResizeObserver=function(f){var items=new Map(),timer;this.observe=function(n){items.set(n,'');if(!timer)timer=setInterval(function(){var changed=[];items.forEach(function(old,n){var b=n.getBoundingClientRect(),key=b.width+','+b.height;if(key!==old){items.set(n,key);changed.push({target:n,contentRect:b});}});if(changed.length)f(changed);},150);};this.unobserve=function(n){items.delete(n);if(!items.size)this.disconnect();};this.disconnect=function(){clearInterval(timer);timer=0;items.clear();};};
  if(!w.IntersectionObserver)w.IntersectionObserver=function(f){this.observe=function(n){f([{target:n,isIntersecting:true,intersectionRatio:1}]);};this.unobserve=this.disconnect=function(){};};
  // Dialog fallback supplies an overlay and restores focus; native implementations are untouched.
  if(!document.createElement('dialog').showModal){
    var stack=[],previous=new Map();
    add(Element.prototype,'showModal',function(){if(this.tagName!=='DIALOG')return;previous.set(this,document.activeElement);this.setAttribute('open','');this.setAttribute('role','dialog');this.setAttribute('aria-modal','true');this.style.zIndex=String(10000+stack.length*2);stack.push(this);this.tabIndex=-1;this.focus();});
    add(Element.prototype,'close',function(v){if(this.tagName!=='DIALOG')return;this.returnValue=v||'';this.removeAttribute('open');var i=stack.indexOf(this);if(i>=0)stack.splice(i,1);this.dispatchEvent(new Event('close'));var prior=previous.get(this);if(prior&&prior.focus)prior.focus();previous.delete(this);});
    document.addEventListener('keydown',function(e){var top=stack[stack.length-1];if(!top||!top.isConnected)return;if(e.key==='Escape'||e.key==='Esc'){var event=new Event('cancel',{cancelable:true});if(top.dispatchEvent(event))top.close();e.preventDefault();}if(e.key==='Tab'){var all=top.querySelectorAll('button,input,select,textarea,a[href],[tabindex="0"]');if(!all.length){e.preventDefault();top.focus();}else if(e.shiftKey&&(document.activeElement===all[0]||document.activeElement===top)){e.preventDefault();all[all.length-1].focus();}else if(!e.shiftKey&&document.activeElement===all[all.length-1]){e.preventDefault();all[0].focus();}}},true);
    document.addEventListener('click',function(e){var top=stack[stack.length-1];if(top&&top.isConnected&&!top.contains(e.target)){e.preventDefault();e.stopImmediatePropagation();}},true);
    var style=document.createElement('style');style.textContent='dialog:not([open]){display:none!important}dialog[open]{display:block;position:fixed;top:10%;left:10%;margin:auto;box-shadow:0 0 0 100vmax rgba(0,0,0,.45)}';document.head.appendChild(style);
  }
  // No WAAPI: retain ordering and timing, but show the final visual state instead of interpolation.
  if(!Element.prototype.animate)Element.prototype.animate=function(frames,opts){var el=this,cancelled=false,finish,resolve;opts=typeof opts==='number'?{duration:opts}:opts||{};var finished=new Promise(function(r){resolve=r;});var timer=setTimeout(function(){if(cancelled)return;var last=Array.isArray(frames)?frames[frames.length-1]:frames;Object.keys(last||{}).forEach(function(k){if(k!=='offset'&&k!=='easing'&&k!=='composite'){var v=last[k];el.style[k]=Array.isArray(v)?v[v.length-1]:v;}});resolve();if(finish)finish();},(opts.delay||0)+(opts.duration||0));return {finished:finished,cancel:function(){cancelled=true;clearTimeout(timer);resolve();},finish:function(){clearTimeout(timer);resolve();},pause:function(){},play:function(){},set onfinish(f){finish=f;}};};
  // Partial WAAPI implementations expose animate(), but omit getAnimations / finished.
  if(!Element.prototype.getAnimations){
    var tracked=new WeakMap(),animate=Element.prototype.animate;
    Element.prototype.animate=function(){var animation=animate.apply(this,arguments),list=tracked.get(this)||[];list.push(animation);tracked.set(this,list);
      if(!animation.finished){var resolve;var finished=new Promise(function(r){resolve=r;});Object.defineProperty(animation,'finished',{value:finished,configurable:true});if(animation.addEventListener){animation.addEventListener('finish',resolve);animation.addEventListener('cancel',resolve);}var cancel=animation.cancel;animation.cancel=function(){cancel.apply(animation,arguments);resolve();};}
      return animation;
    };
    Element.prototype.getAnimations=function(options){var result=(tracked.get(this)||[]).filter(function(a){return a.playState!=='idle';});if(options&&options.subtree)Array.prototype.forEach.call(this.querySelectorAll('*'),function(el){result=result.concat((tracked.get(el)||[]).filter(function(a){return a.playState!=='idle';}));});return result;};
  }
  if(!w.CSS.supports||!w.CSS.supports('selector(:has(*))')){var css=document.createElement('style');css.textContent='.scene[hidden]{display:none!important}.media-content>video:first-child{height:100%}';document.head.appendChild(css);}
  w.__openclassCompatibilityMode=true;
})();
