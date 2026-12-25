'use strict';

const DAY = 24 * 60 * 60 * 1000;

function localDate(ms, timeZone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone, calendar: 'gregory', numberingSystem: 'latn', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(ms).map((part) => [part.type, part.value]));
  return `${parts.year}-${parts.month}-${parts.day}`;
}

function addDays(date, days) {
  return new Date(Date.parse(date + 'T00:00:00Z') + days * DAY).toISOString().slice(0, 10);
}

// 0 is Monday
const weekday = (date) => (new Date(date + 'T00:00:00Z').getUTCDay() + 6) % 7;

// The first moment of a local date, in epoch milliseconds. It searches for the moment the date changes instead of
// adding hours, so it is right on days with 23 or 25 hours and in places where midnight does not exist that day.
function startOfDate(date, timeZone) {
  const utcMidnight = Date.parse(date + 'T00:00:00Z') / 1000;
  let before = utcMidnight - 36 * 3600; // every time zone is within 14 hours of UTC, so this is too early
  let after = utcMidnight + 36 * 3600; // and this is too late
  while (after - before > 1) {
    const middle = Math.floor((before + after) / 2);
    if (localDate(middle * 1000, timeZone) < date) before = middle; else after = middle;
  }
  return after * 1000;
}

function isDate(value) {
  if (typeof value !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(value)) return false;
  const ms = Date.parse(value + 'T00:00:00Z');
  return Number.isFinite(ms) && new Date(ms).toISOString().slice(0, 10) === value;
}

// The last complete day or Monday-to-Sunday week before now, or the one that contains `date`.
function reportPeriod({ kind, timeZone, nowMs, date }) {
  const today = localDate(nowMs, timeZone);
  const length = kind === 'weekly' ? 7 : 1;
  const firstDay = (day) => (kind === 'weekly' ? addDays(day, -weekday(day)) : day);
  const first = date ? firstDay(date) : addDays(firstDay(today), -length);
  const end = addDays(first, length);
  if (end > today) throw new Error(`The ${kind} period starting ${first} is not over yet`);
  return {
    key: `${kind}:${first}`,
    kind,
    timeZone,
    first,
    last: addDays(end, -1),
    startMs: startOfDate(first, timeZone),
    endMs: startOfDate(end, timeZone) // not included in the period
  };
}

module.exports = { reportPeriod, startOfDate, isDate };
