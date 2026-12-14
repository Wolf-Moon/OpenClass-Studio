import {chatDefinition} from './chatDefinition.js';
import {createElement} from '../model.js';
export function scratchDefinition(){
  const d=chatDefinition();d.componentId='org.openclass.network.scratch';d.componentVersion='1.1.0';d.name='Scratch联网创作';d.description='下发工程、分组作品收集或跨小组共创，查看与下载作品。';d.tags=['联网','Scratch','共创'];
  d.requiredCapabilities=['network.scratch.v1','network.files.v1','network.activities.v1'];
  d.elements=d.elements.filter(e=>['title','connection','connect'].includes(e.id));d.elements[0].props.text='Scratch联网创作';
  const gallery=createElement('text',0);Object.assign(gallery,{id:'gallery',name:'任务与作品区域',x:20,y:120,width:680,height:330});gallery.props.text='连接课堂后打开创作任务';d.elements.push(gallery);
  d.parameters=[
    {key:'title',label:'任务名称',type:'shortText',default:'Scratch创作',maxLength:120},
    {key:'taskId',label:'任务编号（不同任务使用不同编号）',type:'shortText',default:'scratch-task',maxLength:80},
    {key:'engine',label:'编辑环境',type:'enum',default:'turbowarp',options:['turbowarp','scratch3','scratch2','scratch2-native']},
    {key:'mode',label:'创作模式',type:'enum',default:'individual',options:['individual','groups','teams','class']},
    {key:'starter',label:'起始Scratch工程',type:'scratchProject',default:'',required:false},
    {key:'card',label:'作品卡片',type:'enum',default:'scratch',options:['scratch','file','thumbnail']},
    {key:'preload',label:'学生加入后预加载编辑器',type:'boolean',default:true},
    {key:'autoAccept',label:'共创提交自动合入（关闭则教师审核）',type:'boolean',default:true},
  ];
  d.bindings=[{parameter:'title',target:{elementId:'title',path:'props.text'}}];d.interactions=[];d.states=[];d.editor={version:1,title:'Scratch任务设置',tabs:[{id:'task',label:'任务与性能',groups:[{label:'创作方式',fields:[{key:'starter',label:'起始Scratch工程',kind:'asset',help:'绑定sb3或sb2文件，保存配置后生效；学生首次进入会加载该工程。'},{key:'title',label:'任务名称',kind:'text'},{key:'taskId',label:'任务编号',kind:'text'},{key:'engine',label:'编辑环境',kind:'select',help:'原版Scratch2只接受SB2，请使用个人独立作品和文件/Scratch图标；旧兼容模式保持不变。',options:[{value:'turbowarp',label:'TurboWarp'},{value:'scratch3',label:'Scratch 3'},{value:'scratch2-native',label:'Scratch 2 原版（SB2，个人作品）'},{value:'scratch2',label:'Scratch 2文件兼容（保存为sb3）'}]},{key:'mode',label:'创作模式',kind:'select',options:[{value:'individual',label:'个人独立作品（无需分配角色）'},{value:'groups',label:'各组独立作品'},{value:'teams',label:'跨小组共创'},{value:'class',label:'全班共创'}]},{key:'card',label:'作品展示',kind:'select',options:[{value:'file',label:'文件图标（最轻量）'},{value:'scratch',label:'Scratch图标'},{value:'thumbnail',label:'按需生成缩略图'}]},{key:'preload',label:'预加载编辑环境',kind:'boolean'},{key:'autoAccept',label:'共创提交自动合入',kind:'boolean'}]}]}]};
  d.ai={version:1,summary:d.description,usage:'插入org.openclass.network.scratch@1.1.0。engine=turbowarp/scratch3/scratch2；scratch2为sb2导入兼容，编辑保存为sb3，不是Flash原版。scratch2-native为原版Scratch2编辑器，只接受SB2且mode必须individual；暂不支持多人共创和跨组复制，card请选择file或scratch。mode=individual个人独立（每位学生独立工程，无角色分配、领取或组长）/groups各组独立/teams跨小组共创/class全班共创，团队不改课堂分组。starter为scratchProject素材参数，可留空。教师放映连接后在管理中分配大组与角色保护。学生同一角色领取编辑权，提交按版本合入。人人可只读浏览代码并拖拽复制代码和本组造型。可创建个人角色副本，个人副本只由本人编辑。教师可选开启组长删除本组角色权限，默认关闭；关闭时学生只能删除本人新增角色或副本。保护角色不可删除。默认个人调试，可切换小组或大组。',examples:['下发起始工程，各组共创一个故事，教师下载全部作品。']};return d;
}
