/** DrawingML permits source rectangles outside the bitmap. Pad rather than clamp them. */
export function padPptxCrop(image: HTMLImageElement, crop: {x:number;y:number;width:number;height:number}) {
 const w=image.naturalWidth,h=image.naturalHeight;
 if(!Object.values(crop).every(Number.isFinite)||crop.width<=0||crop.height<=0)throw Error('PPTX图片裁剪区域无效');
 const left=Math.ceil(Math.max(0,-crop.x)*w),top=Math.ceil(Math.max(0,-crop.y)*h);
 const right=Math.ceil(Math.max(0,crop.x+crop.width-1)*w),bottom=Math.ceil(Math.max(0,crop.y+crop.height-1)*h);
 if(!left&&!right&&!top&&!bottom)return undefined;
 const width=w+left+right,height=h+top+bottom;
 if(width>16384||height>16384||width*height>64000000)throw Error('PPTX图片扩展裁剪区域过大');
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const context=canvas.getContext('2d');if(!context)throw Error('无法创建图片裁剪画布');
 context.drawImage(image,left,top);
 return {src:canvas.toDataURL('image/png'),width,height,crop:{x:(crop.x*w+left)/width,y:(crop.y*h+top)/height,width:crop.width*w/width,height:crop.height*h/height}};
}
