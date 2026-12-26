export const HOME = '/pages/index/index';

export function decodeParam(value) {
  try { return decodeURIComponent(String(value || '')); }
  catch (_) { return ''; }
}

export function home() {
  const depth = typeof getCurrentPages === 'function' ? getCurrentPages().length : 1;
  if (depth > 1 && getCurrentPages()[0].route === HOME.slice(1)) {
    wx.navigateBack({ delta: depth - 1 });
  } else wx.reLaunch({ url: HOME });
}

// 跳转成功时保留锁，原页再次显示才释放，防止快速双击压入两个页面。
export function go(page, url, replace = false) {
  if (page.navigating) return;
  page.navigating = true;
  const fail = () => {
    page.navigating = false;
    wx.showToast({ title: '页面暂时无法打开，请重试', icon: 'none' });
  };
  if (replace) wx.redirectTo({ url, fail });
  else wx.navigateTo({ url, fail });
}

export function confirmAction(title, content, confirmText, action) {
  wx.showModal({ title, content, confirmText, confirmColor: '#a0392b',
    success: result => { if (result.confirm) action(); } });
}
