export type MaterialNeed = {
  name: string;
  kind: 'image' | 'audio' | 'video' | 'font' | 'html' | 'other';
  purpose: string;
  requirements: string;
  generationPrompt?: string;
};
export function parseMaterials(value: unknown): MaterialNeed[] {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) throw Error('素材清单最多100项');
  return value.map((v) => {
    if (
      !v ||
      typeof v !== 'object' ||
      Object.keys(v).some(
        (k) => !['name', 'kind', 'purpose', 'requirements', 'generationPrompt'].includes(k),
      )
    )
      throw Error('素材清单字段无效');
    for (const k of ['name', 'purpose', 'requirements'])
      if (typeof v[k] !== 'string' || !v[k].trim() || v[k].length > 2000)
        throw Error('素材名称、用途和要求不能为空，且不超过2000字');
    if (
      !['image', 'audio', 'video', 'font', 'html', 'other'].includes(v.kind) ||
      (v.generationPrompt !== undefined &&
        (v.kind !== 'image' ||
          typeof v.generationPrompt !== 'string' ||
          v.generationPrompt.length > 4000))
    )
      throw Error('素材类型或生成提示词无效');
    return v;
  });
}
export function MaterialList({
  items,
  onGenerate,
  busy = false,
}: {
  items: MaterialNeed[];
  onGenerate?: () => void;
  busy?: boolean;
}) {
  return (
    <section
      aria-label="所需素材清单"
      style={{ border: '1px solid #9ab', padding: 12, marginTop: 12 }}
    >
      <h3>所需素材清单</h3>
      {!items.length ? (
        <p>暂无缺失素材。模型报告缺失时，会在这里逐项列出。</p>
      ) : (
        <>
          <ol>
            {items.map((m, i) => (
              <li key={i}>
                <strong>{m.name}</strong>（{m.kind}）<p>用途：{m.purpose}</p>
                <p>要求：{m.requirements}</p>
                {m.generationPrompt && (
                  <details>
                    <summary>图片生成提示词</summary>
                    <p>{m.generationPrompt}</p>
                  </details>
                )}
              </li>
            ))}
          </ol>
          <button
            onClick={() =>
              navigator.clipboard.writeText(
                items
                  .map(
                    (m, i) =>
                      `${i + 1}. ${m.name}（${m.kind}）\n用途：${m.purpose}\n要求：${m.requirements}\n${m.generationPrompt ?? ''}`,
                  )
                  .join('\n\n'),
              )
            }
          >
            复制素材清单
          </button>
          {onGenerate && items.some((m) => m.kind === 'image' && m.generationPrompt) && (
            <button disabled={busy} onClick={onGenerate}>
              生成缺少的图片并继续制作
            </button>
          )}
          <p>音频、视频和其他素材请导入并授权后继续；不会虚构资源ID。</p>
        </>
      )}
    </section>
  );
}
