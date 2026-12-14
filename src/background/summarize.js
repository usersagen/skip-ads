// 视频总结编排：短视频单次流式生成；长视频先分块做笔记（map），再流式汇总（reduce）。
import { chatComplete, streamChat } from './chat.js';
import { mapMessages, reduceMessages, summaryMessages } from './prompts.js';
import { parseJsonLoose, splitSubtitleText } from '../shared/format.js';

const SINGLE_LIMIT = 12000;
const MAP_CHUNK = 8000;

export async function summarizeVideo({ meta, text, config, send }) {
  if (!text) throw new Error('字幕为空，无法生成总结。');

  if (text.length <= SINGLE_LIMIT) {
    const content = await streamChat({
      ...config,
      messages: summaryMessages(text, meta),
      temperature: 0.3,
      onDelta: (delta) => send({ type: 'delta', text: delta })
    });
    send({ type: 'result', content });
    return;
  }

  const chunks = splitSubtitleText(text, MAP_CHUNK);
  const notes = [];
  for (let index = 0; index < chunks.length; index++) {
    send({ type: 'progress', stage: 'map', index: index + 1, total: chunks.length });
    const raw = await chatComplete({
      ...config,
      messages: mapMessages(chunks[index].text, meta),
      temperature: 0,
      timeout: 90000
    });
    const parsed = parseJsonLoose(raw);
    if (!parsed) continue;
    notes.push({
      range: [chunks[index].start, chunks[index].end],
      tldr: String(parsed.tldr || ''),
      chapters: Array.isArray(parsed.chapters) ? parsed.chapters : []
    });
  }

  if (!notes.length) throw new Error('分块总结失败，请稍后重试。');

  const content = await streamChat({
    ...config,
    messages: reduceMessages(notes, meta),
    temperature: 0.3,
    onDelta: (delta) => send({ type: 'delta', text: delta })
  });
  send({ type: 'result', content });
}
