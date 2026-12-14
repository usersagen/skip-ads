import test from 'node:test';
import assert from 'node:assert/strict';

import {
  CACHE_TTL_MS,
  cleanupExpiredCache,
  readCache,
  writeCache
} from '../src/shared/cache.js';

function setup() {
  const data = {};
  const local = {
    get(keys, callback) {
      if (keys === null) {
        callback({ ...data });
        return;
      }
      const list = Array.isArray(keys) ? keys : [keys];
      const result = {};
      for (const key of list) {
        if (key in data) result[key] = data[key];
      }
      callback(result);
    },
    set(items, callback) {
      Object.assign(data, items);
      if (callback) callback();
    },
    remove(keys, callback) {
      const list = Array.isArray(keys) ? keys : [keys];
      for (const key of list) delete data[key];
      if (callback) callback();
    }
  };
  globalThis.chrome = { storage: { local } };
  return data;
}

test('writeCache 写入时间戳，7 天内可读取', async () => {
  const data = setup();
  const key = 'ads:v:BV1:2:model';
  const segments = [{ start: 1, end: 5, reason: '推广' }];

  await writeCache(key, segments);
  assert.ok(Number.isFinite(data[key].at));

  const cached = await readCache(key);
  assert.deepEqual(cached.data, segments);
});

test('readCache 超过 7 天后返回 null 并删除条目', async () => {
  const data = setup();
  const key = 'ads:v:BV1:2:model';
  data[key] = { at: Date.now() - CACHE_TTL_MS - 1000, data: [] };

  const cached = await readCache(key);
  assert.equal(cached, null);
  assert.equal(key in data, false);
});

test('cleanupExpiredCache 只清理过期的广告/总结缓存', async () => {
  const data = setup();
  data['ads:old'] = { at: Date.now() - CACHE_TTL_MS - 1, data: [] };
  data['summary:old'] = { at: Date.now() - CACHE_TTL_MS - 1, data: {} };
  data['ads:new'] = { at: Date.now(), data: [] };
  data.apiKey = 'sk-test';

  const removed = await cleanupExpiredCache();
  assert.equal(removed, 2);
  assert.equal('ads:old' in data, false);
  assert.equal('summary:old' in data, false);
  assert.equal('ads:new' in data, true);
  assert.equal(data.apiKey, 'sk-test');
});
