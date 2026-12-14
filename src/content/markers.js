// 在 B 站播放器进度条上叠加广告区间标记（页面 DOM，不在 Shadow DOM 内）。
import { formatClock } from '../shared/format.js';

const LAYER_ATTR = 'data-bili-skip-markers';

let layer = null;
let host = null;
let hostPosition = '';
let positionTouched = false;

// 优先挂在细进度条本身，避免用外层 wrap 导致标记比进度条高
function pickHost() {
  const wrap = document.querySelector('.bpx-player-progress-wrap')
    || document.querySelector('.bpx-player-progress');
  if (wrap) {
    const bar = wrap.querySelector('.bpx-player-progress-schedule');
    if (bar && bar.getBoundingClientRect().height > 0) return bar;
    return wrap;
  }
  const bar = document.querySelector('.bpx-player-progress-schedule');
  if (bar && bar.getBoundingClientRect().height > 0) return bar;
  return null;
}

export function renderMarkers(segments, duration) {
  cleanupMarkers();
  if (!Array.isArray(segments) || !segments.length) return;
  if (!Number.isFinite(duration) || duration <= 0) return;

  host = pickHost();
  if (!host) return;

  if (getComputedStyle(host).position === 'static') {
    hostPosition = host.style.position;
    host.style.position = 'relative';
    positionTouched = true;
  }

  layer = document.createElement('div');
  layer.setAttribute(LAYER_ATTR, '');
  layer.style.cssText = [
    'position:absolute',
    'left:0',
    'right:0',
    'top:0',
    'bottom:0',
    'pointer-events:none',
    'z-index:60',
    'overflow:hidden',
    'border-radius:inherit'
  ].join(';');

  for (const segment of segments) {
    const left = Math.max(0, Math.min(100, (segment.start / duration) * 100));
    const width = Math.max(0.4, Math.min(100 - left, ((segment.end - segment.start) / duration) * 100));
    const mark = document.createElement('span');
    mark.title = `广告 ${formatClock(segment.start)} - ${formatClock(segment.end)}${
      segment.reason ? ` · ${segment.reason}` : ''
    }`;
    mark.style.cssText = [
      'position:absolute',
      'top:0',
      'bottom:0',
      `left:${left}%`,
      `width:${width}%`,
      'background:rgba(255,169,64,.78)',
      'border-radius:2px'
    ].join(';');
    layer.appendChild(mark);
  }

  host.appendChild(layer);
}

export function cleanupMarkers() {
  if (layer && layer.parentNode) layer.parentNode.removeChild(layer);
  layer = null;
  if (host && positionTouched) {
    host.style.position = hostPosition;
  }
  host = null;
  hostPosition = '';
  positionTouched = false;
}
