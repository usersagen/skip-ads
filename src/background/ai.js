// API 配置校验与请求取消控制。
import { DEFAULT_BASE_URL } from '../shared/protocol.js';

export { DEFAULT_BASE_URL };

// 只允许 https；自定义地址由用户在设置页显式填写
export function validateBaseUrl(raw) {
  let url = null;
  try {
    url = new URL(String(raw || '').trim());
  } catch (err) {
    return { error: 'Base URL 格式不正确，请在设置页检查。' };
  }
  if (url.protocol !== 'https:') return { error: 'Base URL 必须使用 https。' };
  const path = url.pathname.replace(/\/+$/, '');
  return { url: `${url.origin}${path}` };
}

// 把外部取消信号与内部超时合并到同一个 AbortController
export function linkAbort(externalSignal) {
  const controller = new AbortController();
  const onAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) controller.abort();
    else externalSignal.addEventListener('abort', onAbort, { once: true });
  }
  return {
    signal: controller.signal,
    abort: () => controller.abort(),
    release: () => {
      if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    }
  };
}
