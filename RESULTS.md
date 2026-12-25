# Test results

Measured on 25 December 2026 in the Development environment of one Catalyst project, with made-up sales.
These are observations from one short session, not guarantees. **No email was sent.**

| | |
|---|---|
| Data centre | India |
| Function | Job function, `node24` stack (ran v24.22.3), 256 MB |
| Packages | `@zcatalyst/auth` 1.0.1, `@zcatalyst/datastore` 1.0.0, `@zcatalyst/mail` 1.0.0 |

## The job function

It was deployed with `DRY_RUN` set to `true` and started on demand through Job Scheduling.

| Job parameters | Result |
|---|---|
| `{"date": "2026-12-24"}` | Job status `SUCCESS`, nothing written to `ReportRuns` by this run |
| `{"dry_run": "maybe"}` | Job status `FAILURE` |

## Reading, totals and the claim

A second job ran the same report code against the live tables, with a stub in place of the email call.
The table held 651 sales for 24 December in `Asia/Kolkata`, one of them in the last millisecond of the day, plus one sale
1 ms before the day and one at the first moment of the next day.

| Test | Result |
|---|---|
| Totals | 651 rows, INR 666.50. The two sales outside the day were left out |
| 20 runs at once for the same day, on 3 different days | One of the 20 reached the email call each time. The others stopped with `in_doubt` or `already_sent` |
| The same day again | `already_sent` |
| The email call is refused | The period was free again, and the next run reached the email call |
| The email call ends with a connection error | `in_doubt`, and the next run did not try again |

## What a job gets from Catalyst

| | |
|---|---|
| User type in the job context | `admin` |
| `zcAuth.init(context, { scope: 'admin' })` | Works |
| `zcAuth.init(context, { scope: 'user' })` | Fails with `app/AUTH_ERROR` |
| `getRemainingExecutionTimeMs()` at the start | `899500`, a number |
| `getMaxExecutionTimeMs()` | `"900000"`, a string |
| `getAllJobParams()` | An object with string values, `{}` when there are none |

## Not tested live

- Sending through Catalyst Mail, including which error it gives for a sender that is not verified.
- A run started by a schedule. The runs above were started on demand.
- Weekly reports, other time zones, the Production environment, and other data centres. Local tests cover weekly
  periods and time zones.
