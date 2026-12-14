import type { FeatureAudit } from './featureAudit';
export function FeatureAuditPanel({
  items,
  onChange,
}: {
  items: FeatureAudit[];
  onChange: (items: FeatureAudit[]) => void;
}) {
  return (
    <section aria-label="逐步功能验收">
      <h4>逐步功能验收</h4>
      <p>结构匹配不等于运行通过。以下记录供排查问题时选用，不要求逐项完成；日常使用可直接整体预览并标记差异。</p>
      {items.map((s, i) => (
        <fieldset key={s.id}>
          <legend>
            {s.page} · {s.feature}
          </legend>
          <p>
            {s.description} → 预期：{s.expected}
          </p>
          <p>
            {s.structure === 'matched'
              ? '结构匹配'
              : s.structure === 'missing'
                ? '结构缺失'
                : '需人工核验'}
            ：{s.detail}
          </p>
          <label>
            实测结果{' '}
            <select
              aria-label={'步骤实测结果 ' + i}
              value={s.observed}
              onChange={(e) =>
                onChange(
                  items.map((x, j) =>
                    j === i ? { ...x, observed: e.target.value as FeatureAudit['observed'] } : x,
                  ),
                )
              }
            >
              <option value="pending">未测试</option>
              <option value="passed">实际操作通过</option>
              <option value="failed">实际操作失败</option>
            </select>
          </label>
          <label>
            实测记录
            <input
              aria-label={'步骤实测记录 ' + i}
              placeholder="操作步骤、观察结果或证据文件名"
              value={s.evidence}
              onChange={(e) =>
                onChange(
                  items.map((x, j) =>
                    j === i ? { ...x, evidence: e.target.value.slice(0, 2000) } : x,
                  ),
                )
              }
            />
          </label>
        </fieldset>
      ))}
    </section>
  );
}
