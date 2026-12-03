# 07 Verbund: Sozius und Mitarbeiter

Alle Daten sind erfunden. Ein Teil (MT-38 bis MT-42) lief am 2026-12-03 automatisiert in headless Chromium mit
zwei getrennten Browser-Profilen (Fenster 320 × 700, über `http://localhost`); **auf echten Geräten noch von
niemandem**, insbesondere nicht: QR-Code mit einer echten Telefonkamera, Teilen-Funktion, Mail-Anhang, zwei
verschiedene Browser oder Betriebssysteme.

Man braucht zwei Geräte (oder zwei getrennte Browser-Profile): eines für den Sozius, eines für den Mitarbeiter.
Beide öffnen dieselbe Fassung der App.

## MT-38: Sozius-Gerät einrichten

**Schritte**

1. Auf dem leeren Gerät A den Bereich „Verbund“, Seite „Verbund“ öffnen.
2. Im Kasten „Sozius-Gerät einrichten“ „Als Sozius-Gerät einrichten“ drücken und die Rückfrage lesen.
3. Auf einem Gerät mit erfassten Zeiten dasselbe versuchen.

**Erwartet**

- Schritt 2: Die Rückfrage sagt, dass dieses Gerät die Zeiten aller eingeladenen Mitarbeiter sieht und dass es
  sich nur mit „Neu beginnen“ zurücknehmen lässt. Nach „OK“: „Sozius-Gerät „Sozius-Gerät“ …“ mit den Kästen
  Mitarbeiter, Gerät einladen, Antwort einfügen, Geräte.
- Schritt 3: Der Knopf ist gesperrt, ein Hinweis nennt die Zahl der erfassten Tage.

## MT-39: Einladen und annehmen, Prüfcode vergleichen

**Schritte**

1. Auf A einen Mitarbeiter „Erika Muster“ anlegen und „Einladung erstellen“ drücken.
2. Auf Gerät B den QR-Code mit der Kamera scannen (wenn die App unter einer Adresse im Netz liegt) oder den
   Einladungstext kopieren und auf B unter „Verbund“ in „Einladung annehmen“ einfügen. Einen Gerätenamen wählen,
   „Einladung annehmen“ drücken und die Rückfrage bestätigen.
3. Die Antwort von B (QR-Code oder Text) auf A unter „Antwort eines Geräts einfügen“ einfügen, „Antwort prüfen“.
4. Die Prüfcodes auf A und B Ziffer für Ziffer vergleichen. Auf A „Prüfcode stimmt überein – Gerät aufnehmen“,
   auf B „Prüfcode stimmt überein“ drücken.

**Erwartet**

- Schritt 1: QR-Code und Text, „gültig bis …“ (24 Stunden), „nur einmal“.
- Schritt 2: Ein Link mit `#join=` öffnet direkt die Seite „Verbund“ mit eingefülltem Text; danach steht der Text
  nicht mehr in der Adresszeile. B zeigt eine Antwort (QR-Code und Text) und einen Prüfcode aus 8 Gruppen.
- Schritt 3: A zeigt „Gerät „…“ für Erika Muster“ und denselben Prüfcode wie B.
- Schritt 4: A listet das Gerät unter „Geräte“ mit Erika Muster; die Einladung steht als „benutzt“.

## MT-40: Eine Einladung gilt nur einmal und nur 24 Stunden

**Schritte**

1. Mit derselben Einladung aus MT-39 auf einem dritten Gerät C eine Antwort erzeugen und auf A einfügen.
2. Eine neue Einladung erstellen, die Geräteuhr von C um 25 Stunden vorstellen und die Einladung dort einfügen.

**Erwartet**

- Schritt 1: Rote Meldung „Diese Einladung wurde schon benutzt …“. Nichts wird aufgenommen.
- Schritt 2: „Die Einladung ist abgelaufen …“.

## MT-41: Zeiten senden und beim Sozius einlesen

**Schritte**

1. Auf B einen Tag stempeln oder eintragen.
2. Auf B unter „Verbund“ „Datei für den Sozius erstellen“ drücken; die Datei `uebertragung-JJJJ-MM-TT.zeiterfassung.json`
   z. B. per Mail an A schicken.
3. Auf A unter „Verbund“ → „Übersicht“ die Datei mit „Datei einlesen“ wählen.
4. Dieselbe Datei noch einmal einlesen.
5. Auf B einen Tag ändern, eine zweite Datei erstellen; auf A erst die zweite, dann die erste einlesen.
6. Auf B die Seite „Übersicht“ öffnen.

**Erwartet**

- Schritt 2: Die Datei enthält weder Namen noch Uhrzeiten im Klartext (verschlüsselt). „Zuletzt: Datei Nr. 1 …“.
- Schritt 3: „Eingelesen: Datei Nr. 1 von „…“ …, Monate …“; Erika Muster mit Stand und Eingang, darunter der
  Monat mit dem Tag, der Summe und „läuft“ für einen noch laufenden Tag.
- Schritt 4: „… war schon eingelesen. Nichts geändert.“
- Schritt 5: Die erste Datei wird als älter gemeldet („… ist älter als der eingelesene Stand …“) und nicht eingelesen.
- Schritt 6: „Die Übersicht gibt es nur auf einem Sozius-Gerät.“

## MT-42: Gerät sperren

**Schritte**

1. Auf A unter „Geräte“ beim Gerät von B „Sperren“ drücken und die Rückfrage lesen.
2. Eine Datei von B einlesen.

**Erwartet**

- Schritt 1: Die Rückfrage sagt, dass auf dem gesperrten Gerät nichts gelöscht wird und die eingelesenen Zeiten
  sichtbar bleiben. Danach „gesperrt am …“.
- Schritt 2: „Die Datei kommt von einem gesperrten Gerät …“. In der Übersicht „(1 gesperrt)“, die schon
  eingelesenen Tage bleiben.

## MT-43: Fremde und veränderte Dateien

**Schritte**

1. Eine Übertragungsdatei von B auf einem anderen Sozius-Gerät D (eigener Verbund) einlesen.
2. In einer Übertragungsdatei mit einem Texteditor ein Zeichen in der Mitte ändern und sie auf A einlesen.
3. Eine beliebige andere Datei (z. B. eine Sicherung) einlesen.

**Erwartet**

- Schritt 1: „Diese Datei ist nicht für dieses Gerät verschlüsselt …“.
- Schritt 2: „Die Datei ist beschädigt oder wurde verändert …“ (oder „keine Übertragungsdatei“).
- Schritt 3: „Das ist keine Übertragungsdatei dieser App.“
