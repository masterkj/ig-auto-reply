import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRules, parsePostRef, findRule, buildReply, fillTemplate, canDm } from '../src/rules.js';

test('parseRules keeps active rules with a post and a reply or DM', () => {
  const rules = parseRules([
    ['https://www.instagram.com/p/AAA/', 'Price, How Much', 'TRUE', 'Here is the recipe', 'r1', '', 'r2'],
    ['https://www.instagram.com/p/AAA/', '*', 'FALSE', '', 'off'],
    ['https://www.instagram.com/p/BBB/', '', '', '', 'any'],
    ['', 'x', 'TRUE', 'dm', 'no post'],
    ['https://www.instagram.com/p/CCC/', 'x', 'TRUE'],
    ['https://www.instagram.com/p/DDD/', 'x', 'TRUE', 'dm only'],
  ]);
  assert.equal(rules.length, 3);
  assert.deepEqual(rules[0], {
    row: 2,
    post: 'https://www.instagram.com/p/AAA/',
    keywords: ['price', 'how much'],
    active: true,
    dm: 'Here is the recipe',
    replies: ['r1', 'r2'],
  });
  assert.deepEqual(rules[1].keywords, []); // empty keywords = match everything
  assert.equal(rules[1].row, 4);
  assert.deepEqual([rules[2].dm, rules[2].replies], ['dm only', []]);
});

test('keywords can be separated by Latin or Arabic commas, semicolons, pipes, slashes or new lines', () => {
  const [rule] = parseRules([['p', 'ليمون، lemon, Limon؛ cheesecake;تشيز | كيك / cake\nوصفة，recipe', '', '', 'r']]);
  assert.deepEqual(rule.keywords, ['ليمون', 'lemon', 'limon', 'cheesecake', 'تشيز', 'كيك', 'cake', 'وصفة', 'recipe']);
  assert.equal(findRule([rule], 'بدي الوصفة').replies[0], 'r');
});

test('parsePostRef handles post, reel, username-prefixed links and media IDs', () => {
  assert.deepEqual(parsePostRef('https://www.instagram.com/p/C1a-B_2/?igsh=xyz'), { shortcode: 'C1a-B_2' });
  assert.deepEqual(parsePostRef('instagram.com/reel/XYZ123/'), { shortcode: 'XYZ123' });
  assert.deepEqual(parsePostRef('https://www.instagram.com/someuser/p/ABC/'), { shortcode: 'ABC' });
  assert.deepEqual(parsePostRef(' 17900000000000001 '), { mediaId: '17900000000000001' });
  assert.equal(parsePostRef('https://example.com/p/ABC'), null);
});

test('findRule returns the first match in sheet order, case-insensitive', () => {
  const rules = parseRules([
    ['p', 'price', '', '', 'price reply'],
    ['p', 'جوزية', '', '', 'arabic reply'],
    ['p', '*', '', '', 'fallback'],
  ]);
  assert.equal(findRule(rules, 'What is the PRICE?').replies[0], 'price reply');
  assert.equal(findRule(rules, 'جوزية 😍').replies[0], 'arabic reply');
  assert.equal(findRule(rules, 'nice!').replies[0], 'fallback');
  assert.equal(findRule(rules.slice(0, 1), 'nice!'), undefined);
});

test('buildReply picks a variant and fills {username}; empty when the rule has no replies', () => {
  const rule = { replies: ['Hi {username}!', 'Thanks {username}'] };
  assert.equal(buildReply(rule, 'sara', () => 0), 'Hi @sara!');
  assert.equal(buildReply(rule, 'sara', () => 0.99), 'Thanks @sara');
  assert.equal(buildReply({ replies: [] }, 'sara'), '');
  assert.equal(fillTemplate('Recipe for {username} 🤎', 'ali'), 'Recipe for @ali 🤎');
});

test('canDm only allows comments from the last 7 days', () => {
  const now = Date.parse('2026-12-10T12:00:00Z');
  assert.equal(canDm({ timestamp: '2026-12-09T12:00:00+0000' }, now), true);
  assert.equal(canDm({ timestamp: '2026-12-02T12:00:00+0000' }, now), false);
  assert.equal(canDm({}, now), false);
});
