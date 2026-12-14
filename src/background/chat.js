// OpenAI 兼容的 chat/completions 调用：非流式用于广告判定，流式用于视频总结。
import { linkAbort } from './ai.js';

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function errorWithStatus(message, status) {
  const error = new Error(message);
  error.status = status;
  return error;
}

async function request({ baseUrl, apiKey, payload, signal, timeout, onResponse }) {
  const link = linkAbort(signal);
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    link.abort();
  }, timeout);

  try {
    let response = null;
    try {
      response = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(payload),
        signal: link.signal
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        if (timedOut) throw new Error('请求超时，请检查网络或稍后重试。');
        throw err;
      }
      throw new Error('无法连接 Base URL，请检查地址与网络；第三方网关还需允许浏览器跨域请求。');
    }

    if (!response.ok) {
      const detail = await response.text().catch(() => '');
      throw errorWithStatus(`请求失败（${response.status}）${detail.slice(0, 180)}`, response.status);
    }

    try {
      return await onResponse(response);
    } catch (err) {
      if (err && err.name === 'AbortError' && timedOut) {
        throw new Error('请求超时，请检查网络或稍后重试。');
      }
      throw err;
    }
  } finally {
    clearTimeout(timer);
    link.release();
  }
}

function readContent(json) {
  return String((json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content) || '');
}

// 广告判定：temperature 0、60 秒超时、429/5xx 退避重试一次；
// 部分兼容端点不认 thinking 字段，400 时去掉后重试。
export async function chatComplete({
  baseUrl,
  apiKey,
  model,
  messages,
  temperature = 0,
  timeout = 60000,
  retries = 1,
  signal
}) {
  const run = (omitThinking) => {
    const payload = { model, messages, temperature, stream: false };
    if (!omitThinking) payload.thinking = { type: 'disabled' };
    return request({
      baseUrl,
      apiKey,
      payload,
      signal,
      timeout,
      onResponse: (response) => response.json()
    });
  };

  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      return readContent(await run(false));
    } catch (err) {
      if (err && err.status === 400) {
        return readContent(await run(true));
      }
      if (err && (err.status === 429 || err.status >= 500) && attempt < retries) {
        await delay(1200 + attempt * 800);
        continue;
      }
      throw err;
    }
  }
  throw new Error('请求失败，请稍后重试。');
}

// 总结：流式返回增量；若首个增量前就 400（端点不认 thinking），去掉该字段重试
export async function streamChat({
  baseUrl,
  apiKey,
  model,
  messages,
  temperature = 0.3,
  timeout = 240000,
  signal,
  onDelta
}) {
  let emitted = false;

  const run = (omitThinking) => {
    const payload = { model, messages, temperature, stream: true };
    if (!omitThinking) payload.thinking = { type: 'disabled' };
    return request({
      baseUrl,
      apiKey,
      payload,
      signal,
      timeout,
      onResponse: async (response) => {
        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        let content = '';

        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            for (const line of block.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const data = line.slice(5).trim();
              if (!data || data === '[DONE]') continue;
              let json = null;
              try {
                json = JSON.parse(data);
              } catch (err) {
                continue;
              }
              const delta = json.choices && json.choices[0] && json.choices[0].delta;
              if (delta && typeof delta.content === 'string' && delta.content) {
                emitted = true;
                content += delta.content;
                onDelta(delta.content);
              }
            }
          }
        }
        return content;
      }
    });
  };

  try {
    return await run(false);
  } catch (err) {
    if (err && err.status === 400 && !emitted) return run(true);
    throw err;
  }
}
