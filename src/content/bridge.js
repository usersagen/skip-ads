// 与页面主世界脚本通信：用 window.postMessage 请求当前视频的字幕与元数据。
let seq = 0;

export function requestVideoInfo(timeout = 15000) {
  return new Promise((resolve, reject) => {
    const requestId = `req-${Date.now()}-${++seq}`;
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error('页面接口响应超时，请刷新重试。'));
    }, timeout);

    function onMessage(event) {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== 'bili-skip-page') return;
      if (data.type !== 'video-resolved' || data.requestId !== requestId) return;
      cleanup();
      if (data.ok) resolve(data.data);
      else reject(new Error(data.error || '获取视频信息失败。'));
    }

    function cleanup() {
      clearTimeout(timer);
      window.removeEventListener('message', onMessage);
    }

    window.addEventListener('message', onMessage);
    window.postMessage({ source: 'bili-skip-ext', type: 'resolve-video', requestId }, '*');
  });
}

export function onLocationChange(callback) {
  window.addEventListener('bili-skip:locationchange', callback);
  window.addEventListener('popstate', callback);
}
