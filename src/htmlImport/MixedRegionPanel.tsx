import { useState } from 'react';
import type { RebuildPlan } from './rebuild';
export function MixedRegionPanel({
  plan,
  busy,
  onApply,
}: {
  plan: RebuildPlan;
  busy: boolean;
  onApply: (p: RebuildPlan) => Promise<void>;
}) {
  const [html, setHTML] = useState(''),
    [name, setName] = useState('局部交互'),
    [page, setPage] = useState(plan.pages[0]?.id || '');
  const [box, setBox] = useState({ x: 0, y: 0, width: 640, height: 360 });
  return (
    <details>
      <summary>添加局部HTML区域</summary>
      <p>
        复杂区域保留为隔离HTML组件，其余对象仍可原生编辑。区域须包含所需样式和脚本；可引用已补齐资源，不能读取原生变量。导入后可直接拖动调整大小与位置。
      </p>
      <label>
        目标页
        <select value={page} onChange={(e) => setPage(e.target.value)}>
          {plan.pages.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        区域名称
        <input value={name} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="html-import-row">
        {(['x', 'y', 'width', 'height'] as const).map((k) => (
          <label key={k}>
            {{ x: '左侧位置', y: '顶部位置', width: '区域宽度', height: '区域高度' }[k]}
            <input
              type="number"
              value={box[k]}
              onChange={(e) => setBox({ ...box, [k]: Number(e.target.value) })}
            />
          </label>
        ))}
      </div>
      <label>
        局部HTML源码
        <textarea value={html} onChange={(e) => setHTML(e.target.value)} />
      </label>
      <label>
        或读取局部HTML文件
        <input
          type="file"
          accept=".html,.htm"
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) setHTML(await file.text());
          }}
        />
      </label>
      <button
        disabled={busy || !html.trim()}
        onClick={() => {
          const next = structuredClone(plan),
            p = next.pages.find((p) => p.id === page);
          if (!p) return;
          const id = 'region-' + crypto.randomUUID();
          (p.htmlRegions ??= []).push({ id, name, ...box, html });
          p.features.push({
            source: name,
            status: 'approximate',
            objectIds: [id],
            note: '局部HTML组件，内部交互需单独验收。',
          });
          void onApply(next);
        }}
      >
        添加并重新生成
      </button>
      {plan.pages.flatMap((p) =>
        (p.htmlRegions || []).map((r) => (
          <p key={p.id + ':' + r.id}>
            {p.name} · {r.name}
            <button
              disabled={busy}
              onClick={() => {
                const next = structuredClone(plan),
                  target = next.pages.find((x) => x.id === p.id)!;
                target.htmlRegions = target.htmlRegions?.filter((x) => x.id !== r.id);
                target.features = target.features.map((f) => ({
                  ...f,
                  objectIds: f.objectIds.filter((id) => id !== r.id),
                }));
                void onApply(next);
              }}
            >
              删除此HTML区域
            </button>
          </p>
        )),
      )}
    </details>
  );
}
