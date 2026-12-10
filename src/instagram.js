// Minimal client for the Instagram API with Unified Login (graph.facebook.com).
// The token is a system-user token: /me is the system user, not the Instagram account.

// Error codes Meta uses for throttling: stop the run and try again later.
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);

export class InstagramApiError extends Error {
  constructor(message, { status, code, subcode } = {}) {
    super(message);
    this.name = 'InstagramApiError';
    this.status = status;
    this.code = code;
    this.subcode = subcode;
  }

  get isRateLimit() {
    return this.status === 429 || RATE_LIMIT_CODES.has(this.code);
  }
}

export function createInstagramClient({ token, version, accountId }) {
  const base = `https://graph.facebook.com/${version}`;

  async function request(pathOrUrl, { method = 'GET', params = {}, json } = {}) {
    const url = new URL(pathOrUrl.startsWith('https://') ? pathOrUrl : base + pathOrUrl);
    const init = { method };

    if (json) {
      init.headers = { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` };
      init.body = JSON.stringify(json);
    } else if (method === 'GET') {
      for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
      if (!url.searchParams.has('access_token')) url.searchParams.set('access_token', token);
    } else {
      init.body = new URLSearchParams({ ...params, access_token: token });
    }

    const res = await fetch(url, init);
    const body = await res.json().catch(() => ({}));
    if (!res.ok || body.error) {
      const err = body.error ?? {};
      throw new InstagramApiError(err.message || `HTTP ${res.status}`, {
        status: res.status,
        code: err.code,
        subcode: err.error_subcode,
      });
    }
    return body;
  }

  // Follows `paging.next` links and yields every item.
  async function* paginate(path, params) {
    let page = await request(path, { params });
    while (true) {
      yield* page.data ?? [];
      if (!page.paging?.next) return;
      page = await request(page.paging.next);
    }
  }

  return {
    // The Instagram account this token manages: IG_ACCOUNT_ID if set, else the only assigned one.
    async getAccount() {
      if (accountId) return request(`/${accountId}`, { params: { fields: 'id,username' } });

      const { data = [] } = await request('/me/assigned_instagram_accounts', { params: { fields: 'id,username' } });
      if (data.length === 1) return data[0];
      if (data.length === 0) throw new Error('No Instagram account is assigned to this token');
      const list = data.map((a) => `${a.id} (@${a.username})`).join(', ');
      throw new Error(`This token manages several Instagram accounts; set IG_ACCOUNT_ID to one of: ${list}`);
    },

    listMedia: (igAccountId) =>
      paginate(`/${igAccountId}/media`, { fields: 'id,permalink,shortcode', limit: '50' }),

    // Top-level comments only; replies to comments are not included.
    async *listComments(mediaId) {
      const comments = paginate(`/${mediaId}/comments`, {
        fields: 'id,text,timestamp,username,from{id,username}',
        limit: '50',
      });
      for await (const c of comments) yield { ...c, username: c.username ?? c.from?.username };
    },

    reply: (commentId, message) =>
      request(`/${commentId}/replies`, { method: 'POST', params: { message } }),

    // DM to the commenter. One per comment, within 7 days of it (needs instagram_manage_messages).
    privateReply: (igAccountId, commentId, text) =>
      request(`/${igAccountId}/messages`, {
        method: 'POST',
        json: { recipient: { comment_id: commentId }, message: { text } },
      }),
  };
}
