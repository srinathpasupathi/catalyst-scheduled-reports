'use strict';

const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// 123456n -> "1,234.56". BigInt keeps large totals exact.
function money(cents) {
  const digits = String(cents < 0n ? -cents : cents).padStart(3, '0');
  const whole = digits.slice(0, -2).replace(/\B(?=(\d{3})+$)/g, ',');
  return `${cents < 0n ? '-' : ''}${whole}.${digits.slice(-2)}`;
}

// Adds up rows one page at a time, so memory use depends on the number of categories and not on the number of rows.
function makeSummary() {
  const byCategory = new Map();
  let count = 0;
  let total = 0n;
  return {
    add(row) {
      const cents = BigInt(row.amount_cents);
      const name = row.category || 'Uncategorised';
      const entry = byCategory.get(name) || { name, count: 0, total: 0n };
      entry.count++;
      entry.total += cents;
      byCategory.set(name, entry);
      count++;
      total += cents;
    },
    result: () => ({
      count,
      total,
      categories: [...byCategory.values()].sort((a, b) => (a.total === b.total ? (a.name < b.name ? -1 : 1) : a.total > b.total ? -1 : 1))
    })
  };
}

function render({ period, summary, currency }) {
  const range = period.first === period.last ? period.first : `${period.first} to ${period.last}`;
  const amount = (cents) => `${currency} ${money(cents)}`.trim();
  const cell = 'style="padding:6px 12px;border-bottom:1px solid #ddd;text-align:';
  const line = (name, count, cents) =>
    `<tr><td ${cell}left">${escapeHtml(name)}</td><td ${cell}right">${count}</td><td ${cell}right">${amount(cents)}</td></tr>`;
  const rows = summary.categories.map((c) => line(c.name, c.count, c.total)).join('');
  return {
    subject: `Sales ${range}: ${amount(summary.total)}`,
    html: `<h2>Sales, ${range}</h2>` +
      (summary.count
        ? `<table style="border-collapse:collapse"><tr><th ${cell}left">Category</th><th ${cell}right">Sales</th><th ${cell}right">Amount</th></tr>` +
          `${rows}${line('Total', summary.count, summary.total)}</table>`
        : '<p>No sales in this period.</p>') +
      `<p>Days are counted in ${escapeHtml(period.timeZone)}.</p>`
  };
}

module.exports = { makeSummary, render, money };
