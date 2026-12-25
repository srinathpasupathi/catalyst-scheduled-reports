'use strict';

// The two tables from the README.
const int = { type: 'int' };
module.exports = {
  SalesEvents: {
    occurred_at: { ...int, mandatory: true },
    amount_cents: { ...int, mandatory: true },
    category: { max: 100 }
  },
  ReportRuns: {
    period_key: { max: 50, unique: true, mandatory: true },
    run_id: { max: 50, mandatory: true },
    status: { max: 20, mandatory: true },
    started_at: int, sent_at: int, row_count: int
  }
};
