// One pass: read rules, find new comments on the listed posts, reply, and log to the sheet.
// Usage: node src/run.js [--dry-run]
import { instagramConfig, sheetsConfig, replyConfig } from './config.js';
import { createInstagramClient } from './instagram.js';
import { createSheetsClient } from './sheets.js';
import { parseRules, parsePostRef, findRule, buildReply, fillTemplate, canDm, LOG_COL } from './rules.js';

const dryRun = process.argv.includes('--dry-run');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function resolveMediaIds(ig, accountId, posts) {
  const resolved = new Map();
  const wanted = new Map(); // shortcode -> post link

  for (const post of posts) {
    const ref = parsePostRef(post);
    if (!ref) console.warn(`Skipping "${post}": not an Instagram post link or media ID`);
    else if (ref.mediaId) resolved.set(post, ref.mediaId);
    else wanted.set(ref.shortcode, post);
  }

  if (wanted.size > 0) {
    for await (const media of ig.listMedia(accountId)) {
      const shortcode = media.shortcode ?? parsePostRef(media.permalink ?? '')?.shortcode;
      if (wanted.has(shortcode)) {
        resolved.set(wanted.get(shortcode), media.id);
        wanted.delete(shortcode);
        if (wanted.size === 0) break;
      }
    }
    for (const post of wanted.values()) console.warn(`Skipping "${post}": not found on this account`);
  }
  return resolved;
}

async function main() {
  const ig = createInstagramClient(instagramConfig());
  const sheetsCfg = sheetsConfig();
  const sheets = createSheetsClient(sheetsCfg);
  const { maxRepliesPerRun, minDelayMs, maxDelayMs } = replyConfig();

  const me = await ig.getAccount();
  const rules = parseRules(await sheets.getValues(`${sheetsCfg.rulesTab}!A2:Z`));
  if (rules.length === 0) {
    console.log('No active rules in the sheet. Nothing to do.');
    return;
  }

  // Group rules by post, keeping sheet order within each post.
  const mediaIds = await resolveMediaIds(ig, me.id, [...new Set(rules.map((r) => r.post))]);
  const rulesByMedia = new Map();
  for (const rule of rules) {
    const mediaId = mediaIds.get(rule.post);
    if (!mediaId) continue;
    if (!rulesByMedia.has(mediaId)) rulesByMedia.set(mediaId, { post: rule.post, rules: [] });
    rulesByMedia.get(mediaId).rules.push(rule);
  }

  // The Log tab is our memory: never handle the same comment twice,
  // and reply to each person at most once per post.
  const logRows = await sheets.getValues(`${sheetsCfg.logTab}!A2:I`);
  const handledComments = new Set(logRows.map((r) => r[LOG_COL.commentId]));
  const repliedUsers = new Set(
    logRows
      .filter((r) => /^(replied|partial)/.test(r[LOG_COL.status] ?? ''))
      .map((r) => `${r[LOG_COL.mediaId]}:${r[LOG_COL.username]}`),
  );

  let sent = 0;
  let stopReason = null;

  scan: for (const [mediaId, { post, rules: postRules }] of rulesByMedia) {
    for await (const comment of ig.listComments(mediaId)) {
      if (handledComments.has(comment.id) || comment.username === me.username) continue;

      const rule = findRule(postRules, comment.text);
      if (!rule) continue;

      const userKey = `${mediaId}:${comment.username}`;
      let reply = '';
      let dm = '';
      let status;

      if (repliedUsers.has(userKey)) {
        status = 'skipped: already replied to this person';
      } else {
        if (sent >= maxRepliesPerRun) {
          stopReason = `reached MAX_REPLIES_PER_RUN (${maxRepliesPerRun}); the rest will be handled next run`;
          break scan;
        }
        reply = buildReply(rule, comment.username);
        dm = rule.dm ? fillTemplate(rule.dm, comment.username) : '';

        // Each action: [label, text, send]. A DM is only possible within 7 days of the comment.
        const actions = [];
        if (reply) actions.push(['reply', reply, () => ig.reply(comment.id, reply)]);
        const notes = [];
        if (dm && canDm(comment)) actions.push(['dm', dm, () => ig.privateReply(me.id, comment.id, dm)]);
        else if (dm) {
          notes.push('dm skipped: comment older than 7 days');
          dm = '';
        }

        if (dryRun) {
          status = 'replied';
          const what = actions.map(([label, text]) => `${label}: "${text}"`).join(' + ') || 'nothing';
          console.log(`[dry run] @${comment.username}: "${comment.text}" -> ${what} (rule row ${rule.row})${notes.length ? ` [${notes}]` : ''}`);
        } else {
          let succeeded = 0;
          const errors = [];
          for (const [label, , send] of actions) {
            try {
              await send();
              succeeded++;
            } catch (err) {
              if (err.isRateLimit) stopReason = `Instagram rate limit hit (${err.message}); will retry next run`;
              errors.push(`${label} failed: ${err.message}`);
              if (err.isRateLimit) break;
            }
          }
          // Rate-limited before anything was sent: leave the comment for the next run.
          if (stopReason && succeeded === 0) break scan;

          if (errors.length === 0) status = notes.length ? `replied (${notes})` : 'replied';
          else status = `${succeeded > 0 ? 'partial' : 'error'}: ${[...errors, ...notes].join('; ')}`;
          const log = succeeded > 0 ? console.log : console.error;
          log(`@${comment.username} (rule row ${rule.row}): ${status}`);
        }
      }

      handledComments.add(comment.id);
      if (status.startsWith('replied') || status.startsWith('partial')) {
        repliedUsers.add(userKey);
        sent++;
      }

      if (!dryRun) {
        // Log right away so a crash mid-run never causes a double reply.
        await sheets.appendRows(`${sheetsCfg.logTab}!A:I`, [[
          new Date().toISOString(), post, mediaId, comment.id, comment.username, comment.text ?? '', reply, dm, status,
        ]]);
        if (stopReason) break scan;
        if (sent > 0 && !status.startsWith('skipped')) await sleep(minDelayMs + Math.random() * (maxDelayMs - minDelayMs));
      }
    }
  }

  console.log(`${dryRun ? '[dry run] Would have sent' : 'Sent'} ${sent} repl${sent === 1 ? 'y' : 'ies'}.`);
  if (stopReason) console.log(`Stopped early: ${stopReason}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
