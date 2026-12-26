// 只让最上层的弹窗处理 Tab。强制决策默认不可通过 Escape 跳过。
const selectable = [
  'button:not([disabled])', 'a[href]', 'summary', 'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]', '[contenteditable="true"]'
].join(',');

function controls(root) {
  return [...root.querySelectorAll(selectable)].filter(el => el.tabIndex >= 0 &&
    !el.closest('[hidden], [inert], [aria-hidden="true"]') && el.getClientRects().length &&
    getComputedStyle(el).visibility !== 'hidden');
}

function lastOpen(layer) {
  return [...layer.children].reverse().find(el => !el.inert && !el.hidden && !el.classList.contains('is-hidden'));
}

export function manageDialogFocus(layer, overlay) {
  const dialog = overlay.querySelector('[role="dialog"], .modal') || overlay;
  const previous = document.activeElement;
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  if (!dialog.hasAttribute('aria-labelledby') && !dialog.hasAttribute('aria-label')) {
    dialog.setAttribute('aria-label', dialog.querySelector('h1,h2,h3,.mtitle')?.textContent?.trim() || '文心棋');
  }
  if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
  const enter = () => {
    if (!overlay.isConnected || lastOpen(layer) !== overlay || overlay.contains(document.activeElement)) return;
    // 先落在标题所在容器。避免自动弹出手机键盘、自动滚到底部或把首个答案变成默认选择。
    dialog.focus({preventScroll:true});
  };
  queueMicrotask(enter);
  overlay.addEventListener('keydown', e => {
    if (e.defaultPrevented || e.isComposing || lastOpen(layer) !== overlay) return;
    if (e.key === 'Escape' && overlay._dismiss) {
      e.preventDefault();
      e.stopPropagation();
      overlay._dismiss();
    }
    if (e.key !== 'Tab') return;
    const list = controls(overlay);
    const i = list.indexOf(document.activeElement);
    if (i < 0 || (e.shiftKey ? i === 0 : i === list.length - 1)) {
      e.preventDefault();
      (list[e.shiftKey ? list.length - 1 : 0] || dialog).focus();
    }
  });
  overlay._restoreFocus = () => {
    const top = lastOpen(layer);
    if (previous?.isConnected && !previous.closest('[inert]') && (!top || top.contains(previous))) {
      previous.focus({preventScroll:true});
    }
  };
}
