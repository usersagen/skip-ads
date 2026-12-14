// 面板样式：全部注入 Shadow DOM，避免被 B 站页面样式污染。
export const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap {
  position: fixed;
  right: 16px;
  top: 74px;
  z-index: 2147483000;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 8px;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "Microsoft YaHei", sans-serif;
}
.panel {
  width: 372px;
  max-width: calc(100vw - 24px);
  max-height: min(78vh, 720px);
  display: flex;
  flex-direction: column;
  background: rgba(23, 24, 27, .97);
  color: #e9eaec;
  border: 1px solid rgba(255, 255, 255, .1);
  border-radius: 14px;
  box-shadow: 0 18px 48px rgba(0, 0, 0, .45);
  overflow: hidden;
}
.panel[hidden] { display: none; }
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 12px 12px 10px 14px;
  background: linear-gradient(135deg, rgba(251, 114, 153, .18), rgba(251, 114, 153, 0));
  border-bottom: 1px solid rgba(255, 255, 255, .07);
}
.brand { display: flex; align-items: center; gap: 10px; min-width: 0; }
.logo {
  width: 28px; height: 28px; flex: none;
  border-radius: 9px; background: #fb7299; color: #fff;
  font-weight: 700; font-size: 15px;
  display: flex; align-items: center; justify-content: center;
}
.titles { display: flex; flex-direction: column; min-width: 0; }
.titles b { font-size: 13px; letter-spacing: .2px; }
.video-title {
  max-width: 220px; font-size: 11px; color: #9aa0a8;
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.head-actions { display: flex; align-items: center; gap: 4px; }
button { font: inherit; color: inherit; cursor: pointer; }
.head-actions button {
  width: 28px; height: 28px; padding: 0;
  border: none; border-radius: 8px; background: transparent;
  color: #aab0b8; display: flex; align-items: center; justify-content: center;
}
.head-actions button:hover { background: rgba(255, 255, 255, .09); color: #fff; }
.head-actions svg { width: 16px; height: 16px; }
.status {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  min-height: 33px; padding: 6px 14px;
  font-size: 12px; color: #9aa0a8;
  border-bottom: 1px solid rgba(255, 255, 255, .06);
}
.status-text { flex: 1; min-width: 0; line-height: 1.5; }
.status.warn { color: #ffb3c0; }
.status .ghost { flex: none; }
.scroll { flex: 1; min-height: 0; overflow-y: auto; padding: 4px 14px 0; }
.scroll::-webkit-scrollbar { width: 6px; }
.scroll::-webkit-scrollbar-thumb { background: rgba(255, 255, 255, .16); border-radius: 3px; }
.block { padding: 12px 0; }
.block + .block:not([hidden]) { border-top: 1px solid rgba(255, 255, 255, .06); }
.block[hidden] { display: none; }
.block[hidden] + .block { border-top: none; }
.sec-head {
  display: flex; align-items: center; justify-content: space-between;
  gap: 8px;
}
.sec-head h3 { margin: 0; font-size: 12px; font-weight: 600; color: #cfd3d8; letter-spacing: .3px; }
.switch {
  position: relative; display: inline-block;
  width: 32px; height: 18px; flex: none; cursor: pointer;
}
.switch input {
  position: absolute; width: 1px; height: 1px;
  margin: 0; padding: 0; border: none;
  opacity: 0; pointer-events: none;
}
.switch .slider {
  position: absolute; inset: 0;
  background: #4a4d54; border-radius: 999px;
  transition: background .18s ease;
}
.switch .slider::after {
  content: ''; position: absolute; left: 2px; top: 2px;
  width: 14px; height: 14px; border-radius: 50%;
  background: #fff; box-shadow: 0 1px 2px rgba(0, 0, 0, .35);
  transition: transform .18s ease;
}
.switch input:checked + .slider { background: #fb7299; }
.switch input:checked + .slider::after { transform: translateX(14px); }
.switch input:focus-visible + .slider {
  box-shadow: 0 0 0 3px rgba(251, 114, 153, .25);
}
.ghost {
  height: 28px; padding: 0 12px;
  border-radius: 8px; border: 1px solid rgba(255, 255, 255, .14);
  background: rgba(255, 255, 255, .04); color: #d7dadf; font-size: 12px;
}
.ghost:hover:not(:disabled) {
  background: rgba(251, 114, 153, .18);
  border-color: rgba(251, 114, 153, .5);
  color: #fff;
}
.ghost:disabled { opacity: .45; cursor: not-allowed; }
.ads { display: flex; flex-direction: column; gap: 6px; }
.seg {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 8px 10px; border-radius: 9px; text-align: left;
  border: 1px solid rgba(255, 255, 255, .08);
  background: rgba(255, 255, 255, .03);
}
.seg:hover { background: rgba(251, 114, 153, .12); border-color: rgba(251, 114, 153, .35); }
.seg-time { flex: none; font-size: 11px; color: #ff9db5; font-variant-numeric: tabular-nums; }
.seg-reason {
  flex: 1; min-width: 0; font-size: 12px; color: #d8dade;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.seg-jump { flex: none; font-size: 11px; color: #9aa0a8; }
.loading { padding: 10px; font-size: 12px; color: #9aa0a8; }
.hint { margin: 0 0 6px; font-size: 12px; line-height: 1.6; color: #8d939b; }
.hint.error { color: #ff9db5; }
.summary { padding-top: 8px; font-size: 12px; line-height: 1.7; color: #c9cdd3; }
.summary:empty { display: none; }
.summary .tldr { margin: 0 0 10px; color: #e6e8eb; }
.chapter { padding: 7px 0; border-top: 1px dashed rgba(255, 255, 255, .07); }
.chapter:first-child { border-top: none; }
.chapter-head {
  display: flex; align-items: center; gap: 8px; width: 100%;
  padding: 0; border: none; background: transparent; text-align: left;
}
.chapter-head:hover .chapter-title { color: #ff9db5; }
.time {
  flex: none; min-width: 42px; padding: 1px 5px;
  font-size: 11px; font-variant-numeric: tabular-nums;
  color: #fb7299; background: rgba(251, 114, 153, .12);
  border-radius: 5px; text-align: center;
}
.chapter-title { font-size: 12px; font-weight: 600; color: #e6e8eb; }
.chapter-sum { margin: 4px 0 0 50px; font-size: 12px; color: #9aa0a8; }
.stream { white-space: pre-wrap; word-break: break-word; font-size: 12px; line-height: 1.7; color: #c9cdd3; }
.foot {
  display: flex; align-items: center; justify-content: space-between;
  gap: 12px; padding: 8px 14px;
  border-top: 1px solid rgba(255, 255, 255, .07);
  font-size: 11px; color: #787e86;
}
.foot .model { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; max-width: 280px; }
.link { padding: 0; border: none; background: transparent; color: #fb7299; font-size: 11px; }
.trigger {
  height: 34px; padding: 0 14px;
  border: 1px solid rgba(255, 255, 255, .1); border-radius: 17px;
  background: rgba(23, 24, 27, .94); color: #e9eaec; font-size: 12px;
  box-shadow: 0 8px 24px rgba(0, 0, 0, .4);
  cursor: grab; touch-action: none; user-select: none;
}
.wrap.dragging .trigger { cursor: grabbing; }
.trigger::before {
  content: ''; display: inline-block; width: 7px; height: 7px;
  margin-right: 7px; border-radius: 50%; background: #ffffff; vertical-align: 1px;
}
.trigger.unknown::before { background: #8a9099; }
.trigger.has-ads::before {
  background: #ffa940;
  box-shadow: 0 0 8px rgba(255, 169, 64, .75);
}
.trigger.clean::before {
  background: #22c55e;
  box-shadow: 0 0 8px rgba(34, 197, 94, .6);
}
.trigger.busy::before { animation: bili-skip-pulse 1s ease-in-out infinite; }
@keyframes bili-skip-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: .35; }
}
.trigger:hover { background: rgba(35, 36, 40, .98); }
.toast {
  position: fixed;
  right: 24px;
  bottom: 24px;
  z-index: 2147483001;
  max-width: min(80vw, 460px);
  padding: 9px 14px 9px 28px;
  border-radius: 999px;
  background: rgba(23, 24, 27, .95);
  border: 1px solid rgba(251, 114, 153, .45);
  color: #f1f2f4;
  font-size: 12px;
  line-height: 1.4;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  box-shadow: 0 8px 28px rgba(0, 0, 0, .4);
  opacity: 0;
  transform: translateX(8px);
  transition: opacity .18s ease, transform .18s ease;
  pointer-events: none;
}
.toast.show { opacity: 1; transform: translateX(0); }
.toast::before {
  content: '';
  position: absolute;
  left: 14px;
  top: 50%;
  width: 6px;
  height: 6px;
  margin-top: -3px;
  border-radius: 50%;
  background: #fb7299;
  box-shadow: 0 0 8px rgba(251, 114, 153, .8);
}
`;
