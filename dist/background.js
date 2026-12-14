(() => {
  // src/shared/protocol.js
  var MSG = {
    OPEN_OPTIONS: "bili-skip-open-options",
    FETCH_SUBTITLE: "bili-skip-fetch-subtitle",
    TOGGLE_PANEL: "bili-skip-toggle-panel"
  };
  var PORT_AI = "bili-skip-ai";
  var DEFAULT_BASE_URL = "https://api.deepseek.com/v1";
  var DEFAULT_AD_MODEL = "deepseek-flash";
  var DEFAULT_SUMMARY_MODEL = "deepseek-v4-pro";

  // src/shared/settings.js
  var DEFAULTS = {
    apiKey: "",
    baseUrl: DEFAULT_BASE_URL,
    adModel: DEFAULT_AD_MODEL,
    summaryModel: DEFAULT_SUMMARY_MODEL,
    autoSkip: true,
    autoAnalyze: true,
    durationFilter: true,
    minMinutes: 5,
    maxMinutes: 30
  };
  var SETTING_FIELDS = Object.keys(DEFAULTS);
  function getSettings() {
    return new Promise((resolve) => {
      chrome.storage.local.get(SETTING_FIELDS, (items = {}) => {
        resolve({ ...DEFAULTS, ...items });
      });
    });
  }

  // src/shared/cache.js
  var CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
  function isExpired(entry, now) {
    const at = Number(entry && entry.at);
    return !Number.isFinite(at) || now - at > CACHE_TTL_MS;
  }
  async function cleanupExpiredCache() {
    const items = await new Promise((resolve) => {
      chrome.storage.local.get(null, (value) => resolve(value || {}));
    });
    const now = Date.now();
    const keys = Object.keys(items).filter((key) => {
      if (!key.startsWith("ads:") && !key.startsWith("summary:")) return false;
      return isExpired(items[key], now);
    });
    if (!keys.length) return 0;
    await new Promise((resolve) => {
      chrome.storage.local.remove(keys, () => resolve());
    });
    return keys.length;
  }

  // src/background/ai.js
  function validateBaseUrl(raw) {
    let url = null;
    try {
      url = new URL(String(raw || "").trim());
    } catch (err) {
      return { error: "Base URL 格式不正确，请在设置页检查。" };
    }
    if (url.protocol !== "https:") return { error: "Base URL 必须使用 https。" };
    const path = url.pathname.replace(/\/+$/, "");
    return { url: `${url.origin}${path}` };
  }
  function linkAbort(externalSignal) {
    const controller = new AbortController();
    const onAbort = () => controller.abort();
    if (externalSignal) {
      if (externalSignal.aborted) controller.abort();
      else externalSignal.addEventListener("abort", onAbort, { once: true });
    }
    return {
      signal: controller.signal,
      abort: () => controller.abort(),
      release: () => {
        if (externalSignal) externalSignal.removeEventListener("abort", onAbort);
      }
    };
  }

  // src/background/chat.js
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
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`
          },
          body: JSON.stringify(payload),
          signal: link.signal
        });
      } catch (err) {
        if (err && err.name === "AbortError") {
          if (timedOut) throw new Error("请求超时，请检查网络或稍后重试。");
          throw err;
        }
        throw new Error("无法连接 Base URL，请检查地址与网络；第三方网关还需允许浏览器跨域请求。");
      }
      if (!response.ok) {
        const detail = await response.text().catch(() => "");
        throw errorWithStatus(`请求失败（${response.status}）${detail.slice(0, 180)}`, response.status);
      }
      try {
        return await onResponse(response);
      } catch (err) {
        if (err && err.name === "AbortError" && timedOut) {
          throw new Error("请求超时，请检查网络或稍后重试。");
        }
        throw err;
      }
    } finally {
      clearTimeout(timer);
      link.release();
    }
  }
  function readContent(json) {
    return String(json && json.choices && json.choices[0] && json.choices[0].message && json.choices[0].message.content || "");
  }
  async function chatComplete({
    baseUrl,
    apiKey,
    model,
    messages,
    temperature = 0,
    timeout = 6e4,
    retries = 1,
    signal
  }) {
    const run = (omitThinking) => {
      const payload = { model, messages, temperature, stream: false };
      if (!omitThinking) payload.thinking = { type: "disabled" };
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
    throw new Error("请求失败，请稍后重试。");
  }
  async function streamChat({
    baseUrl,
    apiKey,
    model,
    messages,
    temperature = 0.3,
    timeout = 24e4,
    signal,
    onDelta
  }) {
    let emitted = false;
    const run = (omitThinking) => {
      const payload = { model, messages, temperature, stream: true };
      if (!omitThinking) payload.thinking = { type: "disabled" };
      return request({
        baseUrl,
        apiKey,
        payload,
        signal,
        timeout,
        onResponse: async (response) => {
          const reader = response.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let content = "";
          for (; ; ) {
            const { value, done } = await reader.read();
            if (done) break;
            buffer += decoder.decode(value, { stream: true });
            const blocks = buffer.split("\n\n");
            buffer = blocks.pop() || "";
            for (const block of blocks) {
              for (const line of block.split("\n")) {
                if (!line.startsWith("data:")) continue;
                const data = line.slice(5).trim();
                if (!data || data === "[DONE]") continue;
                let json = null;
                try {
                  json = JSON.parse(data);
                } catch (err) {
                  continue;
                }
                const delta = json.choices && json.choices[0] && json.choices[0].delta;
                if (delta && typeof delta.content === "string" && delta.content) {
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

  // src/background/prompts.js
  function adMessages(text, meta, range) {
    const system = [
      "你是 B 站视频广告识别器。用户会给出一段带时间戳（单位秒）的字幕文本，请找出其中的商业广告片段。",
      "判定标准：口播推广、赞助商口播与感谢、带货、引导关注/购买、推广二维码/私信/社群、集中成段的品牌植入。",
      "不判定：视频内容本身的评测对象、普通提及商品、片头片尾寒暄。",
      "输出要求：",
      "1. 只输出 JSON，不要 Markdown 代码块，不要解释。",
      '2. 格式：{"segments":[{"start":12.0,"end":48.5,"reason":"不超过20字的广告描述"}]}',
      "3. start/end 使用字幕中的绝对秒数，单段不少于 3 秒。",
      '4. 没有广告时返回 {"segments":[]}。'
    ].join("\n");
    const user = [
      `视频标题：${meta.title || "（未知）"}`,
      `视频时长：${Number(meta.duration) || 0} 秒`,
      `本段字幕时间范围：${Number(range.start).toFixed(1)} - ${Number(range.end).toFixed(1)} 秒`,
      "",
      "字幕：",
      text
    ].join("\n");
    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }
  function summaryMessages(text, meta) {
    const system = [
      "你是中文视频内容总结器。根据视频标题、简介和带时间戳（单位秒）的字幕，输出结构化总结。",
      "输出 Markdown，不要代码块，格式如下：",
      "**总结**：2-3 句话概括视频讲了什么、适合谁看。",
      "",
      "## [分:秒] 章节标题",
      "1-2 句章节要点。",
      "",
      "要求：",
      "- 5-10 个章节，按时间顺序，不得编造字幕中没有的内容。",
      "- 章节时间用 mm:ss，必须是字幕中出现或接近的时间。",
      "- 忽略广告片段，不要总结广告内容。",
      "- 全文使用简体中文。"
    ].join("\n");
    const user = [
      `视频标题：${meta.title || "（未知）"}`,
      `视频简介：${meta.desc || "（无）"}`,
      `视频时长：${Number(meta.duration) || 0} 秒`,
      "",
      "字幕：",
      text
    ].join("\n");
    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }
  function mapMessages(text, meta) {
    const system = [
      "你是中文视频内容总结器。只总结给定的字幕片段，输出 JSON。",
      '格式：{"tldr":"本片段要点","chapters":[{"start":秒,"title":"章节标题","summary":"1-2句"}]}',
      "要求：start 使用字幕中的绝对秒数；3-8 个章节；忽略广告；只输出 JSON，不要代码块。"
    ].join("\n");
    const user = [
      `视频标题：${meta.title || "（未知）"}`,
      "",
      "字幕片段：",
      text
    ].join("\n");
    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }
  function reduceMessages(notes, meta) {
    const system = [
      "你是中文视频总结器。下面是一部视频各片段的章节笔记（JSON）。请合并为一份完整总结。",
      "输出 Markdown，不要代码块，格式如下：",
      "**总结**：2-3 句话概括视频内容。",
      "",
      "## [分:秒] 章节标题",
      "1-2 句要点。",
      "",
      "要求：章节按时间顺序，5-10 个；合并重复章节；不要编造笔记中没有的内容；忽略广告。"
    ].join("\n");
    const user = [
      `视频标题：${meta.title || "（未知）"}`,
      `视频简介：${meta.desc || "（无）"}`,
      "",
      "各片段笔记：",
      JSON.stringify(notes)
    ].join("\n");
    return [
      { role: "system", content: system },
      { role: "user", content: user }
    ];
  }

  // src/shared/format.js
  function splitSubtitleText(text, maxChars = 12e3) {
    const limit = Math.max(1e3, Number(maxChars) || 12e3);
    const lines = String(text || "").split("\n").filter(Boolean);
    const chunks = [];
    let buffer = [];
    let size = 0;
    let start = 0;
    let end = 0;
    const flush = () => {
      if (!buffer.length) return;
      chunks.push({ text: buffer.join("\n"), start, end });
      buffer = [];
      size = 0;
      start = 0;
      end = 0;
    };
    for (const line of lines) {
      const matched = line.match(/^\[(\d+(?:\.\d+)?)\]/);
      const seconds = matched ? Number(matched[1]) : 0;
      if (!buffer.length) start = seconds;
      end = Math.max(end, seconds);
      buffer.push(line);
      size += line.length + 1;
      if (size >= limit) flush();
    }
    flush();
    return chunks;
  }
  function parseJsonLoose(raw) {
    if (!raw) return null;
    const text = String(raw).trim().replace(/^```(?:json)?/i, "").replace(/```$/, "").trim();
    try {
      return JSON.parse(text);
    } catch (err) {
    }
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(text.slice(start, end + 1));
      } catch (err) {
        return null;
      }
    }
    return null;
  }
  function mergeSegments(items, duration = 0) {
    const list = [];
    for (const item of Array.isArray(items) ? items : []) {
      const start = Number(item && item.start);
      const end = Number(item && item.end);
      if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
      const from = Math.max(0, start);
      const to = duration > 0 ? Math.min(duration, end) : end;
      if (to - from < 2) continue;
      list.push({
        start: Number(from.toFixed(1)),
        end: Number(to.toFixed(1)),
        reason: String(item && item.reason || "").slice(0, 60)
      });
    }
    list.sort((a, b) => a.start - b.start || a.end - b.end);
    const merged = [];
    for (const segment of list) {
      const prev = merged[merged.length - 1];
      if (prev && segment.start <= prev.end + 1) {
        prev.end = Math.max(prev.end, segment.end);
        if (!prev.reason) prev.reason = segment.reason;
      } else {
        merged.push({ ...segment });
      }
    }
    return merged.map((segment) => ({
      start: Number(segment.start.toFixed(1)),
      end: Number(segment.end.toFixed(1)),
      reason: segment.reason
    }));
  }

  // src/background/analyze.js
  var CHUNK_CHARS = 12e3;
  async function analyzeAds({ meta, text, config, onProgress }) {
    const chunks = splitSubtitleText(text, CHUNK_CHARS);
    if (!chunks.length) return [];
    const collected = [];
    for (let index = 0; index < chunks.length; index++) {
      if (onProgress) onProgress({ stage: "analyze", index: index + 1, total: chunks.length });
      const raw = await chatComplete({
        ...config,
        messages: adMessages(chunks[index].text, meta, chunks[index]),
        temperature: 0,
        timeout: 6e4
      });
      const parsed = parseJsonLoose(raw);
      if (parsed && Array.isArray(parsed.segments)) {
        for (const item of parsed.segments) {
          collected.push({
            start: Number(item && item.start),
            end: Number(item && item.end),
            reason: String(item && item.reason || "")
          });
        }
      }
    }
    return mergeSegments(collected, Number(meta.duration) || 0);
  }

  // src/background/summarize.js
  var SINGLE_LIMIT = 12e3;
  var MAP_CHUNK = 8e3;
  async function summarizeVideo({ meta, text, config, send }) {
    if (!text) throw new Error("字幕为空，无法生成总结。");
    if (text.length <= SINGLE_LIMIT) {
      const content2 = await streamChat({
        ...config,
        messages: summaryMessages(text, meta),
        temperature: 0.3,
        onDelta: (delta) => send({ type: "delta", text: delta })
      });
      send({ type: "result", content: content2 });
      return;
    }
    const chunks = splitSubtitleText(text, MAP_CHUNK);
    const notes = [];
    for (let index = 0; index < chunks.length; index++) {
      send({ type: "progress", stage: "map", index: index + 1, total: chunks.length });
      const raw = await chatComplete({
        ...config,
        messages: mapMessages(chunks[index].text, meta),
        temperature: 0,
        timeout: 9e4
      });
      const parsed = parseJsonLoose(raw);
      if (!parsed) continue;
      notes.push({
        range: [chunks[index].start, chunks[index].end],
        tldr: String(parsed.tldr || ""),
        chapters: Array.isArray(parsed.chapters) ? parsed.chapters : []
      });
    }
    if (!notes.length) throw new Error("分块总结失败，请稍后重试。");
    const content = await streamChat({
      ...config,
      messages: reduceMessages(notes, meta),
      temperature: 0.3,
      onDelta: (delta) => send({ type: "delta", text: delta })
    });
    send({ type: "result", content });
  }

  // src/background/subtitles.js
  async function fetchSubtitleBody(rawUrl) {
    const url = String(rawUrl || "").startsWith("//") ? `https:${String(rawUrl)}` : String(rawUrl || "");
    if (!/^https:\/\//i.test(url)) throw new Error("字幕地址无效。");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15e3);
    try {
      const response = await fetch(url, { signal: controller.signal });
      if (!response.ok) throw new Error(`字幕下载失败（${response.status}）`);
      const json = await response.json();
      return Array.isArray(json && json.body) ? json.body : [];
    } catch (err) {
      if (err && err.name === "AbortError") throw new Error("字幕下载超时，请重试。");
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  // src/background/index.js
  function runCacheCleanup() {
    cleanupExpiredCache().catch(() => {
    });
  }
  chrome.runtime.onStartup.addListener(runCacheCleanup);
  chrome.runtime.onInstalled.addListener(runCacheCleanup);
  chrome.action.onClicked.addListener((tab) => {
    if (!tab || !tab.id) return;
    chrome.tabs.sendMessage(tab.id, { type: MSG.TOGGLE_PANEL }, () => {
      void chrome.runtime.lastError;
    });
  });
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return;
    if (message.type === MSG.OPEN_OPTIONS) {
      chrome.runtime.openOptionsPage();
      return;
    }
    if (message.type === MSG.FETCH_SUBTITLE) {
      fetchSubtitleBody(message.url).then((body) => sendResponse({ body })).catch((err) => sendResponse({ error: String(err && err.message || err) }));
      return true;
    }
  });
  chrome.runtime.onConnect.addListener((port) => {
    if (port.name !== PORT_AI) return;
    let active = null;
    const send = (payload) => {
      try {
        port.postMessage(payload);
      } catch (err) {
      }
    };
    port.onDisconnect.addListener(() => {
      if (active) {
        active.abort();
        active = null;
      }
    });
    port.onMessage.addListener(async (message) => {
      if (!message) return;
      if (message.type === "abort") {
        if (active) {
          active.abort();
          active = null;
        }
        return;
      }
      if (message.type !== "analyze" && message.type !== "summarize") return;
      if (active) active.abort();
      active = new AbortController();
      const controller = active;
      try {
        const settings = await getSettings();
        if (!settings.apiKey) {
          send({ type: "error", message: "未配置 API Key，请打开扩展设置页填写。" });
          return;
        }
        const base = validateBaseUrl(settings.baseUrl);
        if (base.error) {
          send({ type: "error", message: base.error });
          return;
        }
        const model = String(
          (message.type === "analyze" ? settings.adModel : settings.summaryModel) || ""
        ).trim();
        if (!model) {
          send({ type: "error", message: "未配置模型名称，请打开扩展设置页填写。" });
          return;
        }
        const payload = message.payload || {};
        const config = {
          baseUrl: base.url,
          apiKey: settings.apiKey,
          model,
          signal: controller.signal
        };
        if (message.type === "analyze") {
          if (!payload.text) throw new Error("字幕为空，无法识别广告。");
          const segments = await analyzeAds({
            meta: payload,
            text: payload.text,
            config,
            onProgress: (progress) => send({ type: "progress", ...progress })
          });
          send({ type: "ads", segments });
        } else {
          if (!payload.text) throw new Error("字幕为空，无法生成总结。");
          await summarizeVideo({
            meta: payload,
            text: payload.text,
            config,
            send
          });
        }
        send({ type: "done" });
      } catch (err) {
        if (err && err.name === "AbortError") {
          send({ type: "aborted" });
        } else {
          send({ type: "error", message: String(err && err.message || err) });
        }
      } finally {
        if (active === controller) active = null;
      }
    });
  });
})();
