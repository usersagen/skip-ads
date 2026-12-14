// 扩展内部消息、存储键与默认配置，避免各模块散落字符串字面量。
export const HOST_ID = 'bili-skip-ads-host';

export const MSG = {
  OPEN_OPTIONS: 'bili-skip-open-options',
  FETCH_SUBTITLE: 'bili-skip-fetch-subtitle',
  TOGGLE_PANEL: 'bili-skip-toggle-panel'
};

export const PORT_AI = 'bili-skip-ai';

// 提示词或解析规则变更时递增，使旧缓存自动失效
export const PROMPT_VERSION = '2026-12-08.1';

export const DEFAULT_BASE_URL = 'https://api.deepseek.com/v1';
export const DEFAULT_AD_MODEL = 'deepseek-flash';
export const DEFAULT_SUMMARY_MODEL = 'deepseek-v4-pro';

export const PLAYER_API = 'https://api.bilibili.com/x/player/wbi/v2';
export const VIEW_API = 'https://api.bilibili.com/x/web-interface/view';
