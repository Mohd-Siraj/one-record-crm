# One Record CRM

**Track B: CRM and shared IDs.** Messy sponsor, speaker and ticket sheets go in. Clean companies and contacts come out, each with one lasting ID, plus a report of what was merged and what still needs a person.

**Why this track:** prospecting, outreach and pipeline all need to agree on who "CoinSwitch" is. If this layer is wrong, every tool built on it is wrong too.

**Try it:** https://one-record-crm.vercel.app. Each visitor gets a private workspace that is cleared after about a week. Please do not upload real contacts.

## Run it

Needs Node 22.18 or newer. There is no database to install and no API key. It costs nothing to run.

```
npm install
npm run dev
```

Open http://localhost:3000 and choose **Try with example sheets**, or upload the files in `data/samples`. `all-sheets.xlsx` there holds the same three lists as tabs.

| Command | What it does |
|---|---|
| `npm test` | Rules, database and undo tests |
| `npm run evaluate` | Scores the sample sheets against the answer key |
| `npm run evaluate:holdout` | Scores a separate set the rules were not written for |
| `npm run sample-output` | Recreates `data/sample-output` |

**Hosting:** set `DATABASE_URL` to any Postgres. The app then gives each visitor their own schema in it. To run the storage tests against a real Postgres, set `TEST_DATABASE_URL` to an empty one.

## How it works

1. **Add sheets.** Upload one or many Excel (.xlsx) or CSV files. Each Excel tab counts as a sheet. More can be added, or one removed, while questions are still open: all open sheets share one list of questions, and answers already given are kept.
2. **Answer.** Clear matches are proposed. Uncertain ones become questions, one at a time, with the reason and a hint: *Yes, combine them* or *No, keep both*.
3. **Save.** Nothing is written to the clean records until a named person approves. The database refuses an approval without a name.
4. **Clean list.** Browse them, or download the companies, contacts and merge report. The latest import can be undone, and old IDs come back.

| Situation | Result |
|---|---|
| Same website or work-email domain, and names that look alike | Merged |
| Same name after cleaning, and only one company it could be | Merged |
| Same name but different domains, similar names, or same domain with unrelated names | A person decides |
| Same email and matching name, or same name at the same company | Same contact |
| Same person name at different companies | A person decides |
| Opt-out on any row | Wins over any consent |
| One of two possible duplicates opted out | Neither is emailed until a person decides |

## How do we know it is right?

Each pair of rows is compared with an answer key. A **wrong merge** is the costly mistake, because it is hard to notice later.

| | True pairs | Merged by rules | Wrong merges | Sent to a person | Missed at first | Missed after review |
|---|---|---|---|---|---|---|
| Sample companies | 52 | 26 | 0 | 24 | 2 | 0 |
| Sample contacts | 15 | 11 | 0 | 4 | 0 | 0 |
| **Holdout companies** | 87 | 48 | 0 | 21 | 18 | **4** |
| **Holdout contacts** | 18 | 10 | 0 | 8 | 0 | 0 |

- The sample numbers flatter the tool: the rules were adjusted on that data.
- The holdout set was written by a separate AI agent that was told not to look at the rules. Its first score is the one shown, and no rule was changed afterwards.
- "After review" assumes every question is answered correctly (22 for the samples, 21 for the holdout).
- Both sets are small, and both answer keys were drafted with AI.

The answer key caught a real bug: a speaker's "Polygon" was merged with Polygon the media site, not Polygon Labs. A row with only a name now goes to a person when two companies could fit.

## Where it fails

- **Holdout misses:** "LayerZero Labs" and "Layer Zero"; "Ethereum Foundation" and "Ethereum Fndn" (three rows, two missed pairs); "0G" and "0G Labs". Spacing plus an extra word, abbreviations and very short names get past the rules without a question.
- **Parent companies and brands** are one question per pair. There is no parent/child link.
- **One company per person.** "Mudrex and Saber Money" is saved under one company.
- **Conflicting owners:** the first owner found is used, and the report says so.
- **No login.** The hosted demo keeps visitors apart with a random cookie, so a team cannot share a workspace there, and clearing cookies loses it. Run locally, the app listens only on your own computer. Review answers are stored as "Reviewer", and only the approval records a name.
- **Headings must be in the first row.** A title row above them has to be deleted first.
- **No old Excel files (.xls) or password-protected ones.**
- **Up to 2,000 rows in total.** Every row is compared with every other, which takes about 2 seconds at that size.
- **Open sheets are saved together**, and only the latest save can be undone.
- **Removing an open sheet** also removes answers recorded against its rows, so a question may come back.

## Choices

- **Plain rules, not AI, decide matches.** They are free, repeatable, and can explain each merge in a sentence.
- **PGlite** is Postgres running inside Node, so setup is one command. The hosted demo runs the same SQL on Neon. An earlier version kept the demo in server memory. It passed locally and failed on Vercel, where each request can reach a different server.
- **Clean records are rebuilt from the original rows** at every approval. That is what makes undo and tracing simple.
- **Unreadable opt-outs count as opt-outs.** Not emailing someone by mistake is the cheaper error.
- **Left out:** login, live CRM sync, and sending anything.

## How I used AI

I built this with Claude Code. It wrote nearly all of the code, tests and sample data, and drafted this README. The app itself uses no AI when it runs.

**Where I overrode it**

- **The first screens were built for a developer.** I could not tell what the app was doing from the page, so I had them redone: three steps, one question at a time, plain words.
- **It allowed one import at a time.** You had to finish one sheet's questions before adding another. Real work does not arrive that way, so I had it changed to one shared list of questions that sheets can join or leave.
- **It then added too much help.** I asked for fewer tooltips and less clutter. Most were removed, and the labels now explain themselves.
- **I stopped the feature list at Excel upload.** Login, hosting and wider matching are left for later.

**How its output was checked**

- Every change had to pass the tests, and the matching was scored against answer keys. That is how the Polygon mistake above was found.
- A second AI agent, which was told not to look at the rules, wrote the holdout set.
- A test that compares Excel with CSV caught the Excel reader quietly trimming the original cells.

## With one more week

1. Login and roles, so a team shares one workspace.
2. Ask about abbreviations and spacing variants, tested on a new holdout set.
3. Parent/brand links and people with several companies.
4. AI suggestions on open questions, shown as advice only.

## Data

Company and speaker names come from public pages: [IBW](https://www.indiablockchainweek.com/) and its [speakers page](https://www.indiablockchainweek.com/speakers) for the samples, and the pages in [`data/holdout/SOURCES.md`](data/holdout/SOURCES.md) for the holdout. **Sponsor contacts, ticket buyers, emails, owners, consent and opt-outs are invented**, including those next to real names. Never send to these addresses.

## Code map

`lib/normalize.ts` cleans values, `lib/excel.ts` turns Excel tabs into CSV, `lib/sheet.ts` reads CSVs, `lib/match.ts` holds the matching rules, `lib/explain.ts` words the questions, `lib/store.ts` saves, approves and undoes, `lib/schema.sql` is the data model, `lib/postgres.ts` connects to a hosted Postgres, and `app/` has the screens.
