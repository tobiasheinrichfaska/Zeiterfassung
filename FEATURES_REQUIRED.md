# Critical User Paths — Zeiterfassung

**Purpose:** Core workflows that must not break. Audit validates these end-to-end.

Legende: `[x]` = gebaut und durch automatische Tests der Logik gedeckt; im Browser am 2026-11-23 in
headless Chromium durchgespielt (Start, Tresor und Sperre, Räder per Klick/Maus/Touch-Wischen, Stechuhr, Formular,
Monat, Sicherung, PDF, Neuladen); **auf einem echten Gerät noch von niemandem** (Gesten mit dem Finger, Teilen-Funktion,
PDF im Betrachter, andere Browser) — siehe `manual_tests/`.

## Erfassen (Stufe 1)

- [x] **Stechuhr:** Kommen, Pause Beginn/Ende, Gehen; nur sinnvolle Knöpfe aktiv — `tests/actions.test.ts`, `tests/view.test.ts` (Knopftabelle gegen die Aktionen)
- [x] **Eingabeformular:** Tag mit Kommen, Gehen, Pausen (Dauer oder Zeitraum), Notiz, auch über Mitternacht; laufenden Tag korrigieren — `tests/view.test.ts`
- [x] **Fehler werden gezeigt:** jeder Fehlercode hat einen deutschen Text, ein roter Kasten bleibt bis „Gelesen“ — `tests/texts.test.ts`
- [x] **Zeiten bleiben nach dem Schließen erhalten** — verschlüsselt im Tresor, nicht lesbarer Inhalt wird nie überschrieben — `tests/vault.test.ts` (Arbeitsspeicher-Umgebung; zusätzlich in headless Chromium: Neuladen, App-Sperre)
- [x] **Navigation** mit `rad-navi`: Erfassen, Monat, Einstellungen — Baum geprüft (`tests/navigation.test.ts`); Gesten in headless Chromium geprüft (Maus-Ziehen, Touch-Wischen), mit dem Finger am Gerät offen
- [x] **Monat:** Tage ansehen, bearbeiten, verschieben, löschen; Summe; laufende Tage sichtbar — `tests/summary.test.ts`, `tests/files-move.test.ts`
- [x] **Sicherungsdatei** schreiben und streng wieder einlesen, mit Rückfrage — `tests/backup-retention.test.ts`, `tests/files-move.test.ts`
- [x] **PDF mit eingebettetem JSON** zum Mailen an die digitale Personalakte — `tests/pdf.test.ts`, `tests/report.test.ts` (PDF zurückgelesen: Anhang, Prüfsumme, Summen, Änderungen, neutrale Metadaten)
- [x] **„Kommen“ nach „Gehen“** öffnet den Tag nach Rückfrage wieder; die Lücke ist Pause — `tests/actions.test.ts`
- [x] **Änderungsprotokoll** für abgelaufene Tage (Nachtrag, Ändern, Verschieben, Löschen), im Monat und im Bericht — `tests/changes.test.ts`, `tests/pdf.test.ts`
- [x] **Sicherung verschlüsselt** (Passwort), unverschlüsselt nur nach ausdrücklicher Wahl; Einlesen beider Formen — `tests/backupCrypto.test.ts`
- [x] **Angefangenes Formular bleibt erhalten** (Speicher + Tresor-Fach) und die Seite der Räder wird gemerkt — `tests/draft-lastpage.test.ts`
- [x] **Strenge Content-Security-Policy** in der gebauten Datei — `tests/build/`; in headless Chromium keine Verstöße und keine fremden Anfragen
- [x] **PDF nach PDF/A-3b gebaut** (nicht validiert) — `tests/pdfa.test.ts`
- [x] **Zeitstempel-Kette:** jede abgeschlossene Schreibaktion und jeder abgelaufene Tag wird verkettet; Bruch wird erkannt — `tests/stamps.test.ts`
- [x] **Externe Anker:** Status (off/nothing/ok/due/overdue), strenge Aufnahme, Bericht mit Ankern und Token — `tests/anchors.test.ts`, `tests/report-stamps.test.ts`, `tests/anchor-service.test.ts` (echtes Relay-Protokoll, Token wird in der App geprüft: aufgezeichnetes echtes FreeTSA-Token, Manipulationen, 429, 502/504); Ende zu Ende in headless Chromium gegen ein lokales Relay mit Test-PKI (`e2e/`); **kein echter Dienst, kein aufgestelltes Relay**
- [x] **Geräteschlüssel:** ein Schlüssel je Gerät (`<kennung>.<schlüssel>`) schaltet das Gerät für den angemeldeten Weiterreicher frei; streng gelesen, nicht auslesbar eingelesen, verschlüsselt im Tresor, nur die Kennung sichtbar; jede Anfrage signiert und „solo“; Frische des Tokens geprüft; ohne Schlüssel „Gerät nicht freigeschaltet“, Erfassen geht immer — `tests/device-key.test.ts`, `tests/anchor-service.test.ts`, `tests/running-pdf-work.test.ts`; Ende zu Ende in headless Chromium (`e2e/stamping.cjs`: unbekannter Schlüssel 401, Schlüssel ohne Solo 403, richtiger Schlüssel); MT-37; **kein echtes Relay**
- [x] **Aufbewahrung:** nur exportierte Monate werden auf Bestätigung gelöscht — `tests/backup-retention.test.ts`
- [x] **Laufendes Monats-PDF:** je beendetem Tag eine neue Seite und ein neuer Anhang (nur hinzufügen), danach ein Dokument-Zeitstempel; ohne Dienst oder bei Fehler bleibt der ungestempelte Stand gespeichert und wird gezeigt — `tests/running-pdf.test.ts`, `tests/running-plan.test.ts`, `tests/running-pdf-work.test.ts` (Tresor im Arbeitsspeicher, Stellvertreter-Dienst); **nicht im Browser geprüft** (MT-29 bis MT-31)

| Path                                             | Impact                                      | Audit Check                                      |
| ------------------------------------------------ | ------------------------------------------- | ------------------------------------------------ |
| Stempeln und Tag erscheint in der Monatssumme    | Falsche Summe = falsche Abrechnung          | `tests/actions.test.ts`, `tests/summary.test.ts` |
| PDF-Summe und JSON-Anhang stimmen überein        | Personalakte bekommt widersprüchliche Daten | `tests/pdf.test.ts`                              |
| Sicherung zurückspielen                          | Verlust der Zeiten bei Gerätewechsel        | `tests/backup-retention.test.ts`                 |
| Kein Löschen nicht exportierter Monate           | Datenverlust                                | `tests/backup-retention.test.ts`                 |
| Falsches Passwort öffnet keine Sicherung         | Datenschutz                                 | `tests/backupCrypto.test.ts`                     |
| Unlesbarer Tresorinhalt wird nicht überschrieben | Datenverlust                                | `tests/vault.test.ts`                            |
| Keine Konsolenfehler beim Laden                  | App instabil                                | Headless Chromium 2026-11-23: keine; MT-01       |

## Verbund (Einladung, Bindung an Mitarbeiter, Übersicht des Sozius; 2026-12-03)

- [x] **Sozius-Gerät** nur auf einem leeren Gerät, mit deutlicher Rückfrage — `tests/team.test.ts`; headless Chromium (MT-38)
- [x] **Einladung** (Link `#join=` und QR-Code), 24 Stunden gültig, nur einmal (Buch der Einladungen), nur ein Sozius lädt ein — `tests/team.test.ts`, `tests/qr-jitter.test.ts` (QR gegen eine Referenzbibliothek); headless Chromium (MT-39, MT-40 Schritt 1)
- [x] **Prüfcode** auf beiden Geräten; ein unterwegs veränderter Link gibt einen anderen Code — `tests/team.test.ts`
- [x] **Bindung Gerät → Mitarbeiter** nur auf dem Sozius-Gerät; mehrere Geräte je Mitarbeiter — `tests/team.test.ts`
- [x] **Übertragungsdatei** nur für die Sozius-Geräte verschlüsselt, vom Absender signiert; Wiederholung folgenlos, älterer Stand nicht übernommen und gemeldet; unbekannter, gesperrter Absender, fremde und veränderte Datei abgelehnt — `tests/team.test.ts`; headless Chromium (MT-41, MT-42)
- [x] **Übersicht des Sozius** (nur lesen): Mitarbeiter, Stand, Eingang, Monate, Tage, Summen, doppelte Tage markiert — `tests/team.test.ts`; headless Chromium
- [x] **Geräteliste** mit Sperren (auf dem Gerät wird nichts gelöscht) — `tests/team.test.ts`; headless Chromium
- [ ] **Mehrere Sozius-Geräte und Gerätewechsel des Sozius** — nur vorgeschlagen (`docs/verbund.md`), nicht gebaut

| Path                                                      | Impact                                   | Audit Check                                                      |
| --------------------------------------------------------- | ---------------------------------------- | ---------------------------------------------------------------- |
| Nur eingeladene, nicht gesperrte Geräte werden eingelesen | Falsche Zeiten beim falschen Mitarbeiter | `tests/team.test.ts`                                             |
| Älterer Stand überschreibt keinen neueren                 | Verlorene Korrekturen                    | `tests/team.test.ts`                                             |
| Mitarbeiter sehen keine fremden Zeiten                    | Datenschutz                              | Datei nur für Sozius-Geräte verschlüsselt (`tests/team.test.ts`) |
