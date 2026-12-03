# Verbund: Sozius und Mitarbeiter

Stand 2026-12-03. Gebaut: Rollen, erstes Sozius-Gerät, Einladung, Annahme mit Prüfcode, Bindung an einen
Mitarbeiter, Übertragung als Datei, Übersicht und Geräteliste des Sozius. **Nur vorgeschlagen** (Abschnitt 4):
mehrere Sozius-Geräte und der Wechsel des Sozius-Geräts. Ohne Treffpunkt: Einladung und Antwort gehen als
Link, Text oder QR-Code, die Zeiten als Datei (z. B. per Mail).

## 1 Ablauf

1. **Sozius-Gerät einrichten** (Seite „Verbund“): nur auf einem Gerät ohne Verbund und ohne erfasste Tage, nach
   einer deutlichen Rückfrage. Das Gerät erzeugt seine Schlüssel (ECDSA und ECDH, P-256, nicht auslesbar, in
   IndexedDB `zeiterfassung-verbund`) und eine Gerätekennung.
2. **Mitarbeiter anlegen und einladen:** Der Sozius wählt den Mitarbeiter, die App erzeugt eine Einladung
   (`createInvitation` von `device-sync`, Rolle `mitarbeiter`, 24 Stunden, Einmalcode) als Link `…#join=…` und
   QR-Code. Liegt die App unter einer `http(s)`-Adresse, öffnet der Link die App auf dem neuen Gerät; bei einer
   lokal geöffneten Datei (`file:`) ist es nur der Text `#join=…` zum Einfügen. Die Einladung kommt ins Buch der
   Einladungen.
3. **Annehmen:** Das neue Gerät liest die Einladung streng, erzeugt eigene Schlüssel und den Antworttext (mit dem
   HMAC-Beweis des Einmalcodes). Es zeigt die Antwort (Text und QR-Code) und den **Prüfcode**.
4. **Prüfen:** Der Sozius fügt die Antwort ein. Die App sucht im Buch die Einladung, mit deren Code der Beweis
   gemacht wurde, und lehnt eine benutzte oder abgelaufene Einladung und ein schon bekanntes (auch gesperrtes)
   Gerät ab. Sie zeigt denselben Prüfcode. Erst wenn beide Codes übereinstimmen und beide Seiten das bestätigen,
   nimmt der Sozius das Gerät für den Mitarbeiter auf (die Einladung ist dann benutzt), und das Mitarbeiter-Gerät
   darf senden.
5. **Senden:** „Datei für den Sozius erstellen“ versiegelt alle Monate, die das Gerät hält, für die bekannten
   Sozius-Geräte (`sealEnvelope`), vom Gerät unterschrieben, mit einer fortlaufenden Nummer.
6. **Einlesen** (Seite „Übersicht“): Die Datei muss für dieses Gerät sein, von einem aufgenommenen, nicht
   gesperrten Gerät kommen und dessen Unterschrift tragen. Gleiche Nummer: nichts ändert sich. Kleinere Nummer:
   nicht eingelesen, angezeigt. Sonst ersetzen die Monate der Datei diese Monate des Geräts.

**Prüfcode:** Der Link trägt keine Unterschrift. Wer ihn unterwegs ändert, kann andere Sozius-Schlüssel
einsetzen; dann verschlüsselte das Mitarbeiter-Gerät für den Falschen. Der Prüfcode ist SHA-256 über beide
Geräte (Kennung und Schlüssel, Sozius zuerst), 8 Gruppen à 4 Ziffern (etwa 106 Bit, `device-sync` empfiehlt
mindestens 8 Gruppen, wo der Code der einzige Schutz gegen einen veränderten Link ist). Vergleichen
nebeneinander oder am Telefon, nicht über denselben Weg wie den Link.

## 2 Was wer sieht

- Mitarbeiter-Geräte gleichen untereinander nichts ab und sehen keine fremden Zeiten. Die Datei ist nur für die
  Sozius-Geräte verschlüsselt; wer sie unterwegs sieht, sieht Größe und Datum, nicht den Inhalt.
- Die Bindung Gerät → Mitarbeiter liegt nur beim Sozius. Die Datei nennt nur die Gerätekennung, nie einen Namen.
- Der Sozius sieht nur, was ein Gerät geschickt hat. „Stand“ ist die Uhr des Absenders, „Eingang“ die eigene.
- **Nur ansehen:** Auf dem Sozius-Gerät lassen sich die Zeiten nicht ändern oder freigeben.

## 3 Grenzen und offene Punkte

- `device-sync` ist **nicht von Menschen sicherheitsgeprüft** (vier KI-Prüfrunden; Umschlag, Datei und
  Browser-Schicht sind dort als „neu, nicht geprüft“ vermerkt). Eingebunden über einen festen Commit.
- Wer das entsperrte Sozius-Gerät hat, sieht alle eingelesenen Zeiten und kann Geräte aufnehmen. Die Schlüssel
  sind nicht auslesbar, aber von jedem Skript der Seite benutzbar.
- Ein Mitarbeiter-Gerät mit gelöschten Website-Daten verliert seine Schlüssel und muss neu eingeladen werden
  (neue Kennung). Verbund und eingelesene Zeiten sind **nicht in der Sicherungsdatei** (die Schlüssel lassen sich
  ohnehin nicht mitnehmen).
- Wer sich auf einem leeren Gerät selbst zum Sozius macht, betrifft nur dieses Gerät: Ein Mitarbeiter-Gerät
  vertraut nur dem Sozius-Gerät aus seiner Einladung (nach Prüfcode).
- Ein Monat, der auf dem Mitarbeiter-Gerät nach Ablauf der Aufbewahrung gelöscht wurde, bleibt beim Sozius
  stehen. Ein Monat, in dem das Gerät alle Tage gelöscht hat, steht nicht mehr in der Datei und bleibt beim Sozius
  im alten Stand.
- Hat ein Mitarbeiter zwei Geräte mit einem Eintrag am selben Tag, zeigt die Übersicht beide („doppelt“) und
  zählt beide.
- Eine Sperre wirkt nur auf diesem Sozius-Gerät; auf dem gesperrten Gerät wird nichts gelöscht.

## 4 Vorschläge (noch nicht gebaut)

### 4.1 Wie das erste Sozius-Gerät entsteht (gebaut wie hier beschrieben)

Einrichtung nur auf einem leeren Gerät (kein Verbund, keine erfassten Tage), mit einer Rückfrage, die sagt, dass
dieses Gerät die Zeiten aller sieht und sich nur mit „Neu beginnen“ zurücknehmen lässt. Kein Passwort und kein
Server: Wer der Sozius ist, entscheidet sich durch die Einladungen, die er ausgibt, und den Prüfcode.

### 4.2 Mehrere Sozius-Geräte

Vorschlag:

1. Ein Sozius-Gerät lädt ein weiteres Sozius-Gerät ein (Rolle `sozius`, gleicher Ablauf mit Prüfcode; heute lehnt
   das annehmende Gerät jede andere Rolle als `mitarbeiter` mit `invitation-role` ab).
2. Das neue Sozius-Gerät bekommt vom einladenden in einer versiegelten **Übergabedatei** (Umschlag nur für das
   neue Gerät, vom alten unterschrieben) Mitarbeiter, Geräteliste mit Sperren, Buch der Einladungen und die
   eingelesenen Zeiten.
3. Die Mitarbeiter-Geräte müssen das neue Sozius-Gerät kennen, sonst verschlüsseln sie nicht für es: Ein
   Sozius-Gerät gibt eine **Sozius-Liste** heraus (alle Sozius-Geräte mit Schlüsseln, Datum, fortlaufende Nummer),
   unterschrieben von einem Sozius-Gerät, das das Mitarbeiter-Gerät schon kennt. Das Mitarbeiter-Gerät liest sie
   ein (Datei oder Text) und nimmt nur eine neuere Liste an. Ohne Liste verschlüsselt es weiter nur für die ihm
   bekannten Geräte; jedes von diesen kann die Datei lesen.
4. Ein Sozius-Gerät aus der Liste nehmen = neue Liste ohne es; Mitarbeiter-Geräte verschlüsseln ab dem Einlesen
   nicht mehr für es. Was es vorher bekam, kann es weiter lesen.

Offen für Tobias: ob jedes Sozius-Gerät Sozius-Geräte einladen darf, und ob eine Liste von einem Sozius-Gerät
genügt oder von zweien unterschrieben sein muss.

### 4.3 Wechsel des Sozius-Geräts (altes Gerät noch da)

Das alte Gerät lädt das neue als Sozius-Gerät ein (4.2), übergibt alles (Übergabedatei) und gibt eine Sozius-Liste
ohne sich selbst heraus; die Mitarbeiter lesen sie mit ihrer nächsten Gelegenheit ein. Ist das alte Gerät verloren,
gibt es keinen Weg ohne neue Einladungen: Das neue Sozius-Gerät lädt jedes Mitarbeiter-Gerät neu ein (neue
Kennung); die schon gesendeten Monate kommen mit der nächsten Datei wieder, soweit die Geräte sie noch halten.
