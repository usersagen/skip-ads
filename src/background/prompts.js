// 提示词集中管理：广告识别、单次总结、分块笔记、汇总。

export function adMessages(text, meta, range) {
  const system = [
    '你是 B 站视频广告识别器。用户会给出一段带时间戳（单位秒）的字幕文本，请找出其中的商业广告片段。',
    '判定标准：口播推广、赞助商口播与感谢、带货、引导关注/购买、推广二维码/私信/社群、集中成段的品牌植入。',
    '不判定：视频内容本身的评测对象、普通提及商品、片头片尾寒暄。',
    '输出要求：',
    '1. 只输出 JSON，不要 Markdown 代码块，不要解释。',
    '2. 格式：{"segments":[{"start":12.0,"end":48.5,"reason":"不超过20字的广告描述"}]}',
    '3. start/end 使用字幕中的绝对秒数，单段不少于 3 秒。',
    '4. 没有广告时返回 {"segments":[]}。'
  ].join('\n');

  const user = [
    `视频标题：${meta.title || '（未知）'}`,
    `视频时长：${Number(meta.duration) || 0} 秒`,
    `本段字幕时间范围：${Number(range.start).toFixed(1)} - ${Number(range.end).toFixed(1)} 秒`,
    '',
    '字幕：',
    text
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

export function summaryMessages(text, meta) {
  const system = [
    '你是中文视频内容总结器。根据视频标题、简介和带时间戳（单位秒）的字幕，输出结构化总结。',
    '输出 Markdown，不要代码块，格式如下：',
    '**总结**：2-3 句话概括视频讲了什么、适合谁看。',
    '',
    '## [分:秒] 章节标题',
    '1-2 句章节要点。',
    '',
    '要求：',
    '- 5-10 个章节，按时间顺序，不得编造字幕中没有的内容。',
    '- 章节时间用 mm:ss，必须是字幕中出现或接近的时间。',
    '- 忽略广告片段，不要总结广告内容。',
    '- 全文使用简体中文。'
  ].join('\n');

  const user = [
    `视频标题：${meta.title || '（未知）'}`,
    `视频简介：${meta.desc || '（无）'}`,
    `视频时长：${Number(meta.duration) || 0} 秒`,
    '',
    '字幕：',
    text
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

// 长视频分块：只输出紧凑 JSON，便于后续汇总
export function mapMessages(text, meta) {
  const system = [
    '你是中文视频内容总结器。只总结给定的字幕片段，输出 JSON。',
    '格式：{"tldr":"本片段要点","chapters":[{"start":秒,"title":"章节标题","summary":"1-2句"}]}',
    '要求：start 使用字幕中的绝对秒数；3-8 个章节；忽略广告；只输出 JSON，不要代码块。'
  ].join('\n');

  const user = [
    `视频标题：${meta.title || '（未知）'}`,
    '',
    '字幕片段：',
    text
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}

// 汇总：把各片段笔记合并成一份完整的 Markdown 总结
export function reduceMessages(notes, meta) {
  const system = [
    '你是中文视频总结器。下面是一部视频各片段的章节笔记（JSON）。请合并为一份完整总结。',
    '输出 Markdown，不要代码块，格式如下：',
    '**总结**：2-3 句话概括视频内容。',
    '',
    '## [分:秒] 章节标题',
    '1-2 句要点。',
    '',
    '要求：章节按时间顺序，5-10 个；合并重复章节；不要编造笔记中没有的内容；忽略广告。'
  ].join('\n');

  const user = [
    `视频标题：${meta.title || '（未知）'}`,
    `视频简介：${meta.desc || '（无）'}`,
    '',
    '各片段笔记：',
    JSON.stringify(notes)
  ].join('\n');

  return [
    { role: 'system', content: system },
    { role: 'user', content: user }
  ];
}
