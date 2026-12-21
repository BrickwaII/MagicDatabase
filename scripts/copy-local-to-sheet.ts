// Copy everything in the local test data (.data/db.json) into the real Google Sheet,
// so the live site starts with the work done locally (guest assignments, linked
// decks, pictures, deck history) instead of a fresh import.
//
//   npx tsx scripts/copy-local-to-sheet.ts            dry run: counts only
//   npx tsx scripts/copy-local-to-sheet.ts --write    replace the sheet's tabs
//
// Needs SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_KEY in .env.local. Test emails
// (@example.com) are dropped: add real ones afterwards with setup-sheet --admin
// and the Admin page.
import "./env";
import { LocalStore } from "../lib/store/local";
import { SheetsStore } from "../lib/store/sheets";
import { TABS, type TabName } from "../lib/schema";

async function main() {
  const write = process.argv.includes("--write");
  const id = process.env.SPREADSHEET_ID;
  const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
  if (write && (!id || !key)) throw new Error("Set SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_KEY in .env.local first");
  const local = new LocalStore();
  const sheet = write ? new SheetsStore(id!, key!) : null;
  if (sheet) await sheet.ensureTabs();
  for (const tab of Object.keys(TABS) as TabName[]) {
    let rows = (await local.getRows(tab)).map((r) => r.data);
    if (tab === "Players") rows = rows.map((r) => (/@example\.com$/i.test(r.email ?? "") ? { ...r, email: "" } : r));
    const there = sheet ? (await sheet.getRows(tab)).length : 0;
    if (sheet) await sheet.replaceAll(tab, rows);
    console.log(`${tab}: ${rows.length} rows${write ? ` written (replaced ${there})` : ""}`);
  }
  if (!write) console.log("Dry run only. Re-run with --write to copy into the sheet.");
}

main().catch((e) => {
  console.error(e.message ?? e);
  process.exit(1);
});
