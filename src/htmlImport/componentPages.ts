import {literalDocuments} from './scriptText';
export function parseHTML(html:string){return new DOMParser().parseFromString(html,'text/html');}
export function serialize(doc:Document){
  const serializer = new XMLSerializer();
  return Array.from(doc.childNodes,n=>n===doc.documentElement?doc.documentElement.outerHTML:serializer.serializeToString(n)).join('');
}
export function embeddedPages(html:string){
  const doc=parseHTML(html);
  const out:{html:string; replace:(value:string)=>string}[]=[];
  for(const frame of doc.querySelectorAll('iframe[srcdoc]')){
    out.push({html:frame.getAttribute('srcdoc')!,replace(value){frame.setAttribute('srcdoc',value);return serialize(doc);}});
  }
  for(const script of doc.querySelectorAll('script:not([src])')){
    if(script.matches('[data-openclass-stages],[data-openclass-stage-player],[data-openclass-visual-text]'))continue;
    const source=script.textContent||'';
    if(/^text\/(?:html|template)$/i.test(script.getAttribute('type')||'')){
      out.push({html:source,replace(value){
        if(/<\/script[\s>]/i.test(value))throw Error('此模板位于脚本标签内，内容不能包含结束脚本标签。');
        script.textContent=value;return serialize(doc);
      }});
      continue;
    }
    for(const item of literalDocuments(source)){
      out.push({html:item.html,replace(value){
        const literal=JSON.stringify(value).replace(/</g,'\\u003c').replace(/\u2028/g,'\\u2028').replace(/\u2029/g,'\\u2029');
        script.textContent=source.slice(0,item.start)+literal+source.slice(item.end);
        return serialize(doc);
      }});
    }
  }
  return out;
}
export function pageTitle(html:string){
  const doc=parseHTML(html);
  return (doc.title||doc.querySelector('h1,h2')?.textContent||'').trim().slice(0,80);
}

