const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const vm = require('node:vm');
const crypto = require('node:crypto');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');

async function worker(fetchImpl) {
  let listener;
  const context = vm.createContext({URL, AbortController, fetch: fetchImpl, setTimeout: () => 1, clearTimeout() {},
    chrome: {runtime: {id: 'test-extension', onMessage: {addListener(fn) { listener = fn; }}}}});
  vm.runInContext(await fs.readFile(path.join(root, 'extension/background.js'), 'utf8'), context);
  const sender = {id: 'test-extension', tab: {id: 3}, frameId: 0, url: 'https://live.bilibili.com/1774678'};
  return (message, customSender = sender) => new Promise(resolve => listener({type: 'bili-prophecy:read', ...message}, customSender, resolve));
}

test('extension worker allows only the four specified GET reads with browser credentials', async () => {
  const calls = [];
  const send = await worker(async (url, options) => {
    calls.push({url: new URL(url), options}); return {ok: true, status: 200, json: async () => ({code: 0, data: {value: 1}})};
  });
  for (const [operation, params] of [['room', {id: '1774678'}], ['login', {}], ['clock', {}], ['prophets', {anchor_id: '26607148', uid: '0', with_history: 'true'}]]) {
    assert.equal((await send({operation, params})).ok, true);
  }
  assert.equal(calls.length, 4);
  assert.deepEqual(calls.map(call => call.url.hostname), ['api.live.bilibili.com', 'api.bilibili.com', 'api.live.bilibili.com', 'api.live.bilibili.com']);
  for (const {options} of calls) { assert.equal(options.method, 'GET'); assert.equal(options.credentials, 'include'); assert.equal(options.redirect, 'error'); }
});

test('worker rejects arbitrary targets, submissions, malformed params, frames and forged senders', async () => {
  let calls = 0;
  const send = await worker(async () => { calls++; throw new Error('Must not fetch'); });
  for (const message of [
    {operation: 'https://evil.example'}, {operation: '__proto__'}, {operation: 'user_join'},
    {operation: 'room', params: {id: '1&url=https://evil.example'}}, {operation: 'room', params: {id: '1', extra: '2'}},
    {operation: 'room', params: {id: '0'}}, {operation: 'room', params: []},
    {operation: 'prophets', params: {anchor_id: '1', uid: '0', with_history: 'false'}}
  ]) assert.equal((await send(message)).ok, false);
  const base = {id: 'test-extension', tab: {id: 3}, frameId: 0, url: 'https://live.bilibili.com/1774678'};
  for (const sender of [{...base, id: 'other'}, {...base, frameId: 1}, {...base, tab: undefined}, {...base, url: 'https://evil.example/1774678'}, {...base, url: 'https://live.bilibili.com/p/html/live-app-guessing-game/index.html'}]) {
    assert.equal((await send({operation: 'clock'}, sender)).ok, false);
  }
  assert.equal(calls, 0);
});

test('worker limits login data and reports transport failure without raw response data', async () => {
  const send = await worker(async () => ({ok: true, status: 200, json: async () => ({code: 0, data: {isLogin: true, mid: 17, uname: 'private', secret: 'private'}})}));
  assert.deepEqual(JSON.parse(JSON.stringify((await send({operation: 'login'})).payload.data)), {isLogin: true, mid: 17});
  const fail = await worker(async () => { throw new Error('sensitive response'); });
  const result = await fail({operation: 'clock'});
  assert.equal(result.ok, false); assert.equal(result.error, '状态读取失败');
});

test('isolated storage bridge persists distinct fullscreen and windowed positions', async () => {
  const writes = [], settings = {'launcher-position-windowed-v2': {x: 30, y: 40}};
  let listener;
  const context = vm.createContext({window: {}, location: {pathname: '/1774678'}, URL, Map, Object, Promise,
    chrome: {storage: {local: {get: async () => settings, set: async value => writes.push(value)}}, runtime: {id: 'ext', onMessage: {addListener(fn) {listener = fn;}}}},
    document: {getElementById() {return null;}}});
  context.window.top = context.window; context.window.self = context.window;
  const bridge = (await fs.readFile(path.join(root, 'extension/bridge.js'), 'utf8')).replace('  /* OFFICIAL_CORE */', 'globalThis.bridgeTest = {GM_getValue, GM_setValue};');
  await vm.runInContext(bridge, context);
  assert.equal(context.bridgeTest.GM_getValue('launcher-position-windowed-v2').x, 30);
  context.bridgeTest.GM_setValue('launcher-position-fullscreen-v2', {x: 900, y: 100});
  context.bridgeTest.GM_setValue('launcher-position-windowed-v2', {x: 70, y: 80});
  context.bridgeTest.GM_setValue('unrelated', 'forbidden');
  assert.equal(writes.length, 2);
  assert.equal(context.bridgeTest.GM_getValue('launcher-position-fullscreen-v2').x, 900);
  assert.equal(context.bridgeTest.GM_getValue('launcher-position-windowed-v2').x, 70);
  let response;
  listener({type: 'bili-prophecy:command', command: 'status'}, {id: 'ext'}, r => {response = r;});
  assert.equal(response.available, false);
});

test('extension build splits isolated UI and packaged official MAIN-world adapter', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'bili-extension-test-'));
  t.after(() => fs.rm(dir, {recursive: true, force: true}));
  const {buildExtension} = await import('../tools/build-extension.mjs');
  const built = await buildExtension(dir);
  assert.equal(built.manifest.manifest_version, 3);
  assert.deepEqual(built.manifest.permissions, ['storage']);
  assert.equal(built.manifest.content_scripts[1].world, 'MAIN');
  assert.equal(built.manifest.content_scripts[1].all_frames, true);
  const content = await fs.readFile(path.join(dir, 'content.js'), 'utf8');
  assert.ok(content.includes('launcher.hidden = !state.ready || state.items.length === 0'));
  assert.ok(!content.includes('连接异常'));
  assert.ok(!content.includes('script.textContent'));
  assert.ok(!content.includes('desktopDialogs.toString'));
  for (const [name, bytes] of built.files) {
    assert.ok(!/\.(?:pem|key|har|mitm)$/.test(name));
    if (name.endsWith('.js')) new vm.Script(bytes.toString(), {filename: name});
    if (name.endsWith('.png')) {
      const size = Number(path.basename(name, '.png'));
      assert.equal(bytes.readUInt32BE(16), size); assert.equal(bytes.readUInt32BE(20), size);
    }
  }
});

test('CRX3 developer proof validates independently, matches extension ID, and fails after tampering', async () => {
  const {crx3, zip, extensionId} = await import('../tools/extension-binary.mjs');
  const {privateKey, publicKey} = crypto.generateKeyPairSync('rsa', {modulusLength: 2048});
  const archive = zip([['manifest.json', Buffer.from('{"manifest_version":3}')]]);
  const packed = crx3(archive, privateKey);
  assert.equal(packed.toString('ascii', 0, 4), 'Cr24'); assert.equal(packed.readUInt32LE(4), 3);
  const parse = bytes => {
    const fields = new Map(); let offset = 0;
    function read() { let result = 0, shift = 0, byte; do { byte = bytes[offset++]; result |= (byte & 127) << shift; shift += 7; } while (byte & 128); return result; }
    while (offset < bytes.length) {const tag = read(); assert.equal(tag & 7, 2); const length = read(); fields.set(tag >>> 3, bytes.subarray(offset, offset + length)); offset += length;}
    return fields;
  };
  const headerEnd = 12 + packed.readUInt32LE(8), header = parse(packed.subarray(12, headerEnd)), proof = parse(header.get(2));
  const signed = header.get(10000), idBytes = parse(signed).get(1), key = proof.get(1);
  assert.deepEqual(key, publicKey.export({type: 'spki', format: 'der'}));
  assert.deepEqual(idBytes, crypto.createHash('sha256').update(key).digest().subarray(0, 16));
  assert.equal(extensionId(key), [...idBytes].flatMap(byte => [byte >> 4, byte & 15]).map(n => String.fromCharCode(97 + n)).join(''));
  const length = Buffer.alloc(4); length.writeUInt32LE(signed.length);
  const payload = Buffer.concat([Buffer.from('CRX3 SignedData\0'), length, signed, packed.subarray(headerEnd)]);
  assert.equal(crypto.verify('RSA-SHA256', payload, publicKey, proof.get(2)), true);
  payload[payload.length - 1] ^= 1;
  assert.equal(crypto.verify('RSA-SHA256', payload, publicKey, proof.get(2)), false);
  assert.deepEqual(packed.subarray(headerEnd), archive);
  assert.equal(zlib.inflateRawSync(archive.subarray(30 + archive.readUInt16LE(26), 30 + archive.readUInt16LE(26) + archive.readUInt32LE(18))).toString(), '{"manifest_version":3}');
});
