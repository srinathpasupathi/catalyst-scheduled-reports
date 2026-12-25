'use strict';

const { isDate } = require('./period');

const EMAIL = /^[^\s@,<>"']+@[^\s@,<>"']+\.[^\s@,<>"']+$/;

function flag(name, value) {
  if (value === undefined || value === null || value === '') return undefined;
  if (value === true || value === 'true') return true;
  if (value === false || value === 'false') return false;
  // Guessing here could send a real email that was meant to be a dry run.
  throw new Error(`${name} must be true or false`);
}

// Job parameters win over environment variables, so you can run one report by hand without a new deploy.
function readSettings(env, params) {
  const kind = params.period || env.REPORT_PERIOD;
  if (kind !== 'daily' && kind !== 'weekly') throw new Error('REPORT_PERIOD must be daily or weekly');

  const timeZone = env.REPORT_TIMEZONE;
  if (!timeZone) throw new Error('REPORT_TIMEZONE is not set');
  try { new Intl.DateTimeFormat('en-US', { timeZone }); } catch { throw new Error('REPORT_TIMEZONE is not a known time zone'); }

  const date = params.date || undefined;
  if (date !== undefined && !isDate(date)) throw new Error('date must look like 2026-01-31');

  const from = String(env.REPORT_FROM || '').trim();
  if (!EMAIL.test(from)) throw new Error('REPORT_FROM is not an email address');
  const to = String(env.REPORT_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  // Catalyst Mail takes up to 10 addresses in To.
  if (!to.length || to.length > 10 || !to.every((s) => EMAIL.test(s))) throw new Error('REPORT_TO must be 1 to 10 email addresses');

  const currency = env.REPORT_CURRENCY || '';
  if (!/^[A-Z]{0,3}$/.test(currency)) throw new Error('REPORT_CURRENCY must be a three-letter code');

  const dryRun = flag('dry_run', params.dry_run) ?? flag('DRY_RUN', env.DRY_RUN) ?? false;
  return { kind, timeZone, date, from, to, currency, dryRun };
}

module.exports = { readSettings };
