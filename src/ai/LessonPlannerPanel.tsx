import { CopyableMessage } from '../CopyableMessage';
import { useEffect, useState } from 'react';
import { planLesson, type LessonInput } from './lessonPlanner';
export function LessonPlannerPanel({
  canvas,
  onClose,
}: {
  canvas: { width: number; height: number };
  onClose: () => void;
}) {
  const [input, setInput] = useState<LessonInput>({
    topic: '',
    audience: '',
    minutes: 20,
    content: '',
    effects: '',
  });
  const [draft, setDraft] = useState(''),
    [count, setCount] = useState(0),
    [message, setMessage] = useState('');
  useEffect(() => {
    setDraft('');
    setCount(0);
    setMessage('');
  }, [canvas.width, canvas.height]);
  function change(patch: Partial<LessonInput>) {
    setInput({ ...input, ...patch });
    setDraft('');
    setCount(0);
    setMessage('');
  }
  return (
    <aside className="ai-panel" aria-label="课件生成助手">
      <div className="preview-heading">
        {' '}
        <h2>课件生成助手</h2>
        <button onClick={onClose} aria-label="关闭课件生成助手" title="关闭课件生成助手">
          ×
        </button>
      </div>
      <div className="panel-scroll-body">
        <p>
          无需API
          Key。本地按教学要点、效果和课时规划分页，生成可编辑的模型需求；具体学科内容交给外部模型补全、由您审核。
        </p>
        <label>
          课件主题
          <input
            aria-label="课件主题"
            value={input.topic}
            maxLength={200}
            onChange={(e) => change({ topic: e.target.value })}
          />
        </label>
        <label>
          教学对象
          <input
            aria-label="教学对象"
            value={input.audience}
            maxLength={200}
            onChange={(e) => change({ audience: e.target.value })}
          />
        </label>
        <label>
          课时（分钟）
          <input
            aria-label="课时分钟"
            type="number"
            min="1"
            max="240"
            value={input.minutes}
            onChange={(e) => change({ minutes: Number(e.target.value) })}
          />
        </label>
        <label>
          内容要点（每行一项）
          <textarea
            aria-label="课件内容要点"
            maxLength={3000}
            value={input.content}
            onChange={(e) => change({ content: e.target.value })}
          />
        </label>
        <label>
          希望实现的效果（每行一项，与要点按顺序对应；多余效果单独成页）
          <textarea
            aria-label="课件效果需求"
            maxLength={3000}
            value={input.effects}
            onChange={(e) => change({ effects: e.target.value })}
          />
        </label>
        <button
          onClick={() => {
            try {
              const p = planLesson(input, canvas);
              setDraft(p.prompt);
              setCount(p.pages.length);
              setMessage('分页初稿已生成，可直接编辑后复制给模型。');
            } catch (e) {
              setMessage(String(e));
            }
          }}
        >
          规划分页需求
        </button>
        {!!count && (
          <p>
            建议 {count} 页 · 当前画布 {canvas.width} × {canvas.height}
          </p>
        )}
        <label>
          可提交给模型的分页需求
          <textarea
            aria-label="分页需求提示词"
            rows={15}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
          />
        </label>
        <button
          disabled={!draft}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(draft);
              setMessage('分页需求已复制');
            } catch {
              setMessage('请在文本框全选并复制');
            }
          }}
        >
          复制分页需求
        </button>
        <p>
          本面板生成需求，不直接修改课件。需要执行JSON时，将分页需求放入“半自动 AI
          辅助”的需求框，再生成带授权上下文的提示词。
        </p>
        <CopyableMessage message={message}/>
      </div>
    </aside>
  );
}
