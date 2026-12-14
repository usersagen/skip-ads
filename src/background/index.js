// background：工具栏切换面板、字幕下载，以及 AI 请求编排（Key 只在这里使用）。
import { MSG, PORT_AI } from '../shared/protocol.js';
import { getSettings } from '../shared/settings.js';
import { cleanupExpiredCache } from '../shared/cache.js';
import { validateBaseUrl } from './ai.js';
import { analyzeAds } from './analyze.js';
import { summarizeVideo } from './summarize.js';
import { fetchSubtitleBody } from './subtitles.js';

function runCacheCleanup() {
  cleanupExpiredCache().catch(() => {});
}

chrome.runtime.onStartup.addListener(runCacheCleanup);
chrome.runtime.onInstalled.addListener(runCacheCleanup);

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { type: MSG.TOGGLE_PANEL }, () => {
    // 当前页没有内容脚本（不在视频页）时会报错，忽略即可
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
    fetchSubtitleBody(message.url)
      .then((body) => sendResponse({ body }))
      .catch((err) => sendResponse({ error: String((err && err.message) || err) }));
    return true;
  }
});

// 内容脚本通过长连接发起 AI 请求：页面断开时同步中止请求
chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== PORT_AI) return;

  let active = null;
  const send = (payload) => {
    try {
      port.postMessage(payload);
    } catch (err) {
      // 页面已断开，忽略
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
    if (message.type === 'abort') {
      if (active) {
        active.abort();
        active = null;
      }
      return;
    }
    if (message.type !== 'analyze' && message.type !== 'summarize') return;

    if (active) active.abort();
    active = new AbortController();
    const controller = active;

    try {
      const settings = await getSettings();
      if (!settings.apiKey) {
        send({ type: 'error', message: '未配置 API Key，请打开扩展设置页填写。' });
        return;
      }

      const base = validateBaseUrl(settings.baseUrl);
      if (base.error) {
        send({ type: 'error', message: base.error });
        return;
      }

      const model = String(
        (message.type === 'analyze' ? settings.adModel : settings.summaryModel) || ''
      ).trim();
      if (!model) {
        send({ type: 'error', message: '未配置模型名称，请打开扩展设置页填写。' });
        return;
      }

      const payload = message.payload || {};
      const config = {
        baseUrl: base.url,
        apiKey: settings.apiKey,
        model,
        signal: controller.signal
      };

      if (message.type === 'analyze') {
        if (!payload.text) throw new Error('字幕为空，无法识别广告。');
        const segments = await analyzeAds({
          meta: payload,
          text: payload.text,
          config,
          onProgress: (progress) => send({ type: 'progress', ...progress })
        });
        send({ type: 'ads', segments });
      } else {
        if (!payload.text) throw new Error('字幕为空，无法生成总结。');
        await summarizeVideo({
          meta: payload,
          text: payload.text,
          config,
          send
        });
      }

      send({ type: 'done' });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        send({ type: 'aborted' });
      } else {
        send({ type: 'error', message: String((err && err.message) || err) });
      }
    } finally {
      if (active === controller) active = null;
    }
  });
});
