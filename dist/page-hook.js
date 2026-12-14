(() => {
  // src/page-hook/index.js
  (() => {
    "use strict";
    const PLAYER_RE = /\/x\/player\/(?:wbi\/)?v2/;
    const VIEW_RE = /\/x\/web-interface\/view/;
    const REQ_SOURCE = "bili-skip-ext";
    const RES_SOURCE = "bili-skip-page";
    const PLAYER_API = "https://api.bilibili.com/x/player/wbi/v2";
    const VIEW_API = "https://api.bilibili.com/x/web-interface/view";
    const captured = { player: null, view: null };
    function parseUrl(raw) {
      try {
        return new URL(String(raw || ""), location.href);
      } catch (err) {
        return null;
      }
    }
    function videoId() {
      const bv = location.pathname.match(/\/video\/(BV[0-9A-Za-z]+)/);
      if (bv) return { bvid: bv[1] };
      const av = location.pathname.match(/\/video\/av(\d+)/i);
      if (av) return { aid: av[1] };
      try {
        const params = new URL(location.href).searchParams;
        const bvid = params.get("bvid") || "";
        if (/^BV[0-9A-Za-z]+$/.test(bvid)) return { bvid };
        const oid = params.get("oid") || "";
        if (/^\d+$/.test(oid)) return { aid: oid };
      } catch (err) {
      }
      return null;
    }
    function pageNumber() {
      try {
        const value = parseInt(new URL(location.href).searchParams.get("p") || "1", 10);
        return Number.isFinite(value) && value > 0 ? value : 1;
      } catch (err) {
        return 1;
      }
    }
    function remember(url, text) {
      if (!text) return;
      const parsed = parseUrl(url);
      if (!parsed) return;
      const isPlayer = PLAYER_RE.test(parsed.pathname);
      const isView = VIEW_RE.test(parsed.pathname);
      if (!isPlayer && !isView) return;
      let json = null;
      try {
        json = JSON.parse(text);
      } catch (err) {
        return;
      }
      const record = {
        bvid: parsed.searchParams.get("bvid") || "",
        aid: parsed.searchParams.get("aid") || "",
        cid: parsed.searchParams.get("cid") || "",
        json,
        at: Date.now()
      };
      if (isPlayer) captured.player = record;
      else captured.view = record;
    }
    function hookFetch() {
      const original = window.fetch;
      if (typeof original !== "function") return;
      window.fetch = function(...args) {
        const input = args[0];
        const url = typeof input === "string" ? input : input && input.url || "";
        const result = original.apply(this, args);
        if (!PLAYER_RE.test(url) && !VIEW_RE.test(url)) return result;
        result.then((response) => {
          try {
            response.clone().text().then((text) => remember(url, text)).catch(() => {
            });
          } catch (err) {
          }
        }).catch(() => {
        });
        return result;
      };
    }
    function hookXhr() {
      const XHR = window.XMLHttpRequest;
      if (!XHR || !XHR.prototype) return;
      const originalOpen = XHR.prototype.open;
      const originalSend = XHR.prototype.send;
      XHR.prototype.open = function(method, url) {
        const target = String(url || "");
        this.__biliSkipUrl = PLAYER_RE.test(target) || VIEW_RE.test(target) ? target : "";
        return originalOpen.apply(this, arguments);
      };
      XHR.prototype.send = function() {
        const url = this.__biliSkipUrl;
        if (!url) return originalSend.apply(this, arguments);
        this.addEventListener("load", () => {
          try {
            const type = this.responseType;
            if (type === "" || type === "text") remember(url, this.responseText || "");
            else if (type === "json" && this.response) remember(url, JSON.stringify(this.response));
          } catch (err) {
          }
        });
        return originalSend.apply(this, arguments);
      };
    }
    async function fetchJson(url, timeout = 1e4) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
      try {
        const response = await fetch(url, { credentials: "include", signal: controller.signal });
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return await response.json();
      } finally {
        clearTimeout(timer);
      }
    }
    function normalizeUrl(url) {
      const text = String(url || "");
      if (!text) return "";
      return text.startsWith("//") ? `https:${text}` : text;
    }
    function usablePlayer(record, cid) {
      if (!record || !record.json || record.json.code !== 0) return null;
      if (cid && record.cid && String(record.cid) !== String(cid)) return null;
      return record.json.data || null;
    }
    function usableView(record, id) {
      if (!record || !record.json || record.json.code !== 0) return null;
      if (id.bvid && record.bvid && record.bvid !== id.bvid) return null;
      if (id.aid && record.aid && record.aid !== String(id.aid)) return null;
      return record.json.data || null;
    }
    function wait(ms) {
      return new Promise((resolve) => setTimeout(resolve, ms));
    }
    async function waitCaptured(kind, idOrCid, timeout = 3e3) {
      const deadline = Date.now() + timeout;
      for (; ; ) {
        const value = kind === "player" ? usablePlayer(captured.player, idOrCid) : usableView(captured.view, idOrCid);
        if (value) return value;
        if (Date.now() >= deadline) return null;
        await wait(250);
      }
    }
    async function resolveVideo() {
      const id = videoId();
      if (!id) throw new Error("当前页面不是视频页");
      const pageNum = pageNumber();
      const sources = [];
      let view = null;
      let viewFailed = false;
      const viewQuery = id.bvid ? `bvid=${encodeURIComponent(id.bvid)}` : `aid=${encodeURIComponent(id.aid)}`;
      try {
        const json = await fetchJson(`${VIEW_API}?${viewQuery}`);
        if (json && json.code === 0) {
          view = json.data;
          sources.push("view-api");
        } else {
          viewFailed = true;
        }
      } catch (err) {
        viewFailed = true;
      }
      if (!view && viewFailed) {
        view = await waitCaptured("view", id);
        if (view) sources.push("view-hook");
      }
      if (!view) throw new Error("无法获取视频信息，请刷新页面重试");
      const pages = Array.isArray(view.pages) ? view.pages : [];
      const current = pages[Math.min(pageNum, pages.length) - 1] || pages[0] || null;
      const cid = current ? current.cid : view.cid;
      const aid = view.aid;
      const bvid = view.bvid || id.bvid || "";
      const params = new URLSearchParams();
      if (bvid) params.set("bvid", bvid);
      if (aid) params.set("aid", String(aid));
      params.set("cid", String(cid));
      let player = null;
      let playerFailed = false;
      let playerCode = 0;
      let playerMessage = "";
      try {
        const json = await fetchJson(`${PLAYER_API}?${params.toString()}`);
        playerCode = json && Number(json.code);
        playerMessage = json && json.message || "";
        if (json && json.code === 0) {
          player = json.data;
          sources.push("player-api");
        } else if (playerCode !== -101) {
          playerFailed = true;
        }
      } catch (err) {
        playerFailed = true;
        playerMessage = String(err && err.message || err);
      }
      if (!player && playerFailed) {
        player = await waitCaptured("player", cid);
        if (player) sources.push("player-hook");
      }
      const subtitleNode = player && player.subtitle || null;
      const subtitles = (subtitleNode && subtitleNode.subtitles || []).map((item) => ({
        lan: String(item.lan || ""),
        label: String(item.lan_doc || item.lan || ""),
        url: normalizeUrl(item.subtitle_url)
      })).filter((item) => item.url);
      return {
        bvid,
        aid,
        cid,
        page: pageNum,
        title: String(view.title || ""),
        desc: String(view.desc || ""),
        duration: current && Number(current.duration) || Number(view.duration) || 0,
        pages: pages.map((item) => ({
          page: item.page,
          cid: item.cid,
          part: item.part,
          duration: item.duration
        })),
        login: {
          name: String(player && player.name || ""),
          mid: Number(player && player.login_mid || 0)
        },
        needLogin: Boolean(player && player.need_login_subtitle),
        prevent: Boolean(subtitleNode && subtitleNode.prevent_subtitle),
        subtitleCount: Number(subtitleNode && subtitleNode.count || 0),
        subtitles,
        playerCode: Number.isFinite(playerCode) ? playerCode : 0,
        playerMessage,
        sources
      };
    }
    function respond(requestId, payload) {
      try {
        window.postMessage({ source: RES_SOURCE, type: "video-resolved", requestId, ...payload }, "*");
      } catch (err) {
      }
    }
    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.source !== REQ_SOURCE || data.type !== "resolve-video") return;
      resolveVideo().then((info) => respond(data.requestId, { ok: true, data: info })).catch((err) => respond(data.requestId, { ok: false, error: String(err && err.message || err) }));
    });
    ["pushState", "replaceState"].forEach((name) => {
      const original = window.history[name];
      if (typeof original !== "function") return;
      window.history[name] = function() {
        const result = original.apply(this, arguments);
        try {
          window.dispatchEvent(new CustomEvent("bili-skip:locationchange"));
        } catch (err) {
        }
        return result;
      };
    });
    hookFetch();
    hookXhr();
  })();
})();
