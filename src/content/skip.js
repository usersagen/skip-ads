// 自动跳过：只在 timeupdate 命中广告段时改 video.currentTime；
// 用户手动拖回广告段时不抢方向盘。

function segmentId(segment) {
  return `${segment.start}-${segment.end}`;
}

export function createSkipper({ getSegments, getAutoSkip, onSkip }) {
  let video = null;
  let skipped = new Set();
  let autoSeeking = false;
  let userSeekAt = 0;

  function findSegment(time) {
    const segments = getSegments();
    for (const segment of segments) {
      if (time >= segment.start && time < segment.end - 0.15) return segment;
    }
    return null;
  }

  function onTimeUpdate() {
    if (!video || video.seeking || autoSeeking) return;
    const segment = findSegment(video.currentTime);
    if (!segment) return;
    if (!getAutoSkip()) return;
    if (skipped.has(segmentId(segment))) return;
    if (Date.now() - userSeekAt < 800) return;

    skipped.add(segmentId(segment));
    autoSeeking = true;
    const target = Math.min(segment.end + 0.05, video.duration || segment.end + 0.05);
    try {
      video.currentTime = target;
    } catch (err) {
      autoSeeking = false;
      skipped.delete(segmentId(segment));
      return;
    }
    if (onSkip) onSkip(segment);
  }

  function onSeeked() {
    if (!video) return;
    if (autoSeeking) {
      autoSeeking = false;
      return;
    }
    const segment = findSegment(video.currentTime);
    if (segment) {
      // 用户主动拖进广告段：本次不再自动跳过
      skipped.add(segmentId(segment));
      userSeekAt = Date.now();
    }
  }

  function attach(element) {
    detach();
    video = element;
    autoSeeking = false;
    userSeekAt = 0;
    video.addEventListener('timeupdate', onTimeUpdate);
    video.addEventListener('seeked', onSeeked);
  }

  function detach() {
    if (!video) return;
    video.removeEventListener('timeupdate', onTimeUpdate);
    video.removeEventListener('seeked', onSeeked);
    video = null;
    autoSeeking = false;
  }

  function reset() {
    skipped = new Set();
    autoSeeking = false;
    userSeekAt = 0;
  }

  return { attach, detach, reset };
}
