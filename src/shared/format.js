// 纯函数工具：时间格式化、字幕切片、宽松 JSON 解析、广告片段合并、总结解析。
// 不依赖 DOM / chrome API，便于单元测试。

export function formatClock(value) {
  const total = Math.max(0, Math.floor(Number(value) || 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
}

export function parseClock(text) {
  const parts = String(text || '')
    .trim()
    .split(':')
    .map((item) => Number(item));
  if (!parts.length || parts.some((item) => !Number.isFinite(item))) return 0;
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  return parts[0] || 0;
}

// 时长过滤只决定是否自动调用模型；返回的 note 用于面板提示
export function checkDuration(duration, options = {}) {
  if (!options.enabled) return { ok: true, note: '' };

  const minMinutes = Number(options.minMinutes) > 0 ? Number(options.minMinutes) : 0;
  const maxMinutes = Number(options.maxMinutes) > 0 ? Number(options.maxMinutes) : 0;
  if (!minMinutes && !maxMinutes) return { ok: true, note: '' };

  const seconds = Number(duration) || 0;
  if (!seconds) return { ok: false, note: '已忽略：无法获取视频时长，未自动识别。' };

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
  return { ok: true, note: '' };
}

// 字幕接口的 body -> 带秒级时间戳的纯文本，供模型识别广告与总结
export function formatSubtitleLines(body) {
  if (!Array.isArray(body)) return '';
  return body
    .filter((item) => item && typeof item.content === 'string' && item.content.trim())
    .map((item) => {
      const from = Number(item.from);
      const text = item.content.trim().replace(/\s+/g, ' ');
      return `[${Number.isFinite(from) ? from.toFixed(1) : '0.0'}] ${text}`;
    })
    .join('\n');
}

// 按字符数切块，同时记录每块的起止秒数，避免长视频一次性塞爆上下文
export function splitSubtitleText(text, maxChars = 12000) {
  const limit = Math.max(1000, Number(maxChars) || 12000);
  const lines = String(text || '').split('\n').filter(Boolean);
  const chunks = [];
  let buffer = [];
  let size = 0;
  let start = 0;
  let end = 0;

  const flush = () => {
    if (!buffer.length) return;
    chunks.push({ text: buffer.join('\n'), start, end });
    buffer = [];
    size = 0;
    start = 0;
    end = 0;
  };

  for (const line of lines) {
    const matched = line.match(/^\[(\d+(?:\.\d+)?)\]/);
    const seconds = matched ? Number(matched[1]) : 0;
    if (!buffer.length) start = seconds;
    end = Math.max(end, seconds);
    buffer.push(line);
    size += line.length + 1;
    if (size >= limit) flush();
  }
  flush();
  return chunks;
}

export function parseJsonLoose(raw) {
  if (!raw) return null;
  const text = String(raw)
    .trim()
    .replace(/^```(?:json)?/i, '')
    .replace(/```$/, '')
    .trim();
  try {
    return JSON.parse(text);
  } catch (err) {
    // 继续尝试截取第一个 { 到最后一个 }
  }
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start >= 0 && end > start) {
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch (err) {
      return null;
    }
  }
  return null;
}

// 清洗模型返回的广告片段：校验数值、限制时长范围、排序并合并相邻片段
export function mergeSegments(items, duration = 0) {
  const list = [];
  for (const item of Array.isArray(items) ? items : []) {
    const start = Number(item && item.start);
    const end = Number(item && item.end);
    if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) continue;
    const from = Math.max(0, start);
    const to = duration > 0 ? Math.min(duration, end) : end;
    if (to - from < 2) continue;
    list.push({
      start: Number(from.toFixed(1)),
      end: Number(to.toFixed(1)),
      reason: String((item && item.reason) || '').slice(0, 60)
    });
  }
  list.sort((a, b) => a.start - b.start || a.end - b.end);

  const merged = [];
  for (const segment of list) {
    const prev = merged[merged.length - 1];
    if (prev && segment.start <= prev.end + 1) {
      prev.end = Math.max(prev.end, segment.end);
      if (!prev.reason) prev.reason = segment.reason;
    } else {
      merged.push({ ...segment });
    }
  }
  return merged.map((segment) => ({
    start: Number(segment.start.toFixed(1)),
    end: Number(segment.end.toFixed(1)),
    reason: segment.reason
  }));
}

// 把模型输出的 Markdown 总结拆成「一句话总结 + 章节」
export function parseSummaryMarkdown(raw) {
  const text = String(raw || '').trim();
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
    title: chapter.title.replace(/\*\*/g, '').trim(),
    summary: chapter.lines.join('\n')
  }));

  let summary = tldr
    .join('\n')
    .replace(/^\*\*总结\*\*\s*[:：]?\s*/, '')
    .trim();
  if (!summary && !chapterList.length) summary = text;

  return { tldr: summary, chapters: chapterList, raw: text };
}
