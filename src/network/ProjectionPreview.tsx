import {HtmlFirstFrame} from '../teaching/HtmlFirstFrame';
export function ProjectionPreview({src,width,height}:{src?:string;width?:number;height?:number}){return <HtmlFirstFrame src={src} width={width} height={height} title="投射网页预览"/>;}
