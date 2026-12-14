import { createElement, type ElementType } from '../model';
import { assistantColor } from '../components/assistantColors';

export type RepairRecord = { path: string; message: string };
/** Deterministic representation repairs only. Never invent an action, answer or completion rule. */
export function repairConversion(value: any, pageIds?: string[]) {
  const plan = structuredClone(value);
  const repairs: RepairRecord[] = [];
  const note = (path: string, message: string) => repairs.push({ path, message });
  if (plan?.version !== 2) return { plan, repairs };
  if (pageIds?.length === 1 && Array.isArray(plan.pages) && plan.pages.filter((p:any)=>p?.id===pageIds[0]).length===1) {
    const extra=plan.pages.filter((p:any)=>p?.id!==pageIds[0]);
    if(extra.length){plan.pages=plan.pages.filter((p:any)=>p?.id===pageIds[0]);note('pages',`本次仅接收 ${pageIds[0]}，额外返回的 ${extra.map((p:any)=>p?.id).join('、')} 不覆盖已有页面，原始回复仍保存在诊断包`);}
  }
  const objects = (items: any, path: string, component = false) => {
    if (!Array.isArray(items)) return;
    items.forEach((e: any, i: number) => {
      if (
        !e ||
        ![
          'text',
          'image',
          'audio',
          'video',
          'rectangle',
          'ellipse',
          'line',
          'arrow',
          'component',
        ].includes(e.type)
      )
        return;
      const at = `${path}[${i}](${e.id})`;
      if (!e.props || typeof e.props !== 'object' || Array.isArray(e.props)) return;
      if (!component) {
        const base = createElement(e.type as ElementType, i);
        const defaults = Object.fromEntries(
          ['color', 'fontFamily', 'fontSize', 'bold', 'italic', 'underline', 'align'].map((k) => [
            k,
            base.props[k],
          ]),
        );
        Object.assign(defaults, { fill: 'transparent', stroke: 'transparent', strokeWidth: 0 });
        const missing = Object.keys(defaults).filter((k) => e.props[k] === undefined);
        e.props = { ...defaults, ...e.props };
        if (missing.length) note(at, `补齐普通对象外观默认属性：${missing.join('、')}`);
      }
      if (component) {
        const base = createElement(e.type as ElementType, i);
        const defaults = {
          ...base.props,
          text: e.type === 'text' ? '' : undefined,
          fill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
        };
        const missing = Object.keys(defaults).filter(
          (k) => e.props[k] === undefined && (defaults as any)[k] !== undefined,
        );
        e.props = { ...defaults, ...e.props };
        for (const k of ['rotation', 'opacity', 'visible', 'locked', 'zIndex'] as const)
          if (e[k] === undefined) e[k] = base[k];
        if (missing.length) note(at, `补齐组件外观默认属性：${missing.join('、')}`);
      }
      if(component) for(const axis of ['width','height']) {
        const definition=plan.componentDefinitions?.find((d:any)=>d.elements===items);
        if(e[axis]===0 && definition?.dataBindings?.some((b:any)=>b.elementId===e.id && b.path===axis)) {
          e[axis]=1;note(`${at}.${axis}`,'动态尺寸初始值为0：基础编辑尺寸设为1，运行时仍由原绑定计算，不改变进度公式');
        }
      }
      for (const k of ['fill', 'stroke', 'color']) {
        const original = e.props[k];
        if (original === undefined) continue;
        try {
          const color = assistantColor(original, `${at}.props.${k}`);
          if (color !== original) {
            e.props[k] = color;
            note(`${at}.props.${k}`, '统一颜色表示，保留颜色含义');
          }
        } catch {
          /* Keep invalid values for the strict validator; do not guess colors. */
        }
      }
      if (e.props.textLayout && typeof e.props.textLayout === 'object') {
        const layout = {
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          vertical: 'top',
          ...e.props.textLayout,
        };
        if (JSON.stringify(layout) !== JSON.stringify(e.props.textLayout))
          note(`${at}.props.textLayout`, '补齐未指定的文字内边距和垂直对齐');
        e.props.textLayout = layout;
      }
      if (
        e.eventBindings &&
        !Array.isArray(e.eventBindings) &&
        typeof e.eventBindings === 'object' &&
        e.eventBindings.trigger
      ) {
        e.eventBindings = [e.eventBindings];
        note(`${at}.eventBindings`, '单个事件包装为数组');
      }
      if (
        Array.isArray(e.eventBindings) &&
        e.eventBindings.length > 32 &&
        e.eventBindings.length <= 128
      )
        note(
          `${at}.eventBindings`,
          `保留全部 ${e.eventBindings.length} 条事件及执行顺序，使用扩展事件容量`,
        );
    });
  };
  if (Array.isArray(plan.componentDefinitions))
    plan.componentDefinitions.forEach((d: any, i: number) =>
      objects(d?.elements, `componentDefinitions[${i}].elements`, true),
    );
  if (Array.isArray(plan.pages))
    plan.pages.forEach((p: any, i: number) => {
      if (!p) return;
      // Metadata aliases do not generate actions. Preserve each step and let the
      // same structural audit check its references against the actual events.
      for(const key of ['featuresSteps','steps']) {
        if(!Array.isArray(p[key]) || !Array.isArray(p.features))continue;
        const steps=p[key];
        for(let start=0;start<steps.length;start+=30) {
          const chunk=steps.slice(start,start+30);
          p.features.push({source:`页面操作说明（${key} ${start/30+1}）`,status:'approximate',
            objectIds:[...new Set(chunk.map((s:any)=>s?.objectId).filter((id:any)=>typeof id==='string'))],
            note:'从页面层迁移的检查说明，不代表功能已实现或实际操作通过；对应动作仍需结构校验。',steps:chunk});
        }
        delete p[key];note(`pages[${i}].${key}`,'迁移页面级步骤到功能说明，保留原始引用及检查要求，不生成或改写事件');
      }
      if(p.featuresStepsPlaceholder===null){delete p.featuresStepsPlaceholder;note(`pages[${i}].featuresStepsPlaceholder`,'移除空的说明占位字段，不影响交互');}
      if(Array.isArray(p.notes) && p.notes.every((v:any)=>typeof v==='string') && Array.isArray(plan.notes)){
        plan.notes.push(...p.notes.map((v:string)=>`${p.id}：${v}`));delete p.notes;note(`pages[${i}].notes`,'页面备注迁移到方案备注，保留内容');
      }
      objects(p.objects, `pages[${i}].objects`);
      const ids = new Set(
        [
          ...(Array.isArray(p.objects) ? p.objects : []),
          ...(Array.isArray(p.htmlRegions) ? p.htmlRegions : []),
        ].map((e) => e?.id),
      );
      const variables = new Set(
        [
          ...(Array.isArray(plan.variables) ? plan.variables : []),
          ...(Array.isArray(p.variables) ? p.variables : []),
        ].map((v) => v?.name),
      );
      if (Array.isArray(p.features))
        p.features.forEach((f: any, j: number) => {
          if (!f || !Array.isArray(f.objectIds)) return;
          const mistaken = f.objectIds.filter((id: string) => !ids.has(id) && variables.has(id));
          if (mistaken.length) {
            f.objectIds = f.objectIds.filter((id: string) => !mistaken.includes(id));
            note(
              `pages[${i}].features[${j}].objectIds`,
              `移出误列为对象的变量引用：${mistaken.join('、')}；变量定义及动作保持不变`,
            );
          }
          if (f.status === 'unsupported' && Array.isArray(f.steps))
            f.steps = f.steps.map((s: any) => {
              if (!s || typeof s.description !== 'string' || typeof s.expected !== 'string')
                return s;
              if (s.mode !== 'manual')
                note(
                  `pages[${i}].features[${j}].steps`,
                  '未实现功能的说明改为人工观察记录，不作为已实现事件或通过证据',
                );
              return { mode: 'manual', description: s.description, expected: s.expected };
            });
        });
    });
  if(Array.isArray(plan.notes)) for(const d of plan.componentDefinitions??[]) {
    const unconditional=new Set<string>();
    for(const rule of d.interactions??[]) {
      if(rule.source?.event!=='click')continue;
      const id=rule.source.elementId;
      if(unconditional.has(id)) {
        const warning=`本地检查：组件 ${d.name||d.componentId} 的 ${rule.id} 永远无法触发：同一按钮 ${id} 前面已有无条件规则。未擅自重排或改写教学逻辑，请使用原网页回退或修正组件。`;
        if(!plan.notes.includes(warning))plan.notes.push(warning);
      }
      if(rule.condition===undefined)unconditional.add(id);
    }
  }
  return { plan, repairs };
}
