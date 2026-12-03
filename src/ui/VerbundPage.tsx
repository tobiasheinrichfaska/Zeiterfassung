import { useState } from 'react';
import {
  TEAM_LIMITS,
  addEmployee,
  addInvitedDevice,
  blockDevice,
  clockFromDate,
  confirmJoin,
  formatIsoDateTime,
  invitationState,
  joinTeam,
  newEmployeeId,
  newSoziusTeam,
  nextTransfer,
  recordInvitation,
  teamText,
  transferText,
  type MitarbeiterTeam,
  type SoziusTeam,
  type TeamReason,
  type TeamResult,
} from '../logic/index.ts';
import {
  answerInvitation,
  checkAnswer,
  cryptoRandom,
  loadDeviceKeys,
  makeInvitation,
  newDeviceKeys,
  readInvitation,
  sealTransfer,
  transferFileName,
  type CheckedAnswer,
} from '../io/team.ts';
import { downloadFile } from '../io/files.ts';
import { useBookApi } from './bookContext.ts';
import { CopyText } from './CopyText.tsx';
import { QrImage } from './QrImage.tsx';
import { styles } from './styles.ts';
import { useTeam } from './teamContext.ts';

const VALID_UNTIL = (ms: number) => formatIsoDateTime(new Date(ms).toISOString());

/** The pair code in large digits, two lines of four groups. */
function PairCode({ code }: { code: string }) {
  const groups = code.split(' ');
  return (
    <p
      aria-label={`Prüfcode ${code}`}
      style={{
        fontSize: '1.4rem',
        fontFamily: 'monospace',
        letterSpacing: '0.1em',
        margin: '0.5rem 0',
      }}
    >
      {groups.slice(0, 4).join(' ')}
      <br />
      {groups.slice(4).join(' ')}
    </p>
  );
}

/** Runs a group action and shows its refusal; true when it went through. */
function useRun() {
  const { showError } = useBookApi();
  const [busy, setBusy] = useState(false);
  const run = async (work: () => Promise<TeamReason | null>): Promise<boolean> => {
    if (busy) return false;
    setBusy(true);
    try {
      const refusal = await work();
      if (refusal) showError(teamText(refusal));
      return refusal === null;
    } catch {
      showError(teamText('crypto-failed'));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run };
}

const reasonOf = <T,>(r: TeamResult<T>): TeamReason | null => (r.ok ? null : r.reason);

// ── no group yet ──────────────────────────────────────────────────────────────────────────────────────

function NoTeam() {
  const { book } = useBookApi();
  const { keyStore, saveTeam, pendingJoin, dismissJoin } = useTeam();
  const { busy, run } = useRun();
  const [invite, setInvite] = useState(pendingJoin ?? '');
  const [memberName, setMemberName] = useState('Mitarbeiter-Gerät');
  const [soziusName, setSoziusName] = useState('Sozius-Gerät');
  const days = Object.keys(book.days).length;

  const join = () =>
    run(async () => {
      const now = new Date();
      const invitation = readInvitation(invite, now.getTime());
      if (!invitation.ok) return invitation.reason;
      const question =
        `Einladung vom Gerät „${invitation.value.from.name}“ annehmen? Sie gilt bis ` +
        `${VALID_UNTIL(invitation.value.until)}. Danach zeigt dieses Gerät eine Antwort und einen Prüfcode, ` +
        'die Sie mit dem Sozius vergleichen.';
      if (!confirm(question)) return null;
      const made = await newDeviceKeys(keyStore, memberName.trim());
      if (!made.ok) return made.reason;
      const answer = await answerInvitation(invitation.value, made.value.intro);
      if (!answer.ok) return answer.reason;
      const joined = joinTeam(
        null,
        made.value.intro,
        answer.value.sozius,
        answer.value.reply,
        now.toISOString(),
      );
      if (!joined.ok) return joined.reason;
      if (saveTeam(joined.value)) dismissJoin();
      return null;
    });

  const setUp = () =>
    run(async () => {
      if (days > 0) return 'device-has-times';
      const question =
        'Dieses Gerät als Sozius-Gerät einrichten?\n\nEin Sozius-Gerät lädt Mitarbeiter-Geräte ein und ' +
        'liest die Zeiten aller eingeladenen Mitarbeiter ein (nur ansehen). Richten Sie es nur auf dem ' +
        'Gerät eines Sozius ein. Rückgängig machen lässt sich das nur mit „Neu beginnen“ (alle Daten weg).';
      if (!confirm(question)) return null;
      const made = await newDeviceKeys(keyStore, soziusName.trim());
      if (!made.ok) return made.reason;
      const team = newSoziusTeam(null, made.value.intro, days, new Date().toISOString());
      if (!team.ok) return team.reason;
      saveTeam(team.value);
      return null;
    });

  return (
    <>
      <p>
        Dieses Gerät gehört noch zu keinem Verbund. Ein Mitarbeiter-Gerät wird vom Sozius
        eingeladen; ohne Einladung erfasst die App die Zeiten wie bisher nur auf diesem Gerät.
      </p>
      <form
        style={styles.card}
        onSubmit={(e) => {
          e.preventDefault();
          void join();
        }}
      >
        <h3>Einladung annehmen</h3>
        <label style={styles.label}>
          Einladungslink oder -text (beginnt mit „…#join=“)
          <textarea
            style={{ ...styles.field, minHeight: '5rem', wordBreak: 'break-all' }}
            value={invite}
            onChange={(e) => setInvite(e.target.value)}
          />
        </label>
        <label style={styles.label}>
          Name dieses Geräts (z. B. „Telefon“)
          <input
            style={styles.field}
            maxLength={40}
            value={memberName}
            onChange={(e) => setMemberName(e.target.value)}
          />
        </label>
        <button type="submit" style={styles.button} disabled={busy || invite.trim() === ''}>
          Einladung annehmen
        </button>
      </form>
      <form
        style={styles.card}
        onSubmit={(e) => {
          e.preventDefault();
          void setUp();
        }}
      >
        <h3>Sozius-Gerät einrichten</h3>
        <p>
          Nur für das Gerät eines Sozius. Es lädt Mitarbeiter-Geräte ein, ordnet jedes einem
          Mitarbeiter zu und zeigt die Zeiten, die diese senden (nur ansehen, nichts korrigieren).
        </p>
        {days > 0 && (
          <p role="note">
            Auf diesem Gerät sind schon Zeiten erfasst ({days} Tage): Ein Sozius-Gerät wird nur auf
            einem leeren Gerät eingerichtet.
          </p>
        )}
        <label style={styles.label}>
          Name dieses Geräts
          <input
            style={styles.field}
            maxLength={40}
            value={soziusName}
            onChange={(e) => setSoziusName(e.target.value)}
          />
        </label>
        <button type="submit" style={styles.button} disabled={busy || days > 0}>
          Als Sozius-Gerät einrichten
        </button>
      </form>
    </>
  );
}

// ── employee device ─────────────────────────────────────────────────────────────────────────────────

function MemberView({ team }: { team: MitarbeiterTeam }) {
  const { book } = useBookApi();
  const { keyStore, saveTeam } = useTeam();
  const { busy, run } = useRun();
  const [sent, setSent] = useState<string | null>(null);

  const cancel = () => {
    if (
      !confirm(
        'Den Beitritt abbrechen? Die Antwort und die Schlüssel dieses Geräts werden verworfen; ' +
          'für einen neuen Versuch braucht es eine neue Einladung.',
      )
    )
      return;
    if (saveTeam(null)) void keyStore.clear().catch(() => undefined);
  };

  const send = () =>
    run(async () => {
      const now = new Date();
      const next = nextTransfer(team, now.toISOString());
      if (!next.ok) return next.reason;
      const content = transferText(book, next.value, now.toISOString());
      if (!content.ok) return content.reason;
      const keys = await loadDeviceKeys(keyStore, team.own);
      if (!keys.ok) return keys.reason;
      const today = clockFromDate(now).date;
      const file = await sealTransfer(next.value, keys.value, content.value, today);
      if (!file.ok) return file.reason;
      // the number is stored before the file leaves: a file never repeats a number
      if (!saveTeam(next.value)) return null;
      downloadFile(transferFileName(today), 'application/json', file.value);
      setSent(`Datei Nr. ${next.value.seq} gespeichert: ${transferFileName(today)}`);
      return null;
    });

  if (team.confirmedAt === null) {
    return (
      <>
        <section style={styles.card}>
          <h3>Antwort an den Sozius</h3>
          <p>
            Geben Sie diese Antwort dem Sozius-Gerät „{team.sozius[0]?.name}“ (QR-Code zeigen oder
            Text senden). Der Sozius fügt sie dort ein.
          </p>
          <QrImage text={team.reply} label="QR-Code der Antwort" />
          <CopyText text={team.reply} label="Antwort als Text" />
        </section>
        <section style={styles.card}>
          <h3>Prüfcode</h3>
          <p>
            Vergleichen Sie diesen Code mit dem Code, den das Sozius-Gerät nach dem Einfügen zeigt
            (nebeneinander oder am Telefon, nicht per Mail). Nur wenn alle Ziffern gleich sind:
          </p>
          <PairCode code={team.pairCode} />
          <div style={styles.row}>
            <button
              type="button"
              style={styles.button}
              onClick={() => {
                const done = confirmJoin(team, new Date().toISOString());
                if (done.ok) saveTeam(done.value);
              }}
            >
              Prüfcode stimmt überein
            </button>
            <button type="button" style={styles.button} onClick={cancel}>
              Beitritt abbrechen
            </button>
          </div>
          <p>
            Stimmt der Code nicht, wurde die Einladung unterwegs verändert: abbrechen und den Sozius
            um eine neue Einladung bitten.
          </p>
        </section>
      </>
    );
  }

  return (
    <>
      <section style={styles.card}>
        <h3>Zeiten an den Sozius senden</h3>
        <p>
          Die Datei ist nur für die Sozius-Geräte verschlüsselt (
          {team.sozius.map((s) => `„${s.name}“`).join(', ')}) und von diesem Gerät unterschrieben.
          Senden Sie sie z. B. per Mail; der Sozius liest sie ein. Andere Mitarbeiter sehen Ihre
          Zeiten nicht.
        </p>
        <button type="button" style={styles.button} disabled={busy} onClick={() => void send()}>
          Datei für den Sozius erstellen
        </button>
        {sent && <p role="status">{sent}</p>}
        <p>
          {team.sentAt === null
            ? 'Noch keine Datei erstellt.'
            : `Zuletzt: Datei Nr. ${team.seq} am ${formatIsoDateTime(team.sentAt)}.`}
        </p>
      </section>
      <section style={styles.card}>
        <h3>Dieses Gerät</h3>
        <p>
          „{team.own.name}“, Mitarbeiter-Gerät seit {formatIsoDateTime(team.confirmedAt)}. Prüfcode
          der Verbindung:
        </p>
        <PairCode code={team.pairCode} />
      </section>
    </>
  );
}

// ── Sozius device ─────────────────────────────────────────────────────────────────────────────────────

function SoziusView({ team }: { team: SoziusTeam }) {
  const { keyStore, saveTeam } = useTeam();
  const { busy, run } = useRun();
  const [newName, setNewName] = useState('');
  const [employee, setEmployee] = useState(team.employees[0]?.id ?? '');
  const [link, setLink] = useState<{ text: string; until: number; employee: string } | null>(null);
  const [answer, setAnswer] = useState('');
  const [checked, setChecked] = useState<CheckedAnswer | null>(null);
  const nameOf = (id: string) => team.employees.find((e) => e.id === id)?.name ?? '?';
  // the ledger states as of opening the page (a new invitation re-renders with its own time)
  const [now] = useState(() => Date.now());

  const add = () =>
    run(async () => {
      const id = newEmployeeId(cryptoRandom(8));
      const next = addEmployee(team, id, newName, new Date().toISOString());
      if (!next.ok) return next.reason;
      if (saveTeam(next.value)) {
        setNewName('');
        setEmployee(id);
      }
      return null;
    });

  const invite = () =>
    run(async () => {
      const at = new Date();
      const made = makeInvitation(team, employee, at, window.location.href);
      if (!made.ok) return made.reason;
      const next = recordInvitation(team, made.value.record, at.getTime());
      if (!next.ok) return next.reason;
      if (saveTeam(next.value)) {
        setLink({ text: made.value.link, until: made.value.record.until, employee });
      }
      return null;
    });

  const check = () =>
    run(async () => {
      // the keys must still be there: a device whose keys are gone cannot read files
      const keys = await loadDeviceKeys(keyStore, team.own);
      if (!keys.ok) return keys.reason;
      const result = await checkAnswer(team, answer, Date.now());
      if (!result.ok) return result.reason;
      setChecked(result.value);
      return null;
    });

  const take = () => {
    if (!checked) return;
    void run(async () => {
      const at = new Date();
      const next = addInvitedDevice(
        team,
        checked.record.code,
        checked.intro,
        at.toISOString(),
        at.getTime(),
      );
      if (!next.ok) return reasonOf(next);
      if (saveTeam(next.value)) {
        setChecked(null);
        setAnswer('');
        if (link?.employee === checked.record.employee) setLink(null);
      }
      return null;
    });
  };

  const block = (device: string, name: string) => {
    if (
      !confirm(
        `Das Gerät „${name}“ sperren? Von ihm wird keine Datei mehr eingelesen. Auf dem Gerät selbst wird ` +
          'nichts gelöscht, und die schon eingelesenen Zeiten bleiben hier sichtbar. Ein gesperrtes Gerät ' +
          'kommt nur mit einer neuen Einladung als neues Gerät zurück.',
      )
    )
      return;
    const next = blockDevice(team, device, new Date().toISOString());
    if (next.ok) saveTeam(next.value);
    else void run(async () => next.reason);
  };

  return (
    <>
      <p>
        Sozius-Gerät „{team.own.name}“. Es lädt Mitarbeiter-Geräte ein und liest ihre Dateien ein
        (Seite „Übersicht“).
      </p>
      <section style={styles.card}>
        <h3>Mitarbeiter</h3>
        {team.employees.length === 0 ? (
          <p>Noch keine Mitarbeiter angelegt.</p>
        ) : (
          <ul>
            {team.employees.map((e) => (
              <li key={e.id}>
                {e.name} ({team.devices.filter((d) => d.employee === e.id).length} Geräte)
              </li>
            ))}
          </ul>
        )}
        <form
          style={styles.row}
          onSubmit={(e) => {
            e.preventDefault();
            void add();
          }}
        >
          <input
            style={styles.field}
            aria-label="Name des neuen Mitarbeiters"
            placeholder="Name"
            maxLength={100}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
          />
          <button type="submit" style={styles.button} disabled={busy || newName.trim() === ''}>
            Mitarbeiter anlegen
          </button>
        </form>
      </section>

      <section style={styles.card}>
        <h3>Gerät einladen</h3>
        {team.employees.length === 0 ? (
          <p>Erst einen Mitarbeiter anlegen.</p>
        ) : (
          <>
            <label style={styles.label}>
              Für den Mitarbeiter
              <select
                style={styles.field}
                value={employee}
                onChange={(e) => setEmployee(e.target.value)}
              >
                {team.employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </select>
            </label>
            <button
              type="button"
              style={styles.button}
              disabled={busy || !employee}
              onClick={() => void invite()}
            >
              Einladung erstellen
            </button>
          </>
        )}
        {link && (
          <>
            <p>
              Einladung für {nameOf(link.employee)}, gültig bis {VALID_UNTIL(link.until)}, nur
              einmal. Auf dem neuen Gerät den QR-Code scannen oder den Text auf der Seite „Verbund“
              einfügen.
            </p>
            <QrImage text={link.text} label="QR-Code der Einladung" />
            <CopyText text={link.text} label="Einladung als Text" />
          </>
        )}
      </section>

      <section style={styles.card}>
        <h3>Antwort eines Geräts einfügen</h3>
        <label style={styles.label}>
          Antworttext des neuen Geräts
          <textarea
            style={{ ...styles.field, minHeight: '5rem', wordBreak: 'break-all' }}
            value={answer}
            onChange={(e) => {
              setAnswer(e.target.value);
              setChecked(null);
            }}
          />
        </label>
        <button
          type="button"
          style={styles.button}
          disabled={busy || answer.trim() === ''}
          onClick={() => void check()}
        >
          Antwort prüfen
        </button>
        {checked && (
          <div role="group" aria-label="Geprüfte Antwort">
            <p>
              Gerät „{checked.intro.name}“ für {nameOf(checked.record.employee)}. Vergleichen Sie
              diesen Prüfcode mit dem Code auf dem neuen Gerät (nebeneinander oder am Telefon):
            </p>
            <PairCode code={checked.pairCode} />
            <div style={styles.row}>
              <button type="button" style={styles.button} onClick={take}>
                Prüfcode stimmt überein – Gerät aufnehmen
              </button>
              <button type="button" style={styles.button} onClick={() => setChecked(null)}>
                Verwerfen
              </button>
            </div>
            <p>Stimmt der Code nicht: verwerfen und eine neue Einladung erstellen.</p>
          </div>
        )}
      </section>

      <section style={styles.card}>
        <h3>Geräte</h3>
        {team.devices.length === 0 ? (
          <p>Noch keine Geräte aufgenommen.</p>
        ) : (
          <div style={styles.scrollX}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.cell}>Gerät</th>
                  <th style={styles.cell}>Mitarbeiter</th>
                  <th style={styles.cell}>Aufgenommen</th>
                  <th style={styles.cell}>Stand</th>
                </tr>
              </thead>
              <tbody>
                {team.devices.map((d) => (
                  <tr key={d.device}>
                    <td style={styles.cell}>{d.name}</td>
                    <td style={styles.cell}>{nameOf(d.employee)}</td>
                    <td style={styles.cell}>{formatIsoDateTime(d.addedAt)}</td>
                    <td style={styles.cell}>
                      {d.blockedAt === null ? (
                        <button
                          type="button"
                          style={styles.button}
                          onClick={() => block(d.device, d.name)}
                        >
                          Sperren
                        </button>
                      ) : (
                        `gesperrt am ${formatIsoDateTime(d.blockedAt)}`
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {team.invitations.length > 0 && (
        <section style={styles.card}>
          <h3>Einladungen (letzte {TEAM_LIMITS.invitationKeepDays} Tage)</h3>
          <ul>
            {team.invitations.map((r) => {
              const state = invitationState(r, now);
              return (
                <li key={r.code}>
                  {nameOf(r.employee)}, erstellt {formatIsoDateTime(r.createdAt)}:{' '}
                  {state === 'open'
                    ? `offen bis ${VALID_UNTIL(r.until)}`
                    : state === 'used'
                      ? `benutzt am ${formatIsoDateTime(r.usedAt ?? '')}`
                      : 'abgelaufen'}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </>
  );
}

export function VerbundPage() {
  const { team, unreadable } = useTeam();
  return (
    <div style={styles.page}>
      <h2>Verbund</h2>
      {unreadable ? (
        <p role="alert" style={styles.error}>
          {teamText('bad-team-data')}
        </p>
      ) : team === null ? (
        <NoTeam />
      ) : team.role === 'sozius' ? (
        <SoziusView team={team} />
      ) : (
        <MemberView team={team} />
      )}
    </div>
  );
}
