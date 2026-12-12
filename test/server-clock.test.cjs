const test = require('node:test');
const assert = require('node:assert/strict');
const official = require('../bilibili-live-prophecy-official.user.js');
const custom = require('../bilibili-live-prophecy.user.js');

const epoch = 1796496905022;
const question = { prophet: { prophet_status: 1, count_down_time: 1796496917, smh_spend: 5 } };

for (const [name, script] of [['official', official], ['custom', custom]]) {
  test(`${name}: the countdown ignores system clock skew and jumps`, async t => {
    let elapsed = 1000;
    let systemTime = epoch + 600000;
    t.mock.method(Date, 'now', () => systemTime);
    const clock = script.createServerClock(async () => {
      elapsed += 200;
      return { microtime: epoch, timestamp: Math.floor(epoch / 1000) };
    }, () => elapsed);

    assert.equal(clock.now(), null);
    assert.equal(script.summaryOf([question], clock.now()).label, '进行中');
    assert.equal(await clock.sync(), true);
    assert.equal(clock.now(), epoch + 100);
    assert.equal(script.summaryOf([question], clock.now()).label, '00:12');

    systemTime = epoch - 600000;
    elapsed += 3000;
    assert.equal(script.summaryOf([question], clock.now()).label, '00:09');
    elapsed += 9000;
    assert.equal(script.summaryOf([question], clock.now()).label, '未公布');
  });

  test(`${name}: a failed or malformed sample retries and preserves the last valid clock`, async () => {
    let elapsed = 0, samples = 0;
    const clock = script.createServerClock(async () => {
      samples++;
      if (samples === 1) throw new Error('offline');
      if (samples === 2) return { timestamp: 1796496905, microtime: 0 };
      return { timestamp: 0 };
    }, () => elapsed);

    const first = clock.sync(), concurrent = clock.sync(true);
    assert.equal(first, concurrent);
    assert.equal(await first, false);
    assert.equal(clock.now(), null);
    assert.equal(await clock.sync(), false);
    assert.equal(samples, 1);
    elapsed = 10000;
    assert.equal(await clock.sync(), true);
    assert.equal(clock.now(), 1796496905000);
    elapsed += 1000;
    assert.equal(await clock.sync(true), false);
    assert.equal(clock.now(), 1796496906000);
    assert.equal(samples, 3);
  });
}

test('custom: participation waits for calibration and list age uses monotonic elapsed time', t => {
  let systemTime = epoch;
  t.mock.method(Date, 'now', () => systemTime);
  const context = { uid: 1, anchorId: 2, balance: 10 };
  assert.match(custom.validateVote(question, 1, context, null), /同步服务器时间/);
  assert.equal(custom.validateVote(question, 1, context, epoch), '');
  assert.equal(custom.isListStale(null, 100), true);
  systemTime += 600000;
  assert.equal(custom.isListStale(100, 20100), false);
  systemTime -= 1200000;
  assert.equal(custom.isListStale(100, 20101), true);
});
