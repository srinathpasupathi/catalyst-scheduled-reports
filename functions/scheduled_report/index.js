'use strict';

const { randomUUID } = require('crypto');
const openCatalyst = require('./catalyst');
const { runReport } = require('./report');
const { readSettings } = require('./settings');

module.exports = async (jobRequest, context) => {
  try {
    const settings = readSettings(process.env, jobRequest.getAllJobParams() || {});
    const { store, sendMail } = await openCatalyst(context);
    const result = await runReport({
      settings,
      store,
      sendMail,
      runId: randomUUID(),
      now: Date.now,
      remainingMs: () => {
        const ms = Number(context.getRemainingExecutionTimeMs());
        if (!Number.isFinite(ms)) throw new Error('Could not read the remaining execution time');
        return ms;
      },
      log: console.log
    });
    if (result.ok) context.closeWithSuccess(); else context.closeWithFailure();
  } catch (err) {
    // SDK errors can be plain objects, so take the fields by name.
    console.error('Report failed', err && err.code, err && err.message);
    context.closeWithFailure();
  }
};
