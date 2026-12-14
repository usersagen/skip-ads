import test from 'node:test';
import assert from 'node:assert/strict';

import {
  formatClock,
  parseClock,
  formatSubtitleLines,
  splitSubtitleText,
  parseJsonLoose,
  mergeSegments,
  parseSummaryMarkdown,
  checkDuration
} from '../src/shared/format.js';

test('formatClock / parseClock 互转', () => {
  assert.equal(formatClock(0), '00:00');
  assert.equal(formatClock(65), '01:05');
  assert.equal(formatClock(3661), '1:01:01');
  assert.equal(parseClock('01:05'), 65);
  assert.equal(parseClock('1:01:01'), 3661);
  assert.equal(parseClock('bad'), 0);
});

test('formatSubtitleLines 保留时间戳并清理空白', () => {
  const text = formatSubtitleLines([
    { from: 0, to: 2, content: ' 大家好 ' },
    { from: 2.4, to: 5, content: '今天  聊聊广告' },
    { from: 6, to: 7, content: '   ' }
  ]);
  assert.equal(text, '[0.0] 大家好\n[2.4] 今天 聊聊广告');
});

test('splitSubtitleText 按字符数切块并记录时间范围', () => {
  const lines = [];
  for (let i = 0; i < 200; i++) {
    lines.push(`[${i * 10}.0] 这是第 ${i} 行字幕，用于测试分块逻辑。`);
  }
  const chunks = splitSubtitleText(lines.join('\n'), 1000);
  assert.ok(chunks.length > 1);
  assert.equal(chunks[0].start, 0);
  assert.ok(chunks[chunks.length - 1].end >= 190);
  assert.equal(chunks.map((item) => item.text).join('\n'), lines.join('\n'));
});

test('parseJsonLoose 兼容代码块围栏与前后解释文字', () => {
  assert.deepEqual(parseJsonLoose('```json\n{"segments":[]}\n```'), { segments: [] });
  assert.deepEqual(parseJsonLoose('结果如下：{"segments":[{"start":1}]} 以上'), {
    segments: [{ start: 1 }]
  });
  assert.equal(parseJsonLoose('不是 JSON'), null);
});

test('mergeSegments 排序、裁剪、合并并丢弃过短片段', () => {
  const merged = mergeSegments(
    [
      { start: 22, end: 28, reason: '后段' },
      { start: 10, end: 16, reason: '前段' },
      { start: 16.5, end: 19, reason: '' },
      { start: 30, end: 30.5, reason: '太短' },
      { start: -5, end: 5, reason: '从零开始' }
    ],
    60
  );
  assert.deepEqual(merged, [
    { start: 0, end: 5, reason: '从零开始' },
    { start: 10, end: 19, reason: '前段' },
    { start: 22, end: 28, reason: '后段' }
  ]);
});

test('parseSummaryMarkdown 解析总结与章节', () => {
  const doc = parseSummaryMarkdown(
    '**总结**：这是一期讲广告识别的视频。\n\n## [00:10] 开场\n介绍背景。\n\n## 01:05 正片\n讲实现细节。'
  );
  assert.equal(doc.tldr, '这是一期讲广告识别的视频。');
  assert.equal(doc.chapters.length, 2);
  assert.equal(doc.chapters[0].start, 10);
  assert.equal(doc.chapters[0].title, '开场');
  assert.equal(doc.chapters[1].start, 65);
  assert.equal(doc.chapters[1].summary, '讲实现细节。');
});

test('checkDuration 只限制自动识别，边界包含 5/30 分钟', () => {
  const options = { enabled: true, minMinutes: 5, maxMinutes: 30 };
  assert.equal(checkDuration(300, options).ok, true);
  assert.equal(checkDuration(1800, options).ok, true);
  assert.equal(checkDuration(299, options).ok, false);
  assert.equal(checkDuration(1801, options).ok, false);
  assert.match(checkDuration(299, options).note, /低于 5 分钟/);
  assert.match(checkDuration(1801, options).note, /超过 30 分钟/);
  assert.equal(checkDuration(0, options).ok, false);
  assert.equal(checkDuration(0, { ...options, enabled: false }).ok, true);
  assert.equal(checkDuration(60, { enabled: true, minMinutes: 0, maxMinutes: 0 }).ok, true);
  assert.equal(checkDuration(0, { enabled: true, minMinutes: 0, maxMinutes: 0 }).ok, true);
});
