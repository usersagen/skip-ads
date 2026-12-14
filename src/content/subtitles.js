// 字幕轨道选择与下载。
import { MSG } from '../shared/protocol.js';
import { isContextValid, normalizeRuntimeError } from './runtime.js';

// 优先中文人工字幕，其次 AI 中文字幕，最后任意轨道
function score(track) {
  const lan = String((track && track.lan) || '').toLowerCase();
  if (lan === 'zh-cn' || lan === 'zh-hans' || lan === 'zh') return 0;
  if (lan === 'ai-zh') return 1;
  if (lan.startsWith('zh')) return 2;
  return 3;
}

export function pickTrack(tracks) {
  if (!Array.isArray(tracks) || !tracks.length) return null;
  return [...tracks].sort((a, b) => score(a) - score(b))[0];
}

export function fetchSubtitleBody(url) {
  return new Promise((resolve, reject) => {
    if (!isContextValid()) {
      reject(new Error('扩展已更新，请刷新页面后重试。'));
      return;
    }
    try {
      chrome.runtime.sendMessage({ type: MSG.FETCH_SUBTITLE, url }, (response) => {
        if (chrome.runtime.lastError) {
          reject(normalizeRuntimeError(new Error(chrome.runtime.lastError.message)));
          return;
        }
        if (!response || response.error) {
          reject(new Error((response && response.error) || '字幕下载失败。'));
          return;
        }
        resolve(response.body || []);
      });
    } catch (err) {
      reject(normalizeRuntimeError(err));
    }
  });
}
