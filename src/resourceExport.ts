export async function exportResource(src: string, name: string) {
  if (!src.startsWith('data:')) throw Error('只能导出已内嵌到工程的素材');
  const response=await fetch(src), blob=await response.blob();
  const extensions:Record<string,string>={'image/png':'png','image/jpeg':'jpg','image/gif':'gif','image/webp':'webp','image/svg+xml':'svg','audio/mpeg':'mp3','audio/wav':'wav','audio/ogg':'ogg','video/mp4':'mp4','video/webm':'webm','font/woff':'woff','font/woff2':'woff2','font/ttf':'ttf','font/otf':'otf','text/html':'html','application/zip':'zip','application/pdf':'pdf','application/json':'json','text/plain':'txt'};
  let filename=name.replace(/[<>:"/\\|?*\x00-\x1f]/g,'_').replace(/[. ]+$/g,'').trim()||'素材';
  if(!/\.[a-z0-9]{1,8}$/i.test(filename))filename+='.'+(extensions[blob.type.split(';')[0]]||'bin');
  const url=URL.createObjectURL(blob),link=document.createElement('a');
  link.href=url;link.download=filename;document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
