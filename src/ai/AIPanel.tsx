import { CopyableMessage } from '../CopyableMessage';
import { MaterialList, parseMaterials, type MaterialNeed } from './MaterialList';
import { resourceLabel, objectLabel } from '../displayNames';
import { usePanoramaScope } from './PanoramaScope';
import { useEffect, useMemo, useRef, useState, type Dispatch } from 'react';
import { flushSync } from 'react-dom';
import type { HistoryState } from '../history';
import type { Action } from '../store';
import { resourceKind } from '../resources';
import { readLocalAsset } from '../media';
import { definitionFor, resolveComponent } from '../components/resolve';
import { inspect, inspectWithAssets, PlanSession, validateBindings, type Context } from './engine';
import {
  API_VERSION,
  capabilities,
  AIError,
  fail,
  planSchema,
  type Binding,
  type Grant,
  type PlanInput,
  type Scope,
} from './contract';

function bindingTargetLabel(project: import('../model').Project, b: Binding) {
  const slide = project.slides.find((s) => s.id === b.slideId);
  const e = slide?.elements.find((e) => e.id === b.elementId);
  if (e?.type === 'component')
    try {
      const resolved = resolveComponent(project, e);
      const tour = resolved.values.tour as import('../panorama/model').Tour | undefined;
      const scene = tour?.scenes.find((s) => s.id === b.sceneId);
      if (b.hotspotId)
        return scene?.hotspots.find((h) => h.id === b.hotspotId)?.name ?? '热点已删除';
      if (b.sceneId) return scene?.name ?? '场景已删除';
      if (b.parameterKey)
        return (
          definitionFor(project, e).parameters.find((p) => p.key === b.parameterKey)?.label ??
          '组件参数'
        );
    } catch {}
  return e ? objectLabel(e, slide!.elements) : (slide?.name ?? '目标已删除');
}

export function AIPanel({
  history,
  dispatch,
  onClose,
}: {
  history: HistoryState;
  dispatch: Dispatch<Action>;
  onClose: () => void;
}) {
  const [generateOnDemand, setGenerateOnDemand] = useState(false);
  const [materials, setMaterials] = useState<MaterialNeed[]>([]);
  const [scopeKind, setScopeKind] = useState<Scope['kind']>('slide');
  const [slideId, setSlideId] = useState(history.present.slideId);
  const [parameterKey, setParameterKey] = useState('');
  const [bindings, setBindings] = useState<Binding[]>([]);
  const [assetId, setAssetId] = useState('');
  const [policy, setPolicy] = useState<Binding['policy']>('required');
  const [bindingParameter, setBindingParameter] = useState('');
  const [autoExecute, setAutoExecute] = useState(false);
  const [allowDelete, setAllowDelete] = useState(false);
  const [deleteConfirmed, setDeleteConfirmed] = useState(false);
  const [message, setMessage] = useState('先选定范围和素材，再描述任务。');
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [plan, setPlan] = useState<ReturnType<PlanSession['propose']>>();
  const [config, setConfig] = useState({
    endpoint: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    provider: 'deepseek',
    keyConfigured: false,
    imageModel: '',
  });
  const [key, setKey] = useState('');
  const [models, setModels] = useState(['deepseek-flash', 'deepseek-v4-pro']);
  const [settings, setSettings] = useState(false);
  const [bridge, setBridge] = useState<any>();
  const [externalPlan, setExternalPlan] = useState(false);
  const bridgeGrant = useRef<string | undefined>(undefined);
  const agentHandler =
    useRef<(request: { id: string; name: string; args: any }) => Promise<void>>(undefined);
  const [expiry] = useState(() => Date.now() + 30 * 60 * 1000);
  const session = useRef(new PlanSession()),
    current = useRef<Context>(undefined),
    alive = useRef(true);
  const state = history.present,
    selected =
      state.project.slides
        .find((s) => s.id === state.slideId)
        ?.elements.filter((e) => state.selection.includes(e.id)) ?? [];
  const instance =
    selected.length === 1 && selected[0].type === 'component' ? selected[0] : undefined;
  let parameters: ReturnType<typeof definitionFor>['parameters'] = [];
  try {
    if (instance) parameters = definitionFor(state.project, instance).parameters;
  } catch {}
  const pano = usePanoramaScope(state);
  const scope: Scope = useMemo(
    () =>
      pano.sceneId
        ? {
            kind: 'elements',
            slideId: state.slideId,
            elementIds: state.selection,
            panoramaSceneId: pano.sceneId,
          }
        : scopeKind === 'project'
          ? { kind: 'project' }
          : scopeKind === 'slide'
            ? { kind: 'slide', slideId }
            : {
                kind: scopeKind,
                slideId: state.slideId,
                elementIds: state.selection,
                ...(scopeKind === 'parameter' ? { parameterKey } : {}),
              },
    [scopeKind, slideId, state.slideId, state.selection, parameterKey, pano.sceneId],
  );
  const grant: Grant = {
    projectId: state.project.projectId,
    sessionId: history.sessionId,
    scope,
    permissions: allowDelete ? ['read', 'edit', 'delete', 'export'] : ['read', 'edit', 'export'],
    bindings,
    expiresAt: expiry,
    panoramaMark: pano.mark,
    autoExecute,
  };
  const ctx: Context = { state, revision: history.revision, sessionId: history.sessionId, grant };
  current.current = ctx;
  const keyOfContext = JSON.stringify([
    history.sessionId,
    history.revision,
    scope,
    bindings,
    allowDelete,
    autoExecute,
    pano.key,
    state.slideId,
    state.selection,
  ]);
  useEffect(() => {
    setPlan(undefined);
    setDeleteConfirmed(false);
  }, [keyOfContext]);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      session.current.clear();
      void window.openclass?.agentControl?.('disable');
    };
  }, []);
  useEffect(
    () => window.openclass?.onAgentRequest?.((request) => void agentHandler.current?.(request)),
    [],
  );
  useEffect(() => {
    if (bridgeGrant.current && bridgeGrant.current !== JSON.stringify(grant)) {
      bridgeGrant.current = undefined;
      setBridge(undefined);
      session.current.clear();
      void window.openclass?.agentControl?.('disable');
      setMessage('编辑范围或授权已改变，外部连接已撤销。');
    }
  }, [JSON.stringify(grant)]);
  useEffect(() => {
    void window.openclass?.ai?.('config').then((r) => {
      if (r.ok && alive.current) setConfig(r.data);
    });
  }, []);
  const report = (e: unknown) => setMessage(e instanceof Error ? e.message : String(e));
  const propose = (input: PlanInput) => {
    try {
      const p = session.current.propose(input, current.current!);
      setPlan(p);
      setExternalPlan(false);
      setMessage('计划已校验，批准前不会修改课件。');
    } catch (e) {
      report(e);
    }
  };
  const addBinding = (id: string) => {
    try {
      const element =
        pano.sceneId || scopeKind === 'elements' || scopeKind === 'parameter'
          ? selected[0]
          : undefined;
      if ((scopeKind === 'elements' || scopeKind === 'parameter') && selected.length !== 1)
        throw Error('绑定时请选中一个目标对象');
      const param = scopeKind === 'parameter' ? parameterKey : bindingParameter;
      const b: Binding = {
        id: crypto.randomUUID(),
        assetId: id,
        slideId: scopeKind === 'slide' ? slideId : state.slideId,
        policy,
        usage:
          policy === 'reference-only' || policy === 'excluded'
            ? 'reference'
            : element?.type === 'component'
              ? 'component-parameter'
              : element
                ? 'replace'
                : 'insert',
        ...(element ? { elementId: element.id } : {}),
        ...(element?.type === 'component' ? { parameterKey: param } : {}),
        ...(pano.sceneId
          ? { sceneId: pano.sceneId, hotspotId: pano.hotspotId, parameterKey: 'tour' }
          : {}),
      };
      validateBindings({ ...ctx, grant: { ...grant, bindings: [...bindings, b] } });
      setBindings([...bindings, b]);
      setMessage('绑定已添加，素材保留在本地。');
    } catch (e) {
      report(e);
    }
  };
  const saveConfig = async () => {
    try {
      const r = await window.openclass?.ai?.('configure', {
        endpoint: config.endpoint,
        model: config.model,
        provider: config.provider,
        imageModel: config.imageModel,
        ...(key ? { key } : {}),
      });
      if (!r?.ok) throw Error(r?.error?.message ?? '模型配置需要桌面版');
      setKey('');
      setConfig(r.data);
      setMessage('模型配置已保存，密钥不进入课件。');
    } catch (e) {
      report(e);
    }
  };
  const generateMaterials = async (requested = materials) => {
    setBusy(true);
    const original = current.current!;
    const remaining = [...requested];
    try {
      if (!config.imageModel) throw Error('请先在模型设置中填写支持图像生成接口的模型ID');
      for (const item of requested.filter((m) => m.kind === 'image' && m.generationPrompt)) {
        setMessage('正在生成图片：' + item.name);
        const r = await window.openclass?.ai?.('image', { prompt: item.generationPrompt });
        if (!alive.current) return;
        if (!r?.ok) throw Error(r?.error?.message ?? '图像生成需要桌面版');
        if (
          current.current!.sessionId !== original.sessionId ||
          JSON.stringify(current.current!.grant.scope) !== JSON.stringify(original.grant.scope)
        )
          throw Error('工程或授权范围改变，取消导入生成图片');
        const asset = await readLocalAsset(
          new File(
            [await (await fetch(r.data.src)).blob()],
            item.name +
              (r.data.src.startsWith('data:image/jpeg')
                ? '.jpg'
                : r.data.src.startsWith('data:image/webp')
                  ? '.webp'
                  : '.png'),
            { type: r.data.src.slice(5, r.data.src.indexOf(';')) },
          ),
        );
        flushSync(() =>
          dispatch({ type: 'resource.change', operation: { kind: 'import', ...asset } }),
        );
        const assetId = Object.keys(current.current!.state.project.assets).find(
          (id) => current.current!.state.project.assets[id] === asset.src,
        )!;
        flushSync(() =>
          setBindings((old) => [
            ...old,
            {
              id: crypto.randomUUID(),
              assetId,
              slideId: current.current!.grant.scope.slideId ?? current.current!.state.slideId,
              policy: 'optional',
              usage: 'insert',
            },
          ]),
        );
        remaining.splice(remaining.indexOf(item), 1);
        setMaterials([...remaining]);
      }
      if (remaining.length) {
        setMessage('图片已导入并授权；其他素材仍需按清单补齐。');
        return;
      }
      await modelRequest('plan', true);
    } catch (e) {
      report(e);
    } finally {
      setBusy(false);
    }
  };
  const modelRequest = async (mode: 'probe' | 'models' | 'plan', afterImages = false) => {
    setBusy(true);
    const initial = current.current!;
    try {
      if (mode === 'plan') {
        if (plan) session.current.cancel(plan.planId);
        setPlan(undefined);
        setMessage('正在处理当前任务，尚未修改工程…');
        validateBindings(initial);
        if (!prompt.trim()) throw Error('请描述编辑任务');
        if (scope.kind === 'parameter' && !parameterKey) throw Error('请选择参数');
      }
      const context = mode === 'plan' ? await inspectWithAssets(initial) : undefined;
      let referenceRepair: string | undefined;
      for (let attempt = 0; attempt < 2; attempt++) {
        if (!alive.current) return;
        if (
          mode === 'plan' &&
          (current.current!.state.project !== initial.state.project ||
            JSON.stringify(current.current!.grant) !== JSON.stringify(initial.grant))
        )
          throw Error('请求期间工程或选区已改变，请重新生成');
        const r = await window.openclass?.ai?.(
          mode,
          mode === 'plan'
            ? {
                prompt,
                context: { ...context, ...(referenceRepair ? { referenceRepair } : {}) },
                schema: planSchema,
              }
            : undefined,
        );
        if (!alive.current) return;
        if (!r?.ok) throw Error(r?.error?.message ?? '连接模型需要桌面版');
        if (mode === 'models') {
          setModels(r.data.models);
          setMessage('已从服务读取模型列表；模型能力仍需测试。');
          return;
        }
        if (mode === 'probe') {
          setMessage('结构化工具调用测试通过（未发送课件或素材）。');
          return;
        }
        if (
          current.current!.state.project !== initial.state.project ||
          JSON.stringify(current.current!.grant) !== JSON.stringify(initial.grant)
        )
          throw Error('请求期间工程或选区已改变，请重新生成');
        setMaterials(parseMaterials(r.data.materials));
        if (r.data.notice) {
          const missing = parseMaterials(r.data.materials);
          if (
            generateOnDemand &&
            config.imageModel &&
            !afterImages &&
            missing.some((m) => m.kind === 'image' && m.generationPrompt)
          ) {
            await generateMaterials(missing);
            return;
          }
          setMessage('工程未修改：' + r.data.notice);
          return;
        }
        try {
          const p = session.current.propose(r.data.plan, current.current!);
          if (autoExecute && !p.requiresDelete) {
            const c = current.current!;
            session.current.approve(p.planId, c);
            const result = session.current.apply(p.planId, crypto.randomUUID(), c, (project) => {
              flushSync(() =>
                dispatch({
                  type: 'ai.commit',
                  project,
                  expectedRevision: c.revision,
                  sessionId: c.sessionId,
                }),
              );
              if (current.current!.state.project !== project) throw Error('工程变化，自动执行取消');
              return current.current!.revision;
            });
            setPlan(undefined);
            setMessage('已在授权范围自动执行 ' + result.affectedIds.length + ' 项变化，可撤销。');
            return;
          }
          setPlan(p);
          setExternalPlan(false);
          setMessage(
            attempt
              ? '模型计划已修正，请核对计划并批准；课件尚未修改。'
              : '计划已校验，批准前不会修改课件。',
          );
          return;
        } catch (e) {
          if (
            attempt === 0 &&
            e instanceof AIError &&
            ['invalid_reference', 'resource_type_mismatch'].includes(e.code)
          ) {
            referenceRepair = e.message;
            setMessage(
              '模型的对象引用或素材用途不匹配，正在纠正一次（会增加一次模型请求）；课件未修改。',
            );
            continue;
          }
          throw e;
        }
      }
    } catch (e) {
      report(e);
    } finally {
      if (alive.current) setBusy(false);
    }
  };
  const apply = () => {
    if (!plan) return;
    try {
      const c = current.current!;
      session.current.approve(plan.planId, c, deleteConfirmed);
      if (externalPlan) {
        setMessage('此计划已批准，Agent 可执行；修改工程或授权后批准失效。');
        return;
      }
      const result = session.current.apply(plan.planId, crypto.randomUUID(), c, (project) => {
        flushSync(() =>
          dispatch({
            type: 'ai.commit',
            project,
            expectedRevision: c.revision,
            sessionId: c.sessionId,
          }),
        );
        if (current.current!.state.project !== project) throw Error('工程已变化，提交未执行');
        return current.current!.revision;
      });
      setPlan(undefined);
      setMessage(`已执行 ${result.affectedIds.length} 项变化，可用撤销恢复。`);
    } catch (e) {
      report(e);
    }
  };
  agentHandler.current = async ({ id, name, args }) => {
    try {
      const c = current.current!;
      if (!bridgeGrant.current || bridgeGrant.current !== JSON.stringify(c.grant))
        fail('not_connected', '外部连接尚未授权');
      const data = { ...(await inspectWithAssets(c)), audit: session.current.audit };
      if (current.current !== c || bridgeGrant.current !== JSON.stringify(c.grant))
        fail('stale_revision', '上下文读取期间发生变化，请重试');
      if (!args || typeof args !== 'object' || Array.isArray(args))
        fail('invalid_arguments', '工具参数无效');
      const fields: Record<string, string[]> = {
        openclass_capabilities: [],
        openclass_inspect: [],
        openclass_preview: ['plan'],
        openclass_apply: ['planId', 'requestId'],
        openclass_cancel: ['planId'],
        openclass_output: ['kind'],
      };
      if (!fields[name]) fail('unsupported_capability', '工具不存在');
      if (Object.keys(args).some((k) => !fields[name].includes(k)))
        fail('invalid_arguments', '未知工具参数');
      let result: unknown;
      if (name === 'openclass_capabilities')
        result = {
          apiVersion: API_VERSION,
          capabilities,
          planSchema,
          scope: c.grant.scope,
          permissions: c.grant.permissions,
        };
      else if (name === 'openclass_inspect') result = data;
      else if (name === 'openclass_preview') {
        if (plan) session.current.cancel(plan.planId);
        const p = session.current.propose(args.plan, c);
        setPlan(p);
        setExternalPlan(true);
        setDeleteConfirmed(false);
        setMessage('Agent 已提交计划，请核对变化后批准。');
        result = p;
      } else if (name === 'openclass_apply') {
        result = session.current.apply(args.planId, args.requestId, c, (project) => {
          flushSync(() =>
            dispatch({
              type: 'ai.commit',
              project,
              expectedRevision: c.revision,
              sessionId: c.sessionId,
            }),
          );
          if (current.current!.state.project !== project) throw Error('提交未执行');
          return current.current!.revision;
        });
        setPlan(undefined);
        setMessage('Agent 计划已执行，可撤销。');
      } else if (name === 'openclass_cancel') {
        if (typeof args.planId !== 'string') fail('invalid_arguments', '缺少 planId');
        session.current.cancel(args.planId);
        setPlan(undefined);
        result = { cancelled: true };
      } else {
        if (c.grant.scope.kind !== 'project' || !c.grant.permissions.includes('export'))
          fail('permission_denied', '保存/导出整个工程需要工程范围及导出权限');
        if (!['save', 'html'].includes(args.kind)) fail('invalid_arguments', '输出类型无效');
        if (
          !window.confirm(
            `外部 Agent 请求${args.kind === 'save' ? '另存工程' : '导出离线 HTML'}。是否打开文件选择框，由你确认位置和覆盖？`,
          )
        )
          fail('requires_confirmation', '用户取消了文件输出');
        if (args.kind === 'save') {
          const r = await window.openclass!.saveProject({ project: c.state.project, saveAs: true });
          if (r.status === 'ok')
            dispatch({
              type: 'document.saved',
              sessionId: c.sessionId,
              revision: c.revision,
              documentId: r.documentId,
              name: r.name,
            });
          result = r;
        } else result = await window.openclass?.exportHTML?.(c.state.project);
      }
      window.openclass?.agentReply?.(id, { ok: true, data: result });
    } catch (e) {
      window.openclass?.agentReply?.(id, {
        ok: false,
        error: {
          code: e instanceof AIError ? e.code : 'invalid_arguments',
          message: e instanceof Error ? e.message : '工具调用失败',
        },
      });
    }
  };
  return (
    <aside className="ai-panel" aria-label="AI 辅助编辑">
      <div className="preview-heading">
        <strong>AI 辅助编辑</strong>
        <button onClick={onClose} aria-label="关闭 AI 面板" title="关闭 AI 面板">
          ×
        </button>
      </div>
      <div className="panel-scroll-body">
        <p>
          先预览，再批准。图片、音频和视频保留本地；模型仅接收任务文字及范围内课件文字、结构和资源元数据。
        </p>
        <MaterialList
          items={materials}
          busy={busy}
          onGenerate={config.imageModel ? () => void generateMaterials() : undefined}
        />
        <label>
          <input
            type="checkbox"
            checked={generateOnDemand}
            onChange={(e) => setGenerateOnDemand(e.target.checked)}
          />
          允许任务需要时生成缺失图片并继续（需配置图像模型）
        </label>
        <button onClick={() => setSettings(!settings)}>模型设置</button>
        <details>
          <summary>外部 Agent 连接</summary>
          <p>
            授权当前显示的目标范围及读写权限；15
            分钟后过期。更改范围或关闭面板会撤销连接。每个修改计划仍需在此批准。
          </p>
          <button
            onClick={async () => {
              try {
                const r = await window.openclass?.agentControl?.('enable');
                if (!r?.ok) throw Error('桥接需要桌面版');
                bridgeGrant.current = JSON.stringify(current.current!.grant);
                setBridge(r);
                setMessage('外部连接已启用。连接令牌只用于当前会话，请勿分享。');
              } catch (e) {
                report(e);
              }
            }}
          >
            启用当前范围的 Agent 桥接
          </button>
          <button
            disabled={!bridge}
            onClick={() => {
              bridgeGrant.current = undefined;
              setBridge(undefined);
              session.current.clear();
              void window.openclass?.agentControl?.('disable');
            }}
          >
            撤销 Agent 授权
          </button>
          {bridge && (
            <>
              <p>将以下配置用于支持 stdio MCP 的本地宿主（内含临时令牌）。</p>
              <textarea
                aria-label="Agent 临时连接配置"
                readOnly
                value={JSON.stringify(
                  {
                    mcpServers: {
                      openclass: {
                        command: bridge.command,
                        args: bridge.args,
                        env: {
                          ELECTRON_RUN_AS_NODE: '1',
                          OPENCLASS_BRIDGE_URL: bridge.url,
                          OPENCLASS_BRIDGE_TOKEN: bridge.token,
                        },
                      },
                    },
                  },
                  null,
                  2,
                )}
              />
            </>
          )}
        </details>
        {settings && (
          <fieldset>
            <legend>模型连接</legend>
            <label>
              服务
              <select
                aria-label="AI 服务"
                value={config.provider}
                onChange={(e) => setConfig({ ...config, provider: e.target.value })}
              >
                <option value="deepseek">DeepSeek</option>
                <option value="compatible">兼容 Chat Completions API</option>
              </select>
            </label>
            <label>
              服务地址
              <input
                aria-label="AI 服务地址"
                value={config.endpoint}
                onChange={(e) => setConfig({ ...config, endpoint: e.target.value })}
              />
            </label>
            <label>
              模型
              <input
                aria-label="AI 模型"
                list="ai-models"
                value={config.model}
                onChange={(e) => setConfig({ ...config, model: e.target.value })}
              />
              <datalist id="ai-models">
                {models.map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </label>
            <label>
              图像生成模型（可选）
              <input
                aria-label="AI 图像模型"
                value={config.imageModel ?? ''}
                onChange={(e) => setConfig({ ...config, imageModel: e.target.value })}
              />
            </label>
            <p>
              仅为明确支持 Images
              接口的服务填写图像模型ID；使用同一服务地址和密钥，返回b64_json图片。不填写时仅提供素材清单，不假定文本模型可生成图像。
            </p>
            <p>
              DeepSeek Flash 优先用于日常低成本编辑；Pro
              可选。费用以服务商为准，可刷新模型列表或自填 ID。
            </p>
            <label>
              API Key
              <input
                aria-label="AI API Key"
                type="password"
                autoComplete="off"
                value={key}
                placeholder={config.keyConfigured ? '已保存；留空保留' : '仅保存在本机加密配置'}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <button disabled={busy} onClick={() => void saveConfig()}>
              保存模型设置
            </button>
            <button disabled={busy} onClick={() => void modelRequest('models')}>
              刷新模型列表
            </button>
            <button disabled={busy} onClick={() => void modelRequest('probe')}>
              测试工具调用（可能计费）
            </button>
          </fieldset>
        )}
        <fieldset>
          <legend>编辑范围</legend>
          <label>
            <input
              type="checkbox"
              checked={autoExecute}
              onChange={(e) => setAutoExecute(e.target.checked)}
            />
            授权本次面板会话自动执行通过校验的模型计划（删除仍需逐次确认）
          </label>
          <select
            aria-label="AI 编辑范围"
            value={scopeKind}
            onChange={(e) => setScopeKind(e.target.value as Scope['kind'])}
          >
            <option value="slide">指定页面</option>
            <option value="elements">画布选中对象 / 组件</option>
            <option value="parameter">组件指定参数</option>
            <option value="project">整份工程</option>
          </select>
          {scopeKind === 'slide' ? (
            <select
              aria-label="AI 目标页面"
              value={slideId}
              onChange={(e) => setSlideId(e.target.value)}
            >
              {state.project.slides.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          ) : (
            <p>
              {scopeKind === 'project'
                ? '授权整份工程'
                : `当前选中 ${selected.length} 个对象：${selected.map((e) => objectLabel(e, selected)).join('、')}`}
            </p>
          )}
          {pano.control}
          {scopeKind === 'parameter' && (
            <select
              aria-label="AI 目标参数"
              value={parameterKey}
              onChange={(e) => setParameterKey(e.target.value)}
            >
              <option value="">选择参数</option>
              {parameters.map((p) => (
                <option key={p.key} value={p.key}>
                  {p.label}
                </option>
              ))}
            </select>
          )}
          <label>
            <input
              type="checkbox"
              checked={allowDelete}
              onChange={(e) => setAllowDelete(e.target.checked)}
            />
            允许提出删除计划（执行前另行确认）
          </label>
        </fieldset>
        <fieldset
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const id = e.dataTransfer.getData('application/x-openclass-asset');
            if (id) addBinding(id);
            else setMessage('请先通过导入素材将文件加入资源库，再建立绑定。');
          }}
        >
          <legend>本地资源绑定（可拖入下方素材）</legend>
          <div className="ai-assets">
            {Object.entries(state.project.assets).map(([id, src]) => (
              <button
                key={id}
                draggable
                onDragStart={(e) => e.dataTransfer.setData('application/x-openclass-asset', id)}
                onClick={() => setAssetId(id)}
                aria-pressed={assetId === id}
              >
                {resourceLabel(state.project, id)} · {resourceKind(src)}
              </button>
            ))}
          </div>
          <label>
            导入素材
            <input
              aria-label="AI 导入素材"
              type="file"
              accept=".png,.jpg,.jpeg,.webp,.mp3,.wav,.ogg,.mp4,.webm"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                try {
                  const asset = await readLocalAsset(file);
                  if (!alive.current) return;
                  flushSync(() =>
                    dispatch({ type: 'resource.change', operation: { kind: 'import', ...asset } }),
                  );
                  const importedId = Object.entries(current.current!.state.project.assets).find(
                    ([, src]) => src === asset.src,
                  )?.[0];
                  if (importedId) setAssetId(importedId);
                  setMessage(
                    '素材已导入并选中。请选择页面或对应媒体对象，点击“绑定到当前目标”，然后重新发送任务。',
                  );
                } catch (err) {
                  report(err);
                }
                e.target.value = '';
              }}
            />
          </label>
          <select
            aria-label="AI 绑定政策"
            value={policy}
            onChange={(e) => setPolicy(e.target.value as Binding['policy'])}
          >
            <option value="required">必须使用</option>
            <option value="optional">可选使用</option>
            <option value="reference-only">仅供参考，不嵌入</option>
            <option value="excluded">禁止使用</option>
          </select>
          {pano.bindingControl}
          {instance && !pano.sceneId && scopeKind !== 'parameter' && (
            <select
              aria-label="AI 图片参数"
              value={bindingParameter}
              onChange={(e) => setBindingParameter(e.target.value)}
            >
              <option value="">选择图片参数</option>
              {parameters
                .filter((p) => ['image', 'media'].includes(p.type))
                .map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
            </select>
          )}
          <button disabled={!assetId} onClick={() => addBinding(assetId)}>
            绑定到当前目标
          </button>
          {bindings.map((b) => (
            <div key={b.id}>
              <span>
                {resourceLabel(state.project, b.assetId)} → {bindingTargetLabel(state.project, b)} ·{' '}
                {b.policy}
              </span>
              <button onClick={() => setBindings(bindings.filter((v) => v.id !== b.id))}>
                移除此绑定
              </button>
            </div>
          ))}
          <button
            disabled={!bindings.some((b) => b.policy === 'required' || b.policy === 'optional')}
            onClick={() =>
              propose({
                expectedRevision: history.revision,
                operations: bindings
                  .filter((b) => b.policy === 'required' || b.policy === 'optional')
                  .map((b) =>
                    b.sceneId
                      ? {
                          id: b.hotspotId ? 'panorama.hotspot.update' : 'panorama.scene.update',
                          slideId: b.slideId,
                          elementId: b.elementId,
                          sceneId: b.sceneId,
                          ...(b.hotspotId ? { hotspotId: b.hotspotId } : {}),
                          patch: { assetId: b.assetId },
                        }
                      : {
                          id: 'asset.assign',
                          slideId: b.slideId,
                          assetId: b.assetId,
                          ...(b.elementId ? { elementId: b.elementId } : {}),
                          ...(b.parameterKey ? { parameterKey: b.parameterKey } : {}),
                        },
                  ),
              })
            }
          >
            本地预览绑定操作
          </button>
        </fieldset>
        <label>
          编辑任务
          <textarea
            aria-label="AI 编辑任务"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            maxLength={5000}
          />
        </label>
        <button disabled={busy || !prompt.trim()} onClick={() => void modelRequest('plan')}>
          {busy ? '正在请求…' : '发送任务并生成计划'}
        </button>
        {plan && (
          <section aria-label="AI 变更预览" data-plan-id={plan.planId}>
            <h3>待批准的变化</h3>
            {plan.changes.map((c, i) => (
              <details key={i} open>
                <summary>
                  {c.kind} · {c.elementId ?? c.slideId}
                </summary>
                {c.summary && <p>{c.summary}</p>}
                <pre>{JSON.stringify({ before: c.before, after: c.after }, null, 2)}</pre>
              </details>
            ))}
            {plan.requiresDelete && (
              <label>
                <input
                  type="checkbox"
                  checked={deleteConfirmed}
                  onChange={(e) => setDeleteConfirmed(e.target.checked)}
                />
                明确批准上述删除操作
              </label>
            )}
            <button onClick={apply}>{externalPlan ? '批准 Agent 计划' : '批准并执行计划'}</button>
            <button
              onClick={() => {
                session.current.cancel(plan.planId);
                setPlan(undefined);
                setMessage('计划已取消，课件未修改。');
              }}
            >
              取消计划
            </button>
          </section>
        )}
        <CopyableMessage message={message}/>
      </div>
    </aside>
  );
}
