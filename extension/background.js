// Only these four read-only operations are available to the room content script.
const ROUTES = {
  room: ['https://api.live.bilibili.com/room/v1/Room/room_init', ['id']],
  login: ['https://api.bilibili.com/x/web-interface/nav', []],
  clock: ['https://api.live.bilibili.com/xlive/open-interface/v1/rtc/getTimestamp', []],
  prophets: ['https://api.live.bilibili.com/xlive/app-ucenter/v1/elden/get_by_user', ['anchor_id', 'uid', 'with_history']]
};

function requestUrl(message) {
  const route = Object.hasOwn(ROUTES, message?.operation) && ROUTES[message.operation];
  if (!route) throw new Error('接口操作无效');
  const params = message.params || {};
  if (typeof params !== 'object' || Array.isArray(params)) throw new Error('参数无效');
  if (Object.keys(params).some(key => !route[1].includes(key))) throw new Error('参数无效');
  const url = new URL(route[0]);
  for (const name of route[1]) {
    const value = String(params[name] ?? '');
    const valid = name === 'with_history' ? value === 'true'
      : name === 'uid' ? /^(0|[1-9]\d{0,19})$/.test(value) : /^[1-9]\d{0,19}$/.test(value);
    if (!valid) throw new Error('参数无效');
    url.searchParams.set(name, value);
  }
  return url.href;
}

function trustedSender(sender) {
  try {
    const url = new URL(sender.url);
    return sender.id === chrome.runtime.id && Number.isInteger(sender.tab?.id)
      && sender.frameId === 0 && url.origin === 'https://live.bilibili.com'
      && /^\/[1-9]\d*(?:\/|$)/.test(url.pathname);
  } catch { return false; }
}

chrome.runtime.onMessage.addListener((message, sender, respond) => {
  if (message?.type !== 'bili-prophecy:read') return;
  if (!trustedSender(sender)) { respond({ok: false, error: '请求来源无效'}); return; }
  let url;
  try { url = requestUrl(message); } catch (error) { respond({ok: false, error: error.message}); return; }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  fetch(url, {
    method: 'GET', credentials: 'include', redirect: 'error',
    headers: {Accept: 'application/json'}, signal: controller.signal
  }).then(async response => {
    if (!response.ok) throw new Error(`接口返回 HTTP ${response.status}`);
    const payload = await response.json();
    // Never forward raw response bodies or authenticated user profiles to the page.
    if (message.operation === 'login' && Number(payload.code) === 0) {
      const data = payload.data || {};
      payload.data = {isLogin: !!data.isLogin, mid: data.mid || 0};
    }
    respond({ok: true, status: response.status, payload});
  }).catch(error => respond({ok: false, error: error.name === 'AbortError' ? '请求超时' : '状态读取失败'}))
    .finally(() => clearTimeout(timer));
  return true;
});
