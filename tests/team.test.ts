import { createInvitation, generateDeviceKeys, invitationLink, publicKeys } from 'device-sync';
import {
  TEAM_LIMITS,
  TEAM_TEXTS,
  addEmployee,
  addInvitedDevice,
  applyTransfer,
  blockDevice,
  confirmJoin,
  emptyOverview,
  employeeMonth,
  employeeRows,
  joinTeam,
  newEmployeeId,
  newSoziusTeam,
  nextTransfer,
  pairCode,
  parseOverview,
  parseTeam,
  readTransfer,
  recordInvitation,
  serializeOverview,
  serializeTeam,
  transferText,
  type Intro,
  type MitarbeiterTeam,
  type SoziusTeam,
  type TeamReason,
} from '../src/logic/index.ts';
import {
  TEAM_PROTOCOL,
  answerInvitation,
  checkAnswer,
  cryptoRandom,
  linkBase,
  loadDeviceKeys,
  makeInvitation,
  memoryTeamKeys,
  newDeviceKeys,
  openTransfer,
  readInvitation,
  sealTransfer,
  type TeamKeyStore,
} from '../src/io/team.ts';
import { bookWith, day, val } from './helpers.ts';

const T0 = new Date('2026-12-01T09:00:00.000Z');
const later = (ms: number) => new Date(T0.getTime() + ms);
const HOUR = 3_600_000;
/** Deterministic random bytes for ids (keys still come from WebCrypto). */
function counter(start = 1) {
  let n = start;
  return (length: number) => Uint8Array.from({ length }, () => (n++ * 37) & 0xff);
}

const refused = (r: { ok: boolean; reason?: string }, reason: TeamReason) => {
  expect(r.ok).toBe(false);
  expect(r.reason).toBe(reason);
};

interface Sozius {
  team: SoziusTeam;
  store: TeamKeyStore;
  employee: string;
}

async function sozius(): Promise<Sozius> {
  const store = memoryTeamKeys();
  const { intro } = val(await newDeviceKeys(store, 'Sozius-Gerät'));
  let team = val(newSoziusTeam(null, intro, 0, T0.toISOString()));
  const employee = newEmployeeId(Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]));
  team = val(addEmployee(team, employee, '  Erika Beispiel ', T0.toISOString()));
  return { team, store, employee };
}

/** Sozius invites, a new device answers; the Sozius takes it. Returns both sides. */
async function joined(s: Sozius, name = 'Telefon') {
  const inv = val(makeInvitation(s.team, s.employee, T0, 'https://example.org/app/?x=1#alt'));
  s.team = val(recordInvitation(s.team, inv.record, T0.getTime()));
  const store = memoryTeamKeys();
  const invitation = val(readInvitation(inv.link, later(HOUR).getTime()));
  const { intro } = val(await newDeviceKeys(store, name, counter(100 + name.length)));
  const answer = val(await answerInvitation(invitation, intro));
  let member = val(joinTeam(null, intro, answer.sozius, answer.reply, later(HOUR).toISOString()));
  const checked = val(await checkAnswer(s.team, answer.reply, later(2 * HOUR).getTime()));
  expect(checked.pairCode).toBe(member.pairCode);
  s.team = val(
    addInvitedDevice(
      s.team,
      inv.record.code,
      checked.intro,
      later(2 * HOUR).toISOString(),
      later(2 * HOUR).getTime(),
    ),
  );
  member = val(confirmJoin(member, later(2 * HOUR).toISOString()));
  return { member, store, link: inv.link, reply: answer.reply, code: inv.record.code };
}

async function send(
  member: MitarbeiterTeam,
  store: TeamKeyStore,
  days = [day({ date: '2026-11-23' })],
) {
  const next = val(nextTransfer(member, later(3 * HOUR).toISOString()));
  const content = val(transferText(bookWith(...days), next, later(3 * HOUR).toISOString()));
  const keys = val(await loadDeviceKeys(store, next.own));
  const file = val(await sealTransfer(next, keys, content, '2026-12-01', counter(900)));
  return { member: next, file };
}

describe('group: Sozius device, invitation, answer, binding', () => {
  it('sets up a Sozius device only on an empty device without a group', async () => {
    const store = memoryTeamKeys();
    const { intro } = val(await newDeviceKeys(store, 'Sozius', counter()));
    refused(newSoziusTeam(null, intro, 1, T0.toISOString()), 'device-has-times');
    refused(newSoziusTeam(null, { ...intro, name: 'a|b' }, 0, T0.toISOString()), 'bad-device-name');
    const team = val(newSoziusTeam(null, intro, 0, T0.toISOString()));
    refused(newSoziusTeam(team, intro, 0, T0.toISOString()), 'team-exists');
    expect(val(await loadDeviceKeys(store, team.own))).toBeTruthy();
    // the private halves stay non-extractable
    const keys = val(await loadDeviceKeys(store, team.own));
    expect(keys.signing.privateKey.extractable).toBe(false);
    expect(keys.agreement.privateKey.extractable).toBe(false);
  });

  it('invites, checks the proof, shows the same pair code on both devices and binds the device', async () => {
    const s = await sozius();
    const j = await joined(s);
    expect(s.team.devices).toHaveLength(1);
    expect(s.team.devices[0]).toMatchObject({
      device: j.member.own.device,
      employee: s.employee,
      blockedAt: null,
    });
    expect(s.team.invitations[0]?.usedBy).toBe(j.member.own.device);
    expect(j.member.pairCode).toMatch(/^\d{4}( \d{4}){7}$/);
    expect(j.link.startsWith('https://example.org/app/#join=')).toBe(true);
  });

  it('takes an invitation once only (the ledger refuses a second answer)', async () => {
    const s = await sozius();
    const first = await joined(s);
    // a second device answers the same, already used link
    const store = memoryTeamKeys();
    const invitation = val(readInvitation(first.link, later(HOUR).getTime()));
    const { intro } = val(await newDeviceKeys(store, 'Zweites', counter(500)));
    const answer = val(await answerInvitation(invitation, intro));
    refused(await checkAnswer(s.team, answer.reply, later(3 * HOUR).getTime()), 'invitation-used');
    // the same answer again is a known device as well as a used invitation
    refused(await checkAnswer(s.team, first.reply, later(3 * HOUR).getTime()), 'invitation-used');
  });

  it('refuses an invitation after 24 hours on both sides', async () => {
    const s = await sozius();
    const inv = val(makeInvitation(s.team, s.employee, T0, ''));
    expect(inv.link.startsWith('#join=')).toBe(true);
    s.team = val(recordInvitation(s.team, inv.record, T0.getTime()));
    const until = T0.getTime() + TEAM_LIMITS.invitationHours * HOUR;
    val(readInvitation(inv.link, until - 1));
    refused(readInvitation(inv.link, until), 'invitation-expired');
    const invitation = val(readInvitation(inv.link, until - 1));
    const { intro } = val(await newDeviceKeys(memoryTeamKeys(), 'Spät', counter(7)));
    const answer = val(await answerInvitation(invitation, intro));
    val(await checkAnswer(s.team, answer.reply, until - 1));
    refused(await checkAnswer(s.team, answer.reply, until), 'invitation-expired');
  });

  it('a changed link brings other keys: the pair codes differ', async () => {
    const s = await sozius();
    const inv = val(makeInvitation(s.team, s.employee, T0, ''));
    s.team = val(recordInvitation(s.team, inv.record, T0.getTime()));
    const real = val(readInvitation(inv.link, T0.getTime()));
    // an attacker who saw the link makes one with its own keys but the same code
    const evil = await generateDeviceKeys();
    const pub = await publicKeys(evil);
    const forged = createInvitation(
      TEAM_PROTOCOL,
      { ...real.from, sig: pub.sig, dh: pub.dh, role: 'sozius', removed: false, private: false },
      'mitarbeiter',
      Buffer.from(real.code, 'base64url'),
      T0.getTime(),
    );
    if (!forged.ok) throw new Error(forged.reason);
    const link = invitationLink(TEAM_PROTOCOL.appId, '', forged.invitation);
    const invitation = val(readInvitation(link, T0.getTime()));
    const { intro } = val(await newDeviceKeys(memoryTeamKeys(), 'Opfer', counter(3)));
    const answer = val(await answerInvitation(invitation, intro));
    // the real Sozius still accepts the proof (same code), but its pair code is not the one the new device shows
    const checked = val(await checkAnswer(s.team, answer.reply, T0.getTime()));
    expect(checked.pairCode).not.toBe(answer.pairCode);
  });

  it('refuses answers that are not for this device or not of an invitation here', async () => {
    const s = await sozius();
    const other = await sozius();
    const inv = val(makeInvitation(other.team, other.employee, T0, ''));
    other.team = val(recordInvitation(other.team, inv.record, T0.getTime()));
    const invitation = val(readInvitation(inv.link, T0.getTime()));
    const { intro } = val(await newDeviceKeys(memoryTeamKeys(), 'Fremd', counter(9)));
    const answer = val(await answerInvitation(invitation, intro));
    refused(await checkAnswer(s.team, answer.reply, T0.getTime()), 'reply-other-device');
    refused(await checkAnswer(s.team, 'Unsinn', T0.getTime()), 'bad-reply');
    // the right device, but no matching invitation in the ledger
    const mine = val(makeInvitation(s.team, s.employee, T0, ''));
    const invitation2 = val(readInvitation(mine.link, T0.getTime()));
    const answer2 = val(await answerInvitation(invitation2, intro));
    refused(await checkAnswer(s.team, answer2.reply, T0.getTime()), 'reply-unknown');
    refused(readInvitation('https://example.org/#join=abc', T0.getTime()), 'bad-invitation');
  });

  it('only a Sozius device invites, and only an employee it knows', async () => {
    const s = await sozius();
    const j = await joined(s);
    refused(
      recordInvitation(j.member, { ...s.team.invitations[0]!, code: 'A'.repeat(22) }, T0.getTime()),
      'not-sozius',
    );
    const inv = val(makeInvitation(s.team, 'ma-0000000000000000', T0, ''));
    refused(recordInvitation(s.team, inv.record, T0.getTime()), 'no-such-employee');
  });

  it('keeps the employee list within its limits', async () => {
    const s = await sozius();
    refused(
      addEmployee(s.team, newEmployeeId(new Uint8Array(8)), '', T0.toISOString()),
      'bad-employee-name',
    );
    refused(
      addEmployee(
        s.team,
        newEmployeeId(new Uint8Array(8)),
        'x'.repeat(TEAM_LIMITS.maxEmployeeNameChars + 1),
        T0.toISOString(),
      ),
      'bad-employee-name',
    );
    val(
      addEmployee(
        s.team,
        newEmployeeId(new Uint8Array(8)),
        'x'.repeat(TEAM_LIMITS.maxEmployeeNameChars),
        T0.toISOString(),
      ),
    );
    let team = s.team;
    for (let i = team.employees.length; i < TEAM_LIMITS.maxEmployees; i += 1) {
      const id = newEmployeeId(Uint8Array.from([0, 0, 0, 0, 0, 0, i >> 8, i & 0xff]));
      team = val(addEmployee(team, id, `M ${i}`, T0.toISOString()));
    }
    refused(
      addEmployee(
        team,
        newEmployeeId(Uint8Array.from([9, 9, 9, 9, 9, 9, 9, 9])),
        'Zu viel',
        T0.toISOString(),
      ),
      'too-many-employees',
    );
  });

  it('keeps at most the allowed number of invitations and drops old ones', async () => {
    const s = await sozius();
    let team = s.team;
    const random = cryptoRandom;
    for (let i = 0; i < TEAM_LIMITS.maxInvitations; i += 1) {
      const inv = val(makeInvitation(team, s.employee, T0, '', random));
      team = val(recordInvitation(team, inv.record, T0.getTime()));
    }
    const one = val(makeInvitation(team, s.employee, T0, '', random));
    refused(recordInvitation(team, one.record, T0.getTime()), 'too-many-invitations');
    // after the keep time the old ones are dropped from the ledger
    const keepEnd =
      T0.getTime() +
      TEAM_LIMITS.invitationHours * HOUR +
      TEAM_LIMITS.invitationKeepDays * 86_400_000;
    expect(val(recordInvitation(team, one.record, keepEnd)).invitations).toHaveLength(1);
  });
});

describe('group: transfer file', () => {
  it('seals for the Sozius device, which reads it in; a repeat changes nothing', async () => {
    const s = await sozius();
    const j = await joined(s);
    const { file, member } = await send(j.member, j.store);
    expect(member.seq).toBe(1);
    const keys = val(await loadDeviceKeys(s.store, s.team.own));
    const opened = val(await openTransfer(s.team, keys, file));
    expect(opened.from).toBe(j.member.own.device);
    const first = val(
      applyTransfer(
        emptyOverview(),
        s.team,
        opened.from,
        opened.payload,
        later(4 * HOUR).toISOString(),
      ),
    );
    expect(first.kind).toBe('taken');
    if (first.kind !== 'taken') return;
    expect(first.months).toEqual(['2026-11']);
    const again = val(
      applyTransfer(
        first.overview,
        s.team,
        opened.from,
        opened.payload,
        later(5 * HOUR).toISOString(),
      ),
    );
    expect(again.kind).toBe('same');
    // the stored overview reads back
    expect(parseOverview(serializeOverview(first.overview))).toEqual(first.overview);
    const rows = employeeRows(s.team, first.overview);
    expect(rows[0]).toMatchObject({
      standAt: later(3 * HOUR).toISOString(),
      receivedAt: later(4 * HOUR).toISOString(),
      months: ['2026-11'],
    });
  });

  it('never lets an older file replace a newer state without saying so', async () => {
    const s = await sozius();
    const j = await joined(s);
    const one = await send(j.member, j.store, [day({ date: '2026-11-23', endMin: 15 * 60 })]);
    const two = await send(one.member, j.store, [day({ date: '2026-11-23', endMin: 17 * 60 })]);
    const keys = val(await loadDeviceKeys(s.store, s.team.own));
    const newer = val(await openTransfer(s.team, keys, two.file));
    const older = val(await openTransfer(s.team, keys, one.file));
    const taken = val(
      applyTransfer(emptyOverview(), s.team, newer.from, newer.payload, T0.toISOString()),
    );
    if (taken.kind !== 'taken') throw new Error('not taken');
    const outcome = val(
      applyTransfer(taken.overview, s.team, older.from, older.payload, T0.toISOString()),
    );
    expect(outcome).toEqual({
      kind: 'older',
      held: 2,
      heldCreatedAt: newer.payload.createdAt,
      file: 1,
    });
    expect(employeeMonth(s.team, taken.overview, s.employee, '2026-11').rows[0]?.endMin).toBe(
      17 * 60,
    );
  });

  it('months in a file replace those months; others stay', async () => {
    const s = await sozius();
    const j = await joined(s);
    const one = await send(j.member, j.store, [
      day({ date: '2026-10-05' }),
      day({ date: '2026-11-23' }),
    ]);
    const two = await send(one.member, j.store, [day({ date: '2026-11-24' })]);
    const keys = val(await loadDeviceKeys(s.store, s.team.own));
    let overview = emptyOverview();
    for (const f of [one.file, two.file]) {
      const o = val(await openTransfer(s.team, keys, f));
      const r = val(applyTransfer(overview, s.team, o.from, o.payload, T0.toISOString()));
      if (r.kind === 'taken') overview = r.overview;
    }
    expect(employeeMonth(s.team, overview, s.employee, '2026-10').rows).toHaveLength(1);
    expect(employeeMonth(s.team, overview, s.employee, '2026-11').rows.map((r) => r.date)).toEqual([
      '2026-11-24',
    ]);
  });

  it('refuses a blocked device, an unknown device, a file for another Sozius and a changed file', async () => {
    const s = await sozius();
    const j = await joined(s);
    const { file } = await send(j.member, j.store);
    const keys = val(await loadDeviceKeys(s.store, s.team.own));
    // changed file
    const tampered = file.replace(/"ct":"(.)/, (_m, c: string) => `"ct":"${c === 'A' ? 'B' : 'A'}`);
    expect((await openTransfer(s.team, keys, tampered)).ok).toBe(false);
    refused(await openTransfer(s.team, keys, 'kein JSON'), 'not-a-transfer');
    // another Sozius device cannot open it
    const other = await sozius();
    const otherKeys = val(await loadDeviceKeys(other.store, other.team.own));
    refused(await openTransfer(other.team, otherKeys, file), 'transfer-not-for-us');
    // unknown sender: the device is not in this Sozius' list
    const without = { ...s.team, devices: [] };
    refused(await openTransfer(without, keys, file), 'unknown-sender');
    // blocked
    const blocked = val(blockDevice(s.team, j.member.own.device, T0.toISOString()));
    refused(await openTransfer(blocked, keys, file), 'blocked-sender');
    refused(blockDevice(blocked, j.member.own.device, T0.toISOString()), 'already-blocked');
    refused(blockDevice(blocked, 'device-' + '0'.repeat(32), T0.toISOString()), 'no-such-device');
    // and applyTransfer refuses it too (an opened file read in later)
    const opened = val(await openTransfer(s.team, keys, file));
    refused(
      applyTransfer(emptyOverview(), blocked, opened.from, opened.payload, T0.toISOString()),
      'blocked-sender',
    );
    // a blocked device cannot come back with the same id
    const inv = val(makeInvitation(blocked, s.employee, T0, ''));
    const withInv = val(recordInvitation(blocked, inv.record, T0.getTime()));
    refused(
      addInvitedDevice(withInv, inv.record.code, j.member.own, T0.toISOString(), T0.getTime()),
      'device-known',
    );
  });

  it('sends nothing before the pair code was confirmed, and nothing from an empty device', async () => {
    const s = await sozius();
    const inv = val(makeInvitation(s.team, s.employee, T0, ''));
    const invitation = val(readInvitation(inv.link, T0.getTime()));
    const { intro } = val(await newDeviceKeys(memoryTeamKeys(), 'Neu', counter(4)));
    const answer = val(await answerInvitation(invitation, intro));
    const member = val(joinTeam(null, intro, answer.sozius, answer.reply, T0.toISOString()));
    refused(nextTransfer(member, T0.toISOString()), 'not-confirmed');
    const confirmed = val(confirmJoin(member, T0.toISOString()));
    refused(
      transferText(bookWith(), val(nextTransfer(confirmed, T0.toISOString())), T0.toISOString()),
      'nothing-to-send',
    );
  });

  it('shows two devices of one employee and marks a date both hold', async () => {
    const s = await sozius();
    const a = await joined(s, 'Telefon');
    const b = await joined(s, 'Laptop');
    const keys = val(await loadDeviceKeys(s.store, s.team.own));
    let overview = emptyOverview();
    for (const [m, st] of [
      [a.member, a.store],
      [b.member, b.store],
    ] as const) {
      const { file } = await send(m, st);
      const o = val(await openTransfer(s.team, keys, file));
      const r = val(applyTransfer(overview, s.team, o.from, o.payload, T0.toISOString()));
      if (r.kind === 'taken') overview = r.overview;
    }
    const month = employeeMonth(s.team, overview, s.employee, '2026-11');
    expect(month.rows).toHaveLength(2);
    expect(month.rows.every((r) => r.twice)).toBe(true);
    expect(month.workMinutes).toBe(2 * (8 * 60 + 30 - 30));
    expect(employeeRows(s.team, overview)[0]?.devices).toHaveLength(2);
  });
});

describe('group: stored state and texts', () => {
  it('reads its own stored state back and refuses anything else', async () => {
    const s = await sozius();
    const j = await joined(s);
    for (const team of [s.team, j.member]) {
      const loaded = parseTeam(serializeTeam(team));
      expect(loaded).toEqual({ kind: 'ok', team });
    }
    expect(parseTeam(null)).toEqual({ kind: 'none' });
    expect(parseTeam('{')).toEqual({ kind: 'unreadable' });
    expect(parseTeam(JSON.stringify({ ...s.team, extra: 1 }))).toEqual({ kind: 'unreadable' });
    expect(
      parseTeam(
        JSON.stringify({
          ...s.team,
          devices: [{ ...s.team.devices[0], employee: 'ma-ffffffffffffffff' }],
        }),
      ),
    ).toEqual({ kind: 'unreadable' });
    expect(parseTeam(JSON.stringify({ ...j.member, sozius: [] }))).toEqual({ kind: 'unreadable' });
    expect(parseOverview('[]')).toBeUndefined();
    expect(readTransfer('{"format":"x"}')).toBeUndefined();
  });

  it('refuses a transfer content with a day outside its month or an unknown member', () => {
    const base = {
      format: 'zeiterfassung-uebertragung',
      version: 1,
      device: 'device-' + 'a'.repeat(32),
      seq: 1,
      createdAt: T0.toISOString(),
      months: { '2026-11': [day()] },
    };
    expect(readTransfer(JSON.stringify(base))).toBeDefined();
    expect(
      readTransfer(JSON.stringify({ ...base, months: { '2026-10': [day()] } })),
    ).toBeUndefined();
    expect(
      readTransfer(JSON.stringify({ ...base, months: { '2026-11': [{ ...day(), x: 1 }] } })),
    ).toBeUndefined();
    expect(readTransfer(JSON.stringify({ ...base, seq: 0 }))).toBeUndefined();
    expect(
      readTransfer(JSON.stringify({ ...base, months: { '2026-11': [day(), day()] } })),
    ).toBeUndefined();
  });

  it('pair code: same for the same pair, different for another key', () => {
    const a: Intro = {
      device: 'device-' + '1'.repeat(32),
      name: 'A',
      sig: 'B'.repeat(86) + 'A',
      dh: 'C'.repeat(86) + 'A',
    };
    const b: Intro = { ...a, device: 'device-' + '2'.repeat(32) };
    expect(pairCode(a, b)).toBe(pairCode(a, b));
    expect(pairCode(a, b)).not.toBe(pairCode(b, a));
    expect(pairCode(a, b)).not.toBe(pairCode(a, { ...b, dh: 'D'.repeat(86) + 'A' }));
    expect(pairCode(a, b).split(' ')).toHaveLength(TEAM_LIMITS.pairCodeGroups);
  });

  it('has a German text for every code', () => {
    for (const text of Object.values(TEAM_TEXTS)) expect(text.length).toBeGreaterThan(10);
  });

  it('a link names only an http(s) page', () => {
    expect(linkBase('file:///C:/app/index.html')).toBe('');
    expect(linkBase('https://example.org/a/b.html?x=1#y')).toBe('https://example.org/a/b.html');
    expect(linkBase('kaputt')).toBe('');
  });
});
