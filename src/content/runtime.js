// 扩展重载/更新后，已打开页面里的旧内容脚本会失去扩展上下文。
// 这里统一检测并转换成可操作的提示，避免把英文原始错误直接展示给用户。
export function isContextValid() {
  try {
    return Boolean(typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.id);
  } catch (err) {
    return false;
  }
}

export function normalizeRuntimeError(error) {
  const message = String((error && error.message) || error || '');
  if (/context invalidated|extension context|receiving end does not exist|message port closed/i.test(message)) {
    return new Error('扩展已更新，请刷新页面后重试。');
  }
  return error instanceof Error ? error : new Error(message || '请求失败。');
}
