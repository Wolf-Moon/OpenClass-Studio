// Pass the result of openclass_inspect (data) and the intended slide ID.
export function modelObservationPlan(context, slideId) {
  const slide = context.slides.find(s => s.id === slideId);
  const model = context.components.find(c => c.id === 'user.model-viewer@1.4.1');
  if (!slide || !model) throw Error('请检查授权范围与内置 3D 模型观察台版本。');
  const points = model.parameters.find(p => p.key === 'modelViews')?.default;
  if (!points?.some(v => v.id === 'panel')) throw Error('示例所需的太阳翼观察点缺失。');
  return {expectedRevision: context.revision, operations: [
    {id:'component.add', slideId, definitionId:model.id, ref:'station', overrides:{}},
    {id:'element.update', slideId, elementId:'$station',
      patch:{name:'空间站',x:60,y:100,width:1250,height:800}},
    {id:'element.add', slideId, kind:'text', ref:'focus',
      patch:{name:'观察太阳翼',x:1380,y:140,width:400,height:95,props:{text:'观察太阳翼',fontSize:38}}},
    {id:'element.update', slideId, elementId:'$focus', patch:{eventBindings:[
      {version:1,trigger:'click',actions:[{type:'modelView',targetId:'$station',viewId:'panel'}]}
    ]}}
  ]};
}
