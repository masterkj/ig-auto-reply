// Creates the Rules and Log tabs (with headers and checkboxes) if they don't exist yet.
// Safe to run more than once. Usage: npm run setup-sheet
import { sheetsConfig } from './config.js';
import { createSheetsClient } from './sheets.js';
import { RULE_HEADERS, LOG_HEADERS } from './rules.js';

async function main() {
  const cfg = sheetsConfig();
  const sheets = createSheetsClient(cfg);

  const existing = new Set((await sheets.getTabs()).map((t) => t.title));
  const missing = [cfg.rulesTab, cfg.logTab].filter((title) => !existing.has(title));
  if (missing.length > 0) {
    await sheets.batchUpdate(missing.map((title) => ({ addSheet: { properties: { title } } })));
  }

  const tabs = new Map((await sheets.getTabs()).map((t) => [t.title, t.sheetId]));
  const rulesId = tabs.get(cfg.rulesTab);
  const logId = tabs.get(cfg.logTab);

  if (missing.includes(cfg.rulesTab)) {
    await sheets.setValues(`${cfg.rulesTab}!A1`, [
      RULE_HEADERS,
      ['https://www.instagram.com/p/REPLACE_ME/', 'recipe', 'TRUE', 'Here is the recipe {username} 🤎 ...', 'Check your DMs {username}! 📩', 'Sent you the details {username} 🙌'],
      ['https://www.instagram.com/p/REPLACE_ME/', '*', 'FALSE', '', 'Thanks for commenting {username}! ❤️', 'Appreciate you {username}! 🙏'],
    ]);
  }
  if (missing.includes(cfg.logTab)) {
    await sheets.setValues(`${cfg.logTab}!A1`, [LOG_HEADERS]);
  }

  const boldFrozenHeader = (sheetId) => [
    {
      repeatCell: {
        range: { sheetId, startRowIndex: 0, endRowIndex: 1 },
        cell: { userEnteredFormat: { textFormat: { bold: true } } },
        fields: 'userEnteredFormat.textFormat.bold',
      },
    },
    {
      updateSheetProperties: {
        properties: { sheetId, gridProperties: { frozenRowCount: 1 } },
        fields: 'gridProperties.frozenRowCount',
      },
    },
  ];

  await sheets.batchUpdate([
    ...boldFrozenHeader(rulesId),
    ...boldFrozenHeader(logId),
    // "Active" column as checkboxes.
    {
      setDataValidation: {
        range: { sheetId: rulesId, startRowIndex: 1, endRowIndex: 500, startColumnIndex: 2, endColumnIndex: 3 },
        rule: { condition: { type: 'BOOLEAN' }, strict: true },
      },
    },
  ]);

  console.log(missing.length ? `Created tabs: ${missing.join(', ')}` : 'Tabs already exist; refreshed formatting.');
  console.log(`Sheet is shared with the bot as: ${sheets.serviceAccountEmail}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exitCode = 1;
});
