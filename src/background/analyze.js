// 广告识别编排：长字幕分块调用模型，最后清洗合并。
import { chatComplete } from './chat.js';
import { adMessages } from './prompts.js';
import { mergeSegments, parseJsonLoose, splitSubtitleText } from '../shared/format.js';

const CHUNK_CHARS = 12000;

export async function analyzeAds({ meta, text, config, onProgress }) {
  const chunks = splitSubtitleText(text, CHUNK_CHARS);
  if (!chunks.length) return [];

  const collected = [];
  for (let index = 0; index < chunks.length; index++) {
    if (onProgress) onProgress({ stage: 'analyze', index: index + 1, total: chunks.length });
    const raw = await chatComplete({
      ...config,
      messages: adMessages(chunks[index].text, meta, chunks[index]),
      temperature: 0,
      timeout: 60000
    });
    const parsed = parseJsonLoose(raw);
    if (parsed && Array.isArray(parsed.segments)) {
      for (const item of parsed.segments) {
        collected.push({
          start: Number(item && item.start),
          end: Number(item && item.end),
          reason: String((item && item.reason) || '')
        });
      }
    }
  }

  return mergeSegments(collected, Number(meta.duration) || 0);
}
