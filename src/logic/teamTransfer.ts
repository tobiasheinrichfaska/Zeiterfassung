import { canonicalJson, type Json } from './canonical.ts';
import type { MonthKey, TimeBook, Workday } from './model.ts';
import { totalBreakMinutes, workMinutes } from './summary.ts';
import { isMonthKey, monthOf } from './time.ts';
import { checkWorkday } from './validate.ts';
import {
  TEAM_LIMITS,
  isDeviceId,
  senderRefusal,
  type Employee,
  type MitarbeiterTeam,
  type SoziusTeam,
  type TeamDevice,
  type TeamResult,
} from './team.ts';

/**
 * What an employee device sends to the Sozius devices (sealed in the I/O layer) and how a Sozius device
 * keeps what it read in. Pure: no clock, no crypto.
 */

export const TRANSFER_FORMAT = 'zeiterfassung-uebertragung';
export const TRANSFER_VERSION = 1;
export const OVERVIEW_FORMAT = 'zeiterfassung-uebersicht';
export const OVERVIEW_VERSION = 1;

/** The content of one transfer file: the sending device's days, by month. */
export interface TransferPayload {
  format: typeof TRANSFER_FORMAT;
  version: typeof TRANSFER_VERSION;
  device: string;
  /** Counts up with every file of this device: a smaller number is an older state. */
  seq: number;
  /** When the file was made (device clock of the sender). */
  createdAt: string;
  months: Record<MonthKey, Workday[]>;
}

/** What a Sozius device keeps per employee device. */
export interface ReceivedState {
  seq: number;
  createdAt: string;
  /** When this device read the file in (its own clock). */
  receivedAt: string;
  months: Record<MonthKey, Workday[]>;
}

export interface Overview {
  format: typeof OVERVIEW_FORMAT;
  version: typeof OVERVIEW_VERSION;
  devices: Record<string, ReceivedState>;
}

export const emptyOverview = (): Overview => ({
  format: OVERVIEW_FORMAT,
  version: OVERVIEW_VERSION,
  devices: {},
});

const PLAIN = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;
const hasExactly = (o: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isIso = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isSeq = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 1;

const DAY_KEYS = ['date', 'startMin', 'endMin', 'breaks', 'origin', 'note', 'recordedAt'];

/** A copy of exactly the members of a day (nothing else travels). */
const dayOf = (d: Workday): Workday => ({
  date: d.date,
  startMin: d.startMin,
  endMin: d.endMin,
  breaks: d.breaks.map((b) => ({ ...b })),
  origin: d.origin,
  note: d.note,
  recordedAt: d.recordedAt,
});

/** The days of a book by month, oldest first. */
function monthsOf(book: TimeBook): Record<MonthKey, Workday[]> {
  const out: Record<MonthKey, Workday[]> = {};
  for (const day of Object.values(book.days).sort((a, b) => a.date.localeCompare(b.date))) {
    (out[monthOf(day.date)] ??= []).push(dayOf(day));
  }
  return out;
}

/**
 * The text of a transfer file's content (canonical JSON) with the number `team.seq` (already counted up
 * by `nextTransfer`). Every month the device still holds goes in; months purged here stay with the Sozius.
 */
export function transferText(
  book: TimeBook,
  team: MitarbeiterTeam,
  now: string,
): TeamResult<string> {
  if (team.confirmedAt === null) return { ok: false, reason: 'not-confirmed' };
  const months = monthsOf(book);
  const count = Object.keys(months).length;
  if (count === 0) return { ok: false, reason: 'nothing-to-send' };
  if (count > TEAM_LIMITS.maxTransferMonths) return { ok: false, reason: 'transfer-too-large' };
  const payload: TransferPayload = {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    device: team.own.device,
    seq: team.seq,
    createdAt: now,
    months,
  };
  return { ok: true, value: canonicalJson(payload as unknown as Json) };
}

function readDay(v: unknown, month: MonthKey): Workday | undefined {
  if (!PLAIN(v) || !hasExactly(v, DAY_KEYS) || !Array.isArray(v.breaks)) return undefined;
  const breaks = (v.breaks as unknown[]).map((b) => (PLAIN(b) ? { ...b } : b));
  const day = { ...(v as unknown as Workday), breaks } as Workday;
  for (const b of breaks) {
    if (!PLAIN(b)) return undefined;
    const keys = b.kind === 'length' ? ['kind', 'minutes'] : ['kind', 'fromMin', 'toMin'];
    if (!hasExactly(b, keys)) return undefined;
  }
  if (checkWorkday(day) !== null || monthOf(day.date) !== month) return undefined;
  return dayOf(day);
}

function readMonths(v: unknown): Record<MonthKey, Workday[]> | undefined {
  if (!PLAIN(v)) return undefined;
  const keys = Object.keys(v);
  if (keys.length > TEAM_LIMITS.maxTransferMonths) return undefined;
  const out: Record<MonthKey, Workday[]> = {};
  for (const month of keys) {
    const list = v[month];
    if (!isMonthKey(month) || !Array.isArray(list) || list.length > 31) return undefined;
    const days: Workday[] = [];
    for (const raw of list) {
      const day = readDay(raw, month);
      if (!day) return undefined;
      days.push(day);
    }
    if (new Set(days.map((d) => d.date)).size !== days.length) return undefined;
    out[month] = days.sort((a, b) => a.date.localeCompare(b.date));
  }
  return out;
}

/** Strict reader of a transfer file's content (after the envelope was opened and its author checked). */
export function readTransfer(text: string): TransferPayload | undefined {
  let v: unknown;
  try {
    v = JSON.parse(text);
  } catch {
    return undefined;
  }
  if (!PLAIN(v) || !hasExactly(v, ['format', 'version', 'device', 'seq', 'createdAt', 'months'])) {
    return undefined;
  }
  if (v.format !== TRANSFER_FORMAT || v.version !== TRANSFER_VERSION) return undefined;
  if (!isDeviceId(v.device) || !isSeq(v.seq) || !isIso(v.createdAt)) return undefined;
  const months = readMonths(v.months);
  if (!months) return undefined;
  return {
    format: TRANSFER_FORMAT,
    version: TRANSFER_VERSION,
    device: v.device,
    seq: v.seq,
    createdAt: v.createdAt,
    months,
  };
}

export type TransferOutcome =
  /** Taken: these months were replaced. */
  | { kind: 'taken'; overview: Overview; months: MonthKey[] }
  /** The same file (same number) was read before: nothing changes. */
  | { kind: 'same' }
  /** An older state than the one held: not taken, shown with both numbers. */
  | { kind: 'older'; held: number; heldCreatedAt: string; file: number };

/**
 * A Sozius device reads a transfer in. `from` is the author the envelope's signature proved; the content
 * must name the same device. A repeat changes nothing; an older file never replaces a newer state (the
 * outcome says so). Months in the file replace those months of that device; others stay.
 */
export function applyTransfer(
  overview: Overview,
  team: SoziusTeam,
  from: string,
  payload: TransferPayload,
  now: string,
): TeamResult<TransferOutcome> {
  const refusal = senderRefusal(team, from);
  if (refusal) return { ok: false, reason: refusal };
  if (payload.device !== from) return { ok: false, reason: 'transfer-damaged' };
  const held = overview.devices[from];
  if (held && payload.seq === held.seq) return { ok: true, value: { kind: 'same' } };
  if (held && payload.seq < held.seq) {
    return {
      ok: true,
      value: { kind: 'older', held: held.seq, heldCreatedAt: held.createdAt, file: payload.seq },
    };
  }
  const months = { ...(held?.months ?? {}), ...payload.months };
  const next: Overview = {
    ...overview,
    devices: {
      ...overview.devices,
      [from]: { seq: payload.seq, createdAt: payload.createdAt, receivedAt: now, months },
    },
  };
  if (serializeOverview(next).length > TEAM_LIMITS.maxOverviewChars) {
    return { ok: false, reason: 'overview-full' };
  }
  return {
    ok: true,
    value: { kind: 'taken', overview: next, months: Object.keys(payload.months).sort() },
  };
}

export const serializeOverview = (o: Overview): string => canonicalJson(o as unknown as Json);

/** Strict reader of the stored overview (null = nothing stored: empty). Undefined = unreadable. */
export function parseOverview(raw: string | null): Overview | undefined {
  if (raw === null) return emptyOverview();
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return undefined;
  }
  if (!PLAIN(v) || !hasExactly(v, ['format', 'version', 'devices']) || !PLAIN(v.devices)) {
    return undefined;
  }
  if (v.format !== OVERVIEW_FORMAT || v.version !== OVERVIEW_VERSION) return undefined;
  const devices: Record<string, ReceivedState> = {};
  for (const [id, state] of Object.entries(v.devices)) {
    if (!isDeviceId(id) || !PLAIN(state)) return undefined;
    if (!hasExactly(state, ['seq', 'createdAt', 'receivedAt', 'months'])) return undefined;
    if (!isSeq(state.seq) || !isIso(state.createdAt) || !isIso(state.receivedAt)) return undefined;
    const months = readMonths(state.months);
    if (!months) return undefined;
    devices[id] = {
      seq: state.seq,
      createdAt: state.createdAt,
      receivedAt: state.receivedAt,
      months,
    };
  }
  return { format: OVERVIEW_FORMAT, version: OVERVIEW_VERSION, devices };
}

// ── what the Sozius sees ──────────────────────────────────────────────────────────────────────────

export interface EmployeeRow {
  employee: Employee;
  devices: TeamDevice[];
  /** Newest „Stand“ over its devices: when the newest file read in was made (sender's clock). */
  standAt: string | null;
  /** When the newest file was read in here. */
  receivedAt: string | null;
  months: MonthKey[];
}

export function employeeRows(team: SoziusTeam, overview: Overview): EmployeeRow[] {
  return team.employees
    .map((employee): EmployeeRow => {
      const devices = team.devices.filter((d) => d.employee === employee.id);
      const states = devices.map((d) => overview.devices[d.device]).filter((s) => s !== undefined);
      const newest = (pick: (s: ReceivedState) => string) => states.map(pick).sort().at(-1) ?? null;
      const months = new Set(states.flatMap((s) => Object.keys(s.months)));
      return {
        employee,
        devices,
        standAt: newest((s) => s.createdAt),
        receivedAt: newest((s) => s.receivedAt),
        months: [...months].sort().reverse(),
      };
    })
    .sort((a, b) => a.employee.name.localeCompare(b.employee.name, 'de'));
}

export interface OverviewDay {
  date: string;
  deviceName: string;
  startMin: number;
  endMin: number | null;
  breakMinutes: number;
  workMinutes: number | null;
  note: string;
  /** Another device of the same employee has a day with this date too. */
  twice: boolean;
}

export interface EmployeeMonth {
  rows: OverviewDay[];
  /** Sum over finished days (a date held twice counts each time; such rows are marked). */
  workMinutes: number;
  openDays: number;
}

export function employeeMonth(
  team: SoziusTeam,
  overview: Overview,
  employeeId: string,
  month: MonthKey,
): EmployeeMonth {
  const rows: OverviewDay[] = [];
  for (const d of team.devices.filter((x) => x.employee === employeeId)) {
    for (const day of overview.devices[d.device]?.months[month] ?? []) {
      rows.push({
        date: day.date,
        deviceName: d.name,
        startMin: day.startMin,
        endMin: day.endMin,
        breakMinutes: totalBreakMinutes(day),
        workMinutes: workMinutes(day),
        note: day.note,
        twice: false,
      });
    }
  }
  rows.sort((a, b) => a.date.localeCompare(b.date) || a.deviceName.localeCompare(b.deviceName));
  const counts = new Map<string, number>();
  for (const r of rows) counts.set(r.date, (counts.get(r.date) ?? 0) + 1);
  for (const r of rows) r.twice = (counts.get(r.date) ?? 0) > 1;
  return {
    rows,
    workMinutes: rows.reduce((sum, r) => sum + (r.workMinutes ?? 0), 0),
    openDays: rows.filter((r) => r.endMin === null).length,
  };
}
