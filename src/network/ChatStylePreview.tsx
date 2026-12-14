import { useEffect, useRef } from 'react';
import { createChatPresentation } from './chatPresentation';
export function ChatStylePreview({
  values,
  onChange,
}: {
  values: Record<string, unknown>;
  onChange: (v: Record<string, unknown>) => void;
}) {
  const host = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const renderer = createChatPresentation();
    host.current?.replaceChildren(
      renderer.message({ role: 'user', content: '请用三点说明光与影的关系。' }, values),
      renderer.message(
        {
          role: 'assistant',
          content:
            '### 光与影\n**观察重点**：\n- 光源的位置\n- 物体的形状\n- 影子的变化\n\n> 改变光源，再观察影子。\n\n`光源 → 物体 → 影子`',
        },
        values,
      ),
    );
  }, [values]);
  return (
    <section aria-label="消息气泡预览">
      <strong>实时预览</strong>
      <p>只展示示例消息，不会调用模型。</p>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginBottom: 12 }}>
        {[
          {
            name: '清新蓝白',
            user: '#e4efff',
            assistant: '#ffffff',
            ink: '#24364b',
            radius: 12,
            shadow: false,
          },
          {
            name: '黑板课堂',
            user: '#f3d47a',
            assistant: '#254d3c',
            ink: '#ffffff',
            radius: 12,
            shadow: false,
          },
          {
            name: '手账纸卡',
            user: '#ffe3aa',
            assistant: '#fff8e8',
            ink: '#523416',
            radius: 4,
            shadow: true,
          },
          {
            name: '星空对话',
            user: '#245b92',
            assistant: '#243653',
            ink: '#f5f8ff',
            radius: 20,
            shadow: true,
          },
        ].map((p) => (
          <button
            type="button"
            key={p.name}
            onClick={() =>
              onChange({
                ...values,
                userBubbleColor: p.user,
                assistantBubbleColor: p.assistant,
                userTextColor: p.name === '黑板课堂' ? '#283522' : p.ink,
                assistantTextColor: p.ink,
                userRadius: p.radius,
                assistantRadius: p.radius,
                userShadow: p.shadow,
                assistantShadow: p.shadow,
              })
            }
          >
            {p.name}
          </button>
        ))}
      </div>
      <div
        ref={host}
        style={{
          padding: 12,
          background: '#e8edf3',
          borderRadius: 8,
          maxHeight: 340,
          overflow: 'auto',
        }}
      />
    </section>
  );
}
