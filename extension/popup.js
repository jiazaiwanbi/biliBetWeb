'use strict';
document.getElementById('version').textContent = `v${chrome.runtime.getManifest().version}`;
const status = document.getElementById('status');
let roomTab;
async function send(command) {
  return chrome.tabs.sendMessage(roomTab, {type: 'bili-prophecy:command', command}, {frameId: 0});
}
async function initialize() {
  try {
    const [tab] = await chrome.tabs.query({active: true, currentWindow: true});
    const url = new URL(tab?.url || 'about:blank');
    if (url.origin !== 'https://live.bilibili.com' || !/^\/[1-9]\d*(?:\/|$)/.test(url.pathname)) {
      status.textContent = '打开一个哔哩哔哩直播间后即可使用。'; return;
    }
    roomTab = tab.id;
    const result = await send('status');
    if (!result?.ok) throw new Error('Unavailable');
    status.textContent = result.available ? result.label || '预言已就绪。' : '当前没有预言记录；有记录时自动显示入口。';
    document.querySelectorAll('button').forEach(button => {
      button.disabled = false;
      button.addEventListener('click', async () => {
        button.disabled = true;
        try { if (!(await send(button.dataset.command))?.ok) throw new Error('Unavailable'); window.close(); }
        catch { status.textContent = '请刷新直播间后再试。'; button.disabled = false; }
      });
    });
  } catch { status.textContent = '扩展已安装，请刷新直播间后使用。'; }
}
void initialize();
