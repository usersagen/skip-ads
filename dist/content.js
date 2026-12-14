(() => {
  // src/shared/protocol.js
  var HOST_ID = "bili-skip-ads-host";
  var MSG = {
    OPEN_OPTIONS: "bili-skip-open-options",
    FETCH_SUBTITLE: "bili-skip-fetch-subtitle",
    TOGGLE_PANEL: "bili-skip-toggle-panel"
  };
  var PORT_AI = "bili-skip-ai";
  var PROMPT_VERSION = "2026-12-08.1";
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
  function saveSettings(patch) {
    return new Promise((resolve) => {
      chrome.storage.local.set(patch || {}, () => resolve());
    });
  }

  // src/shared/format.js
  function formatClock(value) {
    const total = Math.max(0, Math.floor(Number(value) || 0));
    const h = Math.floor(total / 3600);
    const m = Math.floor(total % 3600 / 60);
    const s = total % 60;
    const pad = (n) => String(n).padStart(2, "0");
    return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
  }
  function parseClock(text) {
    const parts = String(text || "").trim().split(":").map((item) => Number(item));
    if (!parts.length || parts.some((item) => !Number.isFinite(item))) return 0;
    if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
    if (parts.length === 2) return parts[0] * 60 + parts[1];
    return parts[0] || 0;
  }
  function checkDuration(duration, options = {}) {
    if (!options.enabled) return { ok: true, note: "" };
    const minMinutes = Number(options.minMinutes) > 0 ? Number(options.minMinutes) : 0;
    const maxMinutes = Number(options.maxMinutes) > 0 ? Number(options.maxMinutes) : 0;
    if (!minMinutes && !maxMinutes) return { ok: true, note: "" };
    const seconds = Number(duration) || 0;
    if (!seconds) return { ok: false, note: "已忽略：无法获取视频时长，未自动识别。" };
    if (minMinutes && seconds < minMinutes * 60) {
      return {
        ok: false,
        note: `已忽略：时长 ${formatClock(seconds)}（低于 ${minMinutes} 分钟）`
      };
    }
    if (maxMinutes && seconds > maxMinutes * 60) {
      return {
        ok: false,
        note: `已忽略：时长 ${formatClock(seconds)}（超过 ${maxMinutes} 分钟）`
      };
    }
    return { ok: true, note: "" };
  }
  function formatSubtitleLines(body) {
    if (!Array.isArray(body)) return "";
    return body.filter((item) => item && typeof item.content === "string" && item.content.trim()).map((item) => {
      const from = Number(item.from);
      const text = item.content.trim().replace(/\s+/g, " ");
      return `[${Number.isFinite(from) ? from.toFixed(1) : "0.0"}] ${text}`;
    }).join("\n");
  }
  function parseSummaryMarkdown(raw) {
    const text = String(raw || "").trim();
    const chapters = [];
    const tldr = [];
    let current = null;
    for (const line of text.split(/\r?\n/)) {
      const trimmed = line.trim();
      const heading = trimmed.match(/^#{1,4}\s*\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*(.+)$/);
      if (heading) {
        current = {
          start: parseClock(heading[1]),
          title: heading[2].trim(),
          lines: []
        };
        chapters.push(current);
        continue;
      }
      if (!trimmed) continue;
      if (current) current.lines.push(trimmed);
      else tldr.push(trimmed);
    }
    const chapterList = chapters.map((chapter) => ({
      start: chapter.start,
      title: chapter.title.replace(/\*\*/g, "").trim(),
      summary: chapter.lines.join("\n")
    }));
    let summary = tldr.join("\n").replace(/^\*\*总结\*\*\s*[:：]?\s*/, "").trim();
    if (!summary && !chapterList.length) summary = text;
    return { tldr: summary, chapters: chapterList, raw: text };
  }

  // src/content/bridge.js
  var seq = 0;
  function requestVideoInfo(timeout = 15e3) {
    return new Promise((resolve, reject) => {
      const requestId = `req-${Date.now()}-${++seq}`;
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error("页面接口响应超时，请刷新重试。"));
      }, timeout);
      function onMessage(event) {
        if (event.source !== window) return;
        const data = event.data;
        if (!data || data.source !== "bili-skip-page") return;
        if (data.type !== "video-resolved" || data.requestId !== requestId) return;
        cleanup();
        if (data.ok) resolve(data.data);
        else reject(new Error(data.error || "获取视频信息失败。"));
      }
      function cleanup() {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
      }
      window.addEventListener("message", onMessage);
      window.postMessage({ source: "bili-skip-ext", type: "resolve-video", requestId }, "*");
    });
  }
  function onLocationChange(callback) {
    window.addEventListener("bili-skip:locationchange", callback);
    window.addEventListener("popstate", callback);
  }

  // src/content/runtime.js
  function isContextValid() {
    try {
      return Boolean(typeof chrome !== "undefined" && chrome.runtime && chrome.runtime.id);
    } catch (err) {
      return false;
    }
  }
  function normalizeRuntimeError(error) {
    const message = String(error && error.message || error || "");
    if (/context invalidated|extension context|receiving end does not exist|message port closed/i.test(message)) {
      return new Error("扩展已更新，请刷新页面后重试。");
    }
    return error instanceof Error ? error : new Error(message || "请求失败。");
  }

  // src/content/subtitles.js
  function score(track) {
    const lan = String(track && track.lan || "").toLowerCase();
    if (lan === "zh-cn" || lan === "zh-hans" || lan === "zh") return 0;
    if (lan === "ai-zh") return 1;
    if (lan.startsWith("zh")) return 2;
    return 3;
  }
  function pickTrack(tracks) {
    if (!Array.isArray(tracks) || !tracks.length) return null;
    return [...tracks].sort((a, b) => score(a) - score(b))[0];
  }
  function fetchSubtitleBody(url) {
    return new Promise((resolve, reject) => {
      if (!isContextValid()) {
        reject(new Error("扩展已更新，请刷新页面后重试。"));
        return;
      }
      try {
        chrome.runtime.sendMessage({ type: MSG.FETCH_SUBTITLE, url }, (response) => {
          if (chrome.runtime.lastError) {
            reject(normalizeRuntimeError(new Error(chrome.runtime.lastError.message)));
            return;
          }
          if (!response || response.error) {
            reject(new Error(response && response.error || "字幕下载失败。"));
            return;
          }
          resolve(response.body || []);
        });
      } catch (err) {
        reject(normalizeRuntimeError(err));
      }
    });
  }

  // src/content/styles.js
  var CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap {
  position: fixed;
  right: 16px;
  top: 74px;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
}
.panel {
  width: 372px;
  max-width: calc(100vw - 24px);
  max-height: min(78vh, 720px);
  display: flex;
  flex-direction: column;
  background: rgba(23, 24, 27, .97);
  color: #e9eaec;
  border: 1px solid rgba(255, 255, 255, .1);
  border-radius: 14px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, .45);
  overflow: hidden;
}
.panel[hidden] { display: none; }
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 12px 10px 14px;
  background: linear-gradient(135deg, rgba(251, 114, 153, .18), rgba(251, 114, 153, 0));
  border-bottom: 1px solid rgba(255, 255, 255, .07);
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.logo {
  width: 28px; height: 28px; flex: none;
  border-radius: 9px; background: #fb7299; color: #fff;
  font-weight: 700; font-size: 15px;
  display: flex; align-items: center; justify-content: center;
}
.titles { display: flex; flex-direction: column; min-width: 0; }
.titles b { font-size: 13px; letter-spacing: .2px; }
.video-title {
  max-width: 220px; font-size: 11px; color: #9aa0a8;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.head-actions { display: flex; align-items: center; gap: 4px; }
button { font: inherit; color: inherit; cursor: pointer; }
.head-actions button {
  width: 28px; height: 28px; padding: 0;
  border: none; border-radius: 8px; background: transparent;
  color: #aab0b8; display: flex; align-items: center; justify-content: center;
}
.head-actions button:hover { background: rgba(255, 255, 255, .09); color: #fff; }
.head-actions svg { width: 16px; height: 16px; }
.status {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  min-height: 33px; padding: 6px 14px;
  font-size: 12px; color: #9aa0a8;
  border-bottom: 1px solid rgba(255, 255, 255, .06);
}
.status-text { flex: 1; min-width: 0; line-height: 1.5; }
.status.warn { color: #ffb3c0; }
.status .ghost { flex: none; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 14px 0; }
.scroll::-webkit-scrollbar { width: 6px; }
.scroll::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .16); border-radius: 3px; }
.block { padding: 12px 0; }
.block + .block:not([hidden]) { border-top: 1px solid rgba(255, 255, 255, .06); }
.block[hidden] { display: none; }
.block[hidden] + .block { border-top: none; }
.sec-head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px;
}
.sec-head h3 { margin: 0; font-size: 12px; font-weight: 600; color: #cfd3d8; letter-spacing: .3px; }
.switch {
  position: relative; display: inline-block;
  width: 32px; height: 18px; flex: none; cursor: pointer;
}
.switch input {
  position: absolute; width: 1px; height: 1px;
  margin: 0; padding: 0; border: none;
  opacity: 0; pointer-events: none;
}
.switch .slider {
  position: absolute; inset: 0;
  background: #4a4d54; border-radius: 999px;
  transition: background .18s ease;
}
.switch .slider::after {
  content: ''; position: absolute; left: 2px; top: 2px;
  width: 14px; height: 14px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .35);
  transition: transform .18s ease;
}
.switch input:checked + .slider { background: #fb7299; }
.switch input:checked + .slider::after { transform: translateX(14px); }
.switch input:focus-visible + .slider {
  box-shadow: 0 0 0 3px rgba(251, 114, 153, .25);
}
.ghost {
  height: 28px; padding: 0 12px;
  border-radius: 8px; border: 1px solid rgba(255, 255, 255, .14);
  background: rgba(255, 255, 255, .04); color: #d7dadf; font-size: 12px;
}
.ghost:hover:not(:disabled) {
  background: rgba(251, 114, 153, .18);
  border-color: rgba(251, 114, 153, .5);
  color: #fff;
}
.ghost:disabled { opacity: .45; cursor: not-allowed; }
.ads { display: flex; flex-direction: column; gap: 6px; }
.seg {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 10px; border-radius: 9px; text-align: left;
  border: 1px solid rgba(255, 255, 255, .08);
  background: rgba(255, 255, 255, .03);
}
.seg:hover { background: rgba(251, 114, 153, .12); border-color: rgba(251, 114, 153, .35); }
.seg-time { flex: none; font-size: 11px; color: #ff9db5; font-variant-numeric: tabular-nums; }
.seg-reason {
  flex: 1; min-width: 0; font-size: 12px; color: #d8dade;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.seg-jump { flex: none; font-size: 11px; color: #9aa0a8; }
.loading { padding: 10px; font-size: 12px; color: #9aa0a8; }
.hint { margin: 0 0 6px; font-size: 12px; line-height: 1.6; color: #8d939b; }
.hint.error { color: #ff9db5; }
.summary { padding-top: 8px; font-size: 12px; line-height: 1.7; color: #c9cdd3; }
.summary:empty { display: none; }
.summary .tldr { margin: 0 0 10px; color: #e6e8eb; }
.chapter { padding: 7px 0; border-top: 1px dashed rgba(255, 255, 255, .07); }
.chapter:first-child { border-top: none; }
.chapter-head {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 0; border: none; background: transparent; text-align: left;
}
.chapter-head:hover .chapter-title { color: #ff9db5; }
.time {
  flex: none; min-width: 42px; padding: 1px 5px;
  font-size: 11px; font-variant-numeric: tabular-nums;
  color: #fb7299; background: rgba(251, 114, 153, .12);
  border-radius: 5px; text-align: center;
}
.chapter-title { font-size: 12px; font-weight: 600; color: #e6e8eb; }
.chapter-sum { margin: 4px 0 0 50px; font-size: 12px; color: #9aa0a8; }
.stream { white-space: pre-wrap; word-break: break-word; font-size: 12px; line-height: 1.7; color: #c9cdd3; }
.foot {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; padding: 8px 14px;
  border-top: 1px solid rgba(255, 255, 255, .07);
  font-size: 11px; color: #787e86;
}
.foot .model { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 280px; }
.link { padding: 0; border: none; background: transparent; color: #fb7299; font-size: 11px; }
.trigger {
  height: 34px; padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, .1); border-radius: 17px;
  background: rgba(23, 24, 27, .94); color: #e9eaec; font-size: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .4);
  cursor: grab; touch-action: none; user-select: none;
}
.wrap.dragging .trigger { cursor: grabbing; }
.trigger::before {
  content: ''; display: inline-block; width: 7px; height: 7px;
  margin-right: 7px; border-radius: 50%; background: #ffffff; vertical-align: 1px;
}
.trigger.unknown::before { background: #8a9099; }
.trigger.has-ads::before {
  background: #ffa940;
  box-shadow: 0 0 8px rgba(255, 169, 64, .75);
}
.trigger.clean::before {
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, .6);
}
.trigger.busy::before { animation: bili-skip-pulse 1s ease-in-out infinite; }
@keyframes bili-skip-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: .35; }
}
.trigger:hover { background: rgba(35, 36, 40, .98); }
.toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2147483001;
  max-width: min(80vw, 460px);
  padding: 9px 14px 9px 28px;
  border-radius: 999px;
  background: rgba(23, 24, 27, .95);
  border: 1px solid rgba(251, 114, 153, .45);
  color: #f1f2f4;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 8px 28px rgba(0, 0, 0, .4);
  opacity: 0;
  transform: translateX(8px);
  transition: opacity .18s ease, transform .18s ease;
  pointer-events: none;
}
.toast.show { opacity: 1; transform: translateX(0); }
.toast::before {
  content: '';
  position: absolute;
  left: 14px;
  top: 50%;
  width: 6px;
  height: 6px;
  margin-top: -3px;
  border-radius: 50%;
  background: #fb7299;
  box-shadow: 0 0 8px rgba(251, 114, 153, .8);
}
`;

  // src/content/panel.js
  var GEAR_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path fill-rule="nonzero" d="M13.4894964,1.25 C14.1901033,1.25 14.8231865,1.66785112 15.0986042,2.31205231 L15.0986042,2.31205231 L15.92125,4.23625 L16.77175,4.72725 L18.8556101,4.47607817 C19.5285537,4.39491431 20.1856012,4.70961774 20.5451004,5.27951678 L20.5451004,5.27951678 L20.5800481,5.33735213 L22.0680131,7.91013134 C22.4194652,8.51781272 22.3737758,9.27669833 21.9519545,9.83782407 L21.9519545,9.83782407 L20.69375,11.51125 L20.69375,12.4885 L21.9519801,14.16219 C22.3597241,14.70461 22.4160026,15.4318142 22.1018413,16.0285992 L22.1018413,16.0285992 L22.0680196,16.0898574 L20.5800481,18.6626479 C20.2293867,19.2689622 19.5509852,19.6077912 18.8556101,19.5239218 L18.8556101,19.5239218 L16.77175,19.2725 L15.92125,19.7635 L15.0986042,21.6879477 C14.832071,22.3113682 14.2305752,22.7228063 13.5570765,22.748702 L13.5570765,22.748702 L13.4894964,22.75 L10.5105451,22.75 C9.80990141,22.75 9.17679241,22.3321056 8.90139751,21.6878548 L8.90139751,21.6878548 L8.0785,19.7635 L7.228,19.2725 L5.14438986,19.5239218 C4.47144629,19.6050857 3.81439883,19.2903823 3.45489956,18.7204832 L3.45489956,18.7204832 L3.41995189,18.6626479 L1.9319804,16.0898574 C1.58053408,15.482186 1.62621577,14.7233142 2.04801988,14.16219 L2.04801988,14.16219 L3.306,12.4885 L3.306,11.51125 L2.04804545,9.83782407 C1.64028496,9.29540252 1.58399872,8.56818536 1.89816473,7.97139057 L1.89816473,7.97139057 L1.93198692,7.91013134 L3.41995189,5.33735213 C3.77061333,4.73103782 4.44901483,4.39220884 5.14438986,4.47607817 L5.14438986,4.47607817 L7.228,4.72725 L8.0785,4.23625 L8.90139751,2.31214525 C9.1679087,1.68867667 9.7694279,1.27719647 10.4429614,1.25129813 L10.4429614,1.25129813 L10.5105451,1.25 Z M13.4894964,2.75 L10.5105451,2.75 C10.4104531,2.75 10.320009,2.8096992 10.2806668,2.90173504 L10.2806668,2.90173504 L9.42547944,4.90233575 C9.31921851,5.1509195 9.13523096,5.35835416 8.90110986,5.49353025 L8.90110986,5.49353025 L7.90597116,6.06810022 C7.67169142,6.20336791 7.39985123,6.25898058 7.13127161,6.22658714 L7.13127161,6.22658714 L4.96477622,5.96528566 C4.86543693,5.95330433 4.76852243,6.00170847 4.71842794,6.0883248 L4.71842794,6.0883248 L3.23046296,8.66110401 C3.18025552,8.74791564 3.18678258,8.85632787 3.24704275,8.93648869 L3.24704275,8.93648869 L4.55532037,10.6768191 C4.71812619,10.8933908 4.80615731,11.1569971 4.80615595,11.4279382 L4.80615595,11.4279382 L4.80615019,12.5719965 C4.80614882,12.8429255 4.71812287,13.1065199 4.55532821,13.3230849 L4.55532821,13.3230849 L3.24703351,15.0635037 C3.18677578,15.1436643 3.18024983,15.2520745 3.23045644,15.3388847 L3.23045644,15.3388847 L4.71842794,17.9116752 C4.76852243,17.9982915 4.86543693,18.0466957 4.96477622,18.0347143 L4.96477622,18.0347143 L7.13127161,17.7734129 C7.39985123,17.7410194 7.67169142,17.7966321 7.90597116,17.9318998 L7.90597116,17.9318998 L8.90110986,18.5064697 C9.13523096,18.6416458 9.31921851,18.8490805 9.42547944,19.0976643 L9.42547944,19.0976643 L10.2806668,21.098265 C10.320009,21.1903008 10.4104531,21.25 10.5105451,21.25 L10.5105451,21.25 L13.4894964,21.25 C13.5895831,21.25 13.6800236,21.190307 13.7193689,21.0982782 L13.7193689,21.0982782 L14.5747715,19.097494 C14.6810343,18.8489455 14.8650036,18.6415401 15.0990951,18.506376 L15.0990951,18.506376 L16.0940158,17.9319104 C16.3282993,17.7966355 16.6001464,17.7410191 16.8687329,17.7734134 L16.8687329,17.7734134 L19.0352238,18.0347143 C19.1345631,18.0466957 19.2314776,17.9982915 19.2815721,17.9116752 L19.2815721,17.9116752 L20.7695436,15.3388847 C20.8197502,15.2520745 20.8132242,15.1436643 20.7529665,15.0635037 L20.7529665,15.0635037 L19.4446718,13.3230849 C19.2818771,13.1065199 19.1938512,12.8429255 19.1938498,12.5719965 L19.1938498,12.5719965 L19.1938441,11.4279382 C19.1938427,11.1569971 19.2818738,10.8933908 19.4446796,10.6768191 L19.4446796,10.6768191 L20.7529572,8.93648869 C20.8132174,8.85632787 20.8197445,8.74791564 20.769537,8.66110401 L20.769537,8.66110401 L19.2815721,6.0883248 C19.2314776,6.00170847 19.1345631,5.95330433 19.0352238,5.96528566 L19.0352238,5.96528566 L16.8687329,6.2265866 C16.6001464,6.25898087 16.3282993,6.2033645 16.0940158,6.06808955 L16.0940158,6.06808955 L15.0990951,5.49362397 C14.8650036,5.3584599 14.6810343,5.15105452 14.5747715,4.90250599 L14.5747715,4.90250599 L13.7193689,2.90172176 C13.6800236,2.80969302 13.5895831,2.75 13.4894964,2.75 L13.4894964,2.75 Z M12,7.5 C14.4852814,7.5 16.5,9.51471863 16.5,12 C16.5,14.4852814 14.4852814,16.5 12,16.5 C9.51471863,16.5 7.5,14.4852814 7.5,12 C7.5,9.51471863 9.51471863,7.5 12,7.5 Z M12,9 C10.3431458,9 9,10.3431458 9,12 C9,13.6568542 10.3431458,15 12,15 C13.6568542,15 15,13.6568542 15,12 C15,10.3431458 13.6568542,9 12,9 Z"/></svg>`;
  var MINUS_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5 11h14a1 1 0 0 1 0 2H5a1 1 0 0 1 0-2Z"/></svg>';
  function escapeHtml(value) {
    return String(value || "").replace(/[&<>"']/g, (char) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    })[char]);
  }
  function inline(value) {
    return escapeHtml(value).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/\n/g, "<br>");
  }
  function createPanel(handlers = {}) {
    let host2 = null;
    let state2 = null;
    let adsSignature = "";
    let summarySignature = "";
    let toastTimer = 0;
    const refs = {};
    function build() {
      const wrap = document.createElement("div");
      wrap.className = "wrap";
      const panel2 = document.createElement("div");
      panel2.className = "panel";
      panel2.hidden = true;
      const head = document.createElement("div");
      head.className = "head";
      const brand = document.createElement("div");
      brand.className = "brand";
      const logo = document.createElement("span");
      logo.className = "logo";
      logo.textContent = "跳";
      const titles = document.createElement("div");
      titles.className = "titles";
      const title = document.createElement("b");
      title.textContent = "B站跳广告视频总结";
      const videoTitle = document.createElement("span");
      videoTitle.className = "video-title";
      videoTitle.textContent = "等待视频信息…";
      titles.append(title, videoTitle);
      brand.append(logo, titles);
      const actions = document.createElement("div");
      actions.className = "head-actions";
      const skipBox = document.createElement("label");
      skipBox.className = "switch";
      skipBox.title = "广告总开关：关闭后不再自动识别与跳过广告";
      const autoSkip = document.createElement("input");
      autoSkip.type = "checkbox";
      autoSkip.setAttribute("aria-label", "广告总开关：关闭后不再自动识别与跳过广告");
      const slider = document.createElement("span");
      slider.className = "slider";
      skipBox.append(autoSkip, slider);
      const settings = document.createElement("button");
      settings.type = "button";
      settings.title = "扩展设置";
      settings.innerHTML = GEAR_SVG;
      const collapse = document.createElement("button");
      collapse.type = "button";
      collapse.title = "收起";
      collapse.innerHTML = MINUS_SVG;
      actions.append(skipBox, settings, collapse);
      head.append(brand, actions);
      const status = document.createElement("div");
      status.className = "status";
      const statusLabel = document.createElement("span");
      statusLabel.className = "status-text";
      const scroll = document.createElement("div");
      scroll.className = "scroll";
      const adsBlock = document.createElement("section");
      adsBlock.className = "block";
      const ads = document.createElement("div");
      ads.className = "ads";
      const analyzeBtn = document.createElement("button");
      analyzeBtn.type = "button";
      analyzeBtn.className = "ghost";
      analyzeBtn.textContent = "重新分析";
      status.append(statusLabel, analyzeBtn);
      adsBlock.append(ads);
      const sumBlock = document.createElement("section");
      sumBlock.className = "block";
      const sumHead = document.createElement("div");
      sumHead.className = "sec-head";
      const sumTitle = document.createElement("h3");
      sumTitle.textContent = "视频总结";
      const sumBtn = document.createElement("button");
      sumBtn.type = "button";
      sumBtn.className = "ghost";
      sumBtn.textContent = "生成总结";
      sumHead.append(sumTitle, sumBtn);
      const sumBody = document.createElement("div");
      sumBody.className = "summary";
      sumBlock.append(sumHead, sumBody);
      scroll.append(adsBlock, sumBlock);
      const foot = document.createElement("div");
      foot.className = "foot";
      const model = document.createElement("span");
      model.className = "model";
      const openOptions = document.createElement("button");
      openOptions.type = "button";
      openOptions.className = "link";
      openOptions.textContent = "设置";
      foot.append(model, openOptions);
      panel2.append(head, status, scroll, foot);
      const trigger = document.createElement("button");
      trigger.type = "button";
      trigger.className = "trigger";
      trigger.textContent = "B站助手";
      const toast = document.createElement("div");
      toast.className = "toast";
      toast.setAttribute("role", "status");
      toast.setAttribute("aria-live", "polite");
      wrap.append(trigger, panel2, toast);
      refs.panel = panel2;
      refs.wrap = wrap;
      refs.videoTitle = videoTitle;
      refs.status = statusLabel;
      refs.statusRow = status;
      refs.scroll = scroll;
      refs.adsBlock = adsBlock;
      refs.ads = ads;
      refs.analyzeBtn = analyzeBtn;
      refs.autoSkip = autoSkip;
      refs.sumBody = sumBody;
      refs.sumBtn = sumBtn;
      refs.model = model;
      refs.trigger = trigger;
      refs.toast = toast;
      trigger.addEventListener("click", () => {
        if (Date.now() - dragEndedAt < 250) return;
        toggle();
      });
      trigger.addEventListener("pointerdown", onDragStart);
      collapse.addEventListener("click", () => hide());
      settings.addEventListener("click", () => {
        if (handlers.openOptions) handlers.openOptions();
      });
      openOptions.addEventListener("click", () => {
        if (handlers.openOptions) handlers.openOptions();
      });
      analyzeBtn.addEventListener("click", () => {
        if (handlers.analyze) handlers.analyze();
      });
      sumBtn.addEventListener("click", () => {
        if (state2 && state2.summaryStreaming) {
          if (handlers.stopSummary) handlers.stopSummary();
          return;
        }
        if (handlers.summarize) handlers.summarize(false);
      });
      autoSkip.addEventListener("change", () => {
        if (handlers.toggleAutoSkip) handlers.toggleAutoSkip(autoSkip.checked);
      });
      return wrap;
    }
    const POS_KEY = "panelPos";
    let dragEndedAt = 0;
    function applyPosition(pos) {
      const wrap = refs.wrap;
      if (!wrap || !pos) return;
      const width = wrap.offsetWidth || 372;
      const height = wrap.offsetHeight || 34;
      const maxRight = Math.max(8, window.innerWidth - width - 8);
      const maxTop = Math.max(8, window.innerHeight - height - 8);
      const right = Math.min(Math.max(8, Number(pos.right) || 8), maxRight);
      const top = Math.min(Math.max(8, Number(pos.top) || 8), maxTop);
      wrap.style.right = `${Math.round(right)}px`;
      wrap.style.top = `${Math.round(top)}px`;
      wrap.style.left = "auto";
      wrap.style.bottom = "auto";
    }
    function currentPosition() {
      const wrap = refs.wrap;
      return {
        right: parseFloat(wrap.style.right) || 16,
        top: parseFloat(wrap.style.top) || 72
      };
    }
    function fitAfterShow() {
      const wrap = refs.wrap;
      if (!wrap || !wrap.style.right) return;
      applyPosition(currentPosition());
    }
    function loadPosition() {
      return new Promise((resolve) => {
        try {
          chrome.storage.local.get([POS_KEY], (items = {}) => resolve(items[POS_KEY] || null));
        } catch (err) {
          resolve(null);
        }
      });
    }
    function savePosition(value) {
      try {
        chrome.storage.local.set({ [POS_KEY]: value });
      } catch (err) {
      }
    }
    function onDragStart(event) {
      if (event.button !== 0) return;
      const wrap = refs.wrap;
      const trigger = refs.trigger;
      if (!wrap || !trigger) return;
      const chip = trigger.getBoundingClientRect();
      const grabRight = chip.right - event.clientX;
      const grabTop = event.clientY - chip.top;
      const startX = event.clientX;
      const startY = event.clientY;
      let moved = false;
      const onMove = (moveEvent) => {
        if (!moved) {
          if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 4) return;
          moved = true;
          wrap.classList.add("dragging");
        }
        const chipWidth = trigger.offsetWidth || 90;
        const chipHeight = trigger.offsetHeight || 34;
        applyPosition({
          right: Math.min(
            Math.max(8, window.innerWidth - (moveEvent.clientX + grabRight)),
            Math.max(8, window.innerWidth - chipWidth - 8)
          ),
          top: Math.min(
            Math.max(8, moveEvent.clientY - grabTop),
            Math.max(8, window.innerHeight - chipHeight - 8)
          )
        });
      };
      const onUp = () => {
        window.removeEventListener("pointermove", onMove);
        window.removeEventListener("pointerup", onUp);
        wrap.classList.remove("dragging");
        if (!moved) return;
        dragEndedAt = Date.now();
        savePosition(currentPosition());
      };
      window.addEventListener("pointermove", onMove);
      window.addEventListener("pointerup", onUp);
    }
    function hasAds() {
      return Boolean(state2 && state2.segments && state2.segments.length);
    }
    function isClean() {
      return Boolean(
        state2 && state2.analyzed && !hasAds() && !state2.analysisError && !state2.analyzing && state2.subtitleReady && !state2.subtitleMessage
      );
    }
    function triggerLabel() {
      if (!state2) return "B站助手";
      if (state2.analyzing) {
        const progress = state2.progress;
        return progress && progress.total ? `分析中 ${progress.index}/${progress.total}` : "分析中…";
      }
      if (state2.summaryStreaming) return "生成总结中…";
      if (hasAds()) return `${state2.segments.length} 段广告`;
      if (isClean()) return "无广告";
      return "B站助手";
    }
    function triggerTitle() {
      if (!state2) return "B站跳广告视频总结";
      if (state2.analyzing) return "正在分析广告片段…";
      if (state2.summaryStreaming) return "正在生成视频总结…";
      if (hasAds()) {
        return `页面有 ${state2.segments.length} 段广告，${state2.autoSkip === false ? "自动跳过已关闭" : "已开启自动跳过"}`;
      }
      if (isClean()) return "页面未发现广告";
      if (state2.ignoredNote) return state2.ignoredNote;
      if (state2.subtitleMessage) return state2.subtitleMessage;
      if (state2.analysisError) return `分析失败：${state2.analysisError}`;
      if (state2.video && !state2.hasKey) return "未配置 API Key，点开设置填写";
      if (state2.subtitleReady) return "字幕已就绪，尚未开始分析";
      return "尚未开始分析：等待视频信息或字幕";
    }
    function statusText() {
      if (!state2) return "";
      if (state2.subtitleMessage) return state2.subtitleMessage;
      if (state2.analysisError) return `分析失败：${state2.analysisError}`;
      if (state2.analyzing) {
        const progress = state2.progress;
        return progress && progress.total ? `正在分析字幕（${progress.index}/${progress.total}）…` : "正在分析字幕…";
      }
      if (!state2.video) return "正在获取视频信息…";
      if (state2.ignoredNote) return state2.ignoredNote;
      if (!state2.hasKey) return "未配置 API Key，请在设置页填写后重试。";
      if (state2.subtitleReady) {
        const bits = [`已获取 ${state2.subtitleCount} 条字幕`];
        if (state2.segments.length) bits.push(`识别到 ${state2.segments.length} 段广告`);
        else if (state2.analyzed) bits.push("未发现广告");
        else bits.push("尚未分析");
        return bits.join(" · ");
      }
      return "正在获取字幕…";
    }
    function renderAds() {
      const signature = JSON.stringify({
        ready: state2 && state2.subtitleReady,
        analyzing: state2 && state2.analyzing,
        error: state2 && state2.analysisError,
        analyzed: state2 && state2.analyzed,
        ignored: state2 && state2.ignoredNote,
        segments: state2 && state2.segments
      });
      if (signature === adsSignature) return;
      adsSignature = signature;
      refs.ads.textContent = "";
      if (!state2) return;
      const visible = Boolean(state2.analyzing) || Boolean(state2.segments && state2.segments.length);
      refs.adsBlock.hidden = !visible;
      if (state2.analyzing) {
        const row = document.createElement("div");
        row.className = "loading";
        row.textContent = "正在让模型识别广告片段…";
        refs.ads.appendChild(row);
        return;
      }
      if (!state2.segments || !state2.segments.length) return;
      for (const segment of state2.segments) {
        const row = document.createElement("button");
        row.type = "button";
        row.className = "seg";
        const time = document.createElement("span");
        time.className = "seg-time";
        time.textContent = `${formatClock(segment.start)} → ${formatClock(segment.end)}`;
        const reason = document.createElement("span");
        reason.className = "seg-reason";
        reason.textContent = segment.reason || "广告片段";
        const jump = document.createElement("span");
        jump.className = "seg-jump";
        jump.textContent = "跳转";
        row.append(time, reason, jump);
        row.addEventListener("click", () => {
          if (handlers.seek) handlers.seek(segment.start);
        });
        refs.ads.appendChild(row);
      }
    }
    function renderSummary() {
      const signature = JSON.stringify({
        streaming: state2 && state2.summaryStreaming,
        text: state2 && state2.summaryText,
        error: state2 && state2.summaryError,
        summary: state2 && state2.summary,
        ready: state2 && state2.subtitleReady
      });
      if (signature === summarySignature) return;
      summarySignature = signature;
      refs.sumBody.textContent = "";
      if (!state2) return;
      if (state2.summaryStreaming) {
        const box = document.createElement("div");
        box.className = "stream";
        box.textContent = state2.summaryText || "正在生成总结…";
        refs.sumBody.appendChild(box);
        refs.scroll.scrollTop = refs.scroll.scrollHeight;
        return;
      }
      if (state2.summaryError) {
        const error = document.createElement("p");
        error.className = "hint error";
        error.textContent = state2.summaryError;
        refs.sumBody.appendChild(error);
        return;
      }
      if (state2.summary) {
        if (state2.summary.tldr) {
          const tldr = document.createElement("p");
          tldr.className = "tldr";
          tldr.innerHTML = inline(state2.summary.tldr);
          refs.sumBody.appendChild(tldr);
        }
        for (const chapter of state2.summary.chapters || []) {
          const item = document.createElement("div");
          item.className = "chapter";
          const button = document.createElement("button");
          button.type = "button";
          button.className = "chapter-head";
          const time = document.createElement("span");
          time.className = "time";
          time.textContent = formatClock(chapter.start);
          const name = document.createElement("span");
          name.className = "chapter-title";
          name.textContent = chapter.title;
          button.append(time, name);
          button.addEventListener("click", () => {
            if (handlers.seek) handlers.seek(chapter.start);
          });
          item.appendChild(button);
          if (chapter.summary) {
            const summary = document.createElement("p");
            summary.className = "chapter-sum";
            summary.innerHTML = inline(chapter.summary);
            item.appendChild(summary);
          }
          refs.sumBody.appendChild(item);
        }
        if (!state2.summary.tldr && !(state2.summary.chapters || []).length) {
          const raw = document.createElement("p");
          raw.className = "hint";
          raw.textContent = state2.summary.raw || "总结为空。";
          refs.sumBody.appendChild(raw);
        }
        return;
      }
      if (!state2.subtitleReady) {
        const hint = document.createElement("p");
        hint.className = "hint";
        hint.textContent = "获取字幕后可生成视频总结。";
        refs.sumBody.appendChild(hint);
      }
    }
    function update(next) {
      state2 = next || {};
      if (!refs.panel) return;
      refs.videoTitle.textContent = state2.video && state2.video.title || "等待视频信息…";
      refs.videoTitle.title = state2.video && state2.video.title || "";
      refs.status.textContent = statusText();
      refs.statusRow.classList.toggle("warn", Boolean(state2.analysisError || state2.subtitleMessage));
      refs.autoSkip.checked = state2.autoSkip !== false;
      refs.analyzeBtn.disabled = !state2.subtitleReady || state2.analyzing || !state2.hasKey;
      refs.analyzeBtn.textContent = state2.analyzing ? "分析中…" : "重新分析";
      refs.sumBtn.disabled = !state2.subtitleReady || !state2.hasKey;
      refs.sumBtn.textContent = state2.summaryStreaming ? "停止" : "生成总结";
      const models = [state2.adModel, state2.summaryModel].filter(Boolean);
      refs.model.textContent = Array.from(new Set(models)).join(" / ");
      refs.trigger.textContent = triggerLabel();
      refs.trigger.title = triggerTitle();
      const ads = hasAds();
      const clean = isClean();
      const unknown = !ads && !clean && Boolean(
        state2.subtitleMessage || state2.analysisError || state2.ignoredNote || state2.video && !state2.hasKey
      );
      refs.trigger.classList.toggle("busy", Boolean(state2.analyzing || state2.summaryStreaming));
      refs.trigger.classList.toggle("has-ads", ads);
      refs.trigger.classList.toggle("clean", clean);
      refs.trigger.classList.toggle("unknown", unknown);
      renderAds();
      renderSummary();
    }
    function showToast(message) {
      if (!refs.toast) return;
      refs.toast.textContent = String(message || "");
      refs.toast.classList.add("show");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (refs.toast) refs.toast.classList.remove("show");
      }, 2800);
    }
    function onDocumentPointerDown(event) {
      if (!refs.panel || refs.panel.hidden) return;
      const path = typeof event.composedPath === "function" ? event.composedPath() : [];
      if (path.includes(host2)) return;
      hide();
    }
    function mount() {
      document.removeEventListener("pointerdown", onDocumentPointerDown, true);
      const existing = document.getElementById(HOST_ID);
      if (existing) existing.remove();
      host2 = document.createElement("div");
      host2.id = HOST_ID;
      host2.style.cssText = "all: initial";
      const shadow = host2.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = CSS;
      shadow.appendChild(style);
      shadow.appendChild(build());
      document.documentElement.appendChild(host2);
      document.addEventListener("pointerdown", onDocumentPointerDown, true);
      loadPosition().then((saved) => {
        if (!saved) return;
        applyPosition(saved);
      });
    }
    function show() {
      if (!refs.panel) return;
      refs.panel.hidden = false;
      fitAfterShow();
    }
    function hide() {
      if (refs.panel) refs.panel.hidden = true;
    }
    function toggle() {
      if (!refs.panel) return;
      if (refs.panel.hidden) show();
      else hide();
    }
    function destroy() {
      document.removeEventListener("pointerdown", onDocumentPointerDown, true);
      if (host2) host2.remove();
      host2 = null;
    }
    function isMounted() {
      return Boolean(host2 && host2.isConnected && document.getElementById(HOST_ID));
    }
    return { mount, update, show, hide, toggle, destroy, isMounted, refs, toast: showToast };
  }

  // src/content/skip.js
  function segmentId(segment) {
    return `${segment.start}-${segment.end}`;
  }
  function createSkipper({ getSegments, getAutoSkip, onSkip }) {
    let video = null;
    let skipped = /* @__PURE__ */ new Set();
    let autoSeeking = false;
    let userSeekAt = 0;
    function findSegment(time) {
      const segments = getSegments();
      for (const segment of segments) {
        if (time >= segment.start && time < segment.end - 0.15) return segment;
      }
      return null;
    }
    function onTimeUpdate() {
      if (!video || video.seeking || autoSeeking) return;
      const segment = findSegment(video.currentTime);
      if (!segment) return;
      if (!getAutoSkip()) return;
      if (skipped.has(segmentId(segment))) return;
      if (Date.now() - userSeekAt < 800) return;
      skipped.add(segmentId(segment));
      autoSeeking = true;
      const target = Math.min(segment.end + 0.05, video.duration || segment.end + 0.05);
      try {
        video.currentTime = target;
      } catch (err) {
        autoSeeking = false;
        skipped.delete(segmentId(segment));
        return;
      }
      if (onSkip) onSkip(segment);
    }
    function onSeeked() {
      if (!video) return;
      if (autoSeeking) {
        autoSeeking = false;
        return;
      }
      const segment = findSegment(video.currentTime);
      if (segment) {
        skipped.add(segmentId(segment));
        userSeekAt = Date.now();
      }
    }
    function attach(element) {
      detach();
      video = element;
      autoSeeking = false;
      userSeekAt = 0;
      video.addEventListener("timeupdate", onTimeUpdate);
      video.addEventListener("seeked", onSeeked);
    }
    function detach() {
      if (!video) return;
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("seeked", onSeeked);
      video = null;
      autoSeeking = false;
    }
    function reset() {
      skipped = /* @__PURE__ */ new Set();
      autoSeeking = false;
      userSeekAt = 0;
    }
    return { attach, detach, reset };
  }

  // src/content/markers.js
  var LAYER_ATTR = "data-bili-skip-markers";
  var layer = null;
  var host = null;
  var hostPosition = "";
  var positionTouched = false;
  function pickHost() {
    const wrap = document.querySelector(".bpx-player-progress-wrap") || document.querySelector(".bpx-player-progress");
    if (wrap) {
      const bar2 = wrap.querySelector(".bpx-player-progress-schedule");
      if (bar2 && bar2.getBoundingClientRect().height > 0) return bar2;
      return wrap;
    }
    const bar = document.querySelector(".bpx-player-progress-schedule");
    if (bar && bar.getBoundingClientRect().height > 0) return bar;
    return null;
  }
  function renderMarkers(segments, duration) {
    cleanupMarkers();
    if (!Array.isArray(segments) || !segments.length) return;
    if (!Number.isFinite(duration) || duration <= 0) return;
    host = pickHost();
    if (!host) return;
    if (getComputedStyle(host).position === "static") {
      hostPosition = host.style.position;
      host.style.position = "relative";
      positionTouched = true;
    }
    layer = document.createElement("div");
    layer.setAttribute(LAYER_ATTR, "");
    layer.style.cssText = [
      "position:absolute",
      "left:0",
      "right:0",
      "top:0",
      "bottom:0",
      "pointer-events:none",
      "z-index:60",
      "overflow:hidden",
      "border-radius:inherit"
    ].join(";");
    for (const segment of segments) {
      const left = Math.max(0, Math.min(100, segment.start / duration * 100));
      const width = Math.max(0.4, Math.min(100 - left, (segment.end - segment.start) / duration * 100));
      const mark = document.createElement("span");
      mark.title = `广告 ${formatClock(segment.start)} - ${formatClock(segment.end)}${segment.reason ? ` · ${segment.reason}` : ""}`;
      mark.style.cssText = [
        "position:absolute",
        "top:0",
        "bottom:0",
        `left:${left}%`,
        `width:${width}%`,
        "background:rgba(255,169,64,.78)",
        "border-radius:2px"
      ].join(";");
      layer.appendChild(mark);
    }
    host.appendChild(layer);
  }
  function cleanupMarkers() {
    if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
    layer = null;
    if (host && positionTouched) {
      host.style.position = hostPosition;
    }
    host = null;
    hostPosition = "";
    positionTouched = false;
  }

  // src/content/ai-client.js
  function abortError() {
    const error = new Error("已停止");
    error.name = "AbortError";
    return error;
  }
  function request(type, payload, handlers = {}) {
    let port = null;
    try {
      port = chrome.runtime.connect({ name: PORT_AI });
    } catch (err) {
      return {
        promise: Promise.reject(normalizeRuntimeError(err)),
        abort: () => {
        }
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
      }
      fn(value);
    };
    port.onMessage.addListener((message) => {
      if (!message) return;
      if (message.type === "delta") {
        if (handlers.onDelta) handlers.onDelta(message.text || "");
        return;
      }
      if (message.type === "progress") {
        if (handlers.onProgress) handlers.onProgress(message);
        return;
      }
      if (message.type === "ads") {
        finish(resolvePromise, Array.isArray(message.segments) ? message.segments : []);
        return;
      }
      if (message.type === "result") {
        finish(resolvePromise, String(message.content || ""));
        return;
      }
      if (message.type === "error") {
        finish(rejectPromise, new Error(message.message || "请求失败。"));
        return;
      }
      if (message.type === "aborted") {
        finish(rejectPromise, abortError());
      }
    });
    port.onDisconnect.addListener(() => {
      if (finished) return;
      finished = true;
      rejectPromise(new Error("连接已断开，请重试。"));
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
  function runAnalyze(payload, handlers) {
    return request("analyze", payload, handlers);
  }
  function runSummary(payload, handlers) {
    return request("summarize", payload, handlers);
  }

  // src/shared/cache.js
  var CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1e3;
  function cacheKey(kind, meta, model) {
    const video = meta && (meta.bvid || meta.aid) || "";
    const cid = meta && meta.cid || "";
    return `${kind}:${PROMPT_VERSION}:${video}:${cid}:${model || "default"}`;
  }
  function isExpired(entry, now) {
    const at = Number(entry && entry.at);
    return !Number.isFinite(at) || now - at > CACHE_TTL_MS;
  }
  function readCache(key) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([key], (items) => {
          const entry = items && items[key] || null;
          if (!entry) {
            resolve(null);
            return;
          }
          if (isExpired(entry, Date.now())) {
            chrome.storage.local.remove([key], () => resolve(null));
            return;
          }
          resolve(entry);
        });
      } catch (err) {
        resolve(null);
      }
    });
  }
  function writeCache(key, data) {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.set({ [key]: { at: Date.now(), data } }, () => resolve());
      } catch (err) {
        resolve();
      }
    });
  }

  // src/content/index.js
  var state = {
    video: null,
    track: null,
    subtitleReady: false,
    subtitleText: "",
    subtitleCount: 0,
    subtitleMessage: "",
    segments: [],
    analyzed: false,
    analyzing: false,
    analysisError: "",
    progress: null,
    summary: null,
    summaryStreaming: false,
    summaryText: "",
    summaryError: "",
    ignoredNote: "",
    hasKey: false,
    autoSkip: true,
    autoAnalyze: true,
    durationFilter: true,
    minMinutes: 5,
    maxMinutes: 30,
    adModel: DEFAULT_AD_MODEL,
    summaryModel: DEFAULT_SUMMARY_MODEL
  };
  var panel = createPanel({
    openOptions: () => {
      try {
        chrome.runtime.sendMessage({ type: MSG.OPEN_OPTIONS }, () => void chrome.runtime.lastError);
      } catch (err) {
        panel.toast("扩展已更新，请刷新页面后重试。");
      }
    },
    analyze: () => analyzeAds(),
    summarize: () => summarize(false),
    stopSummary: () => stopAi(),
    toggleAutoSkip: (value) => {
      state.autoSkip = value;
      state.autoAnalyze = value;
      saveSettings({ autoSkip: value, autoAnalyze: value });
      if (!value && state.analyzing) stopAi();
      panel.update(state);
    },
    seek
  });
  var skipper = createSkipper({
    getSegments: () => state.segments,
    getAutoSkip: () => state.autoSkip,
    onSkip: (segment) => {
      const range = `${formatClock(segment.start)}–${formatClock(segment.end)}`;
      panel.toast(
        segment.reason ? `已自动跳过广告 ${range} · ${segment.reason}` : `已自动跳过广告 ${range}`
      );
    }
  });
  var syncSeq = 0;
  var syncRetry = 0;
  var routeKeyValue = "";
  var videoEl = null;
  var aiAbort = null;
  var markerObserver = null;
  var markerTimer = 0;
  function routeKey() {
    const matched = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+|av\d+)/i);
    let video = matched ? matched[1] : "";
    let page = "1";
    try {
      const params = new URL(location.href).searchParams;
      page = params.get("p") || "1";
      if (!video) {
        const bvid = params.get("bvid") || "";
        video = /^BV[0-9A-Za-z]+$/.test(bvid) ? bvid : params.get("oid") || "";
      }
    } catch (err) {
      page = "1";
    }
    return video ? `${video}:${page}` : "";
  }
  function resetVideoState() {
    state.video = null;
    state.track = null;
    state.subtitleReady = false;
    state.subtitleText = "";
    state.subtitleCount = 0;
    state.subtitleMessage = "";
    state.segments = [];
    state.analyzed = false;
    state.analyzing = false;
    state.analysisError = "";
    state.progress = null;
    state.summary = null;
    state.summaryStreaming = false;
    state.summaryText = "";
    state.summaryError = "";
    state.ignoredNote = "";
  }
  function cleanupVideo() {
    stopAi();
    skipper.detach();
    if (videoEl) {
      videoEl.removeEventListener("durationchange", onDurationChange);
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
      }
      aiAbort = null;
    }
  }
  function refreshDurationGate() {
    if (!state.video || !state.subtitleReady || state.analyzed || state.analyzing) {
      state.ignoredNote = "";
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
    renderMarkers(state.segments, videoEl.duration || state.video && state.video.duration || 0);
  }
  function watchMarkers() {
    if (markerObserver) {
      markerObserver.disconnect();
      markerObserver = null;
    }
    clearTimeout(markerTimer);
    markerTimer = 0;
    if (!state.segments.length) return;
    const target = document.querySelector("#bilibili-player") || document.querySelector(".bpx-player-container") || document.body;
    markerObserver = new MutationObserver(() => {
      if (markerTimer) return;
      markerTimer = setTimeout(() => {
        markerTimer = 0;
        if (!state.segments.length) return;
        if (!document.querySelector("[data-bili-skip-markers]")) {
          renderMarkers(
            state.segments,
            videoEl && videoEl.duration || state.video && state.video.duration || 0
          );
        }
      }, 600);
    });
    markerObserver.observe(target, { childList: true, subtree: true });
  }
  function applySegments(segments, options = {}) {
    state.segments = Array.isArray(segments) ? segments : [];
    state.analyzed = options.analyzed !== false;
    state.analysisError = "";
    skipper.reset();
    panel.update(state);
    if (videoEl) {
      renderMarkers(state.segments, videoEl.duration || state.video && state.video.duration || 0);
    }
    watchMarkers();
  }
  function attachVideo(video) {
    videoEl = video;
    skipper.attach(video);
    video.addEventListener("durationchange", onDurationChange);
    onDurationChange();
  }
  function waitForVideo(timeout = 12e3) {
    const existing = document.querySelector("video");
    if (existing) return Promise.resolve(existing);
    return new Promise((resolve) => {
      const finish = (value) => {
        clearTimeout(timer);
        observer.disconnect();
        resolve(value);
      };
      const timer = setTimeout(() => finish(null), timeout);
      const observer = new MutationObserver(() => {
        const video = document.querySelector("video");
        if (video) finish(video);
      });
      observer.observe(document.documentElement, { childList: true, subtree: true });
    });
  }
  function seek(seconds) {
    const video = document.querySelector("video");
    if (!video) return;
    video.currentTime = Math.max(0, Number(seconds) || 0);
    video.play().catch(() => {
    });
  }
  async function analyzeAds() {
    if (state.analyzing || !state.subtitleReady) return;
    if (!state.hasKey) {
      state.analysisError = "未配置 API Key，请先在扩展设置页填写。";
      panel.update(state);
      return;
    }
    const seq2 = syncSeq;
    const info = state.video;
    state.ignoredNote = "";
    state.analyzing = true;
    state.analysisError = "";
    state.progress = null;
    panel.update(state);
    const request2 = runAnalyze(
      {
        bvid: info.bvid,
        cid: info.cid,
        title: info.title,
        duration: info.duration,
        text: state.subtitleText
      },
      {
        onProgress: (progress) => {
          if (seq2 !== syncSeq) return;
          state.progress = progress;
          panel.update(state);
        }
      }
    );
    aiAbort = request2.abort;
    try {
      const segments = await request2.promise;
      if (seq2 !== syncSeq) return;
      await writeCache(cacheKey("ads", info, state.adModel), segments);
      if (seq2 !== syncSeq) return;
      applySegments(segments, { analyzed: true });
    } catch (err) {
      if (seq2 !== syncSeq) return;
      if (err && err.name === "AbortError") return;
      state.analysisError = err && err.message || String(err);
      state.analyzed = true;
    } finally {
      if (seq2 === syncSeq) {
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
      state.summaryError = "未配置 API Key，请先在扩展设置页填写。";
      panel.update(state);
      return;
    }
    const seq2 = syncSeq;
    const info = state.video;
    const key = cacheKey("summary", info, state.summaryModel);
    if (!force) {
      const cached = await readCache(key);
      if (seq2 !== syncSeq) return;
      if (cached && cached.data) {
        state.summary = cached.data;
        state.summaryError = "";
        panel.update(state);
        return;
      }
    }
    state.summaryStreaming = true;
    state.summaryText = "";
    state.summaryError = "";
    state.summary = null;
    state.progress = null;
    panel.update(state);
    const request2 = runSummary(
      {
        bvid: info.bvid,
        cid: info.cid,
        title: info.title,
        desc: info.desc || "",
        duration: info.duration,
        text: state.subtitleText
      },
      {
        onDelta: (text) => {
          if (seq2 !== syncSeq) return;
          state.summaryText += text;
          panel.update(state);
        },
        onProgress: (progress) => {
          if (seq2 !== syncSeq) return;
          state.progress = progress;
          panel.update(state);
        }
      }
    );
    aiAbort = request2.abort;
    try {
      const content = await request2.promise;
      if (seq2 !== syncSeq) return;
      const doc = parseSummaryMarkdown(content);
      state.summary = doc;
      state.summaryText = "";
      await writeCache(key, doc);
    } catch (err) {
      if (seq2 !== syncSeq) return;
      if (err && err.name === "AbortError") {
        state.summaryText = "";
      } else {
        state.summaryError = err && err.message || String(err);
      }
    } finally {
      if (seq2 === syncSeq) {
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
      state.subtitleMessage = "扩展已更新，请刷新页面后重试。";
      panel.update(state);
      return;
    }
    const seq2 = ++syncSeq;
    routeKeyValue = key;
    cleanupVideo();
    resetVideoState();
    panel.update(state);
    let info = null;
    try {
      info = await requestVideoInfo();
    } catch (err) {
      if (seq2 !== syncSeq) return;
      state.subtitleMessage = `获取视频信息失败：${err && err.message || err}`;
      panel.update(state);
      if (syncRetry < 2) {
        syncRetry += 1;
        routeKeyValue = "";
        setTimeout(() => {
          if (seq2 === syncSeq && !state.video) sync();
        }, 2500);
      }
      return;
    }
    if (seq2 !== syncSeq) return;
    syncRetry = 0;
    state.video = info;
    panel.update(state);
    const video = await waitForVideo();
    if (seq2 !== syncSeq) return;
    if (video) attachVideo(video);
    if (!info.login.name) {
      state.subtitleMessage = info.playerCode === 0 || info.playerCode === -101 ? "未登录 B 站，无法获取 AI 字幕。请登录后刷新页面。" : `B站字幕接口返回异常（code ${info.playerCode}），请刷新重试。`;
      panel.update(state);
      return;
    }
    const track = pickTrack(info.subtitles);
    if (!track) {
      state.subtitleMessage = info.needLogin ? "该视频字幕需要登录后才能获取。" : "该视频没有可用字幕，无法识别广告。";
      panel.update(state);
      return;
    }
    state.track = track;
    let body = null;
    try {
      body = await fetchSubtitleBody(track.url);
    } catch (err) {
      if (seq2 !== syncSeq) return;
      state.subtitleMessage = `字幕下载失败：${err && err.message || err}`;
      panel.update(state);
      return;
    }
    if (seq2 !== syncSeq) return;
    const text = formatSubtitleLines(body);
    if (!text) {
      state.subtitleMessage = "字幕内容为空，无法分析。";
      panel.update(state);
      return;
    }
    state.subtitleReady = true;
    state.subtitleText = text;
    state.subtitleCount = body.length;
    panel.update(state);
    const cached = await readCache(cacheKey("ads", info, state.adModel));
    if (seq2 !== syncSeq) return;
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
  var scheduleTimer = 0;
  var lastHref = location.href;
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
    setInterval(() => {
      if (location.href === lastHref) return;
      lastHref = location.href;
      onRoute();
    }, 1500);
    window.addEventListener("pagehide", () => {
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
      if (area !== "local") return;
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
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init, { once: true });
  } else {
    init();
  }
})();
