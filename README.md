# Scheduled email reports on Catalyst by Zoho

Email a daily or weekly summary of a database table with a [Catalyst by Zoho](https://catalyst.zoho.com/) job function, Data Store and a cron. Only one run sends the report for each period.

I work on Catalyst at Zoho. This is my own example, not an official Zoho product.

**About Catalyst by Zoho:** it is an [agent-ready, full-stack cloud](https://catalyst.zoho.com/). One project brings front-end hosting, functions, app hosting, databases, file storage, sign-in, jobs, events and AI services. Coding agents can work with it through [agent skills](https://catalyst.zoho.com/catalyst-agent-skills.html), an [MCP server](https://docs.catalyst.zoho.com/en/ai-toolkit/catalyst-mcp-server/overview/) and a [CLI mode without prompts](https://docs.catalyst.zoho.com/en/ai-toolkit/ni-cli/motivation/).

The example adds up sales by category. Change one query and one template to report on something else.

- Counts days in your time zone, also on days with 23 or 25 hours.
- Reads tables of any size in pages of 300 rows, and adds money up in whole cents.
- Two jobs that overlap, or a job that you start again, do not send the same report twice.
- Has a dry run that sends nothing. It is on in the example settings.

## Status

Measured on 25 December 2026 in the Development environment (India data centre). The details are in [RESULTS.md](RESULTS.md).

- **Run live:** the job function in dry-run mode, and the report code against real tables with a stand-in for the email call: 651 sales, days in `Asia/Kolkata`, and 20 runs at once for one day.
- **No email was sent.** Sending through Catalyst Mail has not been tried, live or locally with a real address.
- **Tested locally only:** weekly reports and other time zones. The tests use the real `@zcatalyst` packages against a small fake of the Catalyst API.
- **Not tested:** a run started by a cron (the runs were started on demand), the Production environment, and other data centres.

## How it works

```text
cron, once a day
  v
scheduled_report    job function
  1. works out the last complete day or week in your time zone
  2. reads SalesEvents page by page and adds up
  3. inserts the period into ReportRuns     period_key is unique: one run wins
  4. sends the email with Catalyst Mail
  5. marks the period as sent
```

| What happens to the email | What the job does |
|---|---|
| Mail accepts it | Marks the period as `sent` |
| Mail refuses it, for example because the sender is not verified | Gives the period free, so a later run can send it. The job ends as failed |
| The connection breaks and nobody knows | Keeps the period, sends nothing more, and ends as failed. A person has to look |

That last row is a choice. The other choice is to send again and sometimes send twice.

## Set it up

The quickest way is to open the folder in a coding agent and paste the prompt from [PROMPT.md](PROMPT.md). To do it yourself, you need Node.js 22 or later (24 is what the function uses), a Catalyst project and the CLI (`npm install -g zcatalyst-cli`, then `catalyst login`).

1. **Create the tables.** In the console, open **CloudScale > Data Store**. Names are case-sensitive.

   `SalesEvents`

   | Column | Type | Settings |
   |---|---|---|
   | `occurred_at` | BigInt | Is Mandatory. Epoch milliseconds |
   | `amount_cents` | BigInt | Is Mandatory. Whole cents, negative for a refund |
   | `category` | Var Char, 100 | |

   `ReportRuns`

   | Column | Type | Settings |
   |---|---|---|
   | `period_key` | Var Char, 50 | **Is Unique**, Is Mandatory |
   | `run_id` | Var Char, 50 | Is Mandatory |
   | `status` | Var Char, 20 | Is Mandatory. `sending` or `sent` |
   | `started_at` | BigInt | Epoch milliseconds |
   | `sent_at` | BigInt | Epoch milliseconds |
   | `row_count` | Int | |

   Set **Is Unique** when you create the column, because [it cannot be changed later](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/columns/). Then clear all permissions of the App User role on both tables under [Scopes & Permissions](https://docs.catalyst.zoho.com/en/cloud-scale/help/data-store/scopes-and-permissions/).

2. **Verify the sender.** Add the address you send from under [Mail](https://docs.catalyst.zoho.com/en/cloud-scale/help/mail/introduction/) in the console.

3. **Fill in the settings.** Git ignores the new file.

   ```bash
   cp functions/scheduled_report/catalyst-config.example.json functions/scheduled_report/catalyst-config.json
   ```

   | Variable | Meaning |
   |---|---|
   | `REPORT_PERIOD` | `daily` or `weekly`. A week runs from Monday to Sunday |
   | `REPORT_TIMEZONE` | For example `Asia/Kolkata` or `Europe/Berlin` |
   | `REPORT_FROM` | The verified sender |
   | `REPORT_TO` | 1 to 10 addresses, separated by commas |
   | `REPORT_CURRENCY` | Three letters, or empty. Only a label: nothing is converted |
   | `DRY_RUN` | `true` reads and adds up, but sends nothing and stores nothing |

4. **Test, link and deploy.** Check afterwards that the content of `catalyst.json` is unchanged. The project ID is in the [General settings](https://docs.catalyst.zoho.com/en/getting-started/set-up-a-catalyst-project/general-settings/) of your project, and the org ID is part of the [console URL](https://docs.catalyst.zoho.com/en/getting-started/catalyst-organizations/).

   ```bash
   npm ci
   npm test
   npm ci --prefix functions/scheduled_report
   catalyst init --org YOUR_ORG_ID -p YOUR_PROJECT_ID -ni
   catalyst deploy --only functions:scheduled_report
   ```

5. **Create the job pool.** In the console, open Job Scheduling and create a [job pool](https://docs.catalyst.zoho.com/en/job-scheduling/help/implementation/create-jobpool/) of type Function. Its memory [must be higher](https://docs.catalyst.zoho.com/en/job-scheduling/help/jobpool/key-concepts/) than the memory of `scheduled_report`.

6. **Do a dry run.** Submit a job for `scheduled_report` to the pool, and read the subject line in its log. Then set `DRY_RUN` to `false`, deploy again, and submit one job to send yourself the first report.

7. **Add the schedule.** Create a [pre-defined cron](https://docs.catalyst.zoho.com/en/job-scheduling/help/implementation/submit-job-predefined-cron/) that submits the job once a day, some time after midnight in your time zone. For a weekly report, a cron on Monday is enough.

## Run one report by hand

Submit a job with parameters. They win over the environment variables.

| Parameter | Example | Meaning |
|---|---|---|
| `date` | `2026-12-24` | The day to report, or any day of the week to report |
| `period` | `weekly` | `daily` or `weekly` |
| `dry_run` | `true` | Send nothing |

A period that is not over yet is refused. A period that was already sent is not sent again. To send it again on purpose, delete its row in `ReportRuns`, for example the one with `period_key` `daily:2026-12-24`.

**If a job log says "No clear answer from Mail"**, check whether the email arrived. If it did, set `status` of that row to `sent`. If it did not, delete the row and submit the job with that `date`.

## Report on your own table

- `functions/scheduled_report/catalyst.js`: the query in `salesPage`. Keep the paging by `ROWID`.
- `functions/scheduled_report/summary.js`: what is added up, and the HTML of the email. Keep `escapeHtml` around every value from the table.

## Things that can catch you out

- **A sale that is added late is missing.** The report covers the rows that exist when it runs. Start the cron some time after midnight if your data arrives with a delay.
- **A table that changes during the run** can give a total that never existed at one moment. Data Store has no snapshot for a read in several pages.
- **A SELECT returns at most 300 rows by default** and does not say that there are more. That is why the code reads pages until one is empty.
- **A conditional UPDATE is not a lock.** The right to send comes from the insert into the unique column `period_key`.
- **One send call can deliver more than one copy.** If the connection breaks, the SDK sends the request again. The claim keeps other runs away, but it cannot prevent this.
- **A job has 15 minutes by default.** The report stops without sending when less than a minute is left. For very large tables, keep totals for each day in a table of their own.
- **The time zone and the day are part of the setup.** If you change `REPORT_TIMEZONE`, a day that was already sent is not sent again with the new borders.
- **A deploy replaces the environment variables** with the ones in `catalyst-config.json`. If you set `DRY_RUN` only in the console, the next deploy changes it back.
- **Install with Node 22 or later.** On Node 20, a plain `npm install @zcatalyst/auth` silently gives you 0.0.4 instead of 1.0.1. This repo pins exact versions.

## When not to use this

- You want charts, filters and reports that people build themselves. Use a reporting tool such as Zoho Analytics.
- You send to many people or to customers. This sends one internal email to at most 10 addresses, with no unsubscribe link.
- An invoice or a legal deadline depends on the email. Then you need a check that it really arrived.

## Limits

Limits of Catalyst itself that this repo mentions are defaults or what one test project showed, not fixed ceilings. Catalyst support can raise soft limits on request: write to support@zohocatalyst.com with your project, the limit and the number you need. See [Catalyst limits and how to raise them](https://github.com/srinathpasupathi/catalyst-examples/blob/main/limits.md).

## Related examples

- [catalyst-cron-heartbeat](https://github.com/srinathpasupathi/catalyst-cron-heartbeat): get an alert when a scheduled job did not run
- [catalyst-feed-digest](https://github.com/srinathpasupathi/catalyst-feed-digest): read RSS and Atom feeds and make one digest a day
- [catalyst-uptime-monitor](https://github.com/srinathpasupathi/catalyst-uptime-monitor): check sites on a schedule and show a status page
- [catalyst-form-backend](https://github.com/srinathpasupathi/catalyst-form-backend): receive forms from a static site

All examples, sorted by what you want to build: [catalyst-examples](https://github.com/srinathpasupathi/catalyst-examples).

## License

[MIT](LICENSE)
