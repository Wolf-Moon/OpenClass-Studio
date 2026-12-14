import type {Project} from './model';
import {exportHTML} from './exporter';
export type GridSettings={rows:number;columns:number;width:number;height:number;labels:boolean};
export function thumbnailPages(range:string,count:number):number[]{
 const result=new Set<number>();
 for(const token of range.replace(/[，、；;]/g,',').split(',').map(s=>s.trim())){
  const match=/^(\d+)(?:\s*[-–~至]\s*(\d+))?$/.exec(token);
  if(!match)throw Error('页码格式不正确，例如：1-3,5,8-10');
  const first=Number(match[1]),last=Number(match[2]??match[1]);
  if(first<1||last<first||last>count)throw Error('页码须在 1 至 '+count+' 之间，范围须从小到大');
  for(let i=first;i<=last;i++)result.add(i-1);
 }
 return [...result].sort((a,b)=>a-b);
}
export function validateThumbnailGrid(settings:GridSettings,count:number){
 const {rows,columns,width,height}=settings;
 if(![rows,columns,width,height].every(Number.isInteger)||rows<1||columns<1||rows>100||columns>100)throw Error('行数、列数须为 1–100 的整数，图片宽高须为整数');
 if(width<64||height<64||width>16384||height>16384||width*height>64000000)throw Error('图片宽高为 64–16384 像素，总像素不能超过 6400 万');
 if(!count)throw Error('请至少选择一页');
 if(rows*columns<count)throw Error('网格只有 '+rows*columns+' 格，所选 '+count+' 页放不下，请增加行数或列数');
 if(width/columns<32||height/rows<(settings.labels?56:32))throw Error('每格空间太小，请增大图片分辨率或减少行列数');
}
export function thumbnailDocument(source:Project,index:number){
 const project=structuredClone(source),slide=project.slides[index];
 slide.hidden=false;
 // Keep definitions and IDs for compatibility; only the generated view disables playback.
 return exportHTML(project,slide.id).replace('<body ','<body data-capture="true" ')
 .replace(/data-animations="[^"]*"/g,'data-animations="[]"').replace(/data-sequences="[^"]*"/g,'data-sequences="null"')
 .replace(/data-step="\d+"/g,'data-step="0"')
 .replace('</head>','<style>html,body{margin:0!important;overflow:hidden!important;background:#fff!important}.navigation{display:none!important}#viewport{position:fixed!important;inset:0!important;width:100vw!important;height:100vh!important}</style></head>');
}
export async function composeThumbnailGrid(images:{src:string;label:string}[],settings:GridSettings):Promise<string>{
 const canvas=document.createElement('canvas');canvas.width=settings.width;canvas.height=settings.height;
 const ctx=canvas.getContext('2d');if(!ctx)throw Error('无法创建图片画布');
 try{
  ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
  const cellWidth=canvas.width/settings.columns,cellHeight=canvas.height/settings.rows;
  const gap=Math.max(2,Math.min(24,Math.round(Math.min(cellWidth,cellHeight)*.035)));
  const fontSize=Math.max(10,Math.min(32,Math.floor(cellHeight*.065)));
  for(let i=0;i<images.length;i++){
   const img=new Image();img.src=images[i].src;await img.decode();
   const x=(i%settings.columns)*cellWidth,y=Math.floor(i/settings.columns)*cellHeight;
   const labelHeight=settings.labels?fontSize+gap:0,w=cellWidth-gap*2,h=cellHeight-gap*2-labelHeight;
   const scale=Math.min(w/img.naturalWidth,h/img.naturalHeight);
   ctx.drawImage(img,x+gap+(w-img.naturalWidth*scale)/2,y+gap+(h-img.naturalHeight*scale)/2,img.naturalWidth*scale,img.naturalHeight*scale);
   if(settings.labels){ctx.save();ctx.beginPath();ctx.rect(x+gap,y+cellHeight-labelHeight-gap,w,labelHeight);ctx.clip();ctx.font=fontSize+'px "Microsoft YaHei",sans-serif';ctx.fillStyle='#334155';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(images[i].label,x+cellWidth/2,y+cellHeight-gap-labelHeight/2);ctx.restore();}
  }
  const png=canvas.toDataURL('image/png');if(!png.startsWith('data:image/png;'))throw Error('图片尺寸超过当前环境的画布能力，请降低分辨率');return png;
 }finally{canvas.width=0;canvas.height=0;}
}
