import { useState } from 'react';
import {
  applyTransfer,
  dateLabel,
  employeeMonth,
  employeeRows,
  formatClock,
  formatDuration,
  formatIsoDateTime,
  monthLabel,
  teamText,
  type SoziusTeam,
} from '../logic/index.ts';
import { loadDeviceKeys, openTransfer } from '../io/team.ts';
import { readFileText } from '../io/files.ts';
import { useBookApi } from './bookContext.ts';
import { styles } from './styles.ts';
import { useTeam } from './teamContext.ts';

/** What a Sozius device shows: read only. */
function Overview({ team }: { team: SoziusTeam }) {
  const { showError } = useBookApi();
  const { overview, saveOverview, keyStore } = useTeam();
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const rows = employeeRows(team, overview);
  const [chosen, setChosen] = useState<string>(rows[0]?.employee.id ?? '');
  const row = rows.find((r) => r.employee.id === chosen) ?? rows[0];
  const [month, setMonth] = useState<string>('');
  const shownMonth = row && row.months.includes(month) ? month : (row?.months[0] ?? '');
  const detail =
    row && shownMonth ? employeeMonth(team, overview, row.employee.id, shownMonth) : null;
  const nameOfDevice = (id: string) => team.devices.find((d) => d.device === id)?.name ?? '?';

  const readIn = async (file: File) => {
    setBusy(true);
    setNote(null);
    try {
      const keys = await loadDeviceKeys(keyStore, team.own);
      if (!keys.ok) return showError(teamText(keys.reason));
      const opened = await openTransfer(team, keys.value, await readFileText(file));
      if (!opened.ok) return showError(teamText(opened.reason));
      const { from, payload } = opened.value;
      const outcome = applyTransfer(overview, team, from, payload, new Date().toISOString());
      if (!outcome.ok) return showError(teamText(outcome.reason));
      const r = outcome.value;
      if (r.kind === 'same') {
        setNote(
          `Diese Datei (Nr. ${payload.seq} von „${nameOfDevice(from)}“) war schon eingelesen. Nichts geändert.`,
        );
      } else if (r.kind === 'older') {
        setNote(
          `Diese Datei ist älter als der eingelesene Stand von „${nameOfDevice(from)}“ ` +
            `(Datei Nr. ${r.file}, eingelesen ist Nr. ${r.held} vom ${formatIsoDateTime(r.heldCreatedAt)}). ` +
            'Sie wurde nicht eingelesen; der neuere Stand bleibt.',
        );
      } else if (saveOverview(r.overview)) {
        setNote(
          `Eingelesen: Datei Nr. ${payload.seq} von „${nameOfDevice(from)}“ (erstellt ${formatIsoDateTime(payload.createdAt)}), ` +
            `Monate ${r.months.map(monthLabel).join(', ')}.`,
        );
      }
    } catch {
      showError(teamText('not-a-transfer'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section style={styles.card}>
        <h3>Datei einlesen</h3>
        <p>Dateien, die Mitarbeiter-Geräte erstellt haben („uebertragung-….zeiterfassung.json“).</p>
        <input
          type="file"
          aria-label="Übertragungsdatei wählen"
          disabled={busy}
          accept=".json,application/json"
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = '';
            if (file) void readIn(file);
          }}
        />
        {note && <p role="status">{note}</p>}
      </section>

      <section style={styles.card}>
        <h3>Mitarbeiter</h3>
        {rows.length === 0 ? (
          <p>Noch keine Mitarbeiter angelegt (Seite „Verbund“).</p>
        ) : (
          <div style={styles.scrollX}>
            <table style={styles.table}>
              <thead>
                <tr>
                  <th style={styles.cell}>Name</th>
                  <th style={styles.cell}>Geräte</th>
                  <th style={styles.cell}>Stand</th>
                  <th style={styles.cell}>Eingang</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const blocked = r.devices.filter((d) => d.blockedAt !== null).length;
                  return (
                    <tr key={r.employee.id}>
                      <td style={styles.cell}>
                        <button
                          type="button"
                          style={{ ...styles.button, minHeight: 36, padding: '0.2rem 0.5rem' }}
                          aria-pressed={r.employee.id === row?.employee.id}
                          onClick={() => setChosen(r.employee.id)}
                        >
                          {r.employee.name}
                        </button>
                      </td>
                      <td style={styles.cell}>
                        {r.devices.length}
                        {blocked > 0 ? ` (${blocked} gesperrt)` : ''}
                      </td>
                      <td style={styles.cell}>{r.standAt ? formatIsoDateTime(r.standAt) : '–'}</td>
                      <td style={styles.cell}>
                        {r.receivedAt ? formatIsoDateTime(r.receivedAt) : '–'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p>
          „Stand“: wann die neueste eingelesene Datei auf dem Gerät des Mitarbeiters erstellt wurde
          (dessen Uhr); „Eingang“: wann sie hier eingelesen wurde.
        </p>
      </section>

      {row && (
        <section style={styles.card}>
          <h3>{row.employee.name}</h3>
          {row.months.length === 0 ? (
            <p>Noch keine Zeiten eingelesen.</p>
          ) : (
            <>
              <label style={styles.label}>
                Monat
                <select
                  style={styles.field}
                  value={shownMonth}
                  onChange={(e) => setMonth(e.target.value)}
                >
                  {row.months.map((m) => (
                    <option key={m} value={m}>
                      {monthLabel(m)}
                    </option>
                  ))}
                </select>
              </label>
              {detail && (
                <>
                  <div style={styles.scrollX}>
                    <table style={styles.table}>
                      <thead>
                        <tr>
                          <th style={styles.cell}>Tag</th>
                          <th style={styles.cell}>Kommen</th>
                          <th style={styles.cell}>Gehen</th>
                          <th style={styles.cell}>Pause</th>
                          <th style={styles.cell}>Arbeit</th>
                          {row.devices.length > 1 && <th style={styles.cell}>Gerät</th>}
                          <th style={styles.cell}>Notiz</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.rows.map((d) => (
                          <tr key={`${d.date}-${d.deviceName}`}>
                            <td style={styles.cell}>
                              {dateLabel(d.date)}
                              {d.twice ? ' (doppelt)' : ''}
                            </td>
                            <td style={styles.cell}>{formatClock(d.startMin)}</td>
                            <td style={styles.cell}>
                              {d.endMin === null ? 'läuft' : formatClock(d.endMin)}
                            </td>
                            <td style={styles.cell}>{formatDuration(d.breakMinutes)}</td>
                            <td style={styles.cell}>
                              {d.workMinutes === null ? '–' : formatDuration(d.workMinutes)}
                            </td>
                            {row.devices.length > 1 && <td style={styles.cell}>{d.deviceName}</td>}
                            <td style={styles.cell}>{d.note}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  <p>
                    Summe: {formatDuration(detail.workMinutes)}
                    {detail.openDays > 0
                      ? ` (${detail.openDays} Tag läuft noch, nicht in der Summe)`
                      : ''}
                    .
                  </p>
                  {detail.rows.some((d) => d.twice) && (
                    <p role="note">
                      „doppelt“: Zwei Geräte dieses Mitarbeiters haben einen Eintrag für denselben
                      Tag; beide zählen in der Summe. Bitte mit dem Mitarbeiter klären.
                    </p>
                  )}
                </>
              )}
            </>
          )}
        </section>
      )}
      <p>Nur ansehen: Auf diesem Gerät lassen sich die Zeiten der Mitarbeiter nicht ändern.</p>
    </>
  );
}

export function UebersichtPage() {
  const { team, unreadable } = useTeam();
  return (
    <div style={styles.page}>
      <h2>Übersicht</h2>
      {unreadable ? (
        <p role="alert" style={styles.error}>
          {teamText('bad-team-data')}
        </p>
      ) : team?.role === 'sozius' ? (
        <Overview team={team} />
      ) : (
        <p>
          Die Übersicht gibt es nur auf einem Sozius-Gerät. Mitarbeiter sehen die Zeiten anderer
          Mitarbeiter nicht.
        </p>
      )}
    </div>
  );
}
