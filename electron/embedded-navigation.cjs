// Only frames explicitly opted in by the embedded HTML renderer are adapted.
function installEmbeddedNavigation(contents, webFrameMain) {
  const rewrite = `(() => {
    if (window.__openClassInternalNavigation) return;
    window.__openClassInternalNavigation = true;
    const internal = node => { if(node instanceof HTMLAnchorElement || node instanceof HTMLFormElement) node.target = '_self'; };
    const scan = () => document.querySelectorAll('a[target],form[target],base[target]').forEach(n=>n.target='_self');
    scan();new MutationObserver(scan).observe(document.documentElement,{childList:true,subtree:true});
    addEventListener('click', e => {const a=e.target?.closest?.('a[href]');if(a)internal(a);},true);
    addEventListener('submit', e => internal(e.target),true);
    window.open = url => {if(url){try{const u=new URL(String(url),location.href);if(['http:','https:'].includes(u.protocol))location.assign(u.href);}catch{}}return null;};
  })();`;
  const loaded = async (_event, main, processId, routingId) => {
    if (main) return;
    const frame = webFrameMain.fromId(processId, routingId);
    if (!frame || !/^https?:\/\//i.test(frame.url) || !frame.parent) return;
    try {
      // Chromium may clear window.name on cross-site navigation. Read the owning
      // iframe's opt-in from its parent instead of trusting the remote document.
      const index = frame.parent.frames.findIndex(
        (f) => f.frameTreeNodeId === frame.frameTreeNodeId,
      );
      if (index < 0) return;
      const enabled = await frame.parent.executeJavaScript(
        `Array.from(document.querySelectorAll('iframe')).some(el => el.contentWindow === window.frames[${index}] && el.name.startsWith('openclass-browse-'))`,
      );
      if (!enabled || frame.detached) return;
      await frame.executeJavaScript(rewrite);
    } catch {
      /* Frame may be destroyed or navigated during the check. */
    }
  };
  contents.on('did-frame-finish-load', loaded);
  return () => contents.removeListener('did-frame-finish-load', loaded);
}
module.exports = { installEmbeddedNavigation };
