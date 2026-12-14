(() => {
  // src/options/index.js
  var $ = (id) => document.getElementById(id);
  var FIELDS = [
    "apiKey",
    "baseUrl",
    "adModel",
    "summaryModel",
    "autoSkip",
    "autoAnalyze",
    "durationFilter",
    "minMinutes",
    "maxMinutes"
  ];
  var DEFAULTS = {
    baseUrl: "https://api.deepseek.com/v1",
    adModel: "deepseek-v4-flash",
    summaryModel: "deepseek-v4-pro",
    minMinutes: 5,
    maxMinutes: 30
  };
  var minRange = $("min-minutes");
  var maxRange = $("max-minutes");
  function setRangeValues(minValue, maxValue) {
    let min = Math.round(Number(minValue));
    let max = Math.round(Number(maxValue));
    if (!Number.isFinite(min) || min < 0) min = 0;
    if (!Number.isFinite(max) || max <= 0) max = 180;
    min = Math.max(0, Math.min(180, min));
    max = Math.max(1, Math.min(180, max));
    if (min > max) min = max;
    minRange.value = String(min);
    maxRange.value = String(max);
    updateDualRange();
  }
  function updateDualRange() {
    const min = Number(minRange.value) || 0;
    const max = Number(maxRange.value) || 180;
    const minText = min === 0 ? "不限" : `${min} 分钟`;
    const maxText = max >= 180 ? "不限" : `${max} 分钟`;
    $("range-label").textContent = min === 0 && max >= 180 ? "不限" : `${minText} – ${maxText}`;
    $("range-fill").style.left = `${min / 180 * 100}%`;
    $("range-fill").style.width = `${Math.max(0, (max - min) / 180 * 100)}%`;
    const invalid = max < 180 && min >= max;
    const hint = $("range-hint");
    hint.textContent = invalid ? "最短时长必须小于最长时长" : "拖动两个圆点选择范围；最左端表示不限制最短，最右端表示不限制最长。时长过滤只决定是否自动调用模型，已有缓存仍会自动跳过。";
    hint.classList.toggle("error", invalid);
  }
  function bringToFront(input) {
    minRange.style.zIndex = input === minRange ? "5" : "3";
    maxRange.style.zIndex = input === maxRange ? "5" : "3";
  }
  minRange.style.zIndex = "4";
  maxRange.style.zIndex = "3";
  minRange.addEventListener("pointerdown", () => bringToFront(minRange));
  maxRange.addEventListener("pointerdown", () => bringToFront(maxRange));
  minRange.addEventListener("input", () => {
    const min = Number(minRange.value);
    const max = Number(maxRange.value);
    if (min >= max && max < 180) {
      maxRange.value = String(Math.min(180, min + 1));
    }
    updateDualRange();
  });
  maxRange.addEventListener("input", () => {
    const min = Number(minRange.value);
    const max = Number(maxRange.value);
    if (max <= min && max < 180) {
      minRange.value = String(Math.max(0, max - 1));
    }
    updateDualRange();
  });
  chrome.storage.local.get(FIELDS, (items = {}) => {
    $("key").value = items.apiKey || "";
    $("base").value = items.baseUrl || DEFAULTS.baseUrl;
    $("ad-model").value = items.adModel || DEFAULTS.adModel;
    $("sum-model").value = items.summaryModel || DEFAULTS.summaryModel;
    $("auto-skip").checked = items.autoSkip !== false;
    $("auto-analyze").checked = items.autoAnalyze !== false;
    $("duration-filter").checked = items.durationFilter !== false;
    setRangeValues(
      items.minMinutes === void 0 ? DEFAULTS.minMinutes : items.minMinutes,
      items.maxMinutes === void 0 ? DEFAULTS.maxMinutes : items.maxMinutes
    );
  });
  function flash(text, ok = true) {
    const status = $("status");
    status.textContent = text;
    status.className = ok ? "" : "error";
    setTimeout(() => {
      status.textContent = "";
      status.className = "";
    }, 2600);
  }
  $("save").addEventListener("click", () => {
    const baseUrl = $("base").value.trim();
    let origin = "";
    try {
      const url = new URL(baseUrl);
      if (url.protocol !== "https:") {
        flash("Base URL 必须使用 https", false);
        return;
      }
      origin = `${url.origin}/*`;
    } catch (err) {
      flash("Base URL 格式不正确", false);
      return;
    }
    const minMinutes = Number(minRange.value) || 0;
    const maxRaw = Number(maxRange.value) || 180;
    const maxMinutes = maxRaw >= 180 ? 0 : maxRaw;
    if (minMinutes > 0 && maxMinutes > 0 && minMinutes >= maxMinutes) {
      flash("最短时长必须小于最长时长", false);
      return;
    }
    const persist = (message, ok) => {
      chrome.storage.local.set(
        {
          apiKey: $("key").value.trim(),
          baseUrl,
          adModel: $("ad-model").value.trim(),
          summaryModel: $("sum-model").value.trim(),
          autoSkip: $("auto-skip").checked,
          autoAnalyze: $("auto-analyze").checked,
          durationFilter: $("duration-filter").checked,
          minMinutes,
          maxMinutes
        },
        () => flash(message, ok)
      );
    };
    chrome.permissions.contains({ origins: [origin] }, (granted) => {
      if (granted) {
        persist("已保存", true);
        return;
      }
      chrome.permissions.request({ origins: [origin] }, (approved) => {
        persist(
          approved ? "已保存" : "已保存，但未授权该域名，AI 请求可能失败",
          Boolean(approved)
        );
      });
    });
  });
})();
