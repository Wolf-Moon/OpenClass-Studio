import { readFile, stat } from 'node:fs/promises';
import { extname } from 'node:path';
import { unpackComponent } from '../dist-io/components/packageIO.js';
import { unpackProject } from '../dist-io/projectIO.js';
import { PROJECT_JSON_LIMIT, parseProjectJSON } from '../dist-io/projectJson.js';
import { LIMITS } from '../dist-io/projectValidation.js';
import { validateShapePackage } from '../dist-io/libraries/shapes.js';
import { validateAnimationPackage } from '../dist-io/libraries/animations.js';

async function check(file) {
  const ext=extname(file).toLowerCase();
  if(ext==='.ocshape'||ext==='.ocanimation'){
    if((await stat(file)).size>50*1024*1024)throw Error('资源包超过50MB');
    const data=JSON.parse((await readFile(file,'utf8')).trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i,'$1'));
    if(ext==='.ocshape')validateShapePackage(data);
    else validateAnimationPackage(data);
    return {id:data.id,name:data.name,format:data.format};
  }
  if(!['.occomp','.ocproj','.json'].includes(ext))throw Error('请选择 ocproj、occomp、ocshape、ocanimation 或完整工程 JSON');
  const limit=ext==='.occomp'?128*1024*1024:ext==='.json'?PROJECT_JSON_LIMIT:LIMITS.archive;
  if((await stat(file)).size>limit)throw Error('文件超过此格式大小上限');
  const bytes=await readFile(file);
  if(ext==='.occomp'){
    const {definition,assets}=await unpackComponent(bytes);
    return {id:definition.componentId,version:definition.componentVersion,assets:Object.keys(assets).length};
  }
  const {project,warnings}=ext==='.json'?parseProjectJSON(bytes.toString('utf8')):await unpackProject(bytes);
  return {pages:project.slides.length,warnings};
}
async function main(files){
  if(!files.length){console.error('用法：node check-authoring.cjs 文件.ocproj [文件.occomp ...]');process.exitCode=2;return;}
  for(const file of files){
    try{console.log(JSON.stringify({file,ok:true,...await check(file)}));}
    catch(e){console.log(JSON.stringify({file,ok:false,code:e.code??'VALIDATION_FAILED',path:e.path??null,elementId:e.elementId??null,hint:e.hint??e.message,message:e.message}));process.exitCode=1;}
  }
}
void main(process.argv.slice(2));
