# Mitarbeit – PWA für das iPad

Mit dieser App erfasst du die Mitarbeit von Schüler:innen in **Sport** und **Politischer Bildung**. Sie läuft rein lokal und verschlüsselt auf dem iPad, als Web-App auf dem Home-Bildschirm.

- Es gibt keinen Server, keine Cloud, keine KI-Dienste und keine Analyse. Die App lädt auch keine fremden Schriften oder Bibliotheken.
- Alle Daten liegen in IndexedDB und sind mit **AES-GCM (256 Bit)** verschlüsselt.
- **Entsperren:** mit einer **4-stelligen PIN**. Der Datenschlüssel ist zusätzlich an einen **nicht exportierbaren, gerätegebundenen Schlüssel** gebunden.
- **Sicherungsdateien:** sind mit einem eigenen **Sicherungspasswort** (mindestens 10 Zeichen) verschlüsselt.
- **Ohne Sicherungspasswort lassen sich Sicherungen nicht wiederherstellen.**

---

## Neu in Version 4.3.0: Stunde einschätzen in PB

- **Eintragsmenü PB:** Direkt unter „Nicht anwesend“ steht **„Stunde einschätzen“ → „Merkmale ›“**.
  - Die Merkmale sind nach Stufe gruppiert (sehr gut bis ungenügend). Mehrere lassen sich antippen, dazu ein Freitext.
  - Das geht auch mit Mehrfachauswahl und für vergangene Stunden über den Kalender.
  - Gibt es für die Stunde schon eine Einschätzung, fragt die App vor dem Ersetzen nach.
- **Berechnung:**
  1. Die Stufe ist der Durchschnitt der Punktwerte der gewählten Merkmale (sehr gut 14 · gut 11 · befriedigend 8 · ausreichend 5 · mangelhaft 2 · ungenügend 0). Angezeigt wird die nächstliegende Stufe, bei Gleichstand die schlechtere, mit dem Hinweis „berechnet aus Merkmalen“. Vor dem Speichern lässt sie sich ändern.
  2. Die Stufe zählt im PB-Modell als Stunde mit Beitrag: sehr gut → AFB III, gut → AFB II, befriedigend → AFB I, ausreichend und schlechter → kein Beitrag. Diese Zuordnung ist je PB-Wertesatz einstellbar.
  3. **Verknüpfte Merkmale** zählen als Eintrag ihrer Kategorie in dieser Stunde, mit Zuschlag oder Abzug wie ein manueller Eintrag:
     - Kommunikation und Zusammenarbeit +: „arbeitet in Partner- und Gruppenphasen produktiv“, „geht auf Beiträge anderer ein“.
     - Arbeitsverhalten: „beginnt Aufgaben verzögert“, „arbeitet in Arbeitsphasen nicht mit“, „verweigert die Mitarbeit“.
     - Störung: „Nebengespräche, abgelenkt“, „Handynutzung“, „stört den Unterricht wiederholt“.
  4. **Mit manuellen Einträgen zusammen, ohne Doppelzählung:** Eine Stunde hat einen Beitrag, wenn es eine Einschätzung mit Beitrag ODER einen Redebeitrag gibt. Es zählt das höhere AFB-Niveau. Jede Kategorie zählt pro Stunde höchstens einmal.
  5. Gespeichert werden Stufe, Merkmale und Freitext.
- **Qualitätszuschläge (Klarstellung):** „häufig“ heißt „häufig oder öfter“ und schließt regelmäßig und durchgehend ein.
  - Mehrfach Stunden mit AFB II/III: +1.
  - Häufig oder öfter AFB II/III: +2.
  - Häufig oder öfter AFB III: +4, statt der +2.
- **Beispiele:**
  - PB Sek I, jede Stunde „gut“ → 11 + 2 = 13 → Note 1.
  - PB Sek II, jede Stunde „gut“ → 10 + 2 = 12 Punkte.
  - PB Sek I, jede Stunde „befriedigend“ → 11 → Note 2.
- **Einstellungen:** Unter *Bewertungswerte* (Reiter PB Sek I und PB Sek II) gibt es drei Bereiche:
  - die Punktwerte der Stufen;
  - die Zuordnung Stufe → Beitrag/AFB;
  - die **Merkmale**. Für jedes Merkmal lassen sich Text, Stufe, verknüpfte Kategorie und Feedback-Satz ändern. Merkmale lassen sich hinzufügen oder entfernen.
  - Beide Sätze haben dieselben Standard-Merkmale. „Merkmale von Sek I/II übernehmen“ kopiert sie in den anderen Satz.
  - Speichern geht wie bei allen Bewertungswerten: mit Prüfung, Vorschau und Änderungsverlauf.
- **Nachweis:** Die Tabelle „Stunden“ zeigt je Stunde:
  - die Einschätzung, mit „berechnet aus Merkmalen“ und dem Wert;
  - die Merkmale und den Freitext;
  - die daraus abgeleiteten Einträge (Beitrag mit AFB-Niveau, verknüpfte Kategorien);
  - die manuellen Einträge.
  - Darunter steht, wie oft jedes Merkmal gewählt wurde. Zahlen gibt es nur hier.
- **Feedback:** Gewählte Merkmale erscheinen als Belege in Du-Form, ohne Zahlen, z. B. „Häufig hast du Sachverhalte selbstständig erklärt und eingeordnet.“
- **Datenformat 7:** Vor der Umstellung legt die App eine interne Kopie an. Ältere Sicherungen werden beim Laden genauso umgestellt. Einträge und eigene Werte bleiben erhalten.

## Version 4.2.0: Bewertungswerte für Sek I und Sek II

- **Stufe je Lerngruppe:** Jede Lerngruppe ist Sek I oder Sek II.
  - Beim Anlegen erkennt die App die Stufe am Klassennamen: 11, 12, 13, GK, LK → Sek II.
  - Ändern lässt sie sich unter *Einstellungen → Klassen und Fächer* oder in der Lerngruppe im Reiter *Schülerliste*.
  - Bestehende Lerngruppen übernehmen beim Update die bisherige Einstellung ihrer Klasse.
  - Die Stufe bestimmt den Wertesatz und die Anzeige: Sek I zeigt die Note, Sek II die Notenpunkte.
- **Vier getrennte Wertesätze:** Sport Sek I, Sport Sek II, PB Sek I und PB Sek II. Die Berechnung nimmt immer den Satz, der zu Fach und Stufe der Lerngruppe passt.
  - **Neu für PB Sek II:** Grundwert aus der Beteiligung keine/vereinzelt 5 · mehrfach 7 · häufig 8 · regelmäßig/durchgehend 10. Alle übrigen Werte wie bei PB Sek I.
  - Sport Sek I, Sport Sek II und PB Sek I behalten ihre bisherigen Werte, auch selbst geänderte.
- **Wo die Werte geändert werden:** *Einstellungen → Bewertungswerte → „Bewertungswerte öffnen“*. Die Seite hat Reiter für die vier Sätze und einen Reiter „Gemeinsam“.
  - **Sport:** Punktwerte der Einsatzstufen, Standardstufe, Punktwerte der Textbaustein-Stufen (für „Stunde einschätzen“), Zuschläge für Plus-Einträge.
  - **PB:** Grundwerte der Beteiligung, Zuschläge für Qualität, weitere Zuschläge, Zuschlag für schriftliche Aufgaben.
  - **Beide Fächer:** Abzüge leicht und schwer je Häufigkeit sowie die Zuordnung jeder Abzugskategorie zu leicht oder schwer.
  - **Gemeinsam:** Häufigkeitsschwellen in Prozent und der Notenschlüssel für Sek I (nur „ab“-Angaben).
  - Eingabe mit + / − oder direkt: ganze Punkte 0–15, Abzüge 0 bis −15. Geänderte Felder sind markiert und zeigen den bisherigen Wert.
  - Bezeichnungen, Texte, Kategorien und Bausteine bleiben in den Fach-Einstellungen und gelten für beide Stufen.
- **Was beim Ändern passiert:**
  1. Du bearbeitest zuerst einen Entwurf. Solange du nicht speicherst, rechnet die App mit den alten Werten.
  2. „Speichern …“ prüft die Reihenfolge (z. B. regelmäßig ≥ häufig ≥ mehrfach) und warnt, wenn sie nicht stimmt. Speichern ist dann trotzdem möglich.
  3. Die Vorschau zeigt, wie viele Schüler:innen in laufenden Zeiträumen betroffen sind und bei wie vielen sich der Vorschlag ändert. Dazu kommen die geänderten Werte und Beispielrechnungen, z. B. „Keine Beiträge, keine Abzüge → 5 Punkte“.
  4. Nach dem Speichern werden alle laufenden Zeiträume sofort neu berechnet. Abgeschlossene Zeiträume bleiben unverändert.
  5. Die Änderung steht mit Datum und „alt → neu“ im **Änderungsverlauf** auf derselben Seite.
  - „Auf Standardwerte zurücksetzen …“ gibt es pro Reiter, mit derselben Vorschau.
- **Abgeschlossene Zeiträume:** Beim Abschließen speichert die App die verwendeten Werte mit. Nachweis und Rechenschritte bleiben so nachvollziehbar, auch wenn die Werte später geändert werden. Zeiträume, die schon vor dem Update abgeschlossen waren, bekommen die Werte vom Update-Zeitpunkt.
- **Bewertungsmaßstab und Feedback („Dein Ziel“)** nehmen automatisch die aktuellen Werte der jeweiligen Stufe.
- **Sicherung:** Die Werte und der Änderungsverlauf sind Teil der Sicherung und werden mit ihr wiederhergestellt.
- **Datenformat 6:** Vor der Umstellung legt die App eine interne Kopie an. Ältere Sicherungen werden beim Laden genauso umgestellt.

## Version 4.1.0: Stunde einschätzen und Kalender

- **Textbausteine mit Stufen (Sport):** Jeder Baustein gehört fest zu einer Einsatzstufe und hat deren Punktwert (sehr gut 14 · gut 11 · befriedigend 8 · ausreichend 5 · mangelhaft 2 · ungenügend 0). Text, Stufe, Feedback-Satz und „gelungen/arbeiten“ sind unter *Einstellungen → Sport → Textbausteine* änderbar.
- **„Stunde einschätzen“:** Im Eintragsmenü direkt unter „Anwesenheit“. Bausteine antippen (mehrere möglich), dazu Freitext.
  - Einsatzwert = Durchschnitt der Punktwerte, z. B. 11 + 5 → 8. Für die Note zählt der genaue Wert (z. B. 9,5).
  - Angezeigt wird die nächstliegende Stufe (bei Gleichstand die schlechtere) mit „berechnet aus Begründungen“.
  - Die Stufe lässt sich vor dem Speichern ändern; dann zählt der Punktwert dieser Stufe.
  - Der bisherige Weg (erst Stufe, dann Begründung) bleibt. Ein späterer Einsatz-Eintrag ersetzt den früheren derselben Stunde (mit Rückfrage). Abzüge bleiben eigene Einträge.
- **Nachweis:** pro Stunde Einsatzstufe, Bausteine, Freitext, „berechnet aus Begründungen“ und weitere Einträge; dazu eine Übersicht, welche Bausteine wie oft gewählt wurden (Zahlen nur hier). Das Feedback bleibt ohne Zahlen.
- **Kalender (Sport und PB):** Knopf „📅 Kalender“ oben in jeder Lerngruppe.
  - Monatsansicht: ● Stunde gewertet, ○ Stunde zählt nicht, laufender Zeitraum farbig.
  - Tag antippen öffnet die Stunde in der gewohnten Ansicht (Liste bzw. Sitzplan) mit allen Funktionen. Oben steht „Bearbeitung der Stunde vom …“ mit „Zurück zu heute“ und „Stunde löschen“.
  - Tag ohne Stunde: „Stunde für diesen Tag nachtragen?“
  - Schalter „Stunde zählt“ (auch heute): Eine Stunde, die nicht zählt, fällt aus allen Häufigkeiten und Durchschnitten heraus; ihre Einträge bleiben.
  - Stunden in abgeschlossenen Zeiträumen sind nur ansehbar („Zeitraum abgeschlossen, Note bereits bestätigt“).
- **Datenformat 5:** Bausteine werden umgestellt (IDs bleiben, gespeicherte Begründungen bleiben erhalten; eigene Bausteine „nach oben“ → gut, „nach unten“ → ausreichend). Vorher legt die App eine interne Kopie an; ältere Sicherungen werden beim Laden genauso umgestellt.

## Version 4.0.0: Häufigkeiten und Notenpunkte

Das neue Modell ersetzt das Rechnen mit Prozent (Version 3) und das Punktekonto (Version 2).

### So wird gerechnet
- **Ergebnis:** Grundwert + Zuschläge − Abzüge, intern immer in **Notenpunkten 0–15**, am Ende gerundet (ab ,5 auf).
- **Anzeige:**
  - Sek II zeigt Punkte. Bei 4 Punkten oder darunter erscheint ein Hinweis zur Abiturzulassung.
  - Sek I zeigt die Note: 1 ab 13 · 2 ab 10 · 3 ab 7 · 4 ab 4 · 5 ab 1 · 6 darunter.
  - Die Punkte selbst sind nur im Nachweis sichtbar.
- **Gewertete Stunden:** alle anwesenden Stunden, außer
  - Sportbefreiung mit Attest bzw. innerhalb der Frist (außer bei passiver Aufgabe)
  - eingeschränkte Teilnahme

  Eine unentschuldigte Befreiung zählt als gewertete Stunde.
- **Häufigkeit:** Anteil der gewerteten Stunden mit dem Ereignis. Genau eine Stunde gilt immer als vereinzelt.
  - vereinzelt bis 10 %
  - mehrfach bis 25 %
  - häufig bis 50 %
  - regelmäßig bis 85 %
  - durchgehend darüber
- **Vorläufig:** Bis 4 Stunden gewertet sind, steht der Wert als „vorläufig“ da.
- **Neuberechnung:** Alles wird bei jeder Anzeige aus den Einträgen und den aktuellen Einstellungen neu berechnet. Bestätigte Noten abgeschlossener Zeiträume bleiben unverändert.

| Abzüge je Kategorie | vereinzelt | mehrfach | häufig | regelmäßig / durchgehend |
|---|---|---|---|---|
| leicht | 0 | −1 | −3 | −6 |
| schwer | −1 | −3 | −6 | −9 |

### Sport
- **Grundwert:** Durchschnitt der Einsatzstufen.
  - Stufen: sehr gut 14 · gut 11 · **befriedigend 8 (Standard)** · ausreichend 5 · mangelhaft 2 · ungenügend 0.
  - Beim Antippen einer Stufe erscheinen Textbausteine (nach oben bzw. unten) und ein Freitextfeld; beides steht im Nachweis und im Feedback.
- **Zuschlag nach Häufigkeit der Stunden mit mindestens einem Plus-Eintrag:** mehrfach +1 · häufig +2 · regelmäßig/durchgehend +3.
  - Plus-Einträge: Beteiligung in Gesprächsphasen, Hilfe, fachliche Beiträge, besonders fair, Zusammenkommen +, Auf- und Abbau +.
- **Abzug leicht:** Unpünktlich, Zusammenkommen „braucht länger“, Auf- und Abbau „braucht länger“, Störung, Unfairness, Schmuck.
- **Abzug schwer:** Sportsachen vergessen, Fingernägel zu lang, unentschuldigte Befreiung, Unfairness schwer, Zusammenkommen „stets sehr lange“, Auf- und Abbau „beteiligt sich nicht“.
  - Sportsachen vergessen, Fingernägel und unentschuldigte Befreiung wirken nur einmal, als schwerer Abzug. Diese Stunden zählen nicht zum Einsatz-Durchschnitt.
- **Befreiung ohne Attest:** wertungsfrei bis einschließlich der nächsten Sportstunde, danach „unentschuldigt“ (mit Hinweis). Der Haken „Attest nachgereicht“ macht sie wieder wertungsfrei.
- **Passive Aufgabe:** Nur wenn angetippt, wird eine Befreiungsstunde gewertet.
- **Protokoll:** Die Funktion ist komplett entfernt.

### Politische Bildung
- **Grundwert nach Häufigkeit der Stunden mit Redebeitrag:** keine/vereinzelt 8 · mehrfach 9 · häufig 10 · regelmäßig/durchgehend 11.
  - „Hausaufgaben vorgetragen“ zählt als Beitrag.
- **Qualität:**
  - mehrfach AFB II/III +1
  - häufig (oder öfter) AFB II/III +2
  - häufig (oder öfter) AFB III +4 (statt +2)
- **Respekt + / Kommunikation + (gemeinsam gezählt):** mehrfach +1, häufig oder öfter +2.
- **Schriftlich:**
  - überwiegend „+“ (mehr als die Hälfte der Aufgaben): +1
  - „−“ und „nicht abgegeben“ zählen gemeinsam als leichte Abzugskategorie, bezogen auf die Zahl der Aufgaben
- **Abzug leicht:** Störung, fehlendes Material, Arbeitsverhalten, Unpünktlich, Kommunikation −.
- **Abzug schwer:** Hausaufgaben unvollständig/fehlt, Respekt −.

### Weitere Neuerungen
- **Kopfleiste:** zeigt „Anwesend: 22 / 25“, in Sport zusätzlich „davon … befreit“.
- **Abschluss:**
  - Vorschlag bestätigen oder abweichen; bei Abweichung ist eine Begründung Pflicht.
  - Das **Feedback entsteht automatisch** aus Satzbausteinen:
    - persönlich, in der Du-Form, **ohne Zahlen**
    - jeder Satz entspricht einem Rechenschritt
    - Aufbau: amtliche Definition · „Das ist dir gelungen“ · „Daran kannst du arbeiten“ · „Dein Ziel“ · ggf. Begründung der Abweichung
  - Der Text ist bearbeitbar, es gibt „Text kopieren“, und der Präsentationsmodus zeigt ihn.
- **Feedback-Schnipsel exportieren (Word):**
  - A4, zwei Spalten mit gestrichelten Schnittlinien, 10 pt, alphabetisch; die Note lässt sich ein- und ausblenden.
  - Die Word-Datei (.docx) wird lokal erzeugt (eigener Code, keine Bibliothek, keine CDN), enthält bearbeitbaren Text und wird über das Teilen-Menü ausgegeben.
  - **Die Datei ist nicht verschlüsselt:** nur zum Drucken verwenden und danach löschen.
- **Bewertungsmaßstab** (Knopf „Maßstab“): zeigt Stufen, Kategorien, Häufigkeiten, Schlüssel und Beschreibungen, ohne Schülerdaten.
- **Einstellungen:** Alle Stufen, Punktwerte, Häufigkeitsgrenzen, Abzüge, Textbausteine und Feedback-Sätze sind änderbar.

### Zuordnung alter Einträge (Version 3 → 4)

| Alter Eintrag | Neu | Wirkung |
|---|---|---|
| Einsatz-Stufe gut / befriedigend / ausreichend / mangelhaft / ungenügend | gleichnamige Stufe | 11 / 8 / 5 / 2 / 0 Punkte |
| Einsatz + (ohne niedrigere Stufe in der Stunde) | Einsatzstufe „gut“ | 11 |
| Einsatz + (mit niedrigerer Stufe in der Stunde) | gelöscht | – |
| Protokoll | gelöscht | – |
| Notiz „Entschuldigung nicht nachgereicht“ | gelöscht | – |
| Notiz „Passive Mitarbeit 0“ | bleibt als Notiz | wertungsfrei |
| alle anderen Einträge (Sport und PB) | unverändert | nach der neuen Tabelle |
| selbst angelegte Kategorien | + → Plus-Eintrag, − → Abzug leicht | |

- **Stichtag:** Stunden bis zum Update ohne Einsatz-Eintrag gelten weiter als **„gut“** (in Version 3 war „gut“ der Standard). Neue Stunden haben den Standard „befriedigend“.
- **Abgeschlossene Zeiträume:** Bestätigte Noten bleiben unverändert und sind als „älteres Bewertungssystem“ markiert. Ihr Feedback bleibt als Text erhalten.
- **Entwürfe:** Unbestätigte Feedback-Entwürfe werden verworfen und neu erzeugt.
- **Interne Kopie:** Vor der Umstellung legt die App eine verschlüsselte Kopie des alten Stands an. Wiederherstellen: *Einstellungen → PIN und Sicherungspasswort*.
- **Ältere Sicherungsdateien** (Version 1, 2, 3) werden beim Laden erkannt und genauso umgestellt.
- **Tests:** `tests/index.html` prüft alle Beispielfälle, die Häufigkeitsskala, das Feedback (keine Zahlen) und die Migration. Die Seite ist für die App nicht nötig.

<details>
<summary>Frühere Versionen</summary>

- **3.0.0:** Stundenwert in Prozent (abgelöst durch 4.0.0).
- **2.0.0:**
  - Punktekonto
  - PIN mit Geräteschlüssel, Sicherungspasswort
  - individuelle Zeiträume, Hausaufgaben-Kategorie
  - Sitzplan aus Sicht der Lehrkraft
- **1.0.0:** erste Version.
</details>

---

## 1. Veröffentlichen über GitHub Pages (einmalig)

GitHub Pages stellt die App-Dateien nur bereit. **Schülerdaten landen nie auf GitHub**, weil sie ausschließlich auf dem iPad liegen.

1. Lege auf <https://github.com> ein kostenloses Konto an, falls noch keins vorhanden ist.
2. Tippe oben rechts auf **„+“ → „New repository“**.
   - Name: z. B. `mitarbeit`
   - Sichtbarkeit: **Public**.
   - Tippe auf **„Create repository“**.
3. Klicke auf der leeren Repository-Seite auf **„uploading an existing file“**.
4. Ziehe **den gesamten Inhalt** des Ordners `mitarbeit` in das Fenster:
   - `index.html`, `manifest.json`, `sw.js`, `README.md`
   - die Ordner `css`, `js`, `icons` und `tests`
   - Die Ordnerstruktur muss erhalten bleiben. `index.html` muss direkt im Repository liegen.
5. Klicke unten auf **„Commit changes“**.
6. Öffne **Settings → Pages**.
   - Bei *Source* „Deploy from a branch“ wählen.
   - Branch: `main`, Ordner: `/ (root)` → **Save**.
7. Nach 1–2 Minuten steht ganz oben auf der Seite *Settings → Pages* **„Your site is live at …“** mit der Adresse. Der Fortschritt ist im Reiter **Actions** zu sehen.

## 2. Auf dem iPad installieren („Zum Home-Bildschirm“)

1. Öffne die Adresse in **Safari**.
2. Tippe auf **Teilen → „Zum Home-Bildschirm“ → „Hinzufügen“**.
3. Starte die App **nur noch über das Symbol auf dem Home-Bildschirm**. Sie hat einen eigenen Speicher, getrennt vom Safari-Tab.
4. Beim ersten Start legst du eine **PIN** und ein **Sicherungspasswort** fest. Das Sicherungspasswort notierst du getrennt vom iPad.
5. Lege unter **Zeiträume & Noten** die Zeiträume an. Für Sport wird ein Ende 4 Wochen nach dem Start vorgeschlagen.
6. Prüfe unter **Einstellungen → Allgemein** die **Klingelzeiten**.

## 3. Sicherung

**Sicherung erstellen**
1. Tippe auf **„Sicherung erstellen“** (Hinweis auf dem Startbildschirm oder *Einstellungen → Sicherung*).
2. Tippe auf **„Teilen / Sichern …“** → z. B. **„In Dateien sichern“**.
3. Kopiere die Datei regelmäßig auf einen eigenen Datenträger. Beachte dabei die Datenschutzvorgaben der Schule.

**Sicherung laden**
- **Im laufenden Betrieb:** *Einstellungen → Sicherung → „Sicherung laden …“*. Gefragt wird das Sicherungspasswort, das beim Erstellen galt (bei Dateien aus Version 1: das damalige App-Passwort).
- **Neues iPad:** Beim ersten Start **„Aus Sicherung wiederherstellen“** wählen.
- **PIN vergessen:** Auf dem Sperrbildschirm „PIN vergessen?“ wählen. Damit werden alle Daten gelöscht; danach lädst du die letzte Sicherung.

## 4. Updates einspielen

**Auf dem iPad:**
- Nach dem Veröffentlichen erscheint beim nächsten Öffnen (mit Internet) **„Update verfügbar – vorher Sicherung erstellen“**.
- Erst **„Sicherung erstellen“**, dann **„Jetzt aktualisieren“** antippen.
- Danach einmal mit der PIN entsperren. Die Daten werden dabei automatisch umgestellt; eine Kopie des alten Stands bleibt erhalten.
- Unter *Einstellungen → Über die App* kannst du auch **„Nach Update suchen“**.

**Neue Version veröffentlichen:**
1. Geänderte Dateien hochladen (**Add file → Upload files**, gleiche Ordnerstruktur).
2. In `sw.js` die Zeile `const VERSION = '…';` erhöhen (aktuell `4.3.0`).
3. Neue App-Dateien in `ASSETS` in `sw.js` eintragen.
4. Bei Änderungen am Datenformat: `SCHEMA_VERSION` in `js/model.js` erhöhen und eine Migration in `MIGRATIONS` ergänzen.

## 5. Bedienung in Kürze

**Bewerten**
- Ein Namen antippen öffnet das Eintragsmenü (Reihenfolge wie im Unterricht); bei der Einsatzstufe gibt es Textbausteine und Freitext.
- **Mehrfachauswahl:** Knopf „Mehrfachauswahl“ oder einen Namen lange gedrückt halten.
- **Hausaufgaben (PB):**
  1. Mehrfachauswahl → „Alle Anwesenden“ → Hausaufgaben „vorhanden“.
  2. Danach einzelne Personen ändern.

**Stunden**
- Eine Stunde wird gezählt, sobald an einem Tag ein Eintrag gemacht wird.
- Ohne Einträge: **„Heutige Stunde zählen“**.

**Nachweis**
- Durchschnitt, Notenbegründung in drei Ebenen und alle Stundenwerte mit Einträgen.

**Zeiträume & Noten**
- **„Abschluss starten“** geht Person für Person vor: Note bestätigen oder ändern, Notenbegründung, persönliche Rückmeldung, „Präsentieren“.
- Danach **„Zeitraum abschließen“**.

**Präsentationsmodus**
- Zeigt nur die Daten einer Person.
- Zum Beenden das Feld oben rechts **2 Sekunden gedrückt halten**.

## 6. Datenschutz-Hinweise

- Pro Person nur Vorname und ggf. ein Initial erfassen.
- Die App sperrt sich nach 5 Minuten ohne Bedienung (einstellbar) und nach mehr als 1 Minute im Hintergrund.
- Eine strenge Content-Security-Policy verhindert jede Verbindung zu fremden Servern.
- **Schuljahr abschließen** (Einstellungen) löscht nach doppelter Bestätigung alle Schülerdaten.

## Dateien

```
index.html        Einstieg, Content-Security-Policy
manifest.json     PWA-Manifest
sw.js             Service Worker (Offline, Updates) – VERSION hier erhöhen
css/app.css       Gestaltung
icons/            App-Icons
js/               Programmlogik (Verschlüsselung, Datenmodell, Berechnung, Ansichten)
tests/            Tests für Notenberechnung und Migration (für die App nicht nötig)
```
