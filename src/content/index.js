// 内容脚本入口：获取字幕、识别广告、自动跳过、生成总结，并维护页面内面板。
import { MSG, DEFAULT_AD_MODEL, DEFAULT_SUMMARY_MODEL } from '../shared/protocol.js';
import { getSettings, saveSettings } from '../shared/settings.js';
import { formatSubtitleLines, parseSummaryMarkdown, checkDuration, formatClock } from '../shared/format.js';
import { requestVideoInfo, onLocationChange } from './bridge.js';
import { pickTrack, fetchSubtitleBody } from './subtitles.js';
import { createPanel } from './panel.js';
import { createSkipper } from './skip.js';
import { renderMarkers, cleanupMarkers } from './markers.js';
import { runAnalyze, runSummary } from './ai-client.js';
import { cacheKey, readCache, writeCache } from '../shared/cache.js';
import { isContextValid } from './runtime.js';

const state = {
  video: null,
  track: null,
  subtitleReady: false,
  subtitleText: '',
  subtitleCount: 0,
  subtitleMessage: '',
  segments: [],
  analyzed: false,
  analyzing: false,
  analysisError: '',
  progress: null,
  summary: null,
  summaryStreaming: false,
  summaryText: '',
  summaryError: '',
  ignoredNote: '',
  hasKey: false,
  autoSkip: true,
  autoAnalyze: true,
  durationFilter: true,
  minMinutes: 5,
  maxMinutes: 30,
  adModel: DEFAULT_AD_MODEL,
  summaryModel: DEFAULT_SUMMARY_MODEL
};

const panel = createPanel({
  openOptions: () => {
    try {
      chrome.runtime.sendMessage({ type: MSG.OPEN_OPTIONS }, () => void chrome.runtime.lastError);
    } catch (err) {
      panel.toast('扩展已更新，请刷新页面后重试。');
    }
  },
  analyze: () => analyzeAds(),
  summarize: () => summarize(false),
  stopSummary: () => stopAi(),
  toggleAutoSkip: (value) => {
    // 面板上是总开关：关闭后既不再自动识别广告，也不再自动跳过
    state.autoSkip = value;
    state.autoAnalyze = value;
    saveSettings({ autoSkip: value, autoAnalyze: value });
    if (!value && state.analyzing) stopAi();
    panel.update(state);
  },
  seek
});

const skipper = createSkipper({
  getSegments: () => state.segments,
  getAutoSkip: () => state.autoSkip,
  onSkip: (segment) => {
    const range = `${formatClock(segment.start)}–${formatClock(segment.end)}`;
    panel.toast(
      segment.reason
        ? `已自动跳过广告 ${range} · ${segment.reason}`
        : `已自动跳过广告 ${range}`
    );
  }
});

let syncSeq = 0;
let syncRetry = 0;
let routeKeyValue = '';
let videoEl = null;
let aiAbort = null;
let markerObserver = null;
let markerTimer = 0;

function routeKey() {
  const matched = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
  let video = matched ? matched[1] : '';
  let page = '1';
  try {
    const params = new URL(location.href).searchParams;
    page = params.get('p') || '1';
    // 稍后再看等列表页：路径里没有视频 ID，从查询参数取，oid 即 aid
    if (!video) {
      const bvid = params.get('bvid') || '';
      video = /^BV[0-9A-Za-z]+$/.test(bvid) ? bvid : (params.get('oid') || '');
    }
  } catch (err) {
    page = '1';
  }
  return video ? `${video}:${page}` : '';
}

function resetVideoState() {
  state.video = null;
  state.track = null;
  state.subtitleReady = false;
  state.subtitleText = '';
  state.subtitleCount = 0;
  state.subtitleMessage = '';
  state.segments = [];
  state.analyzed = false;
  state.analyzing = false;
  state.analysisError = '';
  state.progress = null;
  state.summary = null;
  state.summaryStreaming = false;
  state.summaryText = '';
  state.summaryError = '';
  state.ignoredNote = '';
}

function cleanupVideo() {
  stopAi();
  skipper.detach();
  if (videoEl) {
    videoEl.removeEventListener('durationchange', onDurationChange);
    videoEl = null;
  }
  cleanupMarkers();
  if (markerObserver) {
    markerObserver.disconnect();
    markerObserver = null;
  }
  clearTimeout(markerTimer);
  markerTimer = 0;
}

function stopAi() {
  if (aiAbort) {
    try {
      aiAbort();
    } catch (err) {
      // 已结束的请求会忽略
    }
    aiAbort = null;
  }
}

// 设置页改时长阈值后，刷新「已忽略」提示，不改动已有缓存与手动操作
function refreshDurationGate() {
  if (!state.video || !state.subtitleReady || state.analyzed || state.analyzing) {
    state.ignoredNote = '';
    return;
  }
  state.ignoredNote = checkDuration(state.video.duration, {
    enabled: state.durationFilter,
    minMinutes: state.minMinutes,
    maxMinutes: state.maxMinutes
  }).note;
}

function onDurationChange() {
  if (!videoEl || !state.segments.length) return;
  renderMarkers(state.segments, videoEl.duration || (state.video && state.video.duration) || 0);
}

function watchMarkers() {
  if (markerObserver) {
    markerObserver.disconnect();
    markerObserver = null;
  }
  clearTimeout(markerTimer);
  markerTimer = 0;
  if (!state.segments.length) return;

  // 只观察播放器容器；弹幕/评论等高频变更不会拖住补挂检查
  const target = document.querySelector('#bilibili-player')
    || document.querySelector('.bpx-player-container')
    || document.body;

  markerObserver = new MutationObserver(() => {
    if (markerTimer) return;
    markerTimer = setTimeout(() => {
      markerTimer = 0;
      if (!state.segments.length) return;
      if (!document.querySelector('[data-bili-skip-markers]')) {
        renderMarkers(
          state.segments,
          (videoEl && videoEl.duration) || (state.video && state.video.duration) || 0
        );
      }
    }, 600);
  });
  markerObserver.observe(target, { childList: true, subtree: true });
}

function applySegments(segments, options = {}) {
  state.segments = Array.isArray(segments) ? segments : [];
  state.analyzed = options.analyzed !== false;
  state.analysisError = '';
  skipper.reset();
  panel.update(state);
  if (videoEl) {
    renderMarkers(state.segments, videoEl.duration || (state.video && state.video.duration) || 0);
  }
  watchMarkers();
}

function attachVideo(video) {
  videoEl = video;
  skipper.attach(video);
  video.addEventListener('durationchange', onDurationChange);
  onDurationChange();
}

function waitForVideo(timeout = 12000) {
  const existing = document.querySelector('video');
  if (existing) return Promise.resolve(existing);
  return new Promise((resolve) => {
    const finish = (value) => {
      clearTimeout(timer);
      observer.disconnect();
      resolve(value);
    };
    const timer = setTimeout(() => finish(null), timeout);
    const observer = new MutationObserver(() => {
      const video = document.querySelector('video');
      if (video) finish(video);
    });
    observer.observe(document.documentElement, { childList: true, subtree: true });
  });
}

function seek(seconds) {
  const video = document.querySelector('video');
  if (!video) return;
  video.currentTime = Math.max(0, Number(seconds) || 0);
  video.play().catch(() => {});
}

async function analyzeAds() {
  if (state.analyzing || !state.subtitleReady) return;
  if (!state.hasKey) {
    state.analysisError = '未配置 API Key，请先在扩展设置页填写。';
    panel.update(state);
    return;
  }

  const seq = syncSeq;
  const info = state.video;
  state.ignoredNote = '';
  state.analyzing = true;
  state.analysisError = '';
  state.progress = null;
  panel.update(state);

  const request = runAnalyze(
    {
      bvid: info.bvid,
      cid: info.cid,
      title: info.title,
      duration: info.duration,
      text: state.subtitleText
    },
    {
      onProgress: (progress) => {
        if (seq !== syncSeq) return;
        state.progress = progress;
        panel.update(state);
      }
    }
  );
  aiAbort = request.abort;

  try {
    const segments = await request.promise;
    if (seq !== syncSeq) return;
    await writeCache(cacheKey('ads', info, state.adModel), segments);
    if (seq !== syncSeq) return;
    applySegments(segments, { analyzed: true });
  } catch (err) {
    if (seq !== syncSeq) return;
    if (err && err.name === 'AbortError') return;
    state.analysisError = (err && err.message) || String(err);
    state.analyzed = true;
  } finally {
    if (seq === syncSeq) {
      state.analyzing = false;
      state.progress = null;
      aiAbort = null;
      panel.update(state);
    }
  }
}

async function summarize(force) {
  if (state.summaryStreaming || !state.subtitleReady) return;
  if (!state.hasKey) {
    state.summaryError = '未配置 API Key，请先在扩展设置页填写。';
    panel.update(state);
    return;
  }

  const seq = syncSeq;
  const info = state.video;
  const key = cacheKey('summary', info, state.summaryModel);

  if (!force) {
    const cached = await readCache(key);
    if (seq !== syncSeq) return;
    if (cached && cached.data) {
      state.summary = cached.data;
      state.summaryError = '';
      panel.update(state);
      return;
    }
  }

  state.summaryStreaming = true;
  state.summaryText = '';
  state.summaryError = '';
  state.summary = null;
  state.progress = null;
  panel.update(state);

  const request = runSummary(
    {
      bvid: info.bvid,
      cid: info.cid,
      title: info.title,
      desc: info.desc || '',
      duration: info.duration,
      text: state.subtitleText
    },
    {
      onDelta: (text) => {
        if (seq !== syncSeq) return;
        state.summaryText += text;
        panel.update(state);
      },
      onProgress: (progress) => {
        if (seq !== syncSeq) return;
        state.progress = progress;
        panel.update(state);
      }
    }
  );
  aiAbort = request.abort;

  try {
    const content = await request.promise;
    if (seq !== syncSeq) return;
    const doc = parseSummaryMarkdown(content);
    state.summary = doc;
    state.summaryText = '';
    await writeCache(key, doc);
  } catch (err) {
    if (seq !== syncSeq) return;
    if (err && err.name === 'AbortError') {
      state.summaryText = '';
    } else {
      state.summaryError = (err && err.message) || String(err);
    }
  } finally {
    if (seq === syncSeq) {
      state.summaryStreaming = false;
      state.progress = null;
      aiAbort = null;
      panel.update(state);
    }
  }
}

async function sync() {
  const key = routeKey();
  if (!key) return;
  if (key === routeKeyValue && state.video) return;

  if (!isContextValid()) {
    state.subtitleMessage = '扩展已更新，请刷新页面后重试。';
    panel.update(state);
    return;
  }

  const seq = ++syncSeq;
  routeKeyValue = key;
  cleanupVideo();
  resetVideoState();
  panel.update(state);

  let info = null;
  try {
    info = await requestVideoInfo();
  } catch (err) {
    if (seq !== syncSeq) return;
    state.subtitleMessage = `获取视频信息失败：${(err && err.message) || err}`;
    panel.update(state);
    // 页面脚本可能尚未就绪，最多自动重试两次
    if (syncRetry < 2) {
      syncRetry += 1;
      routeKeyValue = '';
      setTimeout(() => {
        if (seq === syncSeq && !state.video) sync();
      }, 2500);
    }
    return;
  }
  if (seq !== syncSeq) return;

  syncRetry = 0;
  state.video = info;
  panel.update(state);

  const video = await waitForVideo();
  if (seq !== syncSeq) return;
  if (video) attachVideo(video);

  if (!info.login.name) {
    state.subtitleMessage = info.playerCode === 0 || info.playerCode === -101
      ? '未登录 B 站，无法获取 AI 字幕。请登录后刷新页面。'
      : `B站字幕接口返回异常（code ${info.playerCode}），请刷新重试。`;
    panel.update(state);
    return;
  }

  const track = pickTrack(info.subtitles);
  if (!track) {
    state.subtitleMessage = info.needLogin
      ? '该视频字幕需要登录后才能获取。'
      : '该视频没有可用字幕，无法识别广告。';
    panel.update(state);
    return;
  }
  state.track = track;

  let body = null;
  try {
    body = await fetchSubtitleBody(track.url);
  } catch (err) {
    if (seq !== syncSeq) return;
    state.subtitleMessage = `字幕下载失败：${(err && err.message) || err}`;
    panel.update(state);
    return;
  }
  if (seq !== syncSeq) return;

  const text = formatSubtitleLines(body);
  if (!text) {
    state.subtitleMessage = '字幕内容为空，无法分析。';
    panel.update(state);
    return;
  }

  state.subtitleReady = true;
  state.subtitleText = text;
  state.subtitleCount = body.length;
  panel.update(state);

  const cached = await readCache(cacheKey('ads', info, state.adModel));
  if (seq !== syncSeq) return;
  if (cached && Array.isArray(cached.data)) {
    applySegments(cached.data, { analyzed: true });
    return;
  }

  if (state.autoAnalyze && state.hasKey) {
    const gate = checkDuration(info.duration, {
      enabled: state.durationFilter,
      minMinutes: state.minMinutes,
      maxMinutes: state.maxMinutes
    });
    if (!gate.ok) {
      state.ignoredNote = gate.note;
      panel.update(state);
      return;
    }
    analyzeAds();
  } else {
    panel.update(state);
  }
}

function scheduleSync(delay = 350) {
  clearTimeout(scheduleTimer);
  scheduleTimer = setTimeout(() => {
    if (!panel.isMounted()) panel.mount();
    sync();
  }, delay);
}

let scheduleTimer = 0;
let lastHref = location.href;

function watchRoute() {
  const onRoute = () => {
    syncRetry = 0;
    scheduleSync(300);
  };
  onLocationChange(onRoute);
  const observer = new MutationObserver(() => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    onRoute();
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  // 兜底：个别路由变化不触发 DOM 变更时也能发现
  setInterval(() => {
    if (location.href === lastHref) return;
    lastHref = location.href;
    onRoute();
  }, 1500);

  window.addEventListener('pagehide', () => {
    observer.disconnect();
    cleanupVideo();
  }, { once: true });
}

async function init() {
  panel.mount();
  const settings = await getSettings();
  state.hasKey = Boolean(settings.apiKey);
  state.autoSkip = settings.autoSkip !== false;
  state.autoAnalyze = settings.autoAnalyze !== false;
  state.durationFilter = settings.durationFilter !== false;
  state.minMinutes = Number(settings.minMinutes) || 0;
  state.maxMinutes = Number(settings.maxMinutes) || 0;
  state.adModel = settings.adModel || DEFAULT_AD_MODEL;
  state.summaryModel = settings.summaryModel || DEFAULT_SUMMARY_MODEL;
  panel.update(state);

  chrome.runtime.onMessage.addListener((message) => {
    if (message && message.type === MSG.TOGGLE_PANEL) panel.toggle();
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== 'local') return;
    if (changes.apiKey) state.hasKey = Boolean(changes.apiKey.newValue);
    if (changes.autoSkip) state.autoSkip = changes.autoSkip.newValue !== false;
    if (changes.autoAnalyze) state.autoAnalyze = changes.autoAnalyze.newValue !== false;
    if (changes.durationFilter) state.durationFilter = changes.durationFilter.newValue !== false;
    if (changes.minMinutes) state.minMinutes = Number(changes.minMinutes.newValue) || 0;
    if (changes.maxMinutes) state.maxMinutes = Number(changes.maxMinutes.newValue) || 0;
    if (changes.adModel) state.adModel = changes.adModel.newValue || DEFAULT_AD_MODEL;
    if (changes.summaryModel) state.summaryModel = changes.summaryModel.newValue || DEFAULT_SUMMARY_MODEL;
    if (changes.durationFilter || changes.minMinutes || changes.maxMinutes) refreshDurationGate();
    panel.update(state);
  });

  watchRoute();
  scheduleSync(0);
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', init, { once: true });
} else {
  init();
}
