'use strict';

const { reportPeriod } = require('./period');
const { makeSummary, render } = require('./summary');

// The most rows one ZCQL SELECT returns.
const PAGE = 300;
// Keep this much time for the claim and the email.
const RESERVE_MS = 60 * 1000;

async function summarise({ store, period, remainingMs }) {
  const summary = makeSummary();
  let after = '0';
  // Continue after the last ROWID instead of using an offset, so rows added meanwhile cannot shift the pages.
  // Stop at an empty page, not a short one, so nothing depends on how full a page is.
  for (;;) {
    if (remainingMs() < RESERVE_MS) throw new Error('Not enough time left to read every row. Nothing was sent');
    const rows = await store.salesPage({ startMs: period.startMs, endMs: period.endMs, after, limit: PAGE });
    if (!rows.length) return summary.result();
    rows.forEach(summary.add);
    after = rows[rows.length - 1].id;
  }
}

// Returns { outcome, ok }. ok is false when a person needs to look at it.
async function runReport({ settings, store, sendMail, runId, now, remainingMs, log }) {
  const period = reportPeriod({ ...settings, nowMs: now() });

  if (!settings.dryRun) {
    // Saves reading the table when there is nothing to do. The claim below is what actually prevents a second send.
    const earlier = await store.getRun(period.key);
    if (earlier) return already(earlier, period, log);
  }

  const summary = await summarise({ store, period, remainingMs });
  const email = render({ period, summary, currency: settings.currency });

  if (settings.dryRun) {
    log(`Dry run for ${period.key}. ${summary.count} rows. Subject: ${email.subject}`);
    return { outcome: 'dry_run', ok: true, email };
  }

  const claim = await store.claimRun({ key: period.key, runId, now: now(), rowCount: summary.count });
  if (!claim.won) return already(claim.run, period, log);

  try {
    await sendMail({ from: settings.from, to: settings.to, ...email });
  } catch (err) {
    if (isRefusal(err)) {
      // Mail said no. Give the period back so that a later run can send it.
      await store.releaseRun(claim.id);
      log(`Mail refused the report for ${period.key}`, err.code, err.message);
      return { outcome: 'refused', ok: false };
    }
    // The email may or may not have gone out. Keep the claim, because sending again could send it twice.
    log(`No clear answer from Mail for ${period.key}. Check whether it arrived, then see the README`, err && err.code, err && err.message);
    return { outcome: 'in_doubt', ok: false };
  }

  try {
    await store.markSent({ id: claim.id, now: now() });
  } catch (err) {
    log(`Sent ${period.key}, but could not record it. It will not be sent again`, err && err.code, err && err.message);
    return { outcome: 'sent_not_recorded', ok: false };
  }
  log(`Sent ${period.key} with ${summary.count} rows`);
  return { outcome: 'sent', ok: true };
}

function already(run, period, log) {
  if (run.status === 'sent') {
    log(`${period.key} was already sent`);
    return { outcome: 'already_sent', ok: true };
  }
  log(`${period.key} was claimed by another run that has not finished. Not sending it again`);
  return { outcome: 'in_doubt', ok: false };
}

// The SDK rejects with a plain { statusCode, code, message } when Catalyst answered with an error, and with an Error
// when the connection failed. Those Errors can also say statusCode 400, so the number alone is not enough.
function isRefusal(err) {
  return !(err instanceof Error) && Boolean(err) && err.statusCode >= 400 && err.statusCode < 500 && err.statusCode !== 408;
}

module.exports = { runReport, isRefusal };
