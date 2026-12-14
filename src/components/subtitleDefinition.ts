import {createElement} from '../model.js';
import type {ComponentDefinition} from './model.js';
export function subtitleDefinition():ComponentDefinition {
const caption=createElement('text',0);
Object.assign(caption,{id:'caption',x:0,y:0,width:960,height:116});
Object.assign(caption.props,{text:'视频字幕 · 放映时跟随视频',fontSize:42,bold:true,color:'#ffffff',fill:'transparent',stroke:'transparent',strokeWidth:0,align:'center'});
const themes=[['tv','电视字幕'],['ktv','KTV 字幕'],['rpg','RPG 对白']];
const effects=[['auto','跟随风格'],['cut','整句直接出现'],['fade','淡入淡出'],['type','逐字出现'],['karaoke','逐渐高亮']];
const options=(rows:string[][])=>rows.map(([value,label])=>({value,label}));
const definition:ComponentDefinition={
 componentSchemaVersion:'1.0.0',componentId:'user.video-subtitles',componentVersion:'1.1.0',componentKind:'composite',
 name:'视频同步字幕',description:'按本页视频的播放进度显示字幕，支持暂停、跳播、重复播放及不随循环重置的连续字幕。',tags:['字幕','视频','KTV'],size:{width:960,height:116},requiredCapabilities:['subtitles.v1'],elements:[caption],bindings:[],states:[],interactions:[],
 parameters:[
 {key:'videoId',type:'shortText',label:'同步视频',default:''},
 {key:'clockMode',type:'enum',label:'字幕计时方式',options:['media','continuous'],default:'media'},
 {key:'fontFamily',type:'shortText',label:'字幕字体',default:'Microsoft YaHei'},
 {key:'align',type:'enum',label:'水平对齐',options:['left','center','right'],default:'center'},
 {key:'vertical',type:'enum',label:'垂直对齐',options:['top','middle','bottom'],default:'middle'},
 {key:'lineHeightMode',type:'enum',label:'行距类型',options:['multiple','fixed'],default:'multiple'},
 {key:'lineHeight',type:'number',label:'行距数值',default:1.22,min:0.1,max:1000},
 {key:'letterSpacing',type:'number',label:'字间距 px',default:0,min:-20,max:100},
 {key:'padding',type:'number',label:'内边距 px',default:0,min:0,max:200},
 {key:'theme',type:'enum',label:'字幕风格',options:themes.map(x=>x[0]),default:'tv'},
 {key:'effect',type:'enum',label:'切换效果',options:effects.map(x=>x[0]),default:'auto'},
 {key:'size',type:'number',label:'字号',default:42,min:12,max:160},
 {key:'cues',type:'list',label:'字幕',default:[{start:0,end:3,text:'请观察画面中的变化。'},{start:3,end:6,text:'你发现了什么？'}]}],
 editor:{version:1,title:'字幕设置',tabs:[{id:'subtitles',label:'字幕设置',groups:[
 {label:'播放与外观',fields:[
 {kind:'videoObject',key:'videoId',label:'同步视频',help:'默认跟随本页第一个视频。有多个视频时可指定其中一个。'},
 {kind:'select',key:'clockMode',label:'字幕计时方式',options:options([['media','跟随视频进度（重播时重置）'],['continuous','连续计时（重播时不重置）']]),help:'连续模式从首次播放起累计时间，暂停时停止计时，恢复后继续；跳播不改变字幕时间。重新进入页面会重新计时。适合循环动作视频搭配较长字幕。'},
 {kind:'text',key:'fontFamily',label:'字幕字体'},
 {kind:'select',key:'align',label:'水平对齐',options:options([['left','左对齐'],['center','居中'],['right','右对齐']])},
 {kind:'select',key:'vertical',label:'垂直对齐',options:options([['top','顶部'],['middle','居中'],['bottom','底部']])},
 {kind:'select',key:'lineHeightMode',label:'行距类型',options:options([['multiple','倍数行距'],['fixed','固定像素']])},
 {kind:'number',key:'lineHeight',label:'行距数值',min:0.1,max:1000,help:'倍数模式如1.5；固定模式如48像素。切换类型后请设置对应数值。'},
 {kind:'number',key:'letterSpacing',label:'字间距 px',min:-20,max:100},
 {kind:'number',key:'padding',label:'内边距 px',min:0,max:200},
 {kind:'select',key:'theme',label:'字幕风格',options:options(themes)},
 {kind:'select',key:'effect',label:'切换效果',options:options(effects)},
 {kind:'number',key:'size',label:'字号',min:12,max:160}]},
 {label:'字幕时间轴',fields:[{kind:'list',key:'cues',label:'字幕条目',itemLabel:'text',maxItems:500,help:'跟随模式按视频开头起算，连续模式按首次播放后的累计时间起算，单位为秒，支持小数。两句之间可以留白；时间重叠时显示较晚开始的一句。',fields:[
 {key:'start',label:'开始时间（秒）',kind:'number',min:0,max:86400},
 {key:'end',label:'结束时间（秒）',kind:'number',min:0,max:86400},
 {key:'text',label:'字幕文字',kind:'textarea',required:true}]}]}]}]}
};
return definition;
}
