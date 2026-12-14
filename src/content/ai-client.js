// 通过长连接把 AI 请求交给 background，避免页面世界拿到 API Key。
import { PORT_AI } from '../shared/protocol.js';
import { normalizeRuntimeError } from './runtime.js';

function abortError() {
  const error = new Error('已停止');
  error.name = 'AbortError';
  return error;
}

function request(type, payload, handlers = {}) {
  let port = null;
  try {
    port = chrome.runtime.connect({ name: PORT_AI });
  } catch (err) {
    return {
      promise: Promise.reject(normalizeRuntimeError(err)),
      abort: () => {}
    };
  }

  let finished = false;
  let resolvePromise = null;
  let rejectPromise = null;

  const promise = new Promise((resolve, reject) => {
    resolvePromise = resolve;
    rejectPromise = reject;
  });

  const finish = (fn, value) => {
    if (finished) return;
    finished = true;
    try {
      port.disconnect();
    } catch (err) {
      // 已断开时忽略
    }
    fn(value);
  };

  port.onMessage.addListener((message) => {
    if (!message) return;
    if (message.type === 'delta') {
      if (handlers.onDelta) handlers.onDelta(message.text || '');
      return;
    }
    if (message.type === 'progress') {
      if (handlers.onProgress) handlers.onProgress(message);
      return;
    }
    if (message.type === 'ads') {
      finish(resolvePromise, Array.isArray(message.segments) ? message.segments : []);
      return;
    }
    if (message.type === 'result') {
      finish(resolvePromise, String(message.content || ''));
      return;
    }
    if (message.type === 'error') {
      finish(rejectPromise, new Error(message.message || '请求失败。'));
      return;
    }
    if (message.type === 'aborted') {
      finish(rejectPromise, abortError());
    }
  });

  port.onDisconnect.addListener(() => {
    if (finished) return;
    finished = true;
    rejectPromise(new Error('连接已断开，请重试。'));
  });

  port.postMessage({ type, payload });

  return {
    promise,
    abort: () => {
      if (finished) return;
      finish(rejectPromise, abortError());
    }
  };
}

export function runAnalyze(payload, handlers) {
  return request('analyze', payload, handlers);
}

export function runSummary(payload, handlers) {
  return request('summarize', payload, handlers);
}
