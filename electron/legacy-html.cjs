const fs = require('node:fs');
const path = require('node:path');
const ts = require('./vendor/typescript-legacy/typescript.cjs');
const bootstrap = fs.readFileSync(path.join(__dirname,'legacy-bootstrap.js'),'utf8');
function legacyCSS(css){
 return css.replace(/(^|[;{])\s*inset\s*:\s*([^;}]+)/gi,function(full,prefix,value){
  const important=/\s*!important\s*$/i.test(value)?' !important':'';value=value.replace(/\s*!important\s*$/i,'').trim();
  const parts=[];let depth=0,start=0;for(let i=0;i<=value.length;i++){const c=value[i];if(c==='(')depth++;if(c===')')depth--;if(i===value.length||(/\s/.test(c)&&depth===0)){if(i>start)parts.push(value.slice(start,i));start=i+1;}}
  if(!parts.length||parts.length>4||depth!==0||value.includes('${'))return full;
  const edges=[parts[0],parts[1]||parts[0],parts[2]||parts[0],parts[3]||parts[1]||parts[0]];
  return prefix+['top','right','bottom','left'].map((key,i)=>key+':'+edges[i]+important).join(';');
 });
}
function createLegacyConverter() {
 const report={version:1,target:'ES2015 / EdgeHTML and older Chromium (experimental)',scripts:0,embeddedPages:0,warnings:[]};
 const cache=new Map();
 function legacySyntax(context){return root=>{const visit=node=>{if(ts.isStringLiteral(node)){const value=legacyCSS(node.text);if(value!==node.text)return ts.factory.createStringLiteral(value);}if(ts.isNoSubstitutionTemplateLiteral(node)){const value=legacyCSS(node.text);if(value!==node.text)return ts.factory.createNoSubstitutionTemplateLiteral(value);}if(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)&&node.expression.name.text==='split'&&node.arguments.length===1&&ts.isRegularExpressionLiteral(node.arguments[0])&&node.arguments[0].text===String.raw`/(?<!\\)\|/`)return ts.factory.createCallExpression(ts.factory.createIdentifier('__openclassLegacySplitPipes'),undefined,[ts.visitNode(node.expression.expression,visit)]);if(ts.isRegularExpressionLiteral(node)&&(/\(\?<|\\p\{|\/[a-z]*s[a-z]*$/.test(node.text)))throw Error('兼容模式不支持此正则表达式：'+node.text.slice(0,100));return ts.visitEachChild(node,visit,context);};return ts.visitNode(root,visit);};}

 function script(source,label){
  // Pannellum 2.5.7's XMP loader uses a file-origin blob URL for the decoded image.
  // Only change this known vendor path in compatibility exports.
  source=source.replace('P.src=E.URL.createObjectURL(a)','window.__openclassLegacyPanoramaImage(P,a)');
  const result=ts.transpileModule(source,{fileName:'courseware.js',reportDiagnostics:true,transformers:{before:[legacySyntax]},compilerOptions:{target:ts.ScriptTarget.ES2015,module:ts.ModuleKind.None,allowJs:true,downlevelIteration:true,removeComments:false}});
  const errors=(result.diagnostics||[]).filter(d=>d.category===ts.DiagnosticCategory.Error);
  if(errors.length)throw Error('兼容转换失败（'+label+'）：'+ts.flattenDiagnosticMessageText(errors[0].messageText,' '));
  report.scripts++;
  return result.outputText.replace(/<\/script/gi,'<\\/script');
 }
 function html(source,depth=0){
  if(depth>12)throw Error('嵌入网页层级过深，兼容导出已停止');
  source=source.replace(/data:text\/html(?:;charset=[\w-]+)?;base64,([a-z0-9+/]+={0,2})/gi,(full,data)=>{
   if(cache.has(full))return cache.get(full);
   report.embeddedPages++;
   const result='data:text/html;base64,'+Buffer.from(html(Buffer.from(data,'base64').toString('utf8'),depth+1),'utf8').toString('base64');cache.set(full,result);return result;
  });
  source=source.replace(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi,(full,attrs,body)=>{
   const type=attrs.match(/\btype\s*=\s*["']([^"']+)/i)?.[1]?.toLowerCase();
   if(type&& !['text/javascript','application/javascript','module'].includes(type))return full;
   if(/\bsrc\s*=/i.test(attrs)){report.warnings.push('外链脚本未转换，仍取决于其自身兼容性');return full;}
   if(type==='module')throw Error('嵌入网页包含模块脚本，当前兼容模式不支持自动转换模块依赖；请使用标准导出或替换该网页');
   if(!body.trim())return full;
   return '<script'+attrs+'>'+script(body,'第'+(report.scripts+1)+'段脚本')+'</script>';
  });
  source=source.replace(/<style\b([^>]*)>([\s\S]*?)<\/style\s*>/gi,(_,attrs,css)=>'<style'+attrs+'>'+legacyCSS(css)+'</style>');
  source=source.replace(/(<[^>]+\sstyle\s*=\s*)(["'])([\s\S]*?)\2/gi,(_,prefix,quote,css)=>prefix+quote+legacyCSS(css)+quote);
  // The bootstrap must run before any converted script (including nested HTML pages).
  const boot='<script data-openclass-legacy="1">'+bootstrap+'</script>';
  if(/<head\b[^>]*>/i.test(source))source=source.replace(/(<head\b[^>]*>[\s\S]*?)(?=<script\b|<\/head)/i,m=>m+boot);
  else source=boot+source;
  return source;
 }
 return {html,script,report};
}
async function convertLegacyZip(bytes){
 const JSZip=require('jszip'),zip=await JSZip.loadAsync(bytes),converter=createLegacyConverter();
 for(const file of Object.values(zip.files)){
  if(file.dir)continue;
  if(/\.html?$/i.test(file.name))zip.file(file.name,converter.html(await file.async('string')));
  else if(/\.js$/i.test(file.name))zip.file(file.name,converter.script(await file.async('string'),file.name));
 }
 converter.report.warnings=[...new Set(converter.report.warnings)];
 zip.file('兼容模式说明.txt','实验性旧浏览器兼容模式：转换脚本语法，并补齐常用接口。\r\n请完整解压，再打开 index.html。\r\n现代浏览器保留原生能力；旧内核缺少动画接口时保留顺序与时长、降级过渡效果。\r\n外部网页、网络服务、浏览器解码器与系统字体不能由兼容模式补齐。\r\n尚未在目标希沃设备实测，建议随身携带已验证的现代浏览器。\r\n'+converter.report.warnings.join('\r\n'));
 zip.file('兼容转换报告.json',JSON.stringify(converter.report,null,2));
 return zip.generateAsync({type:'uint8array',compression:'STORE'});
}
module.exports={createLegacyConverter,convertLegacyZip};
