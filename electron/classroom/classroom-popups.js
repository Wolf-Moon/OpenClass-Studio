// Self-contained: the student host also installs this inside sandboxed student HTML.
function installClassroomPopups() {
  const order = new WeakMap();
  let serial = 0;
  function register(element) {
    if (!(element instanceof HTMLElement) || element.ownerDocument !== document)
      throw TypeError('请选择当前页面的弹窗元素');
    element.setAttribute('data-openclass-popup', '');
    order.set(element, ++serial);
    return element;
  }
  function showModal(dialog) {
    if (!(dialog instanceof HTMLDialogElement) || dialog.ownerDocument !== document)
      throw TypeError('请选择当前页面的 dialog 元素');
    if (!dialog.isConnected) document.body.append(dialog);
    if (!dialog.open) {
      dialog.showModal();
      register(dialog);
    } else if (!order.has(dialog)) register(dialog);
  }
  // Track native reopen as well, including dialogs declared in the document.
  document.addEventListener('beforetoggle', event => {
    const el = event.target;
    if (event.newState === 'open' && el instanceof HTMLElement &&
        (el instanceof HTMLDialogElement || el.hasAttribute('popover') || el.hasAttribute('data-openclass-popup')))
      order.set(el, ++serial);
  }, true);
  const layers = [':modal', ':popover-open'].filter(s => CSS.supports('selector(' + s + ')')).join(',');
  function current() {
    let top = null, topLayer = -1, priority = -1;
    for (const el of document.querySelectorAll('[data-openclass-popup]')) {
      if (el.closest('[hidden],[data-no-share]') || (el instanceof HTMLDialogElement && !el.open)) continue;
      const rank = order.get(el) || 0;
      const layer = layers && el.closest(layers);
      const layerRank = layer ? (order.get(layer) || 1) : 0;
      if (layerRank < topLayer || (layerRank === topLayer && rank < priority)) continue;
      const rect = el.getBoundingClientRect();
      if (!rect.width || !rect.height || rect.bottom <= 0 || rect.right <= 0 ||
          rect.top >= innerHeight || rect.left >= innerWidth) continue;
      if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const style = getComputedStyle(el);
      if (style.visibility !== 'visible' || style.opacity === '0') continue;
      top = el;
      topLayer = layerRank;
      priority = rank;
    }
    return top;
  }
  window.OpenClassPopups = { register, showModal, current };
}
installClassroomPopups();
