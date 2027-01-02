import { LocalStore } from "./local";
import { SheetsStore } from "./sheets";
import type { Store } from "./types";

export type { RowChange, Store, StoredRow } from "./types";

import type { TabName } from "../schema";

let store: Store | undefined;

/** Called after every write, with the tab written (caches clear themselves here). */
const writeListeners = new Set<(tab: TabName) => void>();
export function onWrite(fn: (tab: TabName) => void) {
  writeListeners.add(fn);
}

function notifying(s: Store): Store {
  const after = async <T>(tabs: TabName | TabName[], p: Promise<T>) => {
    try {
      return await p;
    } finally {
      for (const tab of new Set([tabs].flat())) for (const fn of writeListeners) fn(tab);
    }
  };
  return {
    getRows: (tab) => s.getRows(tab),
    appendRows: (tab, rows) => after(tab, s.appendRows(tab, rows)),
    updateRow: (tab, i, row) => after(tab, s.updateRow(tab, i, row)),
    deleteRows: (tab, idx) => after(tab, s.deleteRows(tab, idx)),
    writeRows: (changes) => after(changes.map((c) => c.tab), s.writeRows(changes)),
    replaceAll: (tab, rows) => after(tab, s.replaceAll(tab, rows)),
    ensureTabs: () => s.ensureTabs(),
  };
}

export function getStore(): Store {
  if (store) return store;
  const backend = process.env.STORAGE_BACKEND ?? (process.env.SPREADSHEET_ID ? "sheets" : "local");
  if (backend === "sheets") {
    const id = process.env.SPREADSHEET_ID;
    const key = process.env.GOOGLE_SERVICE_ACCOUNT_KEY;
    if (!id || !key) throw new Error("SPREADSHEET_ID and GOOGLE_SERVICE_ACCOUNT_KEY must be set");
    store = notifying(new SheetsStore(id, key));
  } else {
    store = notifying(new LocalStore());
  }
  return store;
}

/** For tests. */
export function setStore(s: Store | undefined) {
  store = s && notifying(s);
}
