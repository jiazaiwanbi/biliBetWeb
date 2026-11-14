// Build-time wrapper around the official userscript. Runs in the isolated world.
(async () => {
  'use strict';
  if (window.top !== window.self || !/^\/[1-9]\d*(?:\/|$)/.test(location.pathname)) return;
  let settings;
  try { settings = await chrome.storage.local.get(null); } catch { settings = {}; }
  const menus = new Map();
  const POSITION_KEYS = ['launcher-position-windowed-v2', 'launcher-position-fullscreen-v2'];
  const GM_getValue = (key, fallback) => Object.hasOwn(settings, key) ? settings[key] : fallback;
  const GM_setValue = (key, value) => {
    if (!POSITION_KEYS.includes(key)) return;
    settings[key] = value;
    void chrome.storage.local.set({[key]: value}).catch(() => {});
  };
  const GM_registerMenuCommand = (label, callback) => menus.set(label, callback);
  const ROUTES = new Map([
    ['https://api.live.bilibili.com/room/v1/Room/room_init', 'room'],
    ['https://api.bilibili.com/x/web-interface/nav', 'login'],
    ['https://api.live.bilibili.com/xlive/open-interface/v1/rtc/getTimestamp', 'clock'],
    ['https://api.live.bilibili.com/xlive/app-ucenter/v1/elden/get_by_user', 'prophets']
  ]);
  const GM_xmlhttpRequest = details => {
    let cancelled = false;
    Promise.resolve().then(async () => {
      const url = new URL(details.url);
      const operation = ROUTES.get(url.origin + url.pathname);
      if (details.method !== 'GET' || !operation || url.username || url.password || url.hash) throw new Error('接口无效');
      const result = await chrome.runtime.sendMessage({type: 'bili-prophecy:read', operation, params: Object.fromEntries(url.searchParams)});
      if (cancelled) return;
      if (!result?.ok) throw new Error(result?.error || '状态读取失败');
      details.onload?.({status: result.status, response: result.payload});
    }).catch(() => { if (!cancelled) details.onerror?.(); });
    return {abort() { cancelled = true; details.onabort?.(); }};
  };
  chrome.runtime.onMessage.addListener((message, sender, respond) => {
    if (sender.id !== chrome.runtime.id || sender.tab || message?.type !== 'bili-prophecy:command') return;
    if (message.command === 'status') {
      const launcher = document.getElementById('bili-prophecy-official')?.shadowRoot?.querySelector('.launcher');
      respond({ok: true, available: !!launcher && !launcher.hidden, label: launcher?.title?.split('\n')[0] || ''});
      return;
    }
    const labels = {open: '打开官方直播预言', reload: '重新加载官方预言页面', reset: '重置当前模式图标位置'};
    const callback = Object.hasOwn(labels, message.command) && menus.get(labels[message.command]);
    if (!callback) { respond({ok: false}); return; }
    callback(); respond({ok: true});
  });
  /* OFFICIAL_CORE */
})();
