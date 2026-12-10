// Loads settings from environment variables (or a local .env file when present).
try {
  process.loadEnvFile();
} catch {
  // No .env file: rely on real environment variables (e.g. GitHub Actions secrets).
}

function required(name) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name} (see .env.example)`);
  return value;
}

function number(name, fallback) {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < 0) throw new Error(`${name} must be a non-negative number`);
  return value;
}

export function instagramConfig() {
  return {
    token: required('IG_ACCESS_TOKEN'),
    version: process.env.IG_GRAPH_VERSION || 'v27.0',
    accountId: process.env.IG_ACCOUNT_ID || undefined,
  };
}

export function sheetsConfig() {
  return {
    sheetId: required('GOOGLE_SHEET_ID'),
    credentialsJson: required('GOOGLE_SERVICE_ACCOUNT_JSON'),
    rulesTab: process.env.RULES_TAB || 'Rules',
    logTab: process.env.LOG_TAB || 'Log',
  };
}

export function replyConfig() {
  const minDelay = number('MIN_DELAY_SECONDS', 10);
  const maxDelay = number('MAX_DELAY_SECONDS', 20);
  if (maxDelay < minDelay) throw new Error('MAX_DELAY_SECONDS must be >= MIN_DELAY_SECONDS');
  return {
    maxRepliesPerRun: number('MAX_REPLIES_PER_RUN', 25),
    minDelayMs: minDelay * 1000,
    maxDelayMs: maxDelay * 1000,
  };
}
