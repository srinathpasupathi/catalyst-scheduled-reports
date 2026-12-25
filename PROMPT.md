# Setup prompt

Open this folder in a coding agent on a machine with Node 24 and the Catalyst CLI, and paste this:

```text
Set up this scheduled report in my own Catalyst by Zoho project. Read README.md and AGENTS.md first.

1. Check that Node is version 22 or later, that the Catalyst CLI is installed and that I am logged in. If not, tell me what to run.
2. Ask me what the report should add up. If I already have a table, propose the changes to salesPage in catalyst.js and to summary.js, with tests, before you go on.
3. Run npm ci and npm test. Stop if a test fails.
4. Show me my Catalyst projects and ask which one to use. Do not pick one yourself.
5. Run catalyst init for that project. Keep the existing catalyst.json.
6. Create the tables as in README.md. If you cannot create tables, give me the steps for the console and wait. Check with me that period_key is a unique column, and that the App User role has no permissions on the tables.
7. Ask me for the time zone, daily or weekly, the sender and the receivers. The sender must be verified under Mail in the console.
8. Copy catalyst-config.example.json to catalyst-config.json in the same folder and fill it in. Leave DRY_RUN at true. Do not commit it.
9. Run npm ci in the function folder. Tell me what will be deployed and where, and ask me before you run: catalyst deploy --only functions:scheduled_report
10. Guide me through the job pool in the console, and ask me to submit one job. Read its log with me: it shows the subject line of the report.
11. Ask me before you set DRY_RUN to false and deploy again. From then on a job sends a real email.
12. Guide me through the cron in the console, as in README.md.
```
