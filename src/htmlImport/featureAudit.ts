import type { RebuildPlan } from './rebuild';
import { conversionDefinition } from './components';

export type FeatureStep = {
  description: string;
  mode?: 'event' | 'manual';
  objectId?: string;
  partId?: string;
  trigger?: 'click' | 'drop' | 'ended';
  action?: string;
  targetId?: string;
  variable?: string;
  expected: string;
};
export type FeatureAudit = {
  id: string;
  page: string;
  feature: string;
  description: string;
  expected: string;
  structure: 'matched' | 'missing' | 'manual';
  detail: string;
  observed: 'pending' | 'passed' | 'failed';
  evidence: string;
};
/** This is a structural check, never a substitute for observing the running lesson. */
export function auditFeatures(plan: RebuildPlan): FeatureAudit[] {
  return plan.pages.flatMap((p) =>
    p.features.flatMap<FeatureAudit>((f, i) => {
      const base = { page: p.name, feature: f.source, observed: 'pending' as const, evidence: '' };
      if (!f.steps?.length)
        return [
          {
            ...base,
            id: p.id + ':' + i,
            description: '核验原功能及完整结果',
            expected: f.note || f.source,
            structure: 'manual' as const,
            detail: '没有逐步验收定义，不能以对象映射或模型自报证明功能完成。',
          },
        ];
      return f.steps.map((s, j) => {
        const html = p.htmlRegions?.some(r=>r.id===s.objectId);
        if(s.mode==='manual' || html) return {
          ...base,id:p.id+':'+i+':'+j,description:s.description,expected:s.expected,
          structure:'manual' as const,
          detail:html?'操作发生在内嵌HTML内部，不能用外层对象事件绑定证明；须实际运行验收。':'综合人工验收步骤，不参与单个事件匹配，也不代表功能已实现。',
        };
        const object = p.objects.find((o) => o.id === s.objectId);
        const component = s.partId && object?.component
          ? conversionDefinition(object.component.definitionId, plan.componentDefinitions) : undefined;
        const componentActions = component?.interactions
          .filter(b => b.source.elementId === s.partId && b.source.event === s.trigger)
          .flatMap(b => b.actions) ?? [];
        const actions = (object?.eventBindings || [])
          .filter((b) => b.trigger === s.trigger)
          .flatMap((b) => [...b.actions, ...(b.rounds || []).flat()]);
        const found = [...(s.partId ? componentActions : actions)].some(
          (a) =>
            a.type === s.action &&
            (!s.targetId || ('targetId' in a && a.targetId === s.targetId) || ('targetElementId' in a && a.targetElementId === s.targetId)) &&
            (!s.variable || ('variable' in a && a.variable === s.variable)),
        );
        return {
          ...base,
          id: p.id + ':' + i + ':' + j,
          description: s.description,
          expected: s.expected,
          structure: found ? ('matched' as const) : ('missing' as const),
          detail: found
            ? '找到对应触发及动作；条件、轮次和运行结果仍须预览核验。'
            : `对象 ${s.objectId}${s.partId?' / 部件 '+s.partId:''} 未找到 ${s.trigger} → ${s.action}${s.targetId?'（目标 '+s.targetId+'）':''}${s.variable?'（变量 '+s.variable+'）':''}；请修正实际绑定或步骤引用。`,
        };
      });
    }),
  );
}
