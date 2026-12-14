// 字幕 JSON 下载：background 拥有 host 权限，绕过页面 CORS。
export async function fetchSubtitleBody(rawUrl) {
  const url = String(rawUrl || '').startsWith('//')
    ? `https:${String(rawUrl)}`
    : String(rawUrl || '');
  if (!/^https:\/\//i.test(url)) throw new Error('字幕地址无效。');

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error(`字幕下载失败（${response.status}）`);
    const json = await response.json();
    return Array.isArray(json && json.body) ? json.body : [];
  } catch (err) {
    if (err && err.name === 'AbortError') throw new Error('字幕下载超时，请重试。');
    throw err;
  } finally {
    clearTimeout(timer);
  }
}
