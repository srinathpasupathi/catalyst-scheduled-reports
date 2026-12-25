'use strict';

const { zcAuth } = require('@zcatalyst/auth');
const { Datastore } = require('@zcatalyst/datastore');
const { Mail } = require('@zcatalyst/mail');

const SALES = 'SalesEvents';
const RUNS = 'ReportRuns';

module.exports = async function openCatalyst(context) {
  // Admin scope, because a job has no signed-in user.
  const app = await zcAuth.init(context, { scope: 'admin' });
  const db = new Datastore(app);
  const mail = new Mail(app);
  const runs = db.table(RUNS);
  const select = async (table, sql) => (await db.executeZCQLQuery(sql)).map((row) => row[table]);

  // ROWIDs are larger than JavaScript can hold exactly in a number, so they must stay text.
  const rowId = (value) => {
    if (typeof value === 'number' && !Number.isSafeInteger(value)) throw new Error('ROWID lost its last digits');
    if (!/^\d{1,19}$/.test(String(value))) throw new Error('Unexpected ROWID');
    return String(value);
  };

  // period.js builds the key from a fixed word and a checked date.
  async function getRun(key) {
    const [row] = await select(RUNS, `SELECT ROWID, run_id, status FROM ${RUNS} WHERE period_key = '${key}'`);
    return row;
  }

  return {
    store: {
      getRun,

      async salesPage({ startMs, endMs, after, limit }) {
        const rows = await select(SALES,
          `SELECT ROWID, category, amount_cents FROM ${SALES} ` +
          `WHERE occurred_at >= ${Number(startMs)} AND occurred_at < ${Number(endMs)} AND ROWID > ${rowId(after)} ` +
          `ORDER BY ROWID ASC LIMIT 1, ${Number(limit)}`);
        return rows.map((row) => ({ id: rowId(row.ROWID), category: row.category, amount_cents: row.amount_cents }));
      },

      // period_key is unique, so of all the runs that try this insert only one succeeds.
      async claimRun({ key, runId, now, rowCount }) {
        try {
          const row = await runs.insertRow({ period_key: key, run_id: runId, status: 'sending', started_at: now, row_count: rowCount });
          return { won: true, id: rowId(row.ROWID) };
        } catch (err) {
          // Taken, or a real failure? Look at the row to find out.
          const run = await getRun(key);
          if (!run) throw err;
          // The insert went through but its reply got lost on the way back.
          if (run.run_id === runId) return { won: true, id: rowId(run.ROWID) };
          return { won: false, run };
        }
      },

      markSent: ({ id, now }) => runs.updateRow({ ROWID: id, status: 'sent', sent_at: now }),
      releaseRun: (id) => runs.deleteRow(id)
    },

    // One call can deliver more than one copy: if the connection breaks, the SDK sends the request again.
    // The claim above still keeps every other run from sending the same period.
    sendMail: ({ from, to, subject, html }) =>
      mail.sendMail({ from_email: from, to_email: to, subject, content: html, html_mode: true })
  };
};
