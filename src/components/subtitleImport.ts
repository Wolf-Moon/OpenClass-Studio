export function parseSubtitleFile(source:string){
 const text=source.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim();
 const time=(s:string)=>{const m=/^(?:(\d+):)?(\d{2}):(\d{2})[,.](\d{3})$/.exec(s);if(!m||+m[2]>59||+m[3]>59)throw Error('字幕时间格式无效：'+s);return +(m[1]??0)*3600+ +m[2]*60+ +m[3]+ +m[4]/1000;};
 const cues:{start:number;end:number;text:string}[]=[];
 for(const block of text.split(/\n[ \t]*\n/)){
  if(/^(WEBVTT(?:\s|$)|NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/.test(block))continue;
  const lines=block.split('\n');const i=lines.findIndex(l=>l.includes('-->'));
  if(i<0)throw Error('字幕段落缺少时间轴');
  const match=/^\s*(\S+)\s+-->\s+(\S+)(?:\s+.*)?$/.exec(lines[i]);if(!match)throw Error('字幕时间轴格式无效');
  const start=time(match[1]),end=time(match[2]);if(end<=start||end>86400)throw Error('字幕结束时间须大于开始时间，且不超过24小时');
  const content=lines.slice(i+1).join('\n').replace(/<[^>]*>/g,'').replace(/&lt;/g,'<').replace(/&gt;/g,'>').replace(/&amp;/g,'&').replace(/&nbsp;/g,' ');
  if(!content.trim())throw Error('字幕文字不能为空');cues.push({start,end,text:content});
 }
 if(!cues.length)throw Error('未找到有效字幕，请选择 SRT 或 WebVTT 文件');if(cues.length>500)throw Error('最多导入500条字幕');
 return cues.sort((a,b)=>a.start-b.start);
}
