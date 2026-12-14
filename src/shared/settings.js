// 设置读写：内容脚本、background 与设置页共用同一份 chrome.storage.local。
import {
  DEFAULT_AD_MODEL,
  DEFAULT_BASE_URL,
  DEFAULT_SUMMARY_MODEL
} from './protocol.js';

export const DEFAULTS = {
  apiKey: '',
  baseUrl: DEFAULT_BASE_URL,
  adModel: DEFAULT_AD_MODEL,
  summaryModel: DEFAULT_SUMMARY_MODEL,
  autoSkip: true,
  autoAnalyze: true,
  durationFilter: true,
  minMinutes: 5,
  maxMinutes: 30
};

export const SETTING_FIELDS = Object.keys(DEFAULTS);

export function getSettings() {
  return new Promise((resolve) => {
    chrome.storage.local.get(SETTING_FIELDS, (items = {}) => {
      resolve({ ...DEFAULTS, ...items });
    });
  });
}

export function saveSettings(patch) {
  return new Promise((resolve) => {
    chrome.storage.local.set(patch || {}, () => resolve());
  });
}
