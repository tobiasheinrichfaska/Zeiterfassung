import { DEVICE_ID, DEVICE_NAME, isPoint } from 'device-sync';
import { sha256Bytes } from './sha256.ts';
import { textOk } from './validate.ts';

/**
 * The device group („Verbund“): who invited whom, which device belongs to which employee, which
 * invitations were used. Pure: times and randomness come in as parameters, refusals are codes
 * (`TeamReason`). The cryptography (keys, invitation proof, sealed file) is in `src/io/team.ts` and
 * uses `device-sync`; this file keeps only what is stored and decided.
 *
 * Two roles: a „Sozius“ device invites employee devices, keeps the binding device → employee (the one
 * that counts) and reads their times (read only). A „Mitarbeiter“ device knows the Sozius devices it may
 * send its times to and nothing about other employees.
 */

/** Vault slot of the group state (small: roles, devices, invitations). */
export const TEAM_SLOT = 'verbund';
/** Vault slot of the times a Sozius device has read in (only on a Sozius device). */
export const OVERVIEW_SLOT = 'uebersicht';
/** The app id every `device-sync` marker of this app carries (fixed for good). */
export const TEAM_APP_ID = 'zeiterfassung';
export const TEAM_FORMAT = 'zeiterfassung-verbund';
export const TEAM_VERSION = 1;

export type TeamRole = 'sozius' | 'mitarbeiter';
export const ROLE_SOZIUS: TeamRole = 'sozius';
export const ROLE_MITARBEITER: TeamRole = 'mitarbeiter';

/** Every limit of the group in one place (tests tie their boundaries to it, the data model lists it). */
export const TEAM_LIMITS = {
  maxEmployees: 200,
  maxDevices: 400,
  /** Invitations kept in the ledger (open, used and expired ones of the last `invitationKeepDays`). */
  maxInvitations: 100,
  invitationKeepDays: 30,
  /** An invitation lives this long (the `device-sync` invitation: 24 hours). */
  invitationHours: 24,
  maxSoziusDevices: 16,
  maxEmployeeNameChars: 100,
  /** Groups of four digits of the pair code both devices show. */
  pairCodeGroups: 8,
  /** Longest transfer file (characters of the sealed envelope). */
  maxTransferChars: 3_000_000,
  /** Longest stored overview of a Sozius device (plain characters). */
  maxOverviewChars: 2_000_000,
  maxTransferMonths: 120,
} as const;

/** Refusal codes of the group (the UI owns the words: `TEAM_TEXTS`). */
export type TeamReason =
  | 'team-exists'
  | 'no-team'
  | 'device-has-times'
  | 'bad-device-name'
  | 'bad-employee-name'
  | 'too-many-employees'
  | 'no-such-employee'
  | 'not-sozius'
  | 'not-mitarbeiter'
  | 'bad-invitation'
  | 'invitation-expired'
  | 'invitation-role'
  | 'own-invitation'
  | 'bad-reply'
  | 'reply-other-device'
  | 'reply-unknown'
  | 'invitation-used'
  | 'device-known'
  | 'too-many-devices'
  | 'too-many-invitations'
  | 'no-such-device'
  | 'already-blocked'
  | 'not-confirmed'
  | 'nothing-to-send'
  | 'transfer-too-large'
  | 'not-a-transfer'
  | 'transfer-not-for-us'
  | 'unknown-sender'
  | 'blocked-sender'
  | 'transfer-damaged'
  | 'bad-signature'
  | 'overview-full'
  | 'bad-team-data'
  | 'keys-missing'
  | 'keys-unavailable'
  | 'crypto-failed';

export type TeamResult<T> = { ok: true; value: T } | { ok: false; reason: TeamReason };
const pass = <T>(value: T): TeamResult<T> => ({ ok: true, value });
const refuse = (reason: TeamReason): { ok: false; reason: TeamReason } => ({ ok: false, reason });

/** What a device says about itself: id, display name, its two public keys (P-256 points). */
export interface Intro {
  device: string;
  name: string;
  sig: string;
  dh: string;
}

export interface Employee {
  /** `ma-` and 16 hex digits, chosen on the Sozius device. */
  id: string;
  name: string;
  createdAt: string;
}

/** An employee device as the Sozius device keeps it; the binding to `employee` counts only here. */
export interface TeamDevice extends Intro {
  employee: string;
  addedAt: string;
  /** When it was blocked (no more files are read from it); null = not blocked. */
  blockedAt: string | null;
}

/** The ledger of invitations: an invitation is taken once; the code never leaves the Sozius device but in the link. */
export interface InvitationRecord {
  /** The one-time code (16 bytes, base64url). */
  code: string;
  employee: string;
  createdAt: string;
  /** Valid until (ms since 1970; at this instant it is over). */
  until: number;
  usedAt: string | null;
  usedBy: string | null;
}

interface TeamHead {
  format: typeof TEAM_FORMAT;
  version: typeof TEAM_VERSION;
  own: Intro;
  createdAt: string;
}

export interface SoziusTeam extends TeamHead {
  role: 'sozius';
  employees: Employee[];
  devices: TeamDevice[];
  invitations: InvitationRecord[];
}

export interface MitarbeiterTeam extends TeamHead {
  role: 'mitarbeiter';
  /** The Sozius devices this device seals its times for (from the invitation; checked by the pair code). */
  sozius: Intro[];
  /** When the pair code was confirmed on this device; null = not yet (nothing can be sent). */
  confirmedAt: string | null;
  /** The answer text for the Sozius device (shown again until confirmed). */
  reply: string;
  pairCode: string;
  /** Number of the last transfer file made here (0 = none yet); every file gets the next one. */
  seq: number;
  /** When the last transfer file was made (device clock); null = none yet. */
  sentAt: string | null;
}

export type Team = SoziusTeam | MitarbeiterTeam;

// ── checks ──────────────────────────────────────────────────────────────────────────────────────────

const PLAIN = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' &&
  v !== null &&
  !Array.isArray(v) &&
  Object.getPrototypeOf(v) === Object.prototype;
const hasExactly = (o: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(o).length === keys.length && keys.every((k) => Object.hasOwn(o, k));
const isIso = (v: unknown): v is string =>
  typeof v === 'string' && v.length <= 40 && !Number.isNaN(Date.parse(v));
const isCount = (v: unknown): v is number =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
const EMPLOYEE_ID = /^ma-[0-9a-f]{16}$/;
const CODE = /^[A-Za-z0-9_-]{22}$/;

export const deviceNameOk = (name: unknown): name is string =>
  typeof name === 'string' && DEVICE_NAME.test(name);
export const employeeNameOk = (name: unknown): name is string =>
  textOk(name, TEAM_LIMITS.maxEmployeeNameChars) && name.trim().length > 0;
export const isDeviceId = (v: unknown): v is string => typeof v === 'string' && DEVICE_ID.test(v);
export const isEmployeeId = (v: unknown): v is string =>
  typeof v === 'string' && EMPLOYEE_ID.test(v);

export function readIntro(v: unknown): Intro | undefined {
  if (!PLAIN(v) || !hasExactly(v, ['device', 'name', 'sig', 'dh'])) return undefined;
  const { device, name, sig, dh } = v;
  if (!isDeviceId(device) || !deviceNameOk(name) || !isPoint(sig) || !isPoint(dh)) return undefined;
  return { device, name, sig, dh };
}

const introOf = (i: Intro): Intro => ({ device: i.device, name: i.name, sig: i.sig, dh: i.dh });

/** A new employee id from 8 random bytes. */
export function newEmployeeId(random: Uint8Array): string {
  if (!(random instanceof Uint8Array) || random.length !== 8) {
    throw new TypeError('an employee id needs 8 random bytes');
  }
  return `ma-${Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

// ── the pair code ─────────────────────────────────────────────────────────────────────────────────

const field = (text: string): string => `${new TextEncoder().encode(text).length}:${text}`;

/**
 * The code both devices show after the answer: groups of four digits from SHA-256 over both
 * introductions (Sozius device first). The invitation link carries no signature, so a link changed on
 * its way would bring other keys; the same code on both screens shows both devices hold the same keys.
 * 8 groups carry about 106 bits.
 */
export function pairCode(sozius: Intro, member: Intro): string {
  const text = [
    `${TEAM_APP_ID}-paar:1`,
    ...[sozius, member].flatMap((i) => [field(i.device), field(i.sig), field(i.dh)]),
  ].join('|');
  const hash = sha256Bytes(new TextEncoder().encode(text));
  const groups: string[] = [];
  for (let i = 0; i < TEAM_LIMITS.pairCodeGroups * 2; i += 2) {
    const n = (((hash[i] ?? 0) << 8) | (hash[i + 1] ?? 0)) % 10000;
    groups.push(String(n).padStart(4, '0'));
  }
  return groups.join(' ');
}

// ── Sozius device ─────────────────────────────────────────────────────────────────────────────────

/**
 * The first Sozius device: only on a device without a group and without recorded times (a device
 * that recorded times is an employee's; it must not quietly turn into the one that reads everyone's).
 */
export function newSoziusTeam(
  current: Team | null,
  own: Intro,
  recordedDays: number,
  now: string,
): TeamResult<SoziusTeam> {
  if (current) return refuse('team-exists');
  if (recordedDays > 0) return refuse('device-has-times');
  if (!deviceNameOk(own.name)) return refuse('bad-device-name');
  if (!readIntro(own)) return refuse('crypto-failed');
  return pass({
    format: TEAM_FORMAT,
    version: TEAM_VERSION,
    role: 'sozius',
    own: introOf(own),
    createdAt: now,
    employees: [],
    devices: [],
    invitations: [],
  });
}

export function addEmployee(
  team: Team | null,
  id: string,
  name: string,
  now: string,
): TeamResult<SoziusTeam> {
  if (!team || team.role !== 'sozius') return refuse('not-sozius');
  const trimmed = typeof name === 'string' ? name.trim() : name;
  if (!employeeNameOk(trimmed)) return refuse('bad-employee-name');
  if (team.employees.length >= TEAM_LIMITS.maxEmployees) return refuse('too-many-employees');
  if (!isEmployeeId(id) || team.employees.some((e) => e.id === id)) return refuse('crypto-failed');
  return pass({ ...team, employees: [...team.employees, { id, name: trimmed, createdAt: now }] });
}

export type InvitationState = 'open' | 'used' | 'expired';

export function invitationState(rec: InvitationRecord, nowMs: number): InvitationState {
  if (rec.usedAt !== null) return 'used';
  return nowMs < rec.until ? 'open' : 'expired';
}

/** Drops ledger entries that ended more than `invitationKeepDays` ago (used or not). */
function prune(list: readonly InvitationRecord[], nowMs: number): InvitationRecord[] {
  const keep = TEAM_LIMITS.invitationKeepDays * 86_400_000;
  return list.filter((r) => nowMs - r.until < keep);
}

/** A new invitation goes into the ledger (the code was drawn and the link made in the I/O layer). */
export function recordInvitation(
  team: Team | null,
  rec: InvitationRecord,
  nowMs: number,
): TeamResult<SoziusTeam> {
  if (!team || team.role !== 'sozius') return refuse('not-sozius');
  if (!team.employees.some((e) => e.id === rec.employee)) return refuse('no-such-employee');
  if (!CODE.test(rec.code) || team.invitations.some((r) => r.code === rec.code)) {
    return refuse('crypto-failed');
  }
  const kept = prune(team.invitations, nowMs);
  if (kept.length >= TEAM_LIMITS.maxInvitations) return refuse('too-many-invitations');
  return pass({ ...team, invitations: [...kept, rec] });
}

/**
 * Whether an answer whose proof matched `code` may still be taken: the invitation is open, the device
 * is new (also not a blocked one: a blocked device comes back only with a new device id).
 */
export function answerRefusal(
  team: SoziusTeam,
  code: string,
  device: string,
  nowMs: number,
): TeamReason | null {
  const rec = team.invitations.find((r) => r.code === code);
  if (!rec) return 'reply-unknown';
  const state = invitationState(rec, nowMs);
  if (state === 'used') return 'invitation-used';
  if (state === 'expired') return 'invitation-expired';
  if (device === team.own.device || team.devices.some((d) => d.device === device)) {
    return 'device-known';
  }
  if (team.devices.length >= TEAM_LIMITS.maxDevices) return 'too-many-devices';
  return null;
}

/** After the pair codes were compared: the device joins, bound to the invitation's employee; the invitation is used. */
export function addInvitedDevice(
  team: Team | null,
  code: string,
  intro: Intro,
  now: string,
  nowMs: number,
): TeamResult<SoziusTeam> {
  if (!team || team.role !== 'sozius') return refuse('not-sozius');
  const read = readIntro(intro);
  if (!read) return refuse('bad-reply');
  const refusal = answerRefusal(team, code, read.device, nowMs);
  if (refusal) return refuse(refusal);
  const rec = team.invitations.find((r) => r.code === code) as InvitationRecord;
  return pass({
    ...team,
    devices: [...team.devices, { ...read, employee: rec.employee, addedAt: now, blockedAt: null }],
    invitations: team.invitations.map((r) =>
      r.code === code ? { ...r, usedAt: now, usedBy: read.device } : r,
    ),
  });
}

/** Blocks a device: no more files are read from it. Nothing is deleted, here or on that device. */
export function blockDevice(
  team: Team | null,
  device: string,
  now: string,
): TeamResult<SoziusTeam> {
  if (!team || team.role !== 'sozius') return refuse('not-sozius');
  const found = team.devices.find((d) => d.device === device);
  if (!found) return refuse('no-such-device');
  if (found.blockedAt !== null) return refuse('already-blocked');
  return pass({
    ...team,
    devices: team.devices.map((d) => (d.device === device ? { ...d, blockedAt: now } : d)),
  });
}

/** The device that may send a file: known and not blocked (else the reason). */
export function senderRefusal(team: SoziusTeam, device: string): TeamReason | null {
  const found = team.devices.find((d) => d.device === device);
  if (!found) return 'unknown-sender';
  return found.blockedAt === null ? null : 'blocked-sender';
}

// ── employee device ────────────────────────────────────────────────────────────────────────────────

/** The employee device after answering an invitation (not confirmed yet). */
export function joinTeam(
  current: Team | null,
  own: Intro,
  sozius: Intro,
  reply: string,
  now: string,
): TeamResult<MitarbeiterTeam> {
  if (current) return refuse('team-exists');
  if (!deviceNameOk(own.name)) return refuse('bad-device-name');
  if (!readIntro(own)) return refuse('crypto-failed');
  if (!readIntro(sozius)) return refuse('bad-invitation');
  if (sozius.device === own.device) return refuse('own-invitation');
  return pass({
    format: TEAM_FORMAT,
    version: TEAM_VERSION,
    role: 'mitarbeiter',
    own: introOf(own),
    createdAt: now,
    sozius: [introOf(sozius)],
    confirmedAt: null,
    reply,
    pairCode: pairCode(sozius, own),
    seq: 0,
    sentAt: null,
  });
}

export function confirmJoin(team: Team | null, now: string): TeamResult<MitarbeiterTeam> {
  if (!team || team.role !== 'mitarbeiter') return refuse('not-mitarbeiter');
  return pass(team.confirmedAt === null ? { ...team, confirmedAt: now } : team);
}

/** The next transfer number (the file made with it must be the one handed out). */
export function nextTransfer(team: Team | null, now: string): TeamResult<MitarbeiterTeam> {
  if (!team || team.role !== 'mitarbeiter') return refuse('not-mitarbeiter');
  if (team.confirmedAt === null) return refuse('not-confirmed');
  return pass({ ...team, seq: team.seq + 1, sentAt: now });
}

// ── reading and writing the slot ─────────────────────────────────────────────────────────────────

export type TeamLoaded =
  | { kind: 'none' }
  | { kind: 'ok'; team: Team }
  /** Stored text that does not pass the reader: shown, never overwritten. */
  | { kind: 'unreadable' };

function readEmployee(v: unknown): Employee | undefined {
  if (!PLAIN(v) || !hasExactly(v, ['id', 'name', 'createdAt'])) return undefined;
  return isEmployeeId(v.id) && employeeNameOk(v.name) && isIso(v.createdAt)
    ? { id: v.id, name: v.name, createdAt: v.createdAt }
    : undefined;
}

function readDevice(v: unknown): TeamDevice | undefined {
  if (!PLAIN(v)) return undefined;
  const { employee, addedAt, blockedAt, ...rest } = v;
  if (!hasExactly(v, ['device', 'name', 'sig', 'dh', 'employee', 'addedAt', 'blockedAt'])) {
    return undefined;
  }
  const intro = readIntro(rest);
  if (!intro || !isEmployeeId(employee) || !isIso(addedAt)) return undefined;
  if (blockedAt !== null && !isIso(blockedAt)) return undefined;
  return { ...intro, employee, addedAt, blockedAt };
}

function readInvitation(v: unknown): InvitationRecord | undefined {
  if (!PLAIN(v)) return undefined;
  if (!hasExactly(v, ['code', 'employee', 'createdAt', 'until', 'usedAt', 'usedBy']))
    return undefined;
  const { code, employee, createdAt, until, usedAt, usedBy } = v;
  if (typeof code !== 'string' || !CODE.test(code) || !isEmployeeId(employee)) return undefined;
  if (!isIso(createdAt) || !isCount(until)) return undefined;
  if ((usedAt === null) !== (usedBy === null)) return undefined;
  if (usedAt !== null && (!isIso(usedAt) || !isDeviceId(usedBy))) return undefined;
  return { code, employee, createdAt, until, usedAt, usedBy: usedBy as string | null };
}

function readList<T>(
  v: unknown,
  max: number,
  item: (x: unknown) => T | undefined,
): T[] | undefined {
  if (!Array.isArray(v) || v.length > max) return undefined;
  const out: T[] = [];
  for (const x of v) {
    const read = item(x);
    if (!read) return undefined;
    out.push(read);
  }
  return out;
}

const unique = <T>(list: readonly T[], key: (t: T) => string): boolean =>
  new Set(list.map(key)).size === list.length;

/** Strict reader of the stored group (null or an empty slot = no group). */
export function parseTeam(raw: string | null): TeamLoaded {
  if (raw === null || raw === '') return { kind: 'none' };
  const bad: TeamLoaded = { kind: 'unreadable' };
  let v: unknown;
  try {
    v = JSON.parse(raw);
  } catch {
    return bad;
  }
  if (!PLAIN(v) || v.format !== TEAM_FORMAT || v.version !== TEAM_VERSION) return bad;
  const own = readIntro(v.own);
  if (!own || !isIso(v.createdAt)) return bad;
  const head = { format: TEAM_FORMAT, version: TEAM_VERSION, own, createdAt: v.createdAt } as const;
  if (v.role === 'sozius') {
    const keys = [
      'format',
      'version',
      'role',
      'own',
      'createdAt',
      'employees',
      'devices',
      'invitations',
    ];
    if (!hasExactly(v, keys)) return bad;
    const employees = readList(v.employees, TEAM_LIMITS.maxEmployees, readEmployee);
    const devices = readList(v.devices, TEAM_LIMITS.maxDevices, readDevice);
    const invitations = readList(v.invitations, TEAM_LIMITS.maxInvitations, readInvitation);
    if (!employees || !devices || !invitations) return bad;
    const ids = new Set(employees.map((e) => e.id));
    if (!unique(employees, (e) => e.id) || !unique(devices, (d) => d.device)) return bad;
    if (!unique(invitations, (r) => r.code)) return bad;
    if (devices.some((d) => !ids.has(d.employee) || d.device === own.device)) return bad;
    if (invitations.some((r) => !ids.has(r.employee))) return bad;
    return { kind: 'ok', team: { ...head, role: 'sozius', employees, devices, invitations } };
  }
  if (v.role === 'mitarbeiter') {
    const keys = [
      'format',
      'version',
      'role',
      'own',
      'createdAt',
      'sozius',
      'confirmedAt',
      'reply',
      'pairCode',
      'seq',
      'sentAt',
    ];
    if (!hasExactly(v, keys)) return bad;
    const sozius = readList(v.sozius, TEAM_LIMITS.maxSoziusDevices, readIntro);
    if (!sozius || sozius.length === 0 || !unique(sozius, (s) => s.device)) return bad;
    if (v.confirmedAt !== null && !isIso(v.confirmedAt)) return bad;
    if (v.sentAt !== null && !isIso(v.sentAt)) return bad;
    if (typeof v.reply !== 'string' || v.reply.length > 4000 || !/^[A-Za-z0-9_-]*$/.test(v.reply)) {
      return bad;
    }
    if (typeof v.pairCode !== 'string' || !/^\d{4}( \d{4})*$/.test(v.pairCode)) return bad;
    if (!isCount(v.seq)) return bad;
    return {
      kind: 'ok',
      team: {
        ...head,
        role: 'mitarbeiter',
        sozius,
        confirmedAt: v.confirmedAt,
        reply: v.reply,
        pairCode: v.pairCode,
        seq: v.seq,
        sentAt: v.sentAt,
      },
    };
  }
  return bad;
}

export const serializeTeam = (team: Team): string => JSON.stringify(team);
