import { copyPlainText } from '../clipboardText';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Analysis } from './source';
import type { Project } from '../model';
import {
  conversionCatalog,
  defaultConversionPlan,
  buildNativeProject,
  type ConversionResult,
  type ConversionCatalog,
} from './native';
import {
  conversionPrompt,
  splitConversionPrompt,
  parseConversionResponse,
  pageRebuildPrompt,
  mergeRebuildPage,
} from './ai';
import { packProject } from '../projectIO';
import { exportHTML } from '../exporter';
import type { RebuildPlan } from './rebuild';
import type { ConversionPlan } from './native';
import { FeatureAuditPanel } from './FeatureAuditPanel';
import { MixedRegionPanel } from './MixedRegionPanel';
import type { FeatureAudit } from './featureAudit';
import { checkpointKey, readCheckpoint, writeCheckpoint, partialRebuild, rebindCheckpoint, type ConversionCheckpoint, type PageProgress } from './checkpoint';
import { newDiagnostics, appendDiagnostic, appendAttempt, persistDiagnostics, diagnosticZip, instrumentConversionPreview, type ConversionAttempt } from './diagnostics';

type Props = {
  analysis: Analysis;
  name: string;
  width: number;
  height: number;
  incomplete: boolean;
  onImport: (p: Project) => Promise<boolean>;
};
export function NativeImportPanel(props: Props) {
  const inspected = useMemo(() => {
    try {
      return { catalog: conversionCatalog(props.analysis) };
    } catch (e) {
      return { error: String(e) };
    }
  }, [props.analysis]);
  if (!inspected.catalog)
    return <p role="alert">原生分页暂不可用：{inspected.error}。仍可使用HTML保真导入。</p>;
  return <NativeImportContent {...props} catalog={inspected.catalog} />;
}
function NativeImportContent({
  analysis,
  name,
  width,
  height,
  incomplete,
  onImport,
  catalog,
}: Props & { catalog: ConversionCatalog }) {
  const [plan, setPlan] = useState(() => defaultConversionPlan(catalog));
  const [draft, setDraft] = useState<RebuildPlan>();
  const [targetPage, setTargetPage] = useState(catalog.pages[0]?.id || '');
  const [progress, setProgress] = useState('');
  const [result, setResult] = useState<ConversionResult>(),
    [preview, setPreview] = useState(''),
    [busy, setBusy] = useState(false),
    [error, setError] = useState('');
  const [requirement, setRequirement] = useState(
      '重建可编辑的文字、图片、按钮与交互，用变量、条件、显隐、拖放和页面跳转实现来源逻辑。逐项说明无法还原的部分，附带原网页对照。',
    ),
    [response, setResponse] = useState('');
  const [config, setConfig] = useState({
      endpoint: 'https://api.deepseek.com',
      model: '',
      provider: 'deepseek',
      keyConfigured: false,
    }),
    [key, setKey] = useState('');
  const token = useRef(0);
  const [checkpoint, setCheckpoint] = useState<ConversionCheckpoint>();
  const checkpointRef = useRef<ConversionCheckpoint | undefined>(undefined);
  const [storageReady, setStorageReady] = useState(false);
  const [repairLimit,setRepairLimit] = useState(0);
  const diagnostics = useRef(newDiagnostics());
  const diagnosticKey = useRef('');
  const diagnosticDirty = useRef(false);
  const previewFrame = useRef<HTMLIFrameElement>(null);
  const [previewChannel] = useState(()=>crypto.randomUUID());
  const [originalPreview,setOriginalPreview] = useState('');
  const [showOriginal,setShowOriginal] = useState(false);
  const [feedback,setFeedback] = useState('');
  const [feedbackKind,setFeedbackKind] = useState('操作不一致');
  const record = (kind:string,detail:unknown) => {appendDiagnostic(diagnostics.current,kind,detail);diagnosticDirty.current=true;};
  const parseLogged = (text:string,scope:ConversionCatalog) => {
    const attempt:ConversionAttempt={time:new Date().toISOString(),page:scope.pages.map(p=>p.id).join(','),original:text.slice(0,1000000),repairs:[]};
    try { return parseConversionResponse(text,scope,(corrected,repairs)=>{attempt.corrected=JSON.stringify(corrected);attempt.repairs=repairs;}); }
    catch(e){attempt.error=String(e);throw e;}
    finally{appendAttempt(diagnostics.current,attempt);diagnosticDirty.current=true;}
  };
  useEffect(()=>{
    const receive=(event:MessageEvent)=>{
      if(event.source!==previewFrame.current?.contentWindow || event.data?.channel!==previewChannel || !Array.isArray(event.data.events))return;
      for(const entry of event.data.events.slice(0,100)) {
        try {if(JSON.stringify(entry).length<=6000)record('preview',entry);}catch{/* Ignore malformed frame messages. */}
      }
      if(Number.isSafeInteger(event.data.dropped) && event.data.dropped>0) diagnostics.current.dropped+=Math.min(100000,event.data.dropped);
    };
    const flush=()=>{
      if(!diagnosticDirty.current||!diagnosticKey.current)return;
      diagnosticDirty.current=false;
      void persistDiagnostics(diagnosticKey.current,structuredClone(diagnostics.current)).catch(()=>{diagnosticDirty.current=true;});
    };
    window.addEventListener('message',receive);
    const timer=setInterval(flush,2000);
    return()=>{window.removeEventListener('message',receive);clearInterval(timer);flush();};
  },[previewChannel]);
  useEffect(()=>{
    const version=++token.current;
    setStorageReady(false);setCheckpoint(undefined);checkpointRef.current=undefined;setDraft(undefined);
    setResult(undefined);setPreview('');
    setOriginalPreview('');setShowOriginal(false);
    if(diagnosticKey.current && diagnosticDirty.current) void persistDiagnostics(diagnosticKey.current,structuredClone(diagnostics.current)).catch(()=>{});
    diagnosticKey.current='';diagnostics.current=newDiagnostics();diagnosticDirty.current=false;
    void (async()=>{
      const fingerprint=await checkpointKey(analysis,{name,width,height,incomplete,requirement,pages:catalog.pages});
      const saved=await readCheckpoint(fingerprint);
      const savedLog=await persistDiagnostics(fingerprint).catch(()=>undefined);
      if(version!==token.current)return;
      diagnosticKey.current=fingerprint;diagnostics.current=savedLog||newDiagnostics();
      const next:ConversionCheckpoint=saved?.version===1?rebindCheckpoint(saved,catalog.contextId):{version:1,fingerprint,savedAt:Date.now(),pages:{}};
      checkpointRef.current=next;setCheckpoint(next);setDraft(next.draft);setStorageReady(true);
      if(next.draft)setProgress('已恢复本地转换检查点；已生成页面不会重复请求。');
    })().catch(e=>{if(version===token.current)setError('无法读写转换检查点，请检查本机存储：'+String(e));});
    return ()=>{token.current++;};
  },[analysis,catalog,name,width,height,incomplete,requirement]);
  useEffect(() => {
    setPlan(defaultConversionPlan(catalog));
    setResult(undefined);
    setPreview('');
    setResponse('');
    setDraft(undefined);
    setTargetPage(catalog.pages[0]?.id || '');
    setProgress('');
  }, [catalog, name, width, height, incomplete]);
  useEffect(() => {
    void window.openclass
      ?.ai?.('config')
      .then((r) => {
        if (r.ok) setConfig(r.data);
      })
      .catch(() => setError('无法读取模型配置，半自动仍可使用'));
  }, []);
  const prompt = targetPage
    ? pageRebuildPrompt(catalog, requirement, { width, height }, targetPage, draft?.variables, draft?.componentDefinitions)
    : conversionPrompt(catalog, requirement, { width, height });
  const packets = useMemo(()=>splitConversionPrompt(prompt),[prompt]);
  const [packetIndex,setPacketIndex] = useState(0);
  const [copiedPacket,setCopiedPacket] = useState(-1);
  useEffect(()=>{setPacketIndex(0);setCopiedPacket(-1);},[prompt]);
  const currentPacket=Math.min(packetIndex,packets.length-1);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError('');
    try {
      await fn();
    } catch (e) {
      record('error',{message:String(e)});
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };
  const generate = async (p: ConversionPlan | RebuildPlan = plan) => {
    const version = token.current;
    const next = await buildNativeProject(analysis, catalog, p, {
      name,
      width,
      height,
      incomplete,
    });
    if (version === token.current) {
      setResult(next);
      setPreview('');
    }
  };
  const saveProgress = async (pages:Record<string,PageProgress>, nextDraft=checkpointRef.current?.draft) => {
    const current=checkpointRef.current;
    if(!current)throw Error('检查点尚未准备好');
    const next={...current,savedAt:Date.now(),pages,draft:nextDraft};
    await writeCheckpoint(next);
    if(checkpointRef.current?.fingerprint===next.fingerprint){checkpointRef.current=next;setCheckpoint(next);setDraft(nextDraft);}
  };
  const acceptPage = async (text:string,pageId:string, parsed?:ConversionPlan|RebuildPlan) => {
    const page=catalog.pages.find(p=>p.id===pageId)!;
    const incoming=parsed??parseLogged(text,{...catalog,pages:[page]});
    if(incoming.version!==2)throw Error('自动重建需要v2对象方案，模型返回了旧版路由方案');
    const merged=mergeRebuildPage(checkpointRef.current?.draft,incoming,catalog);
    // Build a copy with explicit page slots before replacing the last usable plan.
    await buildNativeProject(analysis,catalog,{...partialRebuild(merged,catalog),includeOriginal:false},{name,width,height,incomplete});
    return merged;
  };
  const restoreBackup = async (file:File) => {
    if(file.size>20*1024*1024)throw Error('检查点文件超过20MB');
    const incoming=JSON.parse(await file.text()) as ConversionCheckpoint;
    if(incoming.version!==1 || incoming.fingerprint!==checkpointRef.current?.fingerprint)
      throw Error('检查点不属于当前网页和转换设置，不能恢复到其他课件');
    let merged:RebuildPlan|undefined;
    for(const page of incoming.draft?.pages||[]) {
      const parsed=parseConversionResponse(JSON.stringify({...incoming.draft,contextId:catalog.contextId,pages:[page]}),{...catalog,pages:catalog.pages.filter(p=>p.id===page.id)});
      if(parsed.version!==2)throw Error('检查点方案无效');
      merged=mergeRebuildPage(merged,parsed,catalog);
    }
    if(merged)await buildNativeProject(analysis,catalog,{...partialRebuild(merged,catalog),includeOriginal:false},{name,width,height,incomplete});
    const pages=Object.fromEntries(catalog.pages.map(p=>[p.id,merged?.pages.some(v=>v.id===p.id)
      ? {state:'ready' as const,raw:JSON.stringify({...merged,pages:merged.pages.filter(v=>v.id===p.id)})}
      : {state:'pending' as const}]));
    await saveProgress(pages,merged);setProgress('检查点备份已恢复。');
  };
  const revalidateSaved = async () => {
    const version=token.current;
    let accepted=0;
    for(const page of catalog.pages) {
      const item=checkpointRef.current?.pages[page.id];
      if(!item?.raw || item.state==='ready')continue;
      try {
        const merged=await acceptPage(item.raw,page.id);
        if(version!==token.current)return;
        await saveProgress({...checkpointRef.current!.pages,[page.id]:{state:'ready',raw:item.raw}},merged);accepted++;
      }catch(e){
        if(version!==token.current)return;
        await saveProgress({...checkpointRef.current!.pages,[page.id]:{...item,state:'failed',error:String(e)}});
      }
    }
    const saved=checkpointRef.current!;
    if(saved.draft && catalog.pages.every(p=>saved.pages[p.id]?.state==='ready')) {
      await generate(saved.draft);
      setProgress(`本地修正恢复 ${accepted} 页，全部页面已生成，可直接预览；没有调用模型。`);
    }else setProgress(`已用当前校验规则复核保存的回复，恢复 ${accepted} 页；没有调用模型。其余失败页已更新具体错误。`);
  };
  const convertPages = async (only?:string) => {
    const version=token.current;
    for(const [i,page] of catalog.pages.entries()) {
      if(only && page.id!==only)continue;
      if(!only && ['ready','skipped'].includes(checkpointRef.current?.pages[page.id]?.state||''))continue;
      if(version!==token.current)return;
      await saveProgress({...checkpointRef.current!.pages,[page.id]:{...checkpointRef.current!.pages[page.id],state:'running',error:undefined}});
      setTargetPage(page.id);
      const previous=checkpointRef.current?.draft;
      const chunks=splitConversionPrompt(pageRebuildPrompt(catalog,requirement,{width,height},page.id,previous?.variables,previous?.componentDefinitions));
      const conversation:{role:'user'|'assistant';content:string}[]=[];
      let raw='';
      try {
        const request=async(prompt:string,receiving=false)=>{
          if(version!==token.current)throw Error('转换已停止');
          const r=await window.openclass!.ai!('html-conversion',{prompt,messages:conversation,receiving});
          if(version!==token.current)throw Error('转换已停止');
          if(!r.ok)throw Error(r.error.message);
          conversation.push({role:'user',content:prompt},{role:'assistant',content:r.data.text});
          return r.data.text as string;
        };
        for(const [j,chunk] of chunks.entries()) {
          setProgress(`正在重建第 ${i+1}/${catalog.pages.length} 页：${page.name}，资料 ${j+1}/${chunks.length}`);
          raw=await request(chunk,j<chunks.length-1);
        }
        for(let repair=0;;repair++) {
          setResponse(raw);
          await saveProgress({...checkpointRef.current!.pages,[page.id]:{state:'running',raw}});
          try {
            const merged=await acceptPage(raw,page.id);
            if(version!==token.current)return;
            await saveProgress({...checkpointRef.current!.pages,[page.id]:{state:'ready',raw}},merged);
            break;
          }catch(e) {
            if(repair>=repairLimit)throw e;
            setProgress(`${page.name}：正在修复本页（${repair+1}/${repairLimit}），保留其他页面`);
            raw=await request(`仅修复刚才这一页的JSON。校验错误：${String(e).slice(0,6000)}。保留既有页段ID、全局变量与组件约定及原本功能，不删除功能规避校验。返回本页完整v2 JSON，不返回差异补丁。`);
          }
        }
      }catch(e) {
        if(version!==token.current)return;
        await saveProgress({...checkpointRef.current!.pages,[page.id]:{state:'failed',raw,error:String(e)}});
      }
    }
    if(version!==token.current)return;
    const saved=checkpointRef.current!;
    if(catalog.pages.every(p=>saved.pages[p.id]?.state==='ready') && saved.draft) {
      await generate(saved.draft);setProgress('全部页面已生成。请像平时授课一样整体预览，发现差异可标记问题。');
    } else setProgress('本轮处理结束：成功结果已保存。可重试失败页、手动修复，或生成带待转换占位页的部分结果。');
  };
  const download = async () => {
    if (!result) return;
    const b = await packProject(result.project),
      url = URL.createObjectURL(new Blob([new Uint8Array(b)]));
    const a = document.createElement('a');
    a.href = url;
    a.download = name.replace(/[<>:"/\\|?*]/g, '_') + '-原生转换.ocproj';
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };
  const resultPlan = (result?.project.htmlImportReport as { plan?: ConversionPlan | RebuildPlan } | undefined)?.plan;
  return (
    <section aria-label="原生分页与AI转换" className="html-native-panel">
      <h3>原生分页与 AI 转换</h3>
      <p>
        离线测量静态布局，不运行来源脚本。HTML页段合并到一张完整原网页中保留交互；原生页不承诺逐像素一致。页段内容、范围变化后需重新生成方案。
      </p>
      <fieldset disabled={busy}>
        <legend>分页方案（{catalog.pages.length} 个页段）</legend>
        {plan.pages.map((p, i) => (
          <div key={p.id} className="html-import-row">
            <label>
              第{i + 1}页名称
              <input
                aria-label={`转换页名 ${p.id}`}
                value={p.name}
                onChange={(e) => {
                  setResult(undefined);
                  setPlan({
                    ...plan,
                    pages: plan.pages.map((x) =>
                      x.id === p.id ? { ...x, name: e.target.value } : x,
                    ),
                  });
                }}
              />
            </label>
            <label>
              转换方式
              <select
                aria-label={`转换方式 ${p.id}`}
                value={p.mode}
                onChange={(e) => {
                  setResult(undefined);
                  setPlan({
                    ...plan,
                    pages: plan.pages.map((x) =>
                      x.id === p.id ? { ...x, mode: e.target.value as 'native' | 'html' } : x,
                    ),
                  });
                }}
              >
                <option value="native">原生可编辑页</option>
                <option value="html">保留HTML交互</option>
              </select>
            </label>
            <button
              disabled={!i}
              onClick={() => {
                const pages = [...plan.pages];
                [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]];
                setPlan({ ...plan, pages });
                setResult(undefined);
              }}
            >
              上移
            </button>
            <small>
              {catalog.pages.find((c) => c.id === p.id)?.complex ? '含动态内容，需核验交互' : ''}
            </small>
          </div>
        ))}
        <label className="html-import-check">
          <input
            type="checkbox"
            checked={plan.includeOriginal}
            onChange={(e) => {
              setResult(undefined);
              setPlan({ ...plan, includeOriginal: e.target.checked });
            }}
          />
          附带完整原网页作为回退页
        </label>
        <button onClick={() => void run(() => generate())}>离线生成分页课件</button>
      </fieldset>
      <details>
        <summary>AI 半自动 / 全自动转换</summary>
        <p>
          半自动无需API
          Key。复制提示词交给模型，再粘贴JSON。AI会收到页段索引、媒体名称，以及完整保留的HTML/CSS/内联脚本源码；字面量形式的内嵌关卡会独立列出、逐页发送（可在下方完整提示词中检查）；不上传媒体二进制或密钥。模型生成对象、变量和交互后，由本地校验并生成预览，不覆盖当前工程。
        </p>
        <fieldset disabled={busy}>
          <label>
            半自动本次生成范围
            <select
              aria-label="AI重建页段"
              value={targetPage}
              onChange={(e) => setTargetPage(e.target.value)}
            >
              <option value="">完整课件（较长时建议逐页）</option>
              {catalog.pages.map((p) => (
                <option value={p.id} key={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <p>
            全自动会逐页生成并统一校验；半自动可按页复制提示词、粘贴结果，已收集{' '}
            {draft?.pages.length ?? 0}/{catalog.pages.length} 页。失败页可以单独重试，也可生成带占位页的部分课件。
          </p>
          <p>
            本次提示词 {prompt.length.toLocaleString()}{' '}
            字符。超出52,000字符会自动拆分；分段发送仍受模型总上下文容量限制。
          </p>
          <label>
            转换需求
            <textarea
              aria-label="HTML AI转换需求"
              value={requirement}
              onChange={(e) => setRequirement(e.target.value)}
            />
          </label>
          <label>
            给模型的完整提示词
            <textarea aria-label="HTML转换提示词" readOnly value={packets[currentPacket]} />
          </label>
          {packets.length>1 && <div>
            <p>已拆为{packets.length-1}段资料＋1条开始转换指令。请在外部模型的同一个对话中依次粘贴发送，最后一条后再将完整JSON粘贴回来；不需要补写提示词。当前第{currentPacket+1}/{packets.length}条。</p>
            <button disabled={currentPacket===0} onClick={()=>setPacketIndex(currentPacket-1)}>上一段</button>
            <button disabled={currentPacket===packets.length-1} onClick={()=>setPacketIndex(currentPacket+1)}>下一段</button>
          </div>}
          <button onClick={() => void run(async()=>{await copyPlainText(packets[currentPacket]);setCopiedPacket(currentPacket);if(currentPacket<packets.length-1)setPacketIndex(currentPacket+1);})}>
            {packets.length===1?'复制转换提示词':currentPacket===packets.length-1?'复制开始转换指令':`复制第${currentPacket+1}段并准备下一段`}
          </button>
          {copiedPacket>=0 && <p>已复制第{copiedPacket+1}条，请先粘贴发送到外部模型，再复制下一条。</p>}
          <label>
            模型返回的JSON
            <textarea
              aria-label="HTML转换JSON"
              value={response}
              onChange={(e) => setResponse(e.target.value)}
            />
          </label>
          <button
            disabled={!storageReady}
            onClick={() =>
              void run(async () => {
                const p = parseLogged(
                  response,
                  targetPage
                    ? { ...catalog, pages: catalog.pages.filter((p) => p.id === targetPage) }
                    : catalog,
                );
                if (p.version === 1) setPlan(p);
                if (p.version === 2 && targetPage) {
                  const merged = await acceptPage(response, targetPage,p);
                  await saveProgress({...checkpointRef.current!.pages,[targetPage]:{state:'ready',raw:response}},merged);
                  if (merged.pages.length === catalog.pages.length) await generate(merged);
                  else {
                    setTargetPage(
                      catalog.pages.find((p) => !merged.pages.some((done) => done.id === p.id))!.id,
                    );
                    setResponse('');
                    setProgress(
                      `已收集 ${merged.pages.length}/${catalog.pages.length} 页，已切换到下一待生成页，请复制新的提示词`,
                    );
                  }
                } else {
                  await generate(p);
                  if (p.version === 2) await saveProgress(Object.fromEntries(p.pages.map(page=>[page.id,{state:'ready' as const,raw:JSON.stringify({...p,pages:[page]})}])),p);
                }
              })
            }
          >
            校验并生成AI转换结果
          </button>
          <details>
            <summary>模型设置（与AI辅助共用）</summary>
            <label>
              服务地址
              <input
                value={config.endpoint}
                onChange={(e) => setConfig({ ...config, endpoint: e.target.value })}
              />
            </label>
            <label>
              模型名称
              <input
                value={config.model}
                onChange={(e) => setConfig({ ...config, model: e.target.value })}
              />
            </label>
            <label>
              API Key
              <input
                type="password"
                autoComplete="off"
                value={key}
                placeholder={config.keyConfigured ? '已配置，留空保留' : ''}
                onChange={(e) => setKey(e.target.value)}
              />
            </label>
            <button
              disabled={!window.openclass?.ai}
              onClick={() =>
                void run(async () => {
                  const r = await window.openclass!.ai!('configure', {
                    endpoint: config.endpoint,
                    model: config.model,
                    provider: config.endpoint.includes('deepseek.com') ? 'deepseek' : 'compatible',
                    ...(key ? { key } : {}),
                  });
                  if (!r.ok) throw Error(r.error.message);
                  setKey('');
                  setConfig(r.data);
                })
              }
            >
              保存转换模型设置
            </button>
            <button
              disabled={!window.openclass?.ai}
              onClick={() =>
                void run(async () => {
                  const r = await window.openclass!.ai!('models');
                  if (!r.ok) throw Error(r.error.message);
                  setError('可用模型：' + JSON.stringify(r.data));
                })
              }
            >
              读取可用模型
            </button>
          </details>
          <button
            disabled={!window.openclass?.ai || !storageReady}
            onClick={() =>
              void run(async () => {
                await convertPages();
              })
            }
          >
            全自动AI分析并转换（继续未完成页）
          </button>
        </fieldset>
      </details>
      <section aria-label="转换进度与恢复">
        <h4>逐页进度与恢复</h4>
        <button disabled={busy||!storageReady} onClick={()=>void run(revalidateSaved)}>重新校验已保存回复（不调用模型）</button>
        <p>检查点保存在本机当前用户中。重新选择相同网页、素材和转换设置即可恢复，不包含 API Key。可直接整体预览，不需要逐项填写测试结果。</p>
        <label>本地修正后仍失败时，额外请求模型修复次数 <select value={repairLimit} disabled={busy} onChange={e=>setRepairLimit(Number(e.target.value))}>
          <option value={0}>仅本地自动修正（不额外调用模型）</option><option value={1}>1 次</option><option value={2}>2 次</option>
        </select></label>
        {catalog.pages.map((page,i)=>{const item=checkpoint?.pages[page.id];return <div key={page.id} className="html-import-row">
          <span>{i+1}. {page.name} · {({pending:'待处理',running:'处理中',ready:'结构通过，效果未验证',failed:'失败，可重试',skipped:'已跳过，可单页重试'})[item?.state||'pending']}</span>
          {item?.error && <p role="alert">{item.error}{checkpoint?.draft?.pages.some(p=>p.id===page.id)?'；上次可用结果仍保留':''}</p>}
          <button disabled={busy||!storageReady||!window.openclass?.ai} onClick={()=>void run(()=>convertPages(page.id))}>重试本页</button>
          <button disabled={busy} onClick={()=>{setTargetPage(page.id);setResponse(item?.raw||'');setProgress('已选中本页；可在半自动区域修改回复并重新校验。');}}>查看／手动修复</button>
          <button disabled={busy||!storageReady||item?.state==='ready'} onClick={()=>void run(()=>saveProgress({...checkpointRef.current!.pages,[page.id]:{...item,state:'skipped'}}))}>跳过本页</button>
        </div>})}
        <button disabled={busy||!draft?.pages.length} onClick={()=>void run(()=>generate(partialRebuild(draft!,catalog)))}>生成部分结果（保留待转换页）</button>
        <button disabled={!checkpoint} onClick={()=>{const url=URL.createObjectURL(new Blob([JSON.stringify(checkpoint,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=url;a.download='原生转换检查点.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}}>下载检查点备份</button>
        <label>恢复检查点备份 <input type="file" accept=".json" disabled={busy||!storageReady} onChange={e=>{const file=e.target.files?.[0];e.target.value='';if(file)void run(()=>restoreBackup(file));}} /></label>
      </section>
      {busy && <p role="status">正在生成转换结果…</p>}
      {progress && <p>{progress}</p>}
      {error && <p role="alert">{error}</p>}
      {!!plan.notes.length && (
        <ul>
          {plan.notes.map((n, i) => (
            <li key={i}>{n}</li>
          ))}
        </ul>
      )}
      <section aria-label="问题反馈与诊断">
        <h4>发现效果不一样？</h4>
        <label>问题类型 <select value={feedbackKind} onChange={e=>setFeedbackKind(e.target.value)}><option>操作不一致</option><option>外观不一致</option><option>内容缺失</option><option>其他问题</option></select></label>
        <label>说明（可选）<input value={feedback} maxLength={2000} onChange={e=>setFeedback(e.target.value)} placeholder="例如：全部答对后没有点亮星标" /></label>
        <button onClick={()=>{record('user-marker',{type:feedbackKind,note:feedback,view:showOriginal?'original':'converted'});setFeedback('');setProgress('已标记问题，前后操作记录会随诊断包保存。');}}>标记刚才的问题</button>
        <button onClick={()=>void run(async()=>{
          const blob=await diagnosticZip(diagnostics.current,{software:'OpenClass Studio',version:'0.9.0-dev.3',protocol:2,diagnosticVersion:1,repairVersion:2,fingerprint:diagnosticKey.current,pages:catalog.pages.map(p=>({id:p.id,name:p.name})),report:result?.project.htmlImportReport,progress:checkpoint?.pages&&Object.fromEntries(Object.entries(checkpoint.pages).map(([id,p])=>[id,{state:p.state,error:p.error}])),componentVersions:draft?.componentDefinitions?.map(d=>({id:d.componentId,version:d.componentVersion}))});
          const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download=name.replace(/[<>:"/\\|?*]/g,'_')+'-转换诊断.zip';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
        })}>导出诊断包</button>
        <p>日志保存在本机并滚动限量记录，不自动上传。不记录学生输入原文；诊断包包含课件文字及脱敏后的模型回复，发送给外部模型前可先检查。</p>
      </section>
      {result && (
        <div>
          <section aria-label="功能保留概况">
            <h4>结构通过不代表功能完整</h4>
            <p>{resultPlan?.version === 2
              ? '以下差异来自转换方案的声明，尚未证明实际效果一致。局部 HTML 保留交互不计为完整原生重建。'
              : '离线转换提取静态排版，不运行来源脚本。动态内容和交互可能缺失，请预览整体效果；具体差异见下方报告。'}</p>
            {resultPlan?.version === 2 && resultPlan.pages.map(p=><div key={p.id}>
              <strong>{p.name}</strong>：{p.features.filter(f=>f.status==='unsupported').length} 项未实现，{p.features.filter(f=>f.status==='approximate').length} 项近似或待核实；{p.htmlRegions?.length??0} 个局部 HTML 区域。
              <details><summary>查看本页行为差异</summary><ul>{p.features.filter(f=>f.status!=='rebuilt').map((f,i)=><li key={i}>{f.source}：{f.note}</li>)}</ul></details>
            </div>)}
          </section>
          {result.issues.filter(i=>i.message.startsWith('本地检查：')).map((i,n)=><p role="alert" key={n}>{i.message}</p>)}
          {!!diagnostics.current.attempts.at(-1)?.repairs.length && <p>已自动整理 {diagnostics.current.attempts.at(-1)!.repairs.length} 处格式或默认属性，具体记录保存在诊断包中；未自动改写判分和通关规则。</p>}
          <p role="status">
            {result.status === 'fallback-only'
              ? '未完成原生转换，仅生成原网页回退。'
              : `原生页 ${result.nativePages ?? 0} 页，已生成可预览结果（不代表原交互已全部还原）。`}
            已生成 {result.project.slides.length} 页、{result.objects} 个原生对象、
            {(result.project.htmlImportReport as { htmlRegions?: number }).htmlRegions || 0}{' '}
            个局部HTML区域；原生重建方案中组件 {((result.project.htmlImportReport as { plan?: RebuildPlan })?.plan?.pages ?? []).flatMap(p=>p.objects ?? []).filter(e=>e.type==='component').length} 个；
            {result.issues.length} 项差异说明。当前工程尚未替换。
          </p>
          {(result.project.htmlImportReport as { plan?: RebuildPlan })?.plan?.version === 2 && (
            <>
              <MixedRegionPanel
                plan={(result.project.htmlImportReport as { plan: RebuildPlan }).plan}
                busy={busy}
                onApply={(p) =>
                  run(async () => {
                    await generate(p);
                    await saveProgress(checkpointRef.current!.pages,p);
                  })
                }
              />
              <details><summary>详细诊断与可选检查记录</summary>
              <FeatureAuditPanel
                items={
                  (result.project.htmlImportReport as { featureAudit?: FeatureAudit[] })
                    .featureAudit || []
                }
                onChange={(items) => {
                  setResult({
                    ...result,
                    project: {
                      ...result.project,
                      htmlImportReport: {
                        ...(result.project.htmlImportReport as object),
                        featureAudit: items,
                      },
                    },
                  });
                }}
              />
              </details>
            </>
          )}
          <details>
            <summary>逐项转换与降级报告</summary>
            {(result.project.htmlImportReport as { plan?: RebuildPlan })?.plan?.version === 2 &&
              (result.project.htmlImportReport as { plan: RebuildPlan }).plan.pages.map((p) => (
                <div key={p.id}>
                  <h4>
                    {p.name} · {p.objects.length} 个原生对象
                  </h4>
                  <ul>
                    {p.features.map((f, i) => (
                      <li key={i}>
                        {f.status === 'rebuilt'
                          ? '已生成映射，待验收'
                          : f.status === 'approximate'
                            ? '近似实现'
                            : '未实现'}
                        ：{f.source}；{f.note}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            <ul>
              {result.issues.map((i, n) => (
                <li key={n}>
                  {i.page} / {i.target}：{i.message}
                </li>
              ))}
            </ul>
          </details>
          <button
            disabled={busy}
            onClick={() => void run(async () => { setPreview(instrumentConversionPreview(exportHTML(result.project),previewChannel)); record("preview-created",{projectId:result.project.projectId}); if(!originalPreview) { const original = await buildNativeProject(analysis,catalog,{...defaultConversionPlan(catalog),pages:catalog.pages.map(p=>({id:p.id,name:p.name,mode:"html" as const})),includeOriginal:true},{name,width,height,incomplete}); setOriginalPreview(exportHTML(original.project)); } })}
          >
            预览原生转换结果
          </button>
          <button disabled={busy} onClick={() => void run(download)}>
            下载转换课件
          </button>
          <button
            onClick={() => {
              const url = URL.createObjectURL(
                new Blob([JSON.stringify(result.project.htmlImportReport, null, 2)], {
                  type: 'application/json',
                }),
              );
              const a = document.createElement('a');
              a.href = url;
              a.download = name + '-功能验收报告.json';
              a.click();
              setTimeout(() => URL.revokeObjectURL(url), 30000);
            }}
          >
            下载功能验收报告
          </button>
          <button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                await onImport(result.project);
              })
            }
          >
            应用原生转换结果
          </button>
          {preview && <section aria-label="整体效果预览">
            <p>按平时授课方式浏览即可。后台记录操作与异常，无需逐项测试；原网页对照使用已补齐的离线资源。</p>
            <button onClick={()=>setShowOriginal(false)} aria-pressed={!showOriginal}>查看转换结果</button>
            <button disabled={!originalPreview} onClick={()=>setShowOriginal(true)} aria-pressed={showOriginal}>查看原网页</button>
            <div hidden={showOriginal}><iframe ref={previewFrame} title="原生转换预览" sandbox="allow-scripts" srcDoc={preview} /></div>
            {originalPreview && <div hidden={!showOriginal}><iframe title="原网页对照" sandbox="allow-scripts" srcDoc={originalPreview} /></div>}
          </section>}
        </div>
      )}
    </section>
  );
}
