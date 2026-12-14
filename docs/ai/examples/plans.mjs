// Pure plan builders: use only the current inspected context. No approval or filesystem access.
export const cases = [
  ['01-new', '根据教学需求新建课件'],
  ['02-edit', '修改已有课件'],
  ['03-media', '使用指定图片、音频和视频'],
  ['04-component', '创建并配置互动组件'],
  ['05-feedback', '根据教师反馈进行多轮修改'],
];
export function makePlan(name, context) {
  const slide = context.slides[0];
  if (!slide) throw Error('需要可编辑页面；请教师新建课件并授权');
  const sid=slide.id;
  const find = name => {const e=slide.elements.find(e=>e.name===name);if(!e)throw Error('缺少前一步对象：'+name);return e.id;};
  let operations;
  if(name==='01-new') operations=[
    {id:'slide.update',slideId:sid,name:'机器怎样找到规律',background:'#eef4ff'},
    {id:'element.add',slideId:sid,kind:'text',ref:'title',patch:{name:'课程标题',x:90,y:60,width:1040,height:95,props:{text:'机器怎样找到规律',fontSize:54,bold:true,color:'#163768'}}},
    {id:'element.add',slideId:sid,kind:'text',patch:{name:'学习任务',x:90,y:180,width:1000,height:160,props:{text:'观察例子，找出分类依据。\n再用一个新例子检验你的想法。',fontSize:30,color:'#334155'}}},
  ];
  else if(name==='02-edit') operations=[
    {id:'element.update',slideId:sid,elementId:find('学习任务'),patch:{props:{text:'先说出你的分类依据，再用新例子检验。'}}},
    {id:'text.style',slideId:sid,elementId:find('课程标题'),text:'规律',style:{color:'#a34a00',bold:true}},
  ];
  else if(name==='03-media') {
    operations=[];
    for(const [i,kind] of ['image','audio','video'].entries()){
      const asset=context.assets.find(a=>a.kind===kind && context.bindings.some(b=>b.assetId===a.id&&b.policy==='required'&&b.usage==='insert'&&b.slideId===sid));
      if(!asset)throw Error('请教师为本页绑定必用 '+kind+' 素材');
      operations.push({id:'asset.assign',slideId:sid,assetId:asset.id,ref:kind});
      operations.push({id:'element.update',slideId:sid,elementId:'$'+kind,patch:{name:'指定'+kind,x:90+i*370,y:365,width:330,height:210,props:{...(kind==='image'?{fit:'contain'}:{mediaControls:'always'})}}});
    }
  }
  else if(name==='04-component') {
    const c=context.components.find(c=>c.name==='可揭示知识卡片');
    if(!c)throw Error('当前目录未提供可揭示知识卡片');
    operations=[{id:'component.add',slideId:sid,definitionId:c.id,ref:'card',overrides:{title:'想一想',answer:'分类需要说明依据；不同依据可能得到不同分组。',button:'查看提示'}},
      {id:'element.update',slideId:sid,elementId:'$card',patch:{name:'互动提示卡',x:1220,y:180,width:620,height:400}}];
  }
  else if(name==='05-feedback') operations=[
    {id:'element.update',slideId:sid,elementId:find('学习任务'),patch:{props:{text:'请先讨论，再点“查看提示”。',fontSize:36}}},
    {id:'component.update',slideId:sid,elementId:find('互动提示卡'),overrides:{answer:'先说依据，再用新例子检验。'}},
  ];
  else throw Error('未知案例');
  return {expectedRevision:context.revision,operations};
}
