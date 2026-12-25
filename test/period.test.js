'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { isDate, reportPeriod, startOfDate } = require('../functions/scheduled_report/period');

const iso = (ms) => new Date(ms).toISOString();
const period = (kind, timeZone, now, date) => reportPeriod({ kind, timeZone, nowMs: Date.parse(now), date });
const hours = (p) => (p.endMs - p.startMs) / 3600000;

test('a daily report covers the last complete local day', () => {
  // 01:00 on 5 March in Kolkata is still 4 March in UTC
  const p = period('daily', 'Asia/Kolkata', '2026-03-04T19:30:00Z');
  assert.equal(p.key, 'daily:2026-03-04');
  assert.equal(iso(p.startMs), '2026-03-03T18:30:00.000Z');
  assert.equal(iso(p.endMs), '2026-03-04T18:30:00.000Z');
});

test('the period changes exactly at local midnight', () => {
  assert.equal(period('daily', 'Asia/Kolkata', '2026-03-04T18:29:59.999Z').first, '2026-03-03');
  assert.equal(period('daily', 'Asia/Kolkata', '2026-03-04T18:30:00.000Z').first, '2026-03-04');
});

test('days when the clocks change have 23 or 25 hours', () => {
  assert.equal(hours(period('daily', 'America/New_York', '2026-03-09T12:00:00Z')), 23);
  assert.equal(hours(period('daily', 'America/New_York', '2026-11-02T12:00:00Z')), 25);
  assert.equal(hours(period('weekly', 'America/New_York', '2026-03-09T12:00:00Z')), 7 * 24 - 1);
});

test('works where midnight does not exist or happens twice, and at the far ends of UTC', () => {
  // Chile moves its clocks at midnight, so 6 September 2026 starts at 01:00 local time.
  assert.equal(iso(startOfDate('2026-09-06', 'America/Santiago')), '2026-09-06T04:00:00.000Z');
  assert.equal(iso(startOfDate('2026-01-01', 'Pacific/Kiritimati')), '2025-12-31T10:00:00.000Z');
  assert.equal(iso(startOfDate('2026-01-01', 'Pacific/Pago_Pago')), '2026-01-01T11:00:00.000Z');
  assert.equal(iso(startOfDate('2026-01-01', 'Asia/Kathmandu')), '2025-12-31T18:15:00.000Z');
});

test('periods next to each other share a boundary, with no gap and no overlap', () => {
  for (const timeZone of ['America/New_York', 'America/Santiago', 'Australia/Lord_Howe', 'UTC']) {
    let end;
    for (let day = Date.UTC(2026, 0, 2, 23); day < Date.UTC(2027, 0, 2); day += 86400000) {
      const p = reportPeriod({ kind: 'daily', timeZone, nowMs: day + 86400000, date: iso(day).slice(0, 10) });
      if (end !== undefined) assert.equal(p.startMs, end, `${timeZone} ${p.first}`);
      end = p.endMs;
    }
  }
});

test('a weekly report runs Monday to Sunday, across a new year', () => {
  const p = period('weekly', 'UTC', '2027-01-04T00:00:00Z'); // a Monday
  assert.deepEqual([p.first, p.last], ['2026-12-28', '2027-01-03']);
  assert.equal(period('weekly', 'UTC', '2027-01-03T23:59:59Z').first, '2026-12-21'); // still Sunday
});

test('a chosen date picks the period around it, but only if that is over', () => {
  assert.equal(period('weekly', 'UTC', '2026-06-30T00:00:00Z', '2026-06-17').first, '2026-06-15');
  assert.throws(() => period('daily', 'UTC', '2026-06-30T10:00:00Z', '2026-06-30'), /not over/);
  assert.throws(() => period('weekly', 'UTC', '2026-06-30T10:00:00Z', '2026-06-29'), /not over/);
});

test('checks dates', () => {
  assert.equal(isDate('2028-02-29'), true);
  for (const bad of ['2026-02-29', '2026-13-01', '2026-1-1', "2026-01-01' OR 1=1", 20260101, null]) assert.equal(isDate(bad), false);
});
