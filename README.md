# survey.pysentry.com

The PySentry usage survey: one Cloudflare Worker that renders the page and stores answers in D1.

- `questions.json`: the questions. The page and the server-side checks both read it. Change `version` when you change the questions. `showIf` limits a question to some answers of an earlier one, `shuffle` randomizes the order of its options.
- `src/`: the Worker (`index.js`), the page template (`page.js`) and the answer checks (`validate.js`).
- `public/`: styles, browser script and logos.
- `migrations/`: the database schema.

Answers and contact details are separate tables with random ids, and the Worker stores no IP address. Contacts have no date, so the tables cannot be joined. Permission to quote (`may_quote`) is stored with the answers, the other permissions with the contact.

## Run locally

```bash
npm install
npm run dev
npm test
```

`npm run dev` uses Cloudflare's public Turnstile test keys and a local database.

## First deploy

1. Sign in: `npx wrangler login`
2. Create the database: `npx wrangler d1 create survey`. Put its `database_id` into `wrangler.jsonc`.
3. In the Cloudflare dashboard, add a Turnstile widget for `survey.pysentry.com`. Put its site key into `wrangler.jsonc`.
4. Create the tables: `npx wrangler d1 migrations apply survey --remote`
5. Deploy: `npm run deploy`
6. Set the widget's secret key: `npx wrangler secret put TURNSTILE_SECRET`

Until step 6 is done, the page opens but rejects every submission.

## Read the answers

```bash
mkdir -p exports
npx wrangler d1 execute survey --remote --json --command "SELECT * FROM responses" > exports/responses.json
npx wrangler d1 execute survey --remote --json --command "SELECT * FROM contacts" > exports/contacts.json
```

`exports/` is ignored by git because it holds personal data.
