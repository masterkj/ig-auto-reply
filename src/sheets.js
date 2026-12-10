// Minimal Google Sheets v4 client authenticated with a service account.
import { JWT } from 'google-auth-library';

export function createSheetsClient({ sheetId, credentialsJson }) {
  let credentials;
  try {
    credentials = JSON.parse(credentialsJson);
  } catch {
    throw new Error('GOOGLE_SERVICE_ACCOUNT_JSON is not valid JSON (paste the whole key file)');
  }

  const auth = new JWT({
    email: credentials.client_email,
    key: credentials.private_key,
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${sheetId}`;

  async function request(path, { method = 'GET', params = {}, body } = {}) {
    const url = new URL(base + path);
    for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);

    const res = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${(await auth.getAccessToken()).token}`,
        'Content-Type': 'application/json',
      },
      body: body && JSON.stringify(body),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const hint = res.status === 403 || res.status === 404
        ? ` (is the sheet shared with ${credentials.client_email} as Editor?)`
        : '';
      throw new Error(`Google Sheets: ${data.error?.message || `HTTP ${res.status}`}${hint}`);
    }
    return data;
  }

  const range = (r) => `/values/${encodeURIComponent(r)}`;

  return {
    serviceAccountEmail: credentials.client_email,

    async getValues(r) {
      const data = await request(range(r));
      return data.values ?? [];
    },

    // RAW keeps comment text like "=HYPERLINK(...)" from being treated as a formula.
    appendRows(r, rows) {
      return request(`${range(r)}:append`, {
        method: 'POST',
        params: { valueInputOption: 'RAW', insertDataOption: 'INSERT_ROWS' },
        body: { values: rows },
      });
    },

    // USER_ENTERED so "TRUE" becomes a real checkbox value.
    setValues(r, rows) {
      return request(range(r), {
        method: 'PUT',
        params: { valueInputOption: 'USER_ENTERED' },
        body: { values: rows },
      });
    },

    async getTabs() {
      const data = await request('', { params: { fields: 'sheets.properties(sheetId,title)' } });
      return data.sheets.map((s) => s.properties);
    },

    batchUpdate(requests) {
      return request(':batchUpdate', { method: 'POST', body: { requests } });
    },
  };
}
