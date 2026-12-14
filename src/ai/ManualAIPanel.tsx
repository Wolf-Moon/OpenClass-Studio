import { CopyableMessage } from '../CopyableMessage';
import { MaterialList, parseMaterials, type MaterialNeed } from './MaterialList';
import { resourceLabel } from '../displayNames';
import { usePanoramaScope } from './PanoramaScope';
import { useEffect, useRef, useState, type Dispatch } from 'react';
import { flushSync } from 'react-dom';
import type { HistoryState } from '../history';
import type { Action } from '../store';
import { PlanSession, type Context } from './engine';
import { manualPrompt, parseManualInstruction } from './manual';
import type { Scope } from './contract';

export function ManualAIPanel({
  history,
  dispatch,
  onClose,
}: {
  history: HistoryState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const [materials, setMaterials] = useState<MaterialNeed[]>([]);
  const [scopeKind, setScopeKind] = useState<'slide' | 'elements' | 'project'>('slide');
  const [assets, setAssets] = useState<string[]>([]),
    [allowDelete, setAllowDelete] = useState(false);
  const [requirement, setRequirement] = useState(''),
    [input, setInput] = useState(''),
    [message, setMessage] = useState(
      '先选范围，生成提示词；到外部大模型获取JSON，再粘贴回来预览。',
    );
  const [bundle, setBundle] = useState<{ id: string; prompt: string; ctx: Context; key: string }>();
  const [plan, setPlan] = useState<ReturnType<PlanSession['propose']>>(),
    [confirmed, setConfirmed] = useState(false);
  const session = useRef(new PlanSession()),
    latest = useRef(history);
  latest.current = history;
  const state = history.present;
  const pano = usePanoramaScope(state);
  const key = JSON.stringify([
    history.sessionId,
    history.revision,
    state.project.projectId,
    state.slideId,
    state.selection,
    scopeKind,
    pano.key,
    assets,
    allowDelete,
    requirement,
  ]);
  useEffect(() => {
    session.current.clear();
    setBundle(undefined);
    setPlan(undefined);
    setConfirmed(false);
  }, [key]);
  useEffect(() => () => session.current.clear(), []);
  function generate() {
    try {
      if (scopeKind === 'elements' && !state.selection.length) throw Error('请先在画布中选中对象');
      const scope: Scope = pano.sceneId
        ? {
            kind: 'elements',
            slideId: state.slideId,
            elementIds: state.selection,
            panoramaSceneId: pano.sceneId,
          }
        : scopeKind === 'project'
          ? { kind: 'project' }
          : {
              kind: scopeKind,
              slideId: state.slideId,
              ...(scopeKind === 'elements' ? { elementIds: state.selection } : {}),
            };
      const ctx: Context = {
        state,
        revision: history.revision,
        sessionId: history.sessionId,
        grant: {
          projectId: state.project.projectId,
          sessionId: history.sessionId,
          scope,
          panoramaMark: pano.mark,
          permissions: allowDelete ? ['read', 'edit', 'delete'] : ['read', 'edit'],
          expiresAt: Date.now() + 24 * 60 * 60 * 1000,
          bindings: assets.map((assetId) => ({
            id: assetId,
            assetId,
            slideId: state.slideId,
            usage: scope.kind === 'elements' ? 'reference' : 'insert',
            ...(scope.kind === 'elements' ? { elementId: state.selection[0] } : {}),
            policy: 'optional',
          })),
        },
      };
      const id = crypto.randomUUID();
      session.current.clear();
      setPlan(undefined);
      setConfirmed(false);
      setBundle({ id, ctx, key, prompt: manualPrompt(ctx, id, requirement) });
      setMessage(
        '提示词已生成，包含授权范围内的课件文字及对象信息，不含媒体文件。复制后与外部模型交流；返回JSON粘贴到下方。',
      );
    } catch (e) {
      setMessage(String(e));
    }
  }
  function context() {
    if (!bundle || bundle.key !== key)
      throw Error('工程、选区、需求或授权已变化，请重新生成提示词');
    return {
      ...bundle.ctx,
      state: latest.current.present,
      revision: latest.current.revision,
      sessionId: latest.current.sessionId,
    };
  }
  function preview() {
    setPlan(undefined);
    setConfirmed(false);
    session.current.clear();
    try {
      const ctx = context(),
        parsed = parseManualInstruction(input, bundle!.id);
      setMaterials(parsed.materials ?? []);
      if (parsed.notice) {
        setMessage('模型说明：' + parsed.notice);
        return;
      }
      setPlan(session.current.propose(parsed.plan!, ctx));
      setMessage('指令已校验，课件尚未修改。请审阅变化后批准。');
    } catch (e) {
      setMessage(String(e));
    }
  }
  function apply() {
    try {
      if (!plan) return;
      const ctx = context();
      session.current.approve(plan.planId, ctx, confirmed);
      session.current.apply(plan.planId, crypto.randomUUID(), ctx, (project) => {
        flushSync(() =>
          dispatch({
            type: 'ai.commit',
            project,
            expectedRevision: ctx.revision,
            sessionId: ctx.sessionId,
          }),
        );
        return latest.current.revision;
      });
      setPlan(undefined);
      setBundle(undefined);
      setInput('');
      setMessage('已执行，可一步撤销。下一次任务请重新生成提示词。');
    } catch (e) {
      setMessage(String(e));
    }
  }
  return (
    <aside className="ai-panel manual-ai-panel" aria-label="半自动 AI 辅助">
      <div className="preview-heading">
        {' '}
        <h2>半自动 AI 辅助</h2>
        <button onClick={onClose} aria-label="关闭半自动 AI 辅助" title="关闭半自动 AI 辅助">
          ×
        </button>
      </div>
      <div className="panel-scroll-body">
        <MaterialList items={materials} />
        {pano.control}
        <p>
          无需API Key。本面板不调用模型服务：复制提示词 → 外部模型返回JSON → 粘贴 → 预览并批准。
        </p>
        <label>
          半自动编辑范围
          <select
            aria-label="半自动编辑范围"
            value={scopeKind}
            onChange={(e) => setScopeKind(e.target.value as typeof scopeKind)}
          >
            <option value="slide">当前页面</option>
            <option value="elements">选中对象</option>
            <option value="project">整个工程</option>
          </select>
        </label>
        <label>
          <input
            type="checkbox"
            checked={allowDelete}
            onChange={(e) => setAllowDelete(e.target.checked)}
          />
          允许半自动删除计划
        </label>
        <details>
          <summary>允许使用的本地素材</summary>
          <p>新增素材请先通过编辑器导入；选中对象范围不能创建范围外的新对象。</p>
          {Object.keys(state.project.assets).map((id) => (
            <label key={id}>
              <input
                type="checkbox"
                checked={assets.includes(id)}
                onChange={(e) =>
                  setAssets((v) => (e.target.checked ? [...v, id] : v.filter((x) => x !== id)))
                }
              />
              {resourceLabel(state.project, id)}
            </label>
          ))}
        </details>
        <label>
          你的需求
          <textarea
            aria-label="半自动编辑需求"
            value={requirement}
            maxLength={50000}
            onChange={(e) => setRequirement(e.target.value)}
          />
        </label>
        <button onClick={generate}>生成模型提示词</button>
        <label>
          模型提示词（包含操作规范和上下文）
          <textarea aria-label="半自动模型提示词" readOnly value={bundle?.prompt ?? ''} />
        </label>
        <button
          disabled={!bundle}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(bundle!.prompt);
              setMessage('提示词已复制');
            } catch {
              setMessage('无法自动复制，请在上方提示词框中全选并复制');
            }
          }}
        >
          复制模型提示词
        </button>
        <label>
          粘贴模型返回的JSON
          <textarea
            aria-label="半自动指令JSON"
            value={input}
            maxLength={1024 * 1024}
            onChange={(e) => {
              setInput(e.target.value);
              setPlan(undefined);
              setConfirmed(false);
              session.current.clear();
            }}
          />
        </label>
        <button disabled={!bundle || !input.trim()} onClick={preview}>
          校验并预览指令
        </button>
        {plan && (
          <section aria-label="半自动变更预览">
            <h3>待批准的变化</h3>
            {plan.changes.map((change, i) => (
              <details key={i} open>
                <summary>
                  {change.kind} · {change.elementId ?? change.slideId}
                </summary>
                {change.summary && <p>{change.summary}</p>}
                <pre>{JSON.stringify({ before: change.before, after: change.after }, null, 2)}</pre>
              </details>
            ))}
            {plan.requiresDelete && (
              <label>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                />
                明确批准半自动删除操作
              </label>
            )}
            <button onClick={apply}>批准并执行半自动指令</button>
            <button
              onClick={() => {
                session.current.clear();
                setPlan(undefined);
                setConfirmed(false);
              }}
            >
              取消半自动计划
            </button>
          </section>
        )}
        <CopyableMessage message={message}/>
      </div>
    </aside>
  );
}
