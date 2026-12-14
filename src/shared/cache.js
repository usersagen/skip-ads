// 结果缓存：bvid + cid + 模型 + 提示词版本 作为 key，广告与总结都缓存正负结果。
// 缓存保留 7 天：读取时过期即删除，浏览器启动时批量清理旧条目。
import { PROMPT_VERSION } from './protocol.js';

export const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function cacheKey(kind, meta, model) {
  const video = (meta && (meta.bvid || meta.aid)) || '';
  const cid = (meta && meta.cid) || '';
  return `${kind}:${PROMPT_VERSION}:${video}:${cid}:${model || 'default'}`;
}

function isExpired(entry, now) {
  const at = Number(entry && entry.at);
  return !Number.isFinite(at) || now - at > CACHE_TTL_MS;
}

export function readCache(key) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.get([key], (items) => {
        const entry = (items && items[key]) || null;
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
      // 扩展重载后旧内容脚本已失去上下文
      resolve(null);
    }
  });
}

export function writeCache(key, data) {
  return new Promise((resolve) => {
    try {
      chrome.storage.local.set({ [key]: { at: Date.now(), data } }, () => resolve());
    } catch (err) {
      resolve();
    }
  });
}

// 批量清理过期的广告/总结缓存，返回删除条数
export async function cleanupExpiredCache() {
  const items = await new Promise((resolve) => {
    chrome.storage.local.get(null, (value) => resolve(value || {}));
  });
  const now = Date.now();
  const keys = Object.keys(items).filter((key) => {
    if (!key.startsWith('ads:') && !key.startsWith('summary:')) return false;
    return isExpired(items[key], now);
  });
  if (!keys.length) return 0;
  await new Promise((resolve) => {
    chrome.storage.local.remove(keys, () => resolve());
  });
  return keys.length;
}
