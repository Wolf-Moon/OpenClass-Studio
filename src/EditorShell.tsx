import {copySlide,pasteSlide,slidePrefix,copyElements,pasteElements,elementsPrefix} from './slideClipboard';
import {copyPlainText} from './clipboardText';
import {ThumbnailGridExport} from './ThumbnailGridExport';
import { clipboardAssets } from './clipboardImport';
import {CommonUISettings} from './CommonUISettings';
import {useCommonUI} from './useCommonUI';
import { EditorContextMenu } from './EditorContextMenu';
import { PptxDialog } from './PptxDialog';
import { HtmlImportDialog } from './htmlImport/HtmlImportDialog';
import { showImportCompressionSettings } from './importCompression';
import { LibraryDialog } from './libraries/LibraryDialog';
import { ProjectIssuesDialog } from './ProjectIssuesDialog';
import type { ProjectIssue } from './actions';
import { CompressionExport } from './CompressionExport';
import { readLocalAsset } from './media';
import { readLocalImage } from './localFiles';
import { teachingDefinitions } from './teaching/componentDefinitions';
import { ComponentAssistant } from './components/ComponentAssistant';
import { FontFileExport } from './FontFileExport';
import { LocalFontsStatus, prepareFontExport } from './LocalFonts';
import { ToolbarMenu } from './ToolbarMenu';
import { AIPanel } from './ai/AIPanel';
import { HelpDialog } from './HelpDialog';
import { ProjectJsonImport } from './ProjectJsonImport';
import { ManualAIPanel } from './ai/ManualAIPanel';
import { LessonPlannerPanel } from './ai/LessonPlannerPanel';
import { ComponentLibraryDialog } from './components/ComponentLibraryDialog';
import { ComponentProjectContext } from './components/ComponentView';
import { ResourcePanel } from './ResourcePanel';
import { fontCSS } from './resources';
import { framesOverlap } from './geometry';
import { SelectionPane } from './SelectionPane';
import { PlaybackPreview } from './PlaybackPreview';
import { TemplatePanel } from './TemplatePanel';
import { exportProblems } from './actions';
import { textOverflows } from './textOverflow';
import { ArrangementControls } from './ArrangementControls';
import { defaultSnap, type SnapSettings } from './arrangement';
import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { historyReducer, createHistory, isDirty, canUndo, canRedo } from './history';
import { currentSlide } from './store';
import { assertProject } from './projectValidation';
import { verifyImageResources } from './desktop';
import { sceneCSS } from './render';
import { exportHTML } from './exporter';
import { exportOfflineBundle } from './offlineBundle';
import { ShapeMenu } from './ShapeMenu';
import { SlideList } from './SlideList';
import { CanvasEditor } from './CanvasEditor';
import { PropertyInspector } from './PropertyInspector';
import { EditorToolbar } from './EditorToolbar';
export function EditorShell() {
  useCommonUI();
  const [showUISettings,setShowUISettings]=useState(false);
  const [showPptx, setShowPptx] = useState(false);
  const [showHtmlImport, setShowHtmlImport] = useState<'fidelity' | 'native' | undefined>();
  const mediaInput = useRef<HTMLInputElement>(null);
  const mediaKind = useRef<'audio' | 'video'>('video');
  const [resourceLibrary, setResourceLibrary] = useState<{
    kind: 'shapes' | 'animations';
    assistant?: boolean;
  }>();
  const [showComponentAssistant, setShowComponentAssistant] = useState(false);
  const [history, dispatch] = useReducer(historyReducer, undefined, createHistory),
    [zoom, setZoom] = useState<number | 'fit'>('fit'),
    [scale, setScale] = useState(0.4),
    [message, setMessage] = useState('v0.9 学生分支活动 · 离线编辑 / 可选局域网课堂'),
    [busy, setBusy] = useState(false);
  const [showSelection, setShowSelection] = useState(() => {
    try {
      return localStorage.getItem('openclass-selection-pane') === 'true';
    } catch {
      return false;
    }
  });
  useEffect(() => {
    try {
      localStorage.setItem('openclass-selection-pane', String(showSelection));
    } catch {}
  }, [showSelection]);
  const [exporting, setExporting] = useState(false),
    [canCancelExport, setCanCancelExport] = useState(true),
    [exported, setExported] = useState(false);
  const exportCancelled = useRef(false);
  const [showTemplates, setShowTemplates] = useState(false);
  const [previewHTML, setPreviewHTML] = useState<string>();
  const [thumbnailGridOpen,setThumbnailGridOpen]=useState(false);
  const [fontFilesOpen,setFontFilesOpen]=useState(false);
  const [embedFonts, setEmbedFonts] = useState(false);
  const [subsetFonts, setSubsetFonts] = useState(false);
  const [issueDialog, setIssueDialog] = useState<{ issues: ProjectIssue[]; saved: boolean }>();
  function locateIssue(issue: ProjectIssue) {
    if (!issue.slideId) return;
    dispatch({ type: 'slide.select', id: issue.slideId });
    dispatch({ type: 'selection.set', ids: issue.objectIds });
  }
  function showIssues(project: import('./model').Project, saved = false) {
    const { issues } = exportProblems(project);
    if (!issues.length) return false;
    setShowCompression(false);
    setIssueDialog({ issues, saved });
    const first = issues.find((p) => p.slideId);
    if (first) locateIssue(first);
    return true;
  }
  const [showCompression, setShowCompression] = useState(false);
  const [showResources, setShowResources] = useState(false);
  const [showComponents, setShowComponents] = useState(false);
  const [showAI, setShowAI] = useState(false);
  const [help, setHelp] = useState<'teacher' | 'agent'>();
  const [showProjectJson, setShowProjectJson] = useState(false);
  const [showManualAI, setShowManualAI] = useState(false);
  const [showLessonPlanner, setShowLessonPlanner] = useState(false);
  const [cropId, setCropId] = useState<string>();
  const [snap, setSnap] = useState<SnapSettings>(() => {
    try {
      const value = JSON.parse(localStorage.getItem('openclass-snap') ?? 'null');
      if (
        value &&
        ['showGrid', 'grid', 'objects'].every((key) => typeof value[key] === 'boolean') &&
        Number.isFinite(value.spacing) &&
        value.spacing >= 2 &&
        value.spacing <= 200
      )
        return value;
    } catch {}
    return defaultSnap;
  });
  const changeSnap = (value: SnapSettings) => {
    setSnap(value);
    try {
      localStorage.setItem('openclass-snap', JSON.stringify(value));
    } catch {}
  };
  const state = history.present,
    dirty = isDirty(history),
    api = window.openclass;
  const [coverTarget, setCoverTarget] = useState('');
  const coverKey = JSON.stringify([state.project.id, state.slideId, ...state.selection]);
  useEffect(() => setCoverTarget(''), [coverKey, showSelection]);
  const layers = currentSlide(state).elements;
  const target = state.selection.length === 1 && layers.find(e => e.id === state.selection[0]);
  const covers = target && target.visible ? layers.filter(e => e.visible && e.opacity > 0 && e.zIndex > target.zIndex && framesOverlap(e, target)).map(e => e.id) : [];
  const avoiding = showSelection && coverTarget === coverKey;
  const imagePurpose = useRef<'object' | 'background'>('object');
  const file = useRef<HTMLInputElement>(null),
    latest = useRef(history),
    operation = useRef(false),
    fileActions = useRef({
      save: (_saveAs = false) => Promise.resolve(false),
      open: () => Promise.resolve(false),
      fresh: () => Promise.resolve(false),
      close: () => Promise.resolve(false),
    });
  latest.current = history;
  const exportAction = useRef<() => Promise<void>>(async () => {});
  const exportLegacyAction = useRef<(bundle:boolean) => Promise<void>>(async () => {});
  exportLegacyAction.current = bundle => download(undefined,bundle,true);
  const exportBundleAction = useRef<() => Promise<void>>(async () => {});
  exportBundleAction.current = () => download(undefined, true);
  exportAction.current = download;
  const [recoveryEntries, setRecoveryEntries] = useState<{ id: string; time: string }[]>([]);
  const [autosaveStatus, setAutosaveStatus] = useState('自动保存：每60秒');
  const showRecovery = () =>
    void api
      ?.autosave?.('list')
      .then(setRecoveryEntries)
      .catch((e) => setMessage(String(e)));
  useEffect(() => {
    if (!api?.autosave) return;
    let sent: unknown;
    const timer = setInterval(() => {
      const h = latest.current;
      if (!isDirty(h) || sent === h.present.project) return;
      const project = h.present.project;
      sent = project;
      void api.autosave!('checkpoint', { project }).catch((e) => {
        sent = undefined;
        setAutosaveStatus('自动保存失败：' + String(e));
      });
    }, 2000);
    void api
      .autosave('list')
      .then(setRecoveryEntries)
      .catch((e) => setAutosaveStatus(String(e)));
    const dispose = api.onAutosaveStatus?.((value) =>
      setAutosaveStatus(
        value.ok
          ? '已自动保存恢复副本 ' + new Date(value.time!).toLocaleTimeString()
          : '自动保存失败：' + value.message,
      ),
    );
    const off = api.onFileCommand?.((command) => {
      if(command==='slideshow'||command==='slideshowCurrent'){window.dispatchEvent(new KeyboardEvent('keydown',{key:'F5',shiftKey:command==='slideshowCurrent',cancelable:true}));}
      else if (command === 'save') void fileActions.current.save();
      else if (command === 'saveAs') void fileActions.current.save(true);
      else if (command === 'open') void fileActions.current.open();
      else if (command === 'importHtml' || command === 'importHtmlNative') { finishInput(); setShowHtmlImport(command === 'importHtmlNative' ? 'native' : 'fidelity'); }
      else if (command === 'new') void fileActions.current.fresh();
      else if (command === 'export') void exportAction.current();
      else if (command === 'exportLegacy') void exportLegacyAction.current(false);
      else if (command === 'exportLegacyBundle') void exportLegacyAction.current(true);
      else if (command === 'exportBundle') void exportBundleAction.current();
      else if (command === 'compressExport') setShowCompression(true);
      else if (command === 'recover') showRecovery();
      else if (command.startsWith('interval:'))
        setAutosaveStatus('自动保存：每' + command.split(':')[1] + '秒');
    });
    return () => {
      clearInterval(timer);
      dispose?.();
      off?.();
    };
  }, [api]);
  const updateScale = useCallback((value: number) => setScale(value), []);
  function finishInput() {
    flushSync(() => {
      (document.activeElement as HTMLElement)?.blur();
      dispatch({ type: 'history.commit' });
    });
  }
  async function withOperation(callback: () => Promise<boolean>) {
    if (operation.current) {
      setMessage('正在处理文件，请稍候');
      return false;
    }
    finishInput();
    operation.current = true;
    setBusy(true);
    try {
      return await callback();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
      return false;
    } finally {
      operation.current = false;
      setBusy(false);
    }
  }
  async function saveInside(saveAs = false) {
    if (!api) {
      setMessage('工程文件读写请使用 Electron 桌面版');
      return false;
    }
    const snapshot = latest.current;
    setMessage('正在校验、打包并安全保存工程…');
    const result = await api.saveProject({
      project: snapshot.present.project,
      documentId: snapshot.documentId,
      saveAs,
    });
    if (result.status === 'cancel') {
      setMessage('已取消保存，当前内容保留');
      return false;
    }
    if (result.status === 'error') {
      setMessage(result.message);
      return false;
    }
    dispatch({
      type: 'document.saved',
      sessionId: snapshot.sessionId,
      revision: snapshot.revision,
      documentId: result.documentId,
      name: result.name,
    });
    const unchanged =
      latest.current.sessionId === snapshot.sessionId &&
      latest.current.revision === snapshot.revision;
    setMessage(unchanged ? `已保存 ${result.name}` : `已保存 ${result.name}，但仍有新的未保存修改`);
    if (unchanged && showIssues(snapshot.present.project, true)) return false;
    return unchanged;
  }
  async function confirmUnsaved() {
    if (!isDirty(latest.current)) return true;
    const revision = latest.current.revision;
    const choice = api
      ? await api.confirmChanges()
      : window.confirm('当前有未保存修改，浏览器预览不支持工程文件写入。确定放弃并继续？')
        ? 'discard'
        : 'cancel';
    if (choice === 'cancel') return false;
    if (choice === 'save') return saveInside();
    if (latest.current.revision !== revision) {
      setMessage('确认期间内容发生变化，已取消操作以保留修改');
      return false;
    }
    return true;
  }
  fileActions.current = {
    save: (saveAs = false) => withOperation(() => saveInside(saveAs)),
    open: () =>
      withOperation(async () => {
        if (!api) {
          setMessage('工程文件读写请使用 Electron 桌面版');
          return false;
        }
        setMessage('正在打开并校验工程…');
        const result = await api.openProject();
        if (result.status === 'cancel') {
          setMessage('已取消打开');
          return false;
        }
        if (result.status === 'error') {
          setMessage(result.message);
          return false;
        }
        assertProject(result.project);
        await verifyImageResources(result.project);
        if (!(await confirmUnsaved())) return false;
        dispatch({
          type: 'document.load',
          project: result.project,
          documentId: result.documentId,
          name: result.name,
        });
        setZoom('fit');
        setMessage(
          `已打开 ${result.name}${result.migratedFrom ? ' · 旧工程已升级，首次保存将另存新文件，旧程序可能无法打开新格式' : ''}${result.warnings.length ? ' · ' + result.warnings.join('；') : ''}`,
        );
        return true;
      }),
    fresh: () =>
      withOperation(async () => {
        if (!(await confirmUnsaved())) return false;
        dispatch({ type: 'project.new' });
        setZoom('fit');
        setMessage('已新建工程');
        return true;
      }),
    close: () => withOperation(confirmUnsaved),
  };
  useEffect(() => {
    api?.setDocumentState({ dirty, name: history.name });
  }, [api, dirty, history.name]);
  useEffect(() => {
    if (!api) return;
    return api.onCloseRequested((token) => {
      void fileActions.current.close().then((allow) => api.replyClose(token, allow));
    });
  }, [api]);
  useEffect(() => {
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!api && isDirty(latest.current)) {
        event.preventDefault();
        event.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [api]);
  function startSlideshow(fromCurrent=false) {
    if(operation.current || document.querySelector('dialog[open]'))return;
    finishInput();
    try { const p=latest.current.present;if(fromCurrent&&currentSlide(p).hidden){setMessage('隐藏页请通过跳转或页面弹窗访问');return;}if(showIssues(p.project))return;setPreviewHTML(exportHTML(p.project,undefined,fromCurrent?{startSlideId:p.slideId}:undefined)); }catch(e){setMessage(String(e));}
  }
  const zoomNow=useRef(scale);zoomNow.current=scale;
  useEffect(()=>{const wheel=(e:WheelEvent)=>{if(!(e.ctrlKey||e.metaKey)||!(e.target as HTMLElement).closest('.canvas-host')||document.querySelector('dialog[open]'))return;e.preventDefault();setZoom(Math.min(2,Math.max(.1,zoomNow.current*(e.deltaY<0?1.1:1/1.1))));};document.addEventListener('wheel',wheel,{passive:false});return()=>document.removeEventListener('wheel',wheel);},[]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
      if (document.querySelector('[data-crop-controls], dialog[open]')) return;
      const ctrl = event.ctrlKey || event.metaKey,
        key = event.key.toLowerCase();
      if (event.key === 'F1') {
        event.preventDefault();
        finishInput();
        setHelp('teacher');
        return;
      }
      if(event.key==='F5'){event.preventDefault();startSlideshow(event.shiftKey);return;}
      if(ctrl && event.shiftKey && key==='n' && window.openclass?.newWindow){event.preventDefault();void window.openclass.newWindow().catch(e=>setMessage(String(e)));return;}
      if (ctrl && ['n', 'o', 's'].includes(key)) {
        event.preventDefault();
        if (key === 'n') void fileActions.current.fresh();
        else if (key === 'o') void fileActions.current.open();
        else void fileActions.current.save(event.shiftKey);
        return;
      }
      if (operation.current) {
        if (!['Tab', 'Escape'].includes(event.key)) event.preventDefault();
        return;
      }
      // Some clipboard images are visible to Electron but generate no DOM paste.
      // Keep native text insertion in form controls and the slide text editor.
      const target = event.target as HTMLElement;
      if (ctrl && key==='v' && window.openclass?.clipboard && !event.altKey &&
          !target.closest('input,textarea,select,[contenteditable=true],[role=menu]')) {
        event.preventDefault();
        clipboardCommands.current({type:'elements.paste'});
        return;
      }
      if (
        (event.target as HTMLElement).closest(
          'input,textarea,select,[contenteditable=true],[role=menu]',
        )
      )
        return;
      if(ctrl&&['c','x'].includes(key)&&window.getSelection()?.toString())return;
      if(ctrl && (event.target as HTMLElement).closest('.slide-list') && ['c','x','v'].includes(key)) {
        if(key==='v') return; // The native paste event accepts either a page or selected objects.
        event.preventDefault();void slideCommands.current(key==='c'?'copy':'cut');return;
      }
      if(ctrl&&key==='m'){event.preventDefault();dispatch({type:'slide.add'});return;}
      if(ctrl&&event.shiftKey&&key==='d'){event.preventDefault();dispatch({type:'slide.duplicate'});return;}
      if(ctrl&&event.shiftKey&&event.key==='Delete'){event.preventDefault();dispatch({type:'slide.remove'});return;}
      if(ctrl&&['+','=','-','0'].includes(key)){event.preventDefault();setZoom(key==='0'?'fit':Math.min(2,Math.max(.1,zoomNow.current*(key==='-'?1/1.1:1.1))));return;}
      if (ctrl && (key === 'z' || key === 'y')) {
        event.preventDefault();
        dispatch({ type: key === 'y' || event.shiftKey ? 'history.redo' : 'history.undo' });
        return;
      }
      if(ctrl && key==='v') return; // Allow the native paste event to provide clipboard files/text.
      if (ctrl && ['a', 'c', 'x', 'g'].includes(key)) {
        event.preventDefault();
        if (key === 'a')
          dispatch({
            type: 'selection.set',
            ids: currentSlide(latest.current.present).elements.map((e) => e.id),
          });
        else if (key === 'x') clipboardCommands.current({type:'elements.cut'});
        else if (key === 'c') clipboardCommands.current({ type: 'elements.copy' });
        
        else dispatch({ type: event.shiftKey ? 'elements.ungroup' : 'elements.group' });
        return;
      }
      if (event.key === 'Delete') {
        event.preventDefault();
        dispatch({ type: 'elements.delete' });
      }
      const nudge: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      if (nudge[event.key] && latest.current.present.selection.length) {
        event.preventDefault();
        const [dx, dy] = nudge[event.key],
          step = event.shiftKey ? 10 : 1;
        dispatch({ type: 'elements.nudge', dx: dx * step, dy: dy * step });
      }
      if (event.key === 'Escape') dispatch({ type: 'selection.set', ids: [] });
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);
  const lastObjectPaste = useRef({key:'',count:0});
  const clipboardBusy = useRef(false);
  function insertClipboardPage(text:string,base:typeof history) {
    const now=latest.current;
    if(now.sessionId!==base.sessionId || now.present.slideId!==base.present.slideId) throw Error('目标课件或页面已切换，请重新粘贴');
    const selected = now.present.selectedSlideIds;
    const after = selected?.length ? now.present.project.slides.filter(s=>selected.includes(s.id)).at(-1)?.id : undefined;
    const result=pasteSlide(text,now.present.project,after ?? now.present.slideId);
    dispatch({type:'slide.paste',base:now.present.project,project:result.project,slideId:result.slideId,ids:result.slideIds});
    setMessage('已在选区后粘贴 '+result.slideIds.length+' 页'+(result.missingPages?'；有 '+result.missingPages+' 个跨页目标，请复制对应页面或重新绑定':''));
  }
  const slideCommands=useRef<(kind:'cut'|'copy'|'paste')=>Promise<void>>(async()=>{});
  slideCommands.current=async kind=>{
    if(clipboardBusy.current || operation.current) return;
    clipboardBusy.current=true;
    const base=latest.current;
    try {
      if(kind==='paste') {
        const text=window.openclass?.clipboard?(await window.openclass.clipboard({operation:'readSlide'})).text:await navigator.clipboard.readText();
        insertClipboardPage(text,base);
      } else {
        const slide=currentSlide(base.present);
        const ids=base.present.selectedSlideIds ?? [slide.id];
        const slides=base.present.project.slides.filter(s=>ids.includes(s.id));
        const text=copySlide(base.present.project,slides);
        if(window.openclass?.clipboard) await window.openclass.clipboard({operation:'writeSlide',text});
        else await copyPlainText(text);
        if(kind==='cut') {
          const now=latest.current;
          if(base.sessionId!==now.sessionId || base.present.project!==now.present.project || slide.id!==now.present.slideId || base.present.selectedSlideIds!==now.present.selectedSlideIds) throw Error('页面选区已变化，已复制并保留原页面');
          document.querySelector<HTMLElement>('.slide-list')?.focus({preventScroll:true});
          dispatch({type:'slide.remove',ids});
        }
        setMessage((kind==='cut'?'已剪切':'已复制')+(slides.length===1?'页面「'+slide.name+'」':' '+slides.length+' 页'));
      }
    } catch(e) {setMessage(String(e));} finally {clipboardBusy.current=false;}
  };
  async function pasteContent(files: File[] = [], text = '', options: {
    readSystem?: boolean; drop?: {x:number; y:number}; mediaOnly?: boolean;
  } = {}) {
    const {readSystem,drop,mediaOnly}=options;
    if (clipboardBusy.current || operation.current || document.querySelector('dialog[open]')) return;
    clipboardBusy.current = true;
    const snapshot = latest.current, slideId = snapshot.present.slideId;
    try {
      if (readSystem) {
        if (window.openclass?.clipboard) {
          const data=await window.openclass.clipboard({operation:'read'});
          files=data.files.map(f=>new File([new Uint8Array(f.bytes)],f.name,{type:f.type}));text=data.text;
        } else if(navigator.clipboard?.read) {
          const items=await navigator.clipboard.read();
          for(const item of items){
            const media=item.types.find(t=>/^(image|audio|video)\//.test(t));
            if(media){const blob=await item.getType(media);files.push(new File([blob],'',{type:media}));}
            else if(item.types.includes('text/plain')) text+=await (await item.getType('text/plain')).text();
          }
        } else text=await navigator.clipboard.readText();
      }
      if (mediaOnly && !files.length) return;
      text=text.replace(/^(openclass-(?:elements|slide):v1)\r\n/, '$1\n');
      if(!files.length && text.startsWith(slidePrefix)){insertClipboardPage(text,snapshot);return;}
      if(!files.length && text.startsWith(elementsPrefix)) {
        const now=latest.current;
        if(now.sessionId!==snapshot.sessionId || now.present.slideId!==slideId) throw Error('目标课件或页面已切换，请重新粘贴');
        const key=JSON.stringify([now.sessionId,slideId,text.slice(0,elementsPrefix.length+60)]);
        const count=lastObjectPaste.current.key===key ? lastObjectPaste.current.count+1 : 1;
        const result=pasteElements(text,now.present.project,slideId,count*24);
        dispatch({type:'elements.pastePortable',base:now.present.project,project:result.project,selection:result.selection});
        lastObjectPaste.current={key,count};
        setMessage('已粘贴 '+result.selection.length+' 个对象'+(result.missingPages?'；部分跨页跳转需要重新绑定':''));
        return;
      }
      if(!files.length && /^openclass-objects:[\w-]+$/.test(text)) throw Error('这是旧版的窗口内复制标记，请用新版重新复制对象');
      if (files.length) {
        const assets=await clipboardAssets(files);
        if(latest.current.sessionId!==snapshot.sessionId || latest.current.present.slideId!==slideId)throw Error('目标工程或页面已切换，请重新插入');
        if (latest.current.present.editingId) finishInput();
        dispatch({type:'history.begin',key:'paste-media'});
        for(const [index,asset] of assets.entries())dispatch({type:'resource.change',operation:{
          kind:'insert',...asset,slideId,placement:drop ? {...drop,index} : undefined,
        }});
        dispatch({type:'history.commit'});
        setMessage(`已${drop?'拖入':'粘贴'}${assets.length}个媒体文件，并加入素材管理`);
      } else if(text) {
        if(text.length>100000)throw Error('粘贴文字过长，请分段插入');
        if(latest.current.sessionId!==snapshot.sessionId)throw Error('工程已切换，请重新粘贴');
        dispatch({type:'element.insert',kind:'text',text,slideId});setMessage('已粘贴为文字对象');
      } else setMessage('剪贴板中没有可插入的内容；音视频请复制文件本身后粘贴');
    } catch(e){setMessage(String(e));}finally{clipboardBusy.current=false;}
  }
  const clipboardCommands = useRef<(action: import('./store').Action)=>void>(()=>{});
  clipboardCommands.current = (action) => {
    if(action.type==='elements.paste'){void pasteContent([], '', {readSystem:true});return;}
    if(action.type==='elements.copy'||action.type==='elements.cut'){
      if(clipboardBusy.current || operation.current) return;
      const base=latest.current,slide=currentSlide(base.present),ids=base.present.selection;
      const selected=slide.elements.filter(e=>ids.includes(e.id));
      if(!selected.length)return;
      const cut=action.type==='elements.cut';
      if(cut && selected.some(e=>e.locked)){setMessage('选区含锁定对象，请先解锁再剪切');return;}
      clipboardBusy.current=true;
      void (async()=>{
        const text=copyElements(base.present.project,slide,selected);
        if(window.openclass?.clipboard)await window.openclass.clipboard({operation:'writeElements',text});
        else await copyPlainText(text);
        if(cut) {
          const now=latest.current;
          if(now.sessionId!==base.sessionId || currentSlide(now.present)!==slide || ids!==now.present.selection) throw Error('选区已变化，已复制原选区并保留源对象');
          dispatch({type:'elements.delete'});
        }
        setMessage((cut?'已剪切 ':'已复制 ')+selected.length+' 个对象');
      })().catch(e=>setMessage(String(e))).finally(()=>{clipboardBusy.current=false;});
      return;
    }
    dispatch(action);
  };
  const pasteRef=useRef(pasteContent);pasteRef.current=pasteContent;
  useEffect(()=>{
    let pending: number | undefined;
    const checkTextPaste=(e:KeyboardEvent)=>{
      if(!window.openclass?.clipboard || !(e.ctrlKey||e.metaKey) || e.key.toLowerCase()!=='v' ||
         e.defaultPrevented || e.isComposing || e.altKey || document.querySelector('dialog[open]')) return;
      const editor=(e.target as HTMLElement)?.closest('.canvas-host [contenteditable=true]');
      if(!editor) return;
      // Give the editor its normal paste first. Only read media if Chromium
      // skipped paste entirely; never convert ordinary text to a canvas object.
      window.clearTimeout(pending);
      pending=window.setTimeout(()=>{
        if(document.activeElement===editor)void pasteRef.current([], '', {readSystem:true,mediaOnly:true});
      },0);
    };
    const captureObjects=(e:ClipboardEvent)=>{
      window.clearTimeout(pending);
      const raw=e.clipboardData?.getData('text/plain') || '';
      if((e.target as HTMLElement)?.closest('.canvas-host [contenteditable=true]') && !document.querySelector('dialog[open]')){
        const files=Array.from(e.clipboardData?.files||[]);
        if(files.length || !raw){
          e.preventDefault();e.stopPropagation();
          if(files.length || window.openclass?.clipboard)void pasteRef.current(files,'',{readSystem:!files.length,mediaOnly:true});
          return;
        }
      }
      const text=raw.replace(/^(openclass-(?:elements|slide):v1)\r\n/, '$1\n');
      const internal=text.startsWith(elementsPrefix)||text.startsWith(slidePrefix)||/^openclass-objects:[\w-]+$/.test(text);
      if(internal){
        e.preventDefault();e.stopPropagation();
        if(!document.querySelector('dialog[open]'))void pasteRef.current([],text);
        return;
      }
    };
    const paste=(e:ClipboardEvent)=>{
      const text=e.clipboardData?.getData('text/plain') || '';
      if(e.defaultPrevented || (e.target as HTMLElement)?.closest('input,textarea,select,[contenteditable=true]') || document.querySelector('dialog[open]'))return;
      e.preventDefault();
      const files=Array.from(e.clipboardData?.files || []);
      void pasteRef.current(files,text,{readSystem:!files.length && !text.startsWith(slidePrefix) && !text.startsWith(elementsPrefix) && (!!window.openclass?.clipboard || !text)});
    };
    window.addEventListener('keydown',checkTextPaste);
    window.addEventListener('paste',captureObjects,true);
    window.addEventListener('paste',paste);
    return()=>{window.clearTimeout(pending);window.removeEventListener('keydown',checkTextPaste);window.removeEventListener('paste',captureObjects,true);window.removeEventListener('paste',paste);};
  },[]);
  async function importImage(f?: File) {
    if (!f) return;
    const purpose = imagePurpose.current;
    const { sessionId } = latest.current,
      slideId = latest.current.present.slideId;
    try {
      const image = await readLocalImage(f);
      const src = image.src;
      if (
        latest.current.sessionId !== sessionId ||
        !latest.current.present.project.slides.some((slide) => slide.id === slideId)
      )
        throw Error('导入目标工程或页面已切换，请重新插入图片');
      if (purpose === 'background')
        dispatch({ type: 'background.import', src, slideId, name: f.name });
      else
        dispatch({
          type: 'element.insert',
          kind: 'image',
          image: { src, width: image.width, height: image.height, name: f.name },
          slideId,
        });
      setMessage('图片已内嵌，可删除原文件');
    } catch (error) {
      setMessage(String(error));
    } finally {
      if (file.current) file.current.value = '';
    }
  }
  async function download(exportProject?: import('./model').Project, bundle = false, legacy = false) {
    finishInput();
    if(legacy&&!api?.exportLegacyHTML){setMessage('兼容模式需要更新后的 Electron 桌面宿主');return;}
    if(legacy&&!window.confirm('兼容模式会转换脚本并补齐部分旧浏览器接口。缺少原生动画能力时将降级效果；嵌入网页和多媒体仍需在目标设备测试。继续导出？'))return;
    if (showIssues(exportProject ?? latest.current.present.project)) return;
    if (bundle && api && !api.exportHTMLBundle) { setMessage('请更新桌面宿主后使用文件夹导出'); return; }
    if (api?.exportHTML) {
      void withOperation(async () => {
        setExporting(true);
        setCanCancelExport(true);
        exportCancelled.current = false;
        const unsubscribe = api.onExportProgress?.((value) => {
          setMessage(value.stage);
          setCanCancelExport(value.cancellable);
        });
        try {
          const snapshot = await prepareFontExport(
            structuredClone(exportProject ?? latest.current.present.project),
            embedFonts,
            subsetFonts,
          );
          setMessage('预检：工程结构与图片');
          assertProject(snapshot);
          await verifyImageResources(snapshot);
          const problems = exportProblems(snapshot);
          for (const [index, slide] of snapshot.slides.entries()) {
            for (const e of slide.elements)
              if (textOverflows(e))
                problems.warnings.push(
                  `第 ${index + 1} 页「${e.name ?? '文本'}」溢出，请检查文本框尺寸。`,
                );
            await new Promise((resolve) => setTimeout(resolve, 0));
            if (exportCancelled.current) return false;
          }
          if (problems.errors.length) throw Error(problems.errors.join('；'));
          if (document.querySelector('.text-overflow-warning'))
            problems.warnings.push('当前页存在文本溢出，导出会按文本框裁切，请确认内容完整。');
          if (exportCancelled.current) return false;
          if (
            problems.warnings.length &&
            !window.confirm('导出预检提醒：\n' + problems.warnings.join('\n') + '\n\n继续导出？')
          ) {
            setMessage('已取消导出');
            return false;
          }
          const result = await (legacy ? api.exportLegacyHTML!(snapshot,bundle) : bundle ? api.exportHTMLBundle!(snapshot) : api.exportHTML!(snapshot));
          if (result.status === 'error') throw Error(result.message);
          if (result.status === 'cancel') {
            setMessage('已取消导出，已有文件保留');
            return false;
          }
          setMessage(`已导出：${result.path}${bundle ? '；请完整解压，再打开 index.html，移动时保留素材文件夹' : ''}`);
          setExported(true);
          return true;
        } finally {
          unsubscribe?.();
          setExporting(false);
        }
      });
      return;
    }
    try {
      finishInput();
      const s = latest.current.present,
        blob = new Blob(
          [bundle ? (await exportOfflineBundle(await prepareFontExport(exportProject ?? s.project, embedFonts, subsetFonts))).buffer as ArrayBuffer : exportHTML(await prepareFontExport(exportProject ?? s.project, embedFonts, subsetFonts))],
          {
            type: bundle ? 'application/zip' : 'text/html;charset=utf-8',
          },
        ),
        url = URL.createObjectURL(blob),
        link = document.createElement('a');
      link.href = url;
      link.download = bundle ? 'OpenClass-离线课件.zip' : 'OpenClass.html';
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      setMessage(bundle ? '已导出离线课件 ZIP，请完整解压后打开 index.html，移动时保留素材文件夹' : `已生成全部 ${s.project.slides.length} 页的离线 HTML，请在下载位置查看`);
    } catch (error) {
      setMessage(String(error));
    }
  }
  return (
    <ComponentProjectContext.Provider value={state.project}>
      {resourceLibrary && (
        <LibraryDialog
          {...resourceLibrary}
          state={state}
          dispatch={dispatch}
          onClose={() => setResourceLibrary(undefined)}
        />
      )}
      {issueDialog && (
        <ProjectIssuesDialog
          {...issueDialog}
          onLocate={locateIssue}
          onClose={() => setIssueDialog(undefined)}
        />
      )}
      {showPptx && (
        <PptxDialog
          project={history.present.project}
          onClose={() => setShowPptx(false)}
          onShape={(shape) => dispatch({ type: 'shape.insert', item: shape })}
          onImport={async (project) => {
            if (!(await confirmUnsaved())) return false;
            await verifyImageResources(project);
            dispatch({
              type: 'document.load',
              project,
              name: 'PPTX导入（请另存）',
              imported: true,
            });
            setZoom('fit');
            return true;
          }}
        />
      )}
      {showHtmlImport && <HtmlImportDialog mode={showHtmlImport} currentCourse={{
        project:state.project, name:history.name||'当前课件', slideId:state.slideId, selection:state.selection,
        apply:(base,project)=>{
          if(latest.current.present.project!==base)throw Error('课件已发生变化，请重新读取当前课件。');
          dispatch({type:'project.editWebPages',base,project});
          setShowHtmlImport(undefined);
          setMessage('网页修改已应用到当前课件，可撤销。请保存课件。');
        },
      }} onClose={() => setShowHtmlImport(undefined)} onImport={async project => {
        if (!(await confirmUnsaved())) return false;
        dispatch({ type: 'document.load', project, name: 'HTML导入（请另存）', imported: true });
        setZoom('fit');
        return true;
      }} />}
      {showProjectJson && <ProjectJsonImport onClose={()=>setShowProjectJson(false)} onImport={project=>withOperation(async()=>{
        await verifyImageResources(project);
        if(!(await confirmUnsaved()))return false;
        dispatch({type:'document.load',project,name:'JSON导入（请另存）',imported:true});
        setZoom('fit');setMessage('已从完整 JSON 生成课件，请另存为工程');return true;
      })}/>}
      {showCompression && (
        <CompressionExport
          project={state.project}
          onClose={() => setShowCompression(false)}
          onExport={(p) => void download(p)}
        />
      )}
      <style>{sceneCSS}</style>
      <style>{fontCSS(state.project, false)}</style>
      <div
        className="editor-surface"
        inert={busy || !!previewHTML || showResources}
        aria-busy={busy}
      >
        {api?.autosave && <div role="status">{autosaveStatus}（恢复副本，不覆盖原工程）</div>}
        {recoveryEntries.length > 0 && (
          <aside aria-label="自动保存恢复">
            <strong>可恢复的自动保存</strong>
            <select aria-label="选择恢复副本" id="recovery-choice">
              {recoveryEntries.map((entry) => (
                <option key={entry.id} value={entry.id}>
                  {new Date(entry.time).toLocaleString()}
                </option>
              ))}
            </select>
            <button
              onClick={() =>
                void withOperation(async () => {
                  if (!(await confirmUnsaved())) return false;
                  const id = (document.getElementById('recovery-choice') as HTMLSelectElement)
                    .value;
                  const project = await api!.autosave!('read', id);
                  assertProject(project);
                  await verifyImageResources(project);
                  dispatch({ type: 'document.load', project, name: '自动恢复工程（请另存）' });
                  setRecoveryEntries([]);
                  setMessage('已恢复自动保存，请另存为正式工程');
                  return true;
                })
              }
            >
              恢复所选副本
            </button>
            <button onClick={() => setRecoveryEntries([])}>暂不恢复</button>
          </aside>
        )}
        <header>
          <strong>
            OpenClass Studio{' '}
            <small>
              v0.9 学生分支活动 · {history.name}
              {dirty ? ' *' : ''}
            </small>
          </strong>
          <ToolbarMenu label="文件">
            {api?.newWindow && <><button onClick={()=>void api.newWindow!().catch(e=>setMessage(String(e)))}>新建窗口</button><button onClick={()=>void api.newWindow!(true).catch(e=>setMessage(String(e)))}>在新窗口打开课件…</button></>}
            <button onClick={()=>{finishInput();setShowProjectJson(true);}}>导入完整课件 JSON…</button>
            <button onClick={()=>{finishInput();setThumbnailGridOpen(true);}}>导出课件缩略图…</button>
            <button onClick={()=>setFontFilesOpen(true)}>导出课件字体文件…</button>
            <button
              onClick={() => {
                finishInput();
                setShowPptx(true);
              }}
            >
              PPTX 导入 / 导出
            </button>
            <button onClick={() => { finishInput(); setShowHtmlImport('fidelity'); }}>HTML 保真转换</button>
            <button onClick={() => { finishInput(); setShowHtmlImport('native'); }}>HTML 原生转换</button>
            <button disabled={!api} onClick={() => void fileActions.current.save()}>
              保存
            </button>
            <button className="primary" onClick={() => void download()}>
              导出 HTML
            </button>
            <button onClick={() => void download(undefined,false,true)}>兼容旧浏览器导出 HTML（实验性）</button>
            <button onClick={() => void download(undefined,true,true)}>兼容旧浏览器导出 ZIP（实验性）</button>
            <button title="解压后打开 index.html；移动时请保留 assets 素材文件夹" onClick={() => void download(undefined, true)}>导出 HTML＋素材文件夹（ZIP）</button>
            {api?.autosave && <button onClick={showRecovery}>恢复自动保存</button>}
            <button onClick={() => void fileActions.current.fresh()}>新建</button>
            <button
              disabled={!api}
              title={!api ? '工程读写需桌面版' : undefined}
              onClick={() => void fileActions.current.open()}
            >
              打开
            </button>
            <button disabled={!api} onClick={() => void fileActions.current.save(true)}>
              另存为
            </button>
            <button
              onClick={() => {
                finishInput();
                setShowCompression(true);
              }}
            >
              压缩后导出 HTML
            </button>
          </ToolbarMenu>

          <button onClick={() => dispatch({ type: 'element.insert', kind: 'text' })}>文字</button>
          <ToolbarMenu label="页面操作">
            <button title="Ctrl+M" onClick={()=>dispatch({type:'slide.add'})}>新增页</button>
            <button title="Ctrl+Shift+D" onClick={()=>dispatch({type:'slide.duplicate'})}>复制页</button>
            <button title="Ctrl+Shift+Delete" onClick={()=>dispatch({type:'slide.remove'})}>删除页</button>
          </ToolbarMenu>
          <ToolbarMenu label="放映选项">
            <button
              onClick={() => {
                finishInput();
                try {
                  if (showIssues(latest.current.present.project)) return;
                  setPreviewHTML(exportHTML(latest.current.present.project));
                } catch (error) {
                  setMessage(String(error));
                }
              }}
            >
              从头放映
            </button>
            <button
              disabled={!!currentSlide(state).hidden}
              title={currentSlide(state).hidden ? '隐藏页请通过跳转或页面弹窗访问' : undefined}
              onClick={() => {
                finishInput();
                try {
                  if (showIssues(latest.current.present.project)) return;
                  setPreviewHTML(
                    exportHTML(latest.current.present.project, undefined, {
                      startSlideId: state.slideId,
                    }),
                  );
                } catch (error) {
                  setMessage(String(error));
                }
              }}
            >
              从当前页放映
            </button>
          </ToolbarMenu>
          <button
            onClick={() => {
              finishInput();
              setResourceLibrary({ kind: 'shapes' });
            }}
          >
            图形库
          </button>
          <button
            onClick={() => {
              finishInput();
              setResourceLibrary({ kind: 'animations' });
            }}
          >
            动画库
          </button>
          <ShapeMenu
            onInsert={(kind, outline) => dispatch({ type: 'element.insert', kind, outline })}
            onInsertPackage={(item) => {
              finishInput();
              dispatch({ type: 'shape.insert', item });
            }}
          />
          <ToolbarMenu label="插入多媒体">
            <button
              onClick={() => {
                imagePurpose.current = 'object';
                file.current?.click();
              }}
            >
              插入图片
            </button>
            {(['video', 'audio'] as const).map((kind) => (
              <button
                key={kind}
                onClick={() => {
                  mediaKind.current = kind;
                  if (mediaInput.current) {
                    mediaInput.current.accept = kind === 'video' ? '.mp4,.webm' : '.mp3,.wav,.ogg';
                    mediaInput.current.click();
                  }
                }}
              >
                {kind === 'video' ? '插入视频' : '插入音频'}
              </button>
            ))}
          </ToolbarMenu>
          <input
            ref={mediaInput}
            type="file"
            hidden
            aria-label="插入音视频文件"
            onChange={async (event) => {
              const f = event.target.files?.[0];
              event.target.value = '';
              if (!f) return;
              const snapshot = latest.current,
                slideId = snapshot.present.slideId,
                kind = mediaKind.current;
              try {
                const asset = await readLocalAsset(f);
                if (!asset.src.startsWith('data:' + kind + '/'))
                  throw Error('所选文件类型与插入类型不符');
                if (latest.current.sessionId !== snapshot.sessionId)
                  throw Error('工程已切换，请重新选择媒体');
                dispatch({
                  type: 'resource.change',
                  operation: { kind: 'insert', ...asset, slideId },
                });
                setMessage('媒体已内嵌');
              } catch (error) {
                setMessage(String(error));
              }
            }}
          />
          <ToolbarMenu label="数据与图表">
            {(['table', 'chart'] as const).map((kind) => (
              <button
                key={kind}
                onClick={() => {
                  finishInput();
                  const definition = teachingDefinitions().find((d) =>
                    d.componentId.endsWith('.' + kind),
                  )!;
                  dispatch({
                    type: 'component.command',
                    command: {
                      id: 'component.instantiate',
                      slideId: state.slideId,
                      definition,
                      overrides: {},
                      assets: {},
                    },
                  });
                }}
              >
                {kind === 'table' ? '插入表格' : '插入图表'}
              </button>
            ))}
          </ToolbarMenu>
          <input
            ref={file}
            aria-label="插入图片文件"
            type="file"
            hidden
            accept="image/png,image/jpeg,image/webp"
            onChange={(event) => void importImage(event.target.files?.[0])}
          />
          <button
            id="component-library-opener"
            aria-haspopup="dialog"
            aria-expanded={showComponents}
            onClick={() => {
              finishInput();
              setShowComponents(true);
            }}
          >
            插入组件
          </button>
          <ToolbarMenu label="视图与资源" closeOnAction={false}>
            <button aria-pressed={showSelection} onClick={() => setShowSelection(!showSelection)}>
              选择窗格
            </button>
            <button
              onClick={() => {
                finishInput();
                setShowTemplates(true);
              }}
            >
              页面模板
            </button>
            <button
              onClick={() => {
                finishInput();
                setShowResources(true);
              }}
            >
              素材管理
            </button>
            <ArrangementControls settings={snap} onChange={changeSnap} />
          </ToolbarMenu>
          <ToolbarMenu label="设置">
            <button onClick={() => setShowUISettings(true)}>通用界面样式</button>
            <button onClick={showImportCompressionSettings}>导入压缩设置</button>
            <details className="authoring-tools">
              <summary>制作助手</summary>
              <button
                onClick={() => {
                  finishInput();
                  setResourceLibrary({ kind: 'shapes', assistant: true });
                }}
              >
                图形绘制助手
              </button>
              <button
                onClick={() => {
                  finishInput();
                  setResourceLibrary({ kind: 'animations', assistant: true });
                }}
              >
                动画开发助手
              </button>
              <button
                aria-pressed={showAI}
                onClick={() => {
                  setShowAI(!showAI);
                  setShowManualAI(false);
                  setShowLessonPlanner(false);
                }}
              >
                AI 辅助编辑
              </button>
              <button
                aria-pressed={showManualAI}
                onClick={() => {
                  setShowManualAI(!showManualAI);
                  setShowAI(false);
                  setShowLessonPlanner(false);
                }}
              >
                半自动 AI 辅助
              </button>
              <button
                aria-pressed={showLessonPlanner}
                onClick={() => {
                  setShowLessonPlanner(!showLessonPlanner);
                  setShowAI(false);
                  setShowManualAI(false);
                }}
              >
                课件生成助手
              </button>
              <button onClick={() => setShowComponentAssistant(true)}>组件制作助手</button>
            </details>
          </ToolbarMenu>
          {showUISettings&&<CommonUISettings popup={state.project.popupUI} onSave={value=>dispatch({type:'project.popupUI',value})} onClose={()=>setShowUISettings(false)}/>}
          {thumbnailGridOpen&&<ThumbnailGridExport project={state.project} slideId={state.slideId} onClose={()=>setThumbnailGridOpen(false)}/>}
          {fontFilesOpen && <FontFileExport project={state.project} onClose={()=>setFontFilesOpen(false)}/>}
          <ToolbarMenu label="字体与导出选项">
            <button onClick={()=>{finishInput();setThumbnailGridOpen(true);}}>导出课件缩略图…</button>
            <button onClick={()=>setFontFilesOpen(true)}>导出课件字体文件…</button>
            <LocalFontsStatus />
            <label>
              <input
                type="checkbox"
                checked={embedFonts}
                onChange={(e) => setEmbedFonts(e.target.checked)}
              />
              嵌入字体
            </label>
            <label><input type="checkbox" checked={subsetFonts} disabled={!embedFonts||!api?.subsetFont} onChange={e=>setSubsetFonts(e.target.checked)}/>仅嵌入使用文字</label>
            <p className="hint">仅保留课件现有文字及必要字形，减少字库体积。放映时新增的文字（学生输入、模型回复等）可能使用本机替代字体；需要保持这些文字的字体时请勿勾选。内嵌HTML自身的字库不在此选项处理范围内。</p>
            <p className="hint">
              嵌入使用的字体以便离线显示，会增加文件体积；请确认字体允许分发。未勾选时使用播放电脑的字体。
            </p>
          </ToolbarMenu>

          <ToolbarMenu label="帮助">
            <button aria-keyshortcuts="F1" onClick={() => { finishInput(); setHelp('teacher'); }}>
              教师操作手册 <kbd aria-hidden="true" style={{ float: 'right' }}>F1</kbd>
            </button>
            <button onClick={() => setHelp('agent')}>AI 使用指南与 Agent 手册</button>
          </ToolbarMenu>
          {exported && (
            <button onClick={() => void api?.showExportFolder?.()}>打开导出文件夹</button>
          )}
        </header>
        <EditorToolbar
          state={state}
          dispatch={(a)=>clipboardCommands.current(a)}
          canUndo={canUndo(history)}
          canRedo={canRedo(history)}
        />
        <div className={'workspace' + (showSelection ? ' with-selection' : '')}>
          <div className="left-panels">
            <SlideList state={state} dispatch={dispatch} />
          </div>
          <CanvasEditor
            onDropMedia={(files,center)=>void pasteContent(files,'',{drop:center})}
            hiddenCovers={avoiding ? covers : []}
            state={state}
            dispatch={dispatch}
            zoom={zoom}
            onScale={updateScale}
            snap={snap}
            cropId={cropId}
            onCropFinish={(element) => {
              if (element && cropId) dispatch({ type: 'elements.patch', patches: [element] });
              setCropId(undefined);
            }}
          />
          {showSelection && <SelectionPane coverCount={covers.length} avoiding={avoiding} toggleCovers={() => setCoverTarget(avoiding ? '' : coverKey)} state={state} dispatch={dispatch} />}
          <PropertyInspector
            state={state}
            dispatch={dispatch}
            onBackground={() => {
              imagePurpose.current = 'background';
              file.current?.click();
            }}
            onCrop={() => {
              finishInput();
              setCropId(state.selection[0]);
            }}
          />
        </div>
        {showTemplates && (
          <TemplatePanel
            state={state}
            dispatch={dispatch}
            onClose={() => setShowTemplates(false)}
          />
        )}
        <footer>
          <span className="status" role="status">
            {message} ·{' '}
            {state.selection.length
              ? `已选 ${state.selection.length} 个对象`
              : `第 ${state.project.slides.findIndex((s) => s.id === state.slideId) + 1}/${state.project.slides.length} 页`}{' '}
            · {dirty ? '未保存修改' : '无未保存修改'}
          </span>
          <label className="zoom-control">
            缩放
            <input
              aria-label="画布缩放"
              type="range"
              min="10"
              max="200"
              value={Math.max(10, Math.round(scale * 100))}
              onChange={(event) => setZoom(Number(event.target.value) / 100)}
            />
          </label>
          <output>{Math.round(scale * 100)}%</output>
          <button onClick={() => setZoom('fit')}>适应窗口</button>
        </footer>
      </div>
      {showComponents && (
        <ComponentLibraryDialog
          state={state}
          dispatch={dispatch}
          onClose={() => setShowComponents(false)}
        />
      )}
      {showResources && (
        <ResourcePanel state={state} dispatch={dispatch} onClose={() => setShowResources(false)} />
      )}
      {showComponentAssistant && (
        <ComponentAssistant
          project={state.project}
          onClose={() => setShowComponentAssistant(false)}
        />
      )}
      {help && <HelpDialog kind={help} onClose={() => setHelp(undefined)} />}
      {showAI && (
        <AIPanel
          key={history.sessionId}
          history={history}
          dispatch={dispatch}
          onClose={() => setShowAI(false)}
        />
      )}
      {showManualAI && (
        <ManualAIPanel
          key={history.sessionId}
          history={history}
          dispatch={dispatch}
          onClose={() => setShowManualAI(false)}
        />
      )}
      {showLessonPlanner && (
        <LessonPlannerPanel
          key={history.sessionId}
          canvas={state.project.canvas}
          onClose={() => setShowLessonPlanner(false)}
        />
      )}
      <EditorContextMenu onSlideClipboard={kind=>void slideCommands.current(kind)} state={state} dispatch={(a)=>clipboardCommands.current(a)}/>
      {previewHTML && (
        <PlaybackPreview html={previewHTML} onClose={() => setPreviewHTML(undefined)} />
      )}
      {busy && (
        <div className="file-progress" role="status">
          {message}
          {exporting && (
            <button
              disabled={!canCancelExport}
              onClick={() => {
                exportCancelled.current = true;
                api?.cancelExport?.();
              }}
            >
              取消导出
            </button>
          )}
        </div>
      )}
    </ComponentProjectContext.Provider>
  );
}
