// Pure helpers for reading rules from the sheet and matching comments against them.

export const RULE_HEADERS = ['Post link', 'Keywords', 'Active', 'DM message', 'Reply 1', 'Reply 2', 'Reply 3', 'Reply 4', 'Reply 5'];
export const LOG_HEADERS = ['Time', 'Post link', 'Media ID', 'Comment ID', 'Username', 'Comment', 'Reply', 'DM', 'Status'];

// Column indexes in the Log tab.
export const LOG_COL = { mediaId: 2, commentId: 3, username: 4, status: 8 };

const INACTIVE = new Set(['false', 'no', 'n', 'off', '0']);

// Keyword separators: comma (, ، ，), semicolon (; ؛), pipe, slash, or a new line in the cell.
const KEYWORD_SEPARATORS = /[,،，;؛|/\n]+/;

// rows: values from Rules!A2:Z (row 1 is the header).
export function parseRules(rows) {
  return rows
    .map((row, i) => {
      const [post = '', keywords = '', active = '', dm = '', ...replies] = row.map((c) => String(c ?? '').trim());
      const words = keywords.split(KEYWORD_SEPARATORS).map((k) => k.trim().toLowerCase()).filter(Boolean);
      return {
        row: i + 2,
        post,
        // No keywords or "*" means "reply to every comment".
        keywords: words.length === 0 || words.includes('*') ? [] : words,
        active: !INACTIVE.has(active.toLowerCase()),
        dm,
        replies: replies.filter(Boolean),
      };
    })
    .filter((rule) => rule.active && rule.post && (rule.dm || rule.replies.length > 0));
}

// Accepts a post/reel link or a raw numeric media ID.
export function parsePostRef(value) {
  const text = value.trim();
  if (/^\d+$/.test(text)) return { mediaId: text };
  const match = text.match(/instagram\.com\/(?:[^/?#]+\/)?(?:p|reel|reels|tv)\/([A-Za-z0-9_-]+)/i);
  return match ? { shortcode: match[1] } : null;
}

// First matching rule wins, so order in the sheet matters (put "*" rules last).
export function findRule(rules, commentText) {
  const text = (commentText ?? '').toLowerCase();
  return rules.find((rule) => rule.keywords.length === 0 || rule.keywords.some((k) => text.includes(k)));
}

export function fillTemplate(template, username) {
  return template.replaceAll('{username}', username ? `@${username}` : '');
}

// A random public reply variant, or '' when the rule only sends a DM.
export function buildReply(rule, username, random = Math.random) {
  if (rule.replies.length === 0) return '';
  return fillTemplate(rule.replies[Math.floor(random() * rule.replies.length)], username);
}

// Instagram only allows a private reply within 7 days of the comment.
export const DM_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export function canDm(comment, now = Date.now()) {
  const time = Date.parse(comment.timestamp ?? '');
  return Number.isFinite(time) && now - time < DM_WINDOW_MS;
}
