import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { createInstagramClient } from '../src/instagram.js';

const realFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = realFetch; });

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });

test('listComments follows pagination', async () => {
  const calls = [];
  globalThis.fetch = async (url) => {
    calls.push(String(url));
    return calls.length === 1
      ? json({ data: [{ id: '1' }, { id: '2' }], paging: { next: 'https://graph.facebook.com/v27.0/next?access_token=t' } })
      : json({ data: [{ id: '3' }] });
  };
  const ig = createInstagramClient({ token: 't', version: 'v27.0' });
  const ids = [];
  for await (const c of ig.listComments('42')) ids.push(c.id);
  assert.deepEqual(ids, ['1', '2', '3']);
  assert.match(calls[0], /graph\.facebook\.com\/v27\.0\/42\/comments\?.*access_token=t/);
});

test('reply POSTs the message and rate-limit errors are flagged', async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), init };
    return json({ error: { message: 'Application request limit reached', code: 4 } }, 400);
  };
  const ig = createInstagramClient({ token: 't', version: 'v27.0' });
  await assert.rejects(ig.reply('99', 'hello'), (err) => err.isRateLimit && err.code === 4);
  assert.equal(seen.init.method, 'POST');
  assert.equal(seen.url, 'https://graph.facebook.com/v27.0/99/replies');
  assert.equal(seen.init.body.get('message'), 'hello');
});

test('getAccount uses the single assigned account, or asks for IG_ACCOUNT_ID when there are several', async () => {
  const accounts = [{ id: '111', username: 'mypage' }];
  globalThis.fetch = async (url) => {
    assert.match(String(url), /graph\.facebook\.com\/v27\.0\/me\/assigned_instagram_accounts/);
    return json({ data: accounts });
  };
  const ig = createInstagramClient({ token: 't', version: 'v27.0' });
  assert.deepEqual(await ig.getAccount(), { id: '111', username: 'mypage' });

  accounts.push({ id: '222', username: 'other' });
  await assert.rejects(ig.getAccount(), /set IG_ACCOUNT_ID to one of: 111 \(@mypage\), 222 \(@other\)/);
});

test('listComments falls back to from.username', async () => {
  globalThis.fetch = async () => json({ data: [{ id: '1', text: 'hi', from: { id: '9', username: 'sara' } }] });
  const ig = createInstagramClient({ token: 't', version: 'v27.0' });
  const out = [];
  for await (const c of ig.listComments('42')) out.push(c.username);
  assert.deepEqual(out, ['sara']);
});

test('privateReply POSTs JSON to /<ig-id>/messages with the comment as recipient', async () => {
  let seen;
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), init };
    return json({ recipient_id: 'r', message_id: 'm' });
  };
  const ig = createInstagramClient({ token: 't', version: 'v27.0' });
  await ig.privateReply('111', '99', 'recipe 🤎');
  assert.equal(seen.url, 'https://graph.facebook.com/v27.0/111/messages');
  assert.equal(seen.init.headers.Authorization, 'Bearer t');
  assert.deepEqual(JSON.parse(seen.init.body), { recipient: { comment_id: '99' }, message: { text: 'recipe 🤎' } });
});
