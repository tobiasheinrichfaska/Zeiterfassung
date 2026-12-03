import {
  RECORD_NAMES,
  checkReply,
  createInvitation,
  generateDeviceKeys,
  invitationLink,
  invitationProof,
  newDeviceId,
  openEnvelope,
  openKeyStore,
  parseInvitation,
  parseReply,
  publicKeys,
  replyText,
  sealEnvelope,
  vouchRoles,
  type DeviceEntry,
  type DeviceKeys,
  type Invitation,
} from 'device-sync';
import {
  ROLE_MITARBEITER,
  ROLE_SOZIUS,
  TEAM_APP_ID,
  TEAM_LIMITS,
  answerRefusal,
  pairCode,
  readIntro,
  readTransfer,
  senderRefusal,
  type Intro,
  type InvitationRecord,
  type MitarbeiterTeam,
  type SoziusTeam,
  type TeamResult,
  type TransferPayload,
} from '../logic/index.ts';

/**
 * The cryptography of the group, all of it from `device-sync` (pinned to a commit, not security-reviewed
 * by a human): device keys (ECDSA + ECDH P-256, private halves not extractable, kept in IndexedDB),
 * invitation and answer with the HMAC proof of the one-time code, and the transfer file as a sealed
 * envelope for the Sozius devices (encrypted for them, signed by the sending device).
 */

/** Options every `device-sync` call of the app shares. Only a Sozius device invites (`vouchRoles`). */
export const TEAM_PROTOCOL = { appId: TEAM_APP_ID, voucher: vouchRoles([ROLE_SOZIUS]) } as const;
/** The channel name inside a transfer envelope. */
export const TRANSFER_CHANNEL = 'uebertragung';
/** Name of the IndexedDB database of the group keys (separate from the stamping key's). */
export const TEAM_KEY_DB = 'zeiterfassung-verbund';

const ENVELOPE_LIMITS = { maxEnvelopeBytes: TEAM_LIMITS.maxTransferChars, maxFans: 64 } as const;

/** Where the device's key pairs live: injected, so tests use memory. */
export interface TeamKeyStore {
  read(): Promise<DeviceKeys | undefined>;
  write(keys: DeviceKeys): Promise<void>;
  clear(): Promise<void>;
}

/** The browser's store: `device-sync`'s key store (structured-cloned, non-extractable keys). */
export function indexedDbTeamKeys(
  factory: IDBFactory | undefined = globalThis.indexedDB,
): TeamKeyStore {
  const open = async () => {
    const store = await openKeyStore(factory, { name: TEAM_KEY_DB });
    if (!store.ok) throw new Error(store.reason);
    return store.value;
  };
  return {
    async read() {
      const store = await open();
      try {
        const got = await store.getKeys(RECORD_NAMES.deviceKeys);
        if (!got.ok) throw new Error(got.reason);
        return got.value;
      } finally {
        store.close();
      }
    },
    async write(keys) {
      const store = await open();
      try {
        const put = await store.putKeys(RECORD_NAMES.deviceKeys, keys);
        if (!put.ok) throw new Error(put.reason);
      } finally {
        store.close();
      }
    },
    async clear() {
      const store = await open();
      try {
        const removed = await store.remove(RECORD_NAMES.deviceKeys);
        if (!removed.ok) throw new Error(removed.reason);
      } finally {
        store.close();
      }
    },
  };
}

/** Tests: the same in memory, through a structured clone like IndexedDB. */
export function memoryTeamKeys(): TeamKeyStore {
  let held: DeviceKeys | undefined;
  return {
    read: async () => (held === undefined ? undefined : structuredClone(held)),
    write: async (keys) => void (held = structuredClone(keys)),
    clear: async () => void (held = undefined),
  };
}

export type Random = (length: number) => Uint8Array;
export const cryptoRandom: Random = (length) => crypto.getRandomValues(new Uint8Array(length));

/**
 * New key pairs for this device, stored before anything else uses them; the introduction to show. An
 * old pair of this database is replaced (a device that joins anew gets a new id and new keys).
 */
export async function newDeviceKeys(
  store: TeamKeyStore,
  name: string,
  random: Random = cryptoRandom,
): Promise<TeamResult<{ intro: Intro; keys: DeviceKeys }>> {
  try {
    const keys = await generateDeviceKeys();
    const pub = await publicKeys(keys);
    const intro = { device: newDeviceId(random(16)), name, sig: pub.sig, dh: pub.dh };
    try {
      await store.write(keys);
    } catch {
      return { ok: false, reason: 'keys-unavailable' };
    }
    return { ok: true, value: { intro, keys } };
  } catch {
    return { ok: false, reason: 'crypto-failed' };
  }
}

/** The stored keys, checked against the introduction the group holds. */
export async function loadDeviceKeys(
  store: TeamKeyStore,
  own: Intro,
): Promise<TeamResult<DeviceKeys>> {
  let keys: DeviceKeys | undefined;
  try {
    keys = await store.read();
  } catch {
    return { ok: false, reason: 'keys-unavailable' };
  }
  if (!keys) return { ok: false, reason: 'keys-missing' };
  try {
    const pub = await publicKeys(keys);
    return pub.sig === own.sig && pub.dh === own.dh
      ? { ok: true, value: keys }
      : { ok: false, reason: 'keys-missing' };
  } catch {
    return { ok: false, reason: 'keys-missing' };
  }
}

const entryOf = (team: SoziusTeam): DeviceEntry => ({
  ...team.own,
  role: ROLE_SOZIUS,
  removed: false,
  private: false,
});

/** The page part of a link: only an http(s) address (a `file:` path means nothing on another device). */
export function linkBase(href: string): string {
  try {
    const url = new URL(href);
    return url.protocol === 'https:' || url.protocol === 'http:'
      ? `${url.origin}${url.pathname}`
      : '';
  } catch {
    return '';
  }
}

/** A new invitation for an employee device: the link (or `#join=…` text) and the ledger entry. */
export function makeInvitation(
  team: SoziusTeam,
  employee: string,
  now: Date,
  page: string,
  random: Random = cryptoRandom,
): TeamResult<{ link: string; record: InvitationRecord }> {
  const made = createInvitation(
    TEAM_PROTOCOL,
    entryOf(team),
    ROLE_MITARBEITER,
    random(16),
    now.getTime(),
  );
  if (!made.ok) return { ok: false, reason: 'crypto-failed' };
  return {
    ok: true,
    value: {
      link: invitationLink(TEAM_APP_ID, linkBase(page), made.invitation),
      record: {
        code: made.open.code,
        employee,
        createdAt: now.toISOString(),
        until: made.open.until,
        usedAt: null,
        usedBy: null,
      },
    },
  };
}

/** An invitation from a pasted link or text, checked for this app, its role and its time. */
export function readInvitation(text: string, nowMs: number): TeamResult<Invitation> {
  const invitation = parseInvitation(TEAM_PROTOCOL, text.trim());
  if (!invitation || !readIntro(invitation.from)) return { ok: false, reason: 'bad-invitation' };
  if (invitation.role !== ROLE_MITARBEITER) return { ok: false, reason: 'invitation-role' };
  if (!(nowMs < invitation.until)) return { ok: false, reason: 'invitation-expired' };
  return { ok: true, value: invitation };
}

/** The answer of the new device: its text for the Sozius device and the pair code. */
export async function answerInvitation(
  invitation: Invitation,
  own: Intro,
): Promise<TeamResult<{ reply: string; pairCode: string; sozius: Intro }>> {
  try {
    const proof = await invitationProof(TEAM_APP_ID, invitation, own);
    const reply = replyText(TEAM_APP_ID, { to: invitation.from.device, introduction: own, proof });
    const sozius = readIntro(invitation.from) as Intro;
    return { ok: true, value: { reply, pairCode: pairCode(sozius, own), sozius } };
  } catch {
    return { ok: false, reason: 'crypto-failed' };
  }
}

export interface CheckedAnswer {
  intro: Intro;
  record: InvitationRecord;
  pairCode: string;
}

/**
 * The Sozius device reads an answer: which invitation of the ledger its proof was made with (also an
 * expired or used one, so the refusal can say so), then whether it may still be taken.
 */
export async function checkAnswer(
  team: SoziusTeam,
  text: string,
  nowMs: number,
): Promise<TeamResult<CheckedAnswer>> {
  const reply = parseReply(TEAM_PROTOCOL, text.trim());
  const intro = reply ? readIntro(reply.introduction) : undefined;
  if (!reply || !intro) return { ok: false, reason: 'bad-reply' };
  if (reply.to !== team.own.device) return { ok: false, reason: 'reply-other-device' };
  for (const record of team.invitations) {
    const open = { role: ROLE_MITARBEITER, code: record.code, until: record.until };
    // the proof is checked at a moment the invitation was valid: an expired one is named as such below
    const at = Math.min(nowMs, record.until - 1);
    const checked = await checkReply(
      TEAM_PROTOCOL,
      open,
      team.own.device,
      reply,
      at,
      entryOf(team),
    );
    if (!checked.ok) continue;
    const refusal = answerRefusal(team, record.code, intro.device, nowMs);
    if (refusal) return { ok: false, reason: refusal };
    return { ok: true, value: { intro, record, pairCode: pairCode(team.own, intro) } };
  }
  return { ok: false, reason: 'reply-unknown' };
}

/** The transfer file: the content sealed for every known Sozius device, signed by this device. */
export async function sealTransfer(
  team: MitarbeiterTeam,
  keys: DeviceKeys,
  content: string,
  today: string,
  random: Random = cryptoRandom,
): Promise<TeamResult<string>> {
  const sealed = await sealEnvelope({
    appId: TEAM_APP_ID,
    author: { device: team.own.device, signing: keys.signing.privateKey },
    recipients: team.sozius.map((s) => s.dh),
    channel: TRANSFER_CHANNEL,
    day: today,
    body: new TextEncoder().encode(content),
    random,
    limits: ENVELOPE_LIMITS,
  });
  if (sealed.ok) return { ok: true, value: sealed.envelope.text };
  return {
    ok: false,
    reason: sealed.reason === 'too-large' ? 'transfer-too-large' : 'crypto-failed',
  };
}

/** A Sozius device opens a transfer file: for it, from a known device that is not blocked, signed by it. */
export async function openTransfer(
  team: SoziusTeam,
  keys: DeviceKeys,
  text: string,
): Promise<TeamResult<{ from: string; payload: TransferPayload }>> {
  let asked: string | undefined;
  const opened = await openEnvelope({
    appId: TEAM_APP_ID,
    own: { agreement: keys.agreement },
    envelope: text.trim(),
    authorKey: (from) => {
      asked = from;
      return senderRefusal(team, from) === null
        ? team.devices.find((d) => d.device === from)?.sig
        : undefined;
    },
    limits: ENVELOPE_LIMITS,
  });
  if (!opened.ok) {
    switch (opened.reason) {
      case 'not-an-envelope':
        return { ok: false, reason: 'not-a-transfer' };
      case 'not-for-me':
        return { ok: false, reason: 'transfer-not-for-us' };
      case 'unknown-author':
        return { ok: false, reason: senderRefusal(team, asked ?? '') ?? 'unknown-sender' };
      case 'bad-signature':
        return { ok: false, reason: 'bad-signature' };
      case 'bad-own':
        return { ok: false, reason: 'keys-missing' };
      default:
        return { ok: false, reason: 'transfer-damaged' };
    }
  }
  if (opened.channel !== TRANSFER_CHANNEL) return { ok: false, reason: 'not-a-transfer' };
  let content: string;
  try {
    content = new TextDecoder('utf-8', { fatal: true }).decode(opened.body);
  } catch {
    return { ok: false, reason: 'transfer-damaged' };
  }
  const payload = readTransfer(content);
  if (!payload || payload.device !== opened.from) return { ok: false, reason: 'transfer-damaged' };
  return { ok: true, value: { from: opened.from, payload } };
}

/** File name of a transfer file (the `.zeiterfassung.json` ending is kept out of the public repo). */
export const transferFileName = (today: string): string =>
  `uebertragung-${today}.zeiterfassung.json`;
