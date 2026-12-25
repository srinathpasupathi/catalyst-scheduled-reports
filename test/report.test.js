'use strict';

const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const { startFake } = require('./fake-catalyst');
const schema = require('./schema');
const openCatalyst = require('../functions/scheduled_report/catalyst');
const { runReport } = require('../functions/scheduled_report/report');
const { readSettings } = require('../functions/scheduled_report/settings');
const { makeSummary, money, render } = require('../functions/scheduled_report/summary');
const job = require('../functions/scheduled_report');

const ENV = {
  REPORT_PERIOD: 'daily', REPORT_TIMEZONE: 'UTC', REPORT_FROM: 'reports@example.com',
  REPORT_TO: 'a@example.com, b@example.com', REPORT_CURRENCY: 'INR', DRY_RUN: ''
};
const NOW = Date.parse('2026-06-02T06:00:00Z');
const DAY_START = Date.parse('2026-06-01T00:00:00Z');
let fake, mails, mailAnswer, runs = 0;

before(async () => { fake = await startFake(schema); });
after(() => fake.stop());
beforeEach(() => {
  fake.tables.SalesEvents = [];
  fake.tables.ReportRuns = [];
  fake.before = fake.after = null;
  mails = [];
  mailAnswer = () => [200, { isAsync: false }];
  fake.reply = (call) => {
    if (call.path !== '/email/send') return undefined;
    mails.push(call.raw);
    return mailAnswer();
  };
});

let nextId = 1000;
const sale = (offset, cents = 100, category = 'Books') => fake.tables.SalesEvents.push({
  ROWID: String(nextId++), occurred_at: String(DAY_START + offset), amount_cents: String(cents), category
});
const start = async (options = {}, params = {}) => {
  const { store, sendMail } = await openCatalyst({ catalystHeaders: fake.catalystHeaders });
  return runReport({
    settings: readSettings(ENV, params), store, sendMail, runId: `run-${runs++}`, now: () => NOW,
    remainingMs: () => 600000, log: () => {}, ...options
  });
};
const theRun = () => fake.tables.ReportRuns[0];
const isMail = (call) => call.path === '/email/send';

test('sends one email with the totals, through the real Mail package', async () => {
  sale(0, 123456);
  sale(5, 50, 'Toys');
  sale(-1, 999999); // the day before
  sale(86400000, 999999); // the day after
  assert.equal((await start()).outcome, 'sent');
  assert.equal(mails.length, 1);
  assert.match(mails[0], /name="to_email"\r\n[^]*?a@example\.com,b@example\.com/);
  assert.match(mails[0], /name="html_mode"\r\n[^]*?true/);
  assert.match(mails[0], /Sales 2026-06-01: INR 1,235\.06/);
  assert.equal(theRun().status, 'sent');
  assert.equal(theRun().row_count, '2');
});

test('reads every page past the 300-row limit', async () => {
  for (let i = 0; i < 901; i++) sale(i);
  await start();
  assert.match(mails[0], /INR 901\.00/);
  const pages = fake.calls.filter((c) => c.raw.includes('FROM SalesEvents') && c.raw.includes('LIMIT 1, 300'));
  assert.ok(pages.length >= 5);
});

test('rows added while it reads do not make it count anything twice', async () => {
  for (let i = 0; i < 600; i++) sale(i);
  let pages = 0;
  fake.after = (call) => { if (call.raw.includes('FROM SalesEvents') && ++pages === 1) sale(1); };
  const result = await start({}, { dry_run: 'true' });
  assert.match(result.email.subject, /INR 601\.00/);
});

test('a second run for the same period sends nothing', async () => {
  await start();
  const again = await start();
  assert.deepEqual([again.outcome, again.ok], ['already_sent', true]);
  assert.equal(mails.length, 1);
});

test('runs that overlap send one email between them', async () => {
  sale(1);
  const results = await Promise.all(Array.from({ length: 20 }, () => start()));
  assert.equal(mails.length, 1);
  assert.equal(results.filter((r) => r.outcome === 'sent').length, 1);
});

test('another period, or weekly next to daily, has its own send', async () => {
  await start();
  await start({}, { date: '2026-05-30' });
  await start({}, { period: 'weekly' });
  assert.deepEqual(fake.tables.ReportRuns.map((r) => r.period_key), ['daily:2026-06-01', 'daily:2026-05-30', 'weekly:2026-05-25']);
  assert.equal(mails.length, 3);
});

test('when Mail refuses, the period is free again and a retry sends it', async () => {
  mailAnswer = () => [400, 'Sender is not verified'];
  assert.deepEqual(await start(), { outcome: 'refused', ok: false });
  assert.equal(fake.tables.ReportRuns.length, 0);
  mailAnswer = () => [200, {}];
  assert.equal((await start()).outcome, 'sent');
});

test('when Mail accepts but the answer is lost, no later run sends it again', async () => {
  fake.after = (call) => (isMail(call) ? 'drop' : undefined);
  assert.equal((await start()).outcome, 'in_doubt');
  // The SDK sends the request again after a broken connection, so this one run can deliver up to 3 copies.
  assert.equal(mails.length, 3);
  assert.equal(theRun().status, 'sending');
  fake.after = null;
  assert.deepEqual(await start(), { outcome: 'in_doubt', ok: false });
  assert.equal(mails.length, 3); // no more after the first run
});

test('the email keeps accents and quotes from the table', async () => {
  sale(1, 100, 'Café "Ü" 日本');
  await start();
  assert.ok(mails[0].includes('Café &#34;Ü&#34; 日本'));
});

test('a 500 from Mail is treated as unknown, not as refused', async () => {
  mailAnswer = () => [500, 'Internal error'];
  assert.equal((await start()).outcome, 'in_doubt');
  assert.equal(fake.tables.ReportRuns.length, 1);
});

test('a sent email that cannot be recorded is not sent again', async () => {
  fake.before = (call) => (call.method === 'PATCH' ? 'drop' : undefined);
  assert.equal((await start()).outcome, 'sent_not_recorded');
  fake.before = null;
  assert.equal((await start()).outcome, 'in_doubt');
  assert.equal(mails.length, 1);
});

test('a claim that fails as a duplicate of itself is recognised as our own', async () => {
  // The first insert works but its reply is lost. The SDK sends it again, and that one is refused as a duplicate.
  let inserts = 0;
  fake.after = (call) => (call.method === 'POST' && call.path.includes('ReportRuns') && ++inserts === 1 ? 'drop' : undefined);
  assert.equal((await start()).outcome, 'sent');
  assert.equal(inserts, 2);
  assert.equal(mails.length, 1);
});

test('sends nothing when it cannot claim or cannot read', async () => {
  fake.before = (call) => (call.path.includes('/table/ReportRuns') ? 'drop' : undefined);
  await assert.rejects(start());
  fake.before = (call) => (call.raw.includes('FROM SalesEvents') ? 'drop' : undefined);
  await assert.rejects(start());
  assert.equal(mails.length, 0);
});

test('stops before the claim when time runs short, instead of sending half a report', async () => {
  for (let i = 0; i < 400; i++) sale(i);
  let left = 120000;
  await assert.rejects(start({ remainingMs: () => (left -= 40000) }), /Not enough time/);
  assert.equal(mails.length, 0);
  assert.equal(fake.tables.ReportRuns.length, 0);
});

test('a dry run writes nothing and sends nothing, and the real run still works after it', async () => {
  sale(1);
  const result = await start({}, { dry_run: 'true' });
  assert.equal(result.outcome, 'dry_run');
  assert.match(result.email.html, /Books/);
  assert.equal(mails.length, 0);
  assert.equal(fake.tables.ReportRuns.length, 0);
  assert.equal((await start()).outcome, 'sent');
});

test('escapes names from the table, and an empty period still gets a report', () => {
  const period = { first: '2026-06-01', last: '2026-06-01', timeZone: 'UTC' };
  const summary = makeSummary();
  summary.add({ category: '<img src=x onerror="a">', amount_cents: '1' });
  const { html } = render({ period, summary: summary.result(), currency: '' });
  assert.ok(!html.includes('<img'));
  assert.match(render({ period, summary: makeSummary().result(), currency: '' }).html, /No sales/);
});

test('money stays exact, also when it is negative or very large', () => {
  assert.equal(money(0n), '0.00');
  assert.equal(money(-5n), '-0.05');
  assert.equal(money(900719925474099312n), '9,007,199,254,740,993.12');
});

test('checks its settings, and never guesses at dry_run', () => {
  assert.equal(readSettings({ ...ENV, DRY_RUN: 'true' }, {}).dryRun, true);
  assert.equal(readSettings({ ...ENV, DRY_RUN: 'true' }, { dry_run: 'false' }).dryRun, false);
  for (const [env, params] of [
    [{ DRY_RUN: 'yes' }, {}], [{}, { dry_run: 'True ' }], [{ REPORT_PERIOD: 'monthly' }, {}], [{ REPORT_TIMEZONE: 'Mars/Base' }, {}],
    [{ REPORT_TIMEZONE: '' }, {}], [{ REPORT_FROM: 'nobody' }, {}], [{ REPORT_TO: '' }, {}], [{ REPORT_TO: 'a@example.com\r\nBcc: b@example.com' }, {}],
    [{ REPORT_TO: Array(11).fill('a@example.com').join() }, {}], [{ REPORT_CURRENCY: '<b>' }, {}], [{}, { date: '2026-02-30' }]
  ]) assert.throws(() => readSettings({ ...ENV, ...env }, params), Error, JSON.stringify([env, params]));
});

test('the job function closes with success or failure', async (t) => {
  t.mock.method(console, 'log', () => {});
  t.mock.method(console, 'error', () => {});
  const runJob = async (env, time = '600000') => {
    Object.assign(process.env, ENV, env);
    const ended = [];
    await job({ getAllJobParams: () => ({}) }, {
      catalystHeaders: fake.catalystHeaders, getRemainingExecutionTimeMs: () => time,
      closeWithSuccess: () => ended.push('success'), closeWithFailure: () => ended.push('failure')
    });
    return ended;
  };
  assert.deepEqual(await runJob({ REPORT_TO: 'x' }), ['failure']);
  assert.deepEqual(await runJob({}, 'unknown'), ['failure']);
  assert.equal(mails.length, 0);
  assert.deepEqual(await runJob({}), ['success']);
  assert.equal(mails.length, 1);
});
