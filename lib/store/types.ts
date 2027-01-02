import type { RawRow, TabName } from "../schema";

export interface StoredRow {
  /** 0-based position among data rows (header excluded). */
  index: number;
  data: RawRow;
}

/** One row to overwrite, or to delete (row: null). */
export interface RowChange {
  tab: TabName;
  index: number;
  row: RawRow | null;
}

/**
 * What a deleted row holds in its first cell. Rows are marked rather than
 * removed: removing one would move every row below it, and someone saving at
 * the same moment would then write over the wrong row.
 */
export const DELETED = "#deleted";

/**
 * Row-level access to the spreadsheet tabs. A row keeps its index for good
 * (deleted rows stay as a marked blank that getRows leaves out).
 */
export interface Store {
  getRows(tab: TabName): Promise<StoredRow[]>;
  appendRows(tab: TabName, rows: RawRow[]): Promise<void>;
  updateRow(tab: TabName, index: number, row: RawRow): Promise<void>;
  deleteRows(tab: TabName, indices: number[]): Promise<void>;
  /** Overwrite and delete rows, in any tabs, in one request. */
  writeRows(changes: RowChange[]): Promise<void>;
  /** Overwrite a whole tab (used by migration). */
  replaceAll(tab: TabName, rows: RawRow[]): Promise<void>;
  /** Create any missing tabs and write header rows. */
  ensureTabs(): Promise<void>;
}
