// 页面内浮层面板（Shadow DOM）：展示广告片段与视频总结，不作为 popup 使用。
import { HOST_ID } from '../shared/protocol.js';
import { formatClock } from '../shared/format.js';
import { CSS } from './styles.js';

const GEAR_SVG = `<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path fill-rule="nonzero" d="M13.4894964,1.25 C14.1901033,1.25 14.8231865,1.66785112 15.0986042,2.31205231 L15.0986042,2.31205231 L15.92125,4.23625 L16.77175,4.72725 L18.8556101,4.47607817 C19.5285537,4.39491431 20.1856012,4.70961774 20.5451004,5.27951678 L20.5451004,5.27951678 L20.5800481,5.33735213 L22.0680131,7.91013134 C22.4194652,8.51781272 22.3737758,9.27669833 21.9519545,9.83782407 L21.9519545,9.83782407 L20.69375,11.51125 L20.69375,12.4885 L21.9519801,14.16219 C22.3597241,14.70461 22.4160026,15.4318142 22.1018413,16.0285992 L22.1018413,16.0285992 L22.0680196,16.0898574 L20.5800481,18.6626479 C20.2293867,19.2689622 19.5509852,19.6077912 18.8556101,19.5239218 L18.8556101,19.5239218 L16.77175,19.2725 L15.92125,19.7635 L15.0986042,21.6879477 C14.832071,22.3113682 14.2305752,22.7228063 13.5570765,22.748702 L13.5570765,22.748702 L13.4894964,22.75 L10.5105451,22.75 C9.80990141,22.75 9.17679241,22.3321056 8.90139751,21.6878548 L8.90139751,21.6878548 L8.0785,19.7635 L7.228,19.2725 L5.14438986,19.5239218 C4.47144629,19.6050857 3.81439883,19.2903823 3.45489956,18.7204832 L3.45489956,18.7204832 L3.41995189,18.6626479 L1.9319804,16.0898574 C1.58053408,15.482186 1.62621577,14.7233142 2.04801988,14.16219 L2.04801988,14.16219 L3.306,12.4885 L3.306,11.51125 L2.04804545,9.83782407 C1.64028496,9.29540252 1.58399872,8.56818536 1.89816473,7.97139057 L1.89816473,7.97139057 L1.93198692,7.91013134 L3.41995189,5.33735213 C3.77061333,4.73103782 4.44901483,4.39220884 5.14438986,4.47607817 L5.14438986,4.47607817 L7.228,4.72725 L8.0785,4.23625 L8.90139751,2.31214525 C9.1679087,1.68867667 9.7694279,1.27719647 10.4429614,1.25129813 L10.4429614,1.25129813 L10.5105451,1.25 Z M13.4894964,2.75 L10.5105451,2.75 C10.4104531,2.75 10.320009,2.8096992 10.2806668,2.90173504 L10.2806668,2.90173504 L9.42547944,4.90233575 C9.31921851,5.1509195 9.13523096,5.35835416 8.90110986,5.49353025 L8.90110986,5.49353025 L7.90597116,6.06810022 C7.67169142,6.20336791 7.39985123,6.25898058 7.13127161,6.22658714 L7.13127161,6.22658714 L4.96477622,5.96528566 C4.86543693,5.95330433 4.76852243,6.00170847 4.71842794,6.0883248 L4.71842794,6.0883248 L3.23046296,8.66110401 C3.18025552,8.74791564 3.18678258,8.85632787 3.24704275,8.93648869 L3.24704275,8.93648869 L4.55532037,10.6768191 C4.71812619,10.8933908 4.80615731,11.1569971 4.80615595,11.4279382 L4.80615595,11.4279382 L4.80615019,12.5719965 C4.80614882,12.8429255 4.71812287,13.1065199 4.55532821,13.3230849 L4.55532821,13.3230849 L3.24703351,15.0635037 C3.18677578,15.1436643 3.18024983,15.2520745 3.23045644,15.3388847 L3.23045644,15.3388847 L4.71842794,17.9116752 C4.76852243,17.9982915 4.86543693,18.0466957 4.96477622,18.0347143 L4.96477622,18.0347143 L7.13127161,17.7734129 C7.39985123,17.7410194 7.67169142,17.7966321 7.90597116,17.9318998 L7.90597116,17.9318998 L8.90110986,18.5064697 C9.13523096,18.6416458 9.31921851,18.8490805 9.42547944,19.0976643 L9.42547944,19.0976643 L10.2806668,21.098265 C10.320009,21.1903008 10.4104531,21.25 10.5105451,21.25 L10.5105451,21.25 L13.4894964,21.25 C13.5895831,21.25 13.6800236,21.190307 13.7193689,21.0982782 L13.7193689,21.0982782 L14.5747715,19.097494 C14.6810343,18.8489455 14.8650036,18.6415401 15.0990951,18.506376 L15.0990951,18.506376 L16.0940158,17.9319104 C16.3282993,17.7966355 16.6001464,17.7410191 16.8687329,17.7734134 L16.8687329,17.7734134 L19.0352238,18.0347143 C19.1345631,18.0466957 19.2314776,17.9982915 19.2815721,17.9116752 L19.2815721,17.9116752 L20.7695436,15.3388847 C20.8197502,15.2520745 20.8132242,15.1436643 20.7529665,15.0635037 L20.7529665,15.0635037 L19.4446718,13.3230849 C19.2818771,13.1065199 19.1938512,12.8429255 19.1938498,12.5719965 L19.1938498,12.5719965 L19.1938441,11.4279382 C19.1938427,11.1569971 19.2818738,10.8933908 19.4446796,10.6768191 L19.4446796,10.6768191 L20.7529572,8.93648869 C20.8132174,8.85632787 20.8197445,8.74791564 20.769537,8.66110401 L20.769537,8.66110401 L19.2815721,6.0883248 C19.2314776,6.00170847 19.1345631,5.95330433 19.0352238,5.96528566 L19.0352238,5.96528566 L16.8687329,6.2265866 C16.6001464,6.25898087 16.3282993,6.2033645 16.0940158,6.06808955 L16.0940158,6.06808955 L15.0990951,5.49362397 C14.8650036,5.3584599 14.6810343,5.15105452 14.5747715,4.90250599 L14.5747715,4.90250599 L13.7193689,2.90172176 C13.6800236,2.80969302 13.5895831,2.75 13.4894964,2.75 L13.4894964,2.75 Z M12,7.5 C14.4852814,7.5 16.5,9.51471863 16.5,12 C16.5,14.4852814 14.4852814,16.5 12,16.5 C9.51471863,16.5 7.5,14.4852814 7.5,12 C7.5,9.51471863 9.51471863,7.5 12,7.5 Z M12,9 C10.3431458,9 9,10.3431458 9,12 C9,13.6568542 10.3431458,15 12,15 C13.6568542,15 15,13.6568542 15,12 C15,10.3431458 13.6568542,9 12,9 Z"/></svg>`;
const MINUS_SVG = '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor" aria-hidden="true"><path d="M5 11h14a1 1 0 0 1 0 2H5a1 1 0 0 1 0-2Z"/></svg>';

function escapeHtml(value) {
  return String(value || '').replace(/[&<>"']/g, (char) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;'
  }[char]));
}

function inline(value) {
  return escapeHtml(value)
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/\n/g, '<br>');
}

export function createPanel(handlers = {}) {
  let host = null;
  let state = null;
  let adsSignature = '';
  let summarySignature = '';
  let toastTimer = 0;
  const refs = {};

  function build() {
    const wrap = document.createElement('div');
    wrap.className = 'wrap';

    const panel = document.createElement('div');
    panel.className = 'panel';
    panel.hidden = true;

    const head = document.createElement('div');
    head.className = 'head';

    const brand = document.createElement('div');
    brand.className = 'brand';
    const logo = document.createElement('span');
    logo.className = 'logo';
    logo.textContent = '跳';
    const titles = document.createElement('div');
    titles.className = 'titles';
    const title = document.createElement('b');
    title.textContent = 'B站跳广告视频总结';
    const videoTitle = document.createElement('span');
    videoTitle.className = 'video-title';
    videoTitle.textContent = '等待视频信息…';
    titles.append(title, videoTitle);
    brand.append(logo, titles);

    const actions = document.createElement('div');
    actions.className = 'head-actions';
    // 自动跳过开关放在设置左侧，不再单独占一行
    const skipBox = document.createElement('label');
    skipBox.className = 'switch';
    skipBox.title = '广告总开关：关闭后不再自动识别与跳过广告';
    const autoSkip = document.createElement('input');
    autoSkip.type = 'checkbox';
    autoSkip.setAttribute('aria-label', '广告总开关：关闭后不再自动识别与跳过广告');
    const slider = document.createElement('span');
    slider.className = 'slider';
    skipBox.append(autoSkip, slider);
    const settings = document.createElement('button');
    settings.type = 'button';
    settings.title = '扩展设置';
    settings.innerHTML = GEAR_SVG;
    const collapse = document.createElement('button');
    collapse.type = 'button';
    collapse.title = '收起';
    collapse.innerHTML = MINUS_SVG;
    actions.append(skipBox, settings, collapse);
    head.append(brand, actions);

    const status = document.createElement('div');
    status.className = 'status';
    const statusLabel = document.createElement('span');
    statusLabel.className = 'status-text';

    const scroll = document.createElement('div');
    scroll.className = 'scroll';

    const adsBlock = document.createElement('section');
    adsBlock.className = 'block';
    const ads = document.createElement('div');
    ads.className = 'ads';
    const analyzeBtn = document.createElement('button');
    analyzeBtn.type = 'button';
    analyzeBtn.className = 'ghost';
    analyzeBtn.textContent = '重新分析';
    // 状态栏右侧固定放重新分析入口，状态与操作合并成一行
    status.append(statusLabel, analyzeBtn);
    adsBlock.append(ads);

    const sumBlock = document.createElement('section');
    sumBlock.className = 'block';
    const sumHead = document.createElement('div');
    sumHead.className = 'sec-head';
    const sumTitle = document.createElement('h3');
    sumTitle.textContent = '视频总结';
    const sumBtn = document.createElement('button');
    sumBtn.type = 'button';
    sumBtn.className = 'ghost';
    sumBtn.textContent = '生成总结';
    sumHead.append(sumTitle, sumBtn);
    const sumBody = document.createElement('div');
    sumBody.className = 'summary';
    sumBlock.append(sumHead, sumBody);

    scroll.append(adsBlock, sumBlock);

    const foot = document.createElement('div');
    foot.className = 'foot';
    const model = document.createElement('span');
    model.className = 'model';
    const openOptions = document.createElement('button');
    openOptions.type = 'button';
    openOptions.className = 'link';
    openOptions.textContent = '设置';
    foot.append(model, openOptions);

    panel.append(head, status, scroll, foot);

    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.className = 'trigger';
    trigger.textContent = 'B站助手';

    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');

    // 按钮在上、面板在下：按钮是拖动锚点，面板从按钮下方向左展开
    wrap.append(trigger, panel, toast);

    refs.panel = panel;
    refs.wrap = wrap;
    refs.videoTitle = videoTitle;
    refs.status = statusLabel;
    refs.statusRow = status;
    refs.scroll = scroll;
    refs.adsBlock = adsBlock;
    refs.ads = ads;
    refs.analyzeBtn = analyzeBtn;
    refs.autoSkip = autoSkip;
    refs.sumBody = sumBody;
    refs.sumBtn = sumBtn;
    refs.model = model;
    refs.trigger = trigger;
    refs.toast = toast;

    trigger.addEventListener('click', () => {
      // 刚拖动过就不当成点击，避免拖完顺手把面板收起
      if (Date.now() - dragEndedAt < 250) return;
      toggle();
    });
    trigger.addEventListener('pointerdown', onDragStart);
    collapse.addEventListener('click', () => hide());
    settings.addEventListener('click', () => {
      if (handlers.openOptions) handlers.openOptions();
    });
    openOptions.addEventListener('click', () => {
      if (handlers.openOptions) handlers.openOptions();
    });
    analyzeBtn.addEventListener('click', () => {
      if (handlers.analyze) handlers.analyze();
    });
    sumBtn.addEventListener('click', () => {
      if (state && state.summaryStreaming) {
        if (handlers.stopSummary) handlers.stopSummary();
        return;
      }
      if (handlers.summarize) handlers.summarize(false);
    });
    autoSkip.addEventListener('change', () => {
      if (handlers.toggleAutoSkip) handlers.toggleAutoSkip(autoSkip.checked);
    });

    return wrap;
  }

  // ---- 拖动：按住「B站助手」按钮移动整个面板，位置存本地，默认停在右上角 ----
  const POS_KEY = 'panelPos';
  let dragEndedAt = 0;

  // 以按钮右上角为锚点定位：面板从按钮左侧、下方向外展开
  function applyPosition(pos) {
    const wrap = refs.wrap;
    if (!wrap || !pos) return;
    const width = wrap.offsetWidth || 372;
    const height = wrap.offsetHeight || 34;
    const maxRight = Math.max(8, window.innerWidth - width - 8);
    const maxTop = Math.max(8, window.innerHeight - height - 8);
    const right = Math.min(Math.max(8, Number(pos.right) || 8), maxRight);
    const top = Math.min(Math.max(8, Number(pos.top) || 8), maxTop);
    wrap.style.right = `${Math.round(right)}px`;
    wrap.style.top = `${Math.round(top)}px`;
    wrap.style.left = 'auto';
    wrap.style.bottom = 'auto';
  }

  function currentPosition() {
    const wrap = refs.wrap;
    return {
      right: parseFloat(wrap.style.right) || 16,
      top: parseFloat(wrap.style.top) || 72
    };
  }

  // 面板展开后重新夹取，避免 372px 宽的面板顶出屏幕左侧
  function fitAfterShow() {
    const wrap = refs.wrap;
    if (!wrap || !wrap.style.right) return;
    applyPosition(currentPosition());
  }

  function loadPosition() {
    return new Promise((resolve) => {
      try {
        chrome.storage.local.get([POS_KEY], (items = {}) => resolve(items[POS_KEY] || null));
      } catch (err) {
        resolve(null);
      }
    });
  }

  function savePosition(value) {
    try {
      chrome.storage.local.set({ [POS_KEY]: value });
    } catch (err) {
      // 扩展上下文失效时忽略，位置仅在本次会话有效
    }
  }

  function onDragStart(event) {
    if (event.button !== 0) return;
    const wrap = refs.wrap;
    const trigger = refs.trigger;
    if (!wrap || !trigger) return;

    const chip = trigger.getBoundingClientRect();
    const grabRight = chip.right - event.clientX;
    const grabTop = event.clientY - chip.top;
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    const onMove = (moveEvent) => {
      if (!moved) {
        // 位移超过 4px 才算拖动，否则仍按点击处理（展开/收起面板）
        if (Math.hypot(moveEvent.clientX - startX, moveEvent.clientY - startY) < 4) return;
        moved = true;
        wrap.classList.add('dragging');
      }
      const chipWidth = trigger.offsetWidth || 90;
      const chipHeight = trigger.offsetHeight || 34;
      applyPosition({
        right: Math.min(
          Math.max(8, window.innerWidth - (moveEvent.clientX + grabRight)),
          Math.max(8, window.innerWidth - chipWidth - 8)
        ),
        top: Math.min(
          Math.max(8, moveEvent.clientY - grabTop),
          Math.max(8, window.innerHeight - chipHeight - 8)
        )
      });
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      wrap.classList.remove('dragging');
      if (!moved) return;
      dragEndedAt = Date.now();
      savePosition(currentPosition());
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  }

  function hasAds() {
    return Boolean(state && state.segments && state.segments.length);
  }

  function isClean() {
    return Boolean(
      state &&
      state.analyzed &&
      !hasAds() &&
      !state.analysisError &&
      !state.analyzing &&
      state.subtitleReady &&
      !state.subtitleMessage
    );
  }

  function triggerLabel() {
    if (!state) return 'B站助手';
    if (state.analyzing) {
      const progress = state.progress;
      return progress && progress.total ? `分析中 ${progress.index}/${progress.total}` : '分析中…';
    }
    if (state.summaryStreaming) return '生成总结中…';
    if (hasAds()) return `${state.segments.length} 段广告`;
    if (isClean()) return '无广告';
    return 'B站助手';
  }

  function triggerTitle() {
    if (!state) return 'B站跳广告视频总结';
    if (state.analyzing) return '正在分析广告片段…';
    if (state.summaryStreaming) return '正在生成视频总结…';
    if (hasAds()) {
      return `页面有 ${state.segments.length} 段广告，${
        state.autoSkip === false ? '自动跳过已关闭' : '已开启自动跳过'
      }`;
    }
    if (isClean()) return '页面未发现广告';
    if (state.ignoredNote) return state.ignoredNote;
    if (state.subtitleMessage) return state.subtitleMessage;
    if (state.analysisError) return `分析失败：${state.analysisError}`;
    if (state.video && !state.hasKey) return '未配置 API Key，点开设置填写';
    if (state.subtitleReady) return '字幕已就绪，尚未开始分析';
    return '尚未开始分析：等待视频信息或字幕';
  }

  function statusText() {
    if (!state) return '';
    if (state.subtitleMessage) return state.subtitleMessage;
    if (state.analysisError) return `分析失败：${state.analysisError}`;
    if (state.analyzing) {
      const progress = state.progress;
      return progress && progress.total
        ? `正在分析字幕（${progress.index}/${progress.total}）…`
        : '正在分析字幕…';
    }
    if (!state.video) return '正在获取视频信息…';
    if (state.ignoredNote) return state.ignoredNote;
    if (!state.hasKey) return '未配置 API Key，请在设置页填写后重试。';
    if (state.subtitleReady) {
      const bits = [`已获取 ${state.subtitleCount} 条字幕`];
      if (state.segments.length) bits.push(`识别到 ${state.segments.length} 段广告`);
      else if (state.analyzed) bits.push('未发现广告');
      else bits.push('尚未分析');
      return bits.join(' · ');
    }
    return '正在获取字幕…';
  }

  function renderAds() {
    const signature = JSON.stringify({
      ready: state && state.subtitleReady,
      analyzing: state && state.analyzing,
      error: state && state.analysisError,
      analyzed: state && state.analyzed,
      ignored: state && state.ignoredNote,
      segments: state && state.segments
    });
    if (signature === adsSignature) return;
    adsSignature = signature;
    refs.ads.textContent = '';
    if (!state) return;

    // 没有广告也没有在分析时整块隐藏，避免留下空白与分割线
    const visible = Boolean(state.analyzing) || Boolean(state.segments && state.segments.length);
    refs.adsBlock.hidden = !visible;

    // 状态与结论统一由顶部状态栏展示，这里只渲染分析过程与广告片段列表
    if (state.analyzing) {
      const row = document.createElement('div');
      row.className = 'loading';
      row.textContent = '正在让模型识别广告片段…';
      refs.ads.appendChild(row);
      return;
    }
    if (!state.segments || !state.segments.length) return;
    for (const segment of state.segments) {
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'seg';
      const time = document.createElement('span');
      time.className = 'seg-time';
      time.textContent = `${formatClock(segment.start)} → ${formatClock(segment.end)}`;
      const reason = document.createElement('span');
      reason.className = 'seg-reason';
      reason.textContent = segment.reason || '广告片段';
      const jump = document.createElement('span');
      jump.className = 'seg-jump';
      jump.textContent = '跳转';
      row.append(time, reason, jump);
      row.addEventListener('click', () => {
        if (handlers.seek) handlers.seek(segment.start);
      });
      refs.ads.appendChild(row);
    }
  }

  function renderSummary() {
    const signature = JSON.stringify({
      streaming: state && state.summaryStreaming,
      text: state && state.summaryText,
      error: state && state.summaryError,
      summary: state && state.summary,
      ready: state && state.subtitleReady
    });
    if (signature === summarySignature) return;
    summarySignature = signature;
    refs.sumBody.textContent = '';
    if (!state) return;

    if (state.summaryStreaming) {
      const box = document.createElement('div');
      box.className = 'stream';
      box.textContent = state.summaryText || '正在生成总结…';
      refs.sumBody.appendChild(box);
      refs.scroll.scrollTop = refs.scroll.scrollHeight;
      return;
    }
    if (state.summaryError) {
      const error = document.createElement('p');
      error.className = 'hint error';
      error.textContent = state.summaryError;
      refs.sumBody.appendChild(error);
      return;
    }
    if (state.summary) {
      if (state.summary.tldr) {
        const tldr = document.createElement('p');
        tldr.className = 'tldr';
        tldr.innerHTML = inline(state.summary.tldr);
        refs.sumBody.appendChild(tldr);
      }
      for (const chapter of state.summary.chapters || []) {
        const item = document.createElement('div');
        item.className = 'chapter';
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'chapter-head';
        const time = document.createElement('span');
        time.className = 'time';
        time.textContent = formatClock(chapter.start);
        const name = document.createElement('span');
        name.className = 'chapter-title';
        name.textContent = chapter.title;
        button.append(time, name);
        button.addEventListener('click', () => {
          if (handlers.seek) handlers.seek(chapter.start);
        });
        item.appendChild(button);
        if (chapter.summary) {
          const summary = document.createElement('p');
          summary.className = 'chapter-sum';
          summary.innerHTML = inline(chapter.summary);
          item.appendChild(summary);
        }
        refs.sumBody.appendChild(item);
      }
      if (!state.summary.tldr && !(state.summary.chapters || []).length) {
        const raw = document.createElement('p');
        raw.className = 'hint';
        raw.textContent = state.summary.raw || '总结为空。';
        refs.sumBody.appendChild(raw);
      }
      return;
    }
    if (!state.subtitleReady) {
      const hint = document.createElement('p');
      hint.className = 'hint';
      hint.textContent = '获取字幕后可生成视频总结。';
      refs.sumBody.appendChild(hint);
    }
  }

  function update(next) {
    state = next || {};
    if (!refs.panel) return;

    refs.videoTitle.textContent = (state.video && state.video.title) || '等待视频信息…';
    refs.videoTitle.title = (state.video && state.video.title) || '';
    refs.status.textContent = statusText();
    refs.statusRow.classList.toggle('warn', Boolean(state.analysisError || state.subtitleMessage));
    refs.autoSkip.checked = state.autoSkip !== false;
    refs.analyzeBtn.disabled = !state.subtitleReady || state.analyzing || !state.hasKey;
    refs.analyzeBtn.textContent = state.analyzing ? '分析中…' : '重新分析';
    refs.sumBtn.disabled = !state.subtitleReady || !state.hasKey;
    refs.sumBtn.textContent = state.summaryStreaming ? '停止' : '生成总结';
    const models = [state.adModel, state.summaryModel].filter(Boolean);
    refs.model.textContent = Array.from(new Set(models)).join(' / ');
    refs.trigger.textContent = triggerLabel();
    refs.trigger.title = triggerTitle();
    const ads = hasAds();
    const clean = isClean();
    const unknown = !ads && !clean && Boolean(
      state.subtitleMessage ||
      state.analysisError ||
      state.ignoredNote ||
      (state.video && !state.hasKey)
    );
    refs.trigger.classList.toggle('busy', Boolean(state.analyzing || state.summaryStreaming));
    refs.trigger.classList.toggle('has-ads', ads);
    refs.trigger.classList.toggle('clean', clean);
    refs.trigger.classList.toggle('unknown', unknown);

    renderAds();
    renderSummary();
  }

  function showToast(message) {
    if (!refs.toast) return;
    refs.toast.textContent = String(message || '');
    refs.toast.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      if (refs.toast) refs.toast.classList.remove('show');
    }, 2800);
  }

  // 点击面板以外区域时自动收起
  function onDocumentPointerDown(event) {
    if (!refs.panel || refs.panel.hidden) return;
    const path = typeof event.composedPath === 'function' ? event.composedPath() : [];
    if (path.includes(host)) return;
    hide();
  }

  function mount() {
    // 扩展热更新后旧节点可能残留，先移除再重建
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    const existing = document.getElementById(HOST_ID);
    if (existing) existing.remove();

    host = document.createElement('div');
    host.id = HOST_ID;
    host.style.cssText = 'all: initial';
    const shadow = host.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = CSS;
    shadow.appendChild(style);
    shadow.appendChild(build());
    // 挂到 documentElement 上，避免页面重渲染 body 时被移除
    document.documentElement.appendChild(host);
    document.addEventListener('pointerdown', onDocumentPointerDown, true);
    loadPosition().then((saved) => {
      if (!saved) return;
      applyPosition(saved);
    });
  }

  function show() {
    if (!refs.panel) return;
    refs.panel.hidden = false;
    fitAfterShow();
  }

  function hide() {
    if (refs.panel) refs.panel.hidden = true;
  }

  function toggle() {
    if (!refs.panel) return;
    if (refs.panel.hidden) show();
    else hide();
  }

  function destroy() {
    document.removeEventListener('pointerdown', onDocumentPointerDown, true);
    if (host) host.remove();
    host = null;
  }

  function isMounted() {
    return Boolean(host && host.isConnected && document.getElementById(HOST_ID));
  }

  return { mount, update, show, hide, toggle, destroy, isMounted, refs, toast: showToast };
}
