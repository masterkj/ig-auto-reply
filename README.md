# Instagram Auto-Reply

Replies to comments on your Instagram posts automatically. The rules are kept in a **Google Sheet**, so you can change them without touching code. The bot runs for free on **GitHub Actions** every 15 minutes.

```
Google Sheet (Rules) ──▶ bot (every 15 min) ──▶ Instagram: reply to new comments
                                 │
                                 └──▶ Google Sheet (Log): who got which reply
```

---

## For the person managing the rules 👋

Open the Google Sheet and go to the **Rules** tab. Each row is one rule:

| Post link | Keywords | Active | DM message | Reply 1 | Reply 2 | Reply 3 … |
|---|---|---|---|---|---|---|
| https://www.instagram.com/reel/ABC123/ | جوزية, joziyeh | ☑ | The recipe 🤎 … | Check your DMs {username}! 📩 | Sent it to you {username} 🙌 | |
| https://www.instagram.com/reel/ABC123/ | * | ☑ | | Thanks {username}! ❤️ | Appreciate you {username} 🙏 | |

- **Post link**: copy it from Instagram (⋯ → Copy link). Reel links work too.
- **Keywords**: separate them with a comma (`,` or `،`), a semicolon (`;` or `؛`), `|`, `/`, or a new line in the cell (**⌘ + Enter**). A comment that *contains* any of them matches, and capitals don't matter. Use `*`, or leave the cell empty, to match **every** comment. Add spelling variants people might type.
- **Active**: untick the box to pause a rule.
- **DM message**: sent privately to the commenter, e.g. the recipe. Leave it empty for no DM. Press **Ctrl/⌘ + Enter** inside the cell for a new line. Instagram allows **one DM per comment**, and only for comments **less than 7 days old**. So on a row with a DM message, comments older than 7 days are **skipped completely**: no DM and no public reply. It lands in their Requests folder if they don't follow you.
- **Replies**: the public reply under the comment. Fill in one or more; the bot picks one at random each time so it doesn't look like spam. Aim for **3–5 variants**. Leave them all empty to send only the DM.
- `{username}` turns into `@theirname` in both the DM and the replies.
- **Order matters**: the bot checks rules from top to bottom and uses the first match. Put specific keyword rules **above** the `*` catch-all for the same post.

Things to know:
- Each person gets **at most one reply per post**, even if they comment several times.
- When you add a rule for an older post, the bot also handles comments that are already there. Rows with a DM message only answer comments from the last 7 days; rows without a DM reply to older comments too.
- Changes are picked up on the next run, within about 15 minutes.
- The **Log** tab shows every comment the bot handled. Don't delete rows from it. The bot uses it to remember who it already replied to.

---

## Setup (one time, ~45 min)

You need: an Instagram **Professional** account (Business or Creator), a Google account, and a GitHub account.

### 1. Google Sheet + service account

1. Create an empty Google Sheet. Copy its ID from the URL: `docs.google.com/spreadsheets/d/`**`<THIS_PART>`**`/edit`.
2. In [Google Cloud Console](https://console.cloud.google.com/), create a project and **enable the Google Sheets API**.
3. Go to **IAM & Admin → Service Accounts → Create service account**. It needs no roles. Open it, go to **Keys → Add key → JSON**, and download the file.
4. Share the Google Sheet with the service account's email (`...@...iam.gserviceaccount.com`) as **Editor**.

### 2. Instagram token (Instagram API with Unified Login)

1. At [developers.facebook.com](https://developers.facebook.com/apps), create an app with the **Manage messaging & content on Instagram** use case, owned by a **Business portfolio** (free to create).
2. Go to **Use cases → Customize → API setup with Unified login**.
3. **Step 1, Create a configuration.** Keep a **System-user access token** with expiration **Never**. The bot needs **`instagram_basic`**, **`instagram_manage_comments`** and, for DMs, **`instagram_manage_messages`**. The other permissions are harmless. Select **Use this configuration**.
4. Under **App roles → Roles**, add your Instagram username as an **Instagram Tester**. Accept the invite at [instagram.com/accounts/manage_access](https://www.instagram.com/accounts/manage_access/) → *Tester invites*.
5. **Step 2, Generate access tokens.** Add your Instagram account, generate the token and copy it. It's shown only once.

The bot calls `graph.facebook.com` and finds your Instagram account by itself through `/me/assigned_instagram_accounts`. If the token manages several accounts, set `IG_ACCOUNT_ID`. Because it only acts on **your own account** (which has a role on the app), Standard Access is enough, so no App Review or Live mode is needed. With a non-expiring system-user token there is nothing to refresh.

### 3. Try it locally

```bash
npm install
cp .env.example .env     # then fill it in
npm run setup-sheet      # creates the Rules and Log tabs with example rows
```

Put a real post link in the Rules tab, then:

```bash
npm run dry-run          # shows what it WOULD reply, posts nothing
npm start                # really replies
```

For `GOOGLE_SERVICE_ACCOUNT_JSON` in `.env`, paste the whole key file on one line:
`node -e "console.log(JSON.stringify(require('./key.json')))"`

### 4. Deploy on GitHub Actions

1. Push this folder to a GitHub repo. **Never commit `.env` or the key file.** `.gitignore` already excludes them.
2. Go to **Settings → Secrets and variables → Actions → Secrets** and add:
   - `IG_ACCESS_TOKEN`
   - `GOOGLE_SHEET_ID`
   - `GOOGLE_SERVICE_ACCOUNT_JSON` (the whole JSON)
3. Go to **Actions → Instagram auto-reply → Run workflow** and tick **dry run** to test.

**Public or private repo?** Scheduled runs use GitHub Actions minutes:
- **Public repo**: unlimited free minutes. Your secrets and the Google Sheet stay private; only the code is visible. GitHub pauses scheduled workflows after 60 days with no commits, but it emails you first and you can re-enable them with one click.
- **Private repo**: 2,000 free minutes a month. Running every 15 minutes uses about 2,900, which is **over the limit**, so change the cron in `.github/workflows/auto-reply.yml` to `*/30 * * * *` (about 1,450 minutes).

---

## Tuning for busy posts

To stay clear of Instagram's spam detection, the bot paces itself. You can set these as repo **Variables** (Settings → Secrets and variables → Actions → Variables) or in `.env`:

| Setting | Default | Meaning |
|---|---|---|
| `MAX_REPLIES_PER_RUN` | 25 | Replies per run; the rest wait for the next run |
| `MIN_DELAY_SECONDS` / `MAX_DELAY_SECONDS` | 10 / 20 | Random pause between replies |

With the defaults and a 15-minute schedule, that's about **100 replies an hour**, so 2,000 comments take about 20 hours. Speed it up gradually if you need to. Bursts of near-identical replies are what get accounts restricted. Keep `MAX_REPLIES_PER_RUN × MAX_DELAY_SECONDS` under about 13 minutes, because each run times out at 14.

If Instagram rate-limits the bot, it stops that run and continues on the next one.

---

## Project layout

```
src/run.js            one pass: read rules → fetch comments → reply → log
src/rules.js          rule parsing and matching (pure, unit tested)
src/instagram.js      Instagram API client (Unified Login, graph.facebook.com)
src/sheets.js         Google Sheets client
src/setup-sheet.js    creates Rules/Log tabs
.github/workflows/    auto-reply (every 15 min)
```

Run the tests with `npm test`.
