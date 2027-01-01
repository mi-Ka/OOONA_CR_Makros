# OOONA CR-Makros (Aegisub) – 0.10.0

Eigene Chrome-Erweiterung, die Aegisub-Makros in OOONA Transcribe (`crloc.ooonatools.tv`) ausführt. Sie läuft
unabhängig von der Erweiterung „OOONA – Aegisub-style grid“ und ändert diese nicht; beide können gleichzeitig an sein.

## Installation
1. `chrome://extensions` öffnen, **Entwicklermodus** einschalten.
2. **Entpackte Erweiterung laden** → diesen Ordner (`OOONA_CR_Makros`) wählen. Den Ordner danach nicht löschen.
3. Aufgabe in OOONA öffnen: unten links erscheint der Knopf **Makros**.

## Updates
Gibt es auf GitHub eine neue Version, erscheint neben **Makros** der Knopf **Update x.y.z** (geprüft beim Öffnen
von OOONA und danach stündlich). Ein Klick öffnet die Update-Seite:
1. **Jetzt aktualisieren**. Beim ersten Mal fragt Chrome nach einem Ordner: den Ordner der Erweiterung wählen (der
   Pfad steht auf ihrer Karte in `chrome://extensions`), dann **Dateien bearbeiten / Zulassen** und, falls angeboten,
   **Bei jedem Besuch zulassen**.
2. **Erweiterung neu starten**, danach die OOONA-Seite mit F5 neu laden.

Jedes Update ist signiert: Die Erweiterung schreibt nur Dateien, deren Prüfsummen zu einer Signatur mit dem Schlüssel
des Herausgebers passen. Ein verändertes oder fremdes Update wird abgelehnt, ohne dass etwas geschrieben wird.

Wer die Erweiterung schon vor 0.5.0 hatte, muss sie einmal von Hand ersetzen (Ordner tauschen, ↻ in
`chrome://extensions`); ab dann kommen Updates über den Knopf.

## Zeilen kopieren und einfügen (wie Aegisub)
Braucht die Grid-Erweiterung: Die Zeilen werden mit ihrem **Export ASS** in ASS-Zeilen umgewandelt und mit ihrem
**Import ASS** zurück, mit denselben Styles.

| Taste | Aktion |
|---|---|
| Strg+C | ausgewählte Untertitel als ASS-Zeilen (`Dialogue: …`) in die Zwischenablage |
| Strg+X | ebenso, danach löschen |
| Strg+V | einfügen, mit den kopierten Zeiten (wie Aegisub); die eingefügten werden ausgewählt |
| Strg+Umschalt+V | einfügen und überschreiben: ab dem ersten ausgewählten Untertitel abwärts, je eine kopierte Zeile; im Dialog wählen, was übernommen wird (Text, Startzeit, Endzeit, Position / Spur / FO, Sprecher, ASS-Spalte) |
| Strg+Umschalt+F | **Einfügen am Videobild**: die erste Zeile beginnt beim Bild, das das Video zeigt; die übrigen behalten ihre Abstände |

- Aus **Aegisub** kopierte Zeilen lassen sich genauso einfügen; ihre Styles werden wie beim Import ASS übersetzt
  (Internal → kursiv, Top → oben, Overlap → Spur 3, Flashback → Font 2, Typeset-Tags → ASS-Spalte). Umgekehrt
  lassen sich die kopierten Zeilen direkt in Aegisub einfügen.
- **Annotations und Remarks** kommen beim Kopieren mit, wie beim Export ASS: Annotations als `{Notiz}` am Zeilenende,
  Remarks als Kommentarzeile `Remarks: …` mit denselben Zeiten. Beim Einfügen landen sie wieder in ihren Feldern;
  dafür in Aegisub die Kommentarzeile mitkopieren und das Wort `Remarks:` stehen lassen.
- Innerhalb von OOONA kommt eine Kopie exakt zurück (alles, was OOONA hat). Dafür merkt sich die Erweiterung die
  letzte Kopie zusätzlich, solange die Zwischenablage dieselben Zeilen enthält.
- Beim Schreiben im Untertiteltext: Strg+C / Strg+X kopieren Zeilen nur, wenn **kein Text markiert** ist (sonst wie
  gewohnt den Text); Strg+V fügt Zeilen nur ein, wenn **ASS-Zeilen** in der Zwischenablage sind (sonst den Text).
- Zeilen im Style **Narrator** (z. B. aus einem Aegisub-Script) bekommen beim Einfügen dasselbe wie mit Set Styles:
  den eigenen Style und die Tags `\3c&H000050&\4c&H000050&` in der ASS-Spalte und die Farbe.
- Zeilen im Style **TypePlaceholder** werden zu **Forced** (s. Set Styles): FO, oben, mit dem Aussehen von „Top“.
  Eigene Tags bleiben, auch `\an` zusammen mit `\pos` (das Schild verrutscht nicht).
  Kopiert und exportiert kommen sie wieder als TypePlaceholder heraus.
- `\h` am Anfang oder Ende einer Zeile (Einrückung im ASS-Layout) kommt nicht in OOONAs Text, Zeilen nur aus `\h`
  entfallen; im Free text bleibt alles. Ein `\h` mitten im Text bleibt ein geschütztes Leerzeichen.
- Alles ist ein Schritt für OOONAs Undo.
- Ohne Fokus auf einem Eingabefeld kann Chrome einmal fragen, ob die Seite die Zwischenablage lesen darf: zulassen.

## Tastenkürzel
**Makros → Tastenkürzel…** legt jede Funktion auf eigene Tasten: Kopieren / Einfügen, jeden Style von Set Styles
(wirkt auf die ausgewählten Untertitel), die Makros und die Fenster. **+** klicken und die Taste drücken (Esc:
abbrechen), **✕** entfernt eine Taste, **Standard** setzt alles zurück. Gespeichert im Browser.
- **Orange**: die Taste ersetzt einen Hotkey von OOONA (aus OOONAs Einstellungen gelesen; der Tooltip nennt ihn).
  Die Erweiterung fängt sie vorher ab, OOONAs Funktion ist dann über diese Taste nicht mehr erreichbar.
- **Rot**: die Taste ist auch in der Grid-Erweiterung belegt; dann reagieren beide. Besser eine andere wählen.
- Eine Taste, die schon eine andere Aktion der CR-Makros hat, wird abgelehnt.
- **Suchen** (Feld oben): filtert die Liste nach Funktion oder Taste („dupl“, „Strg+M“, „Alt+6“) und zeigt darunter
  die passenden Hotkeys von OOONA und der Grid-Erweiterung, nur zum Nachschlagen (geändert werden sie dort). So findet
  man z. B. OOONAs Taste für „Merge“ oder sieht, ob eine Taste schon belegt ist. Esc leert die Suche.
  Tasten gehen deutsch oder englisch (Strg / Ctrl, Umschalt / Shift), in beliebiger Reihenfolge; „Strg+Alt“ allein
  zeigt alle Tasten damit. OOONAs Funktionen heißen dort englisch („uppercase“, „merge“).
- Wirksam, solange eine Aufgabe offen ist; nie in Eingabefeldern; im Untertiteltext nur Tasten mit Strg oder Alt
  und F-Tasten (damit Tippen nie ausgelöst wird). Vorsicht mit **Strg+Alt+Buchstabe**: das ist auf deutschen
  Tastaturen AltGr (z. B. AltGr+Q = @).

## Bedienung
- Das Menü **Makros** ist in Abschnitte geteilt: Text, Zeilenumbruch, Zeilen und Timing, Fenster, Einstellungen.
  Kleine Knöpfe nebeneinander (← Wort, Entfernen, ◀ früher …) wirken sofort auf die Auswahl, ohne Vorschau.
- Makros mit „…“: Zuerst kommt eine Vorschau (alt rot, neu grün); ein Klick auf eine Zeile wählt den
  Untertitel in OOONA aus.
- **Anwenden (1× Undo)** führt alle Änderungen als eine OOONA-Aktion aus; OOONAs Undo macht sie komplett rückgängig.
- **Typographie / Ellipse nur auf ausgewählte**: wirkt nur auf die Auswahl (sonst auf alle Untertitel, wie in Aegisub).
- Formatierung (kursiv, fett, Farbe…) bleibt erhalten.

## Makros

### Typographie – aus `cr_typography_deDE.lua` 0.0.1 (lachs0r)
Regel für Regel wie im Original: `...` → `…`, `'` → `’`, `"…"` → `„…“`, `!?` → `?!`, `!!` → `!`, ` - ` → ` – `,
Leerzeichen vor/nach Zeilenumbruch weg, Leerzeichen nach Komma (nicht zwischen Ziffern), ` ,` → `, `, doppelte
Leerzeichen, Leerzeichen am Anfang/Ende, `ô Ô û Û` → `ō Ō ū Ū`.
Korrigiert gegenüber dem Original: Ketten werden ganz behandelt. `a,b,c` wird zu `a, b, c` (Lua: `a, b,c`), und
`a  b  c` wird zu `a b c` (Lua: `a b  c`). Nach einer Ziffer bleibt das Komma wie bisher ohne Leerzeichen (`1,5`).
Anführungszeichen: Ob ein Zeichen öffnet oder schließt, entscheidet, was davor und danach steht (Leerzeichen bzw.
Zeilenanfang davor = öffnend; Leerzeichen, Zeilenende oder Satzzeichen danach = schließend), nicht mehr nur das Abzählen. So wird
auch `„Test"` zu `„Test“`, `“Test”` zu `„Test“`, und ein Zitat über zwei Untertitel bekommt hinten `“` statt `„`, auch vor einem Satzzeichen (`Zeilen", sagte er` → `Zeilen“, sagte er`).
**Free text:** Hat ein Untertitel einen Free text der Grid-Erweiterung, wird dessen Text mit denselben Regeln
korrigiert; die Tags in `{…}` bleiben unberührt, `\N` gilt als Zeilenumbruch. Passte der Free text vorher zu OOONAs
Text, bekommt er den Fingerabdruck des korrigierten Textes und bleibt aktuell; war er schon veraltet, bleibt er so
markiert. Die Vorschau zeigt die Änderung am Free text unter der am OOONA-Text.
Nicht übernommen: die Warnung „Style benutzt Trebuchet“ (OOONA hat keine ASS-Styles).

### Ellipse bei Lücke – aus `Micha_ellipse.lua` 1.2
Hängt ` …` an, wenn der Untertitel nicht mit `. ? ! : …` (auch mit `"` / `“` dahinter), `~` oder `♪` endet und bis
zum nächsten Untertitel eine Lücke ist, die **größer als die Mindestlücke** ist. Anpassungen an OOONA:
- **Mindestlücke** (Feld oben in der Vorschau, Standard: über 2 Frames; die Vorschau rechnet beim Ändern sofort neu,
  der Wert wird gespeichert). Aegisub nahm jede Lücke > 0, mit der 2-Frame-Mindestlücke von CR also fast jeden Satz.
  Gerechnet wird in Frames mit der Bildrate des Projekts, wie in OOONA und der Grid-Erweiterung.
- „Nächster Untertitel“ = der zeitlich nächste **derselben Spur** (Aegisub: die nächste Zeile der Datei).
- Statt der ausgeschlossenen Styles (TypePlaceholder, Credits, Type_Times New Roman) bleiben alle
  **FO-Untertitel** (Schilder, Credits …) unberührt, egal in welchem Font; sie zählen auch nicht als „nächster“.
- Der Vermerk im Effekt-Feld („auto: … hinzugefügt“) entfällt (OOONA hat kein Effekt-Feld); die Vorschau zeigt
  stattdessen alle Änderungen.
- Das `…` übernimmt die Formatierung des letzten Wortes (kursiv bleibt kursiv).

### Set Styles – Styles der CR-DE-Vorlage (`Style_Vorlage_Winter_2024.ass`)
Menü **Makros → Set Styles…**: ein kleines Fenster mit den Styles. Untertitel in OOONA oder in der Grid-Tabelle
auswählen, Style anklicken: er gilt für alle ausgewählten (ohne Mehrfachauswahl: den aktuellen). Ein Klick = eine
OOONA-Aktion (1× Undo); das Fenster bleibt offen für die nächste Auswahl.

OOONA kennt keine Styles. Gesetzt wird, woran der „Export ASS“ der Grid-Erweiterung den Style wiedererkennt:

| Style | Kursiv | Position | Font | Spur | Textfarbe |
|---|---|---|---|---|---|
| Default / Top | nein | unten / oben | 1 | 1 | weiß (keine) |
| Internal / Top Internal | ja | unten / oben | 1 | 1 | weiß (keine) |
| Overlap / Overlap Internal / Overlap Top | – / ja / – | unten / unten / oben | 1 | **3** | #E3EDF3 |
| Flashback / Flashback Internal / Flashback Top | – / ja / – | unten / unten / oben | **2** | 1 | #EBECF7 |
| Narrator | ja | unten | 1 | 1 | #F9F2F2, dazu eigener Style in der ASS-Spalte (s. u.) |
| Forced (wie Top, mit **FO**) | nein | oben | 1 | 1, bei Überlappung **2** | weiß (keine), im ASS TypePlaceholder (s. u.) |

- **Kursiv**: ein kursiver Style macht den ganzen Untertitel kursiv; ein nicht kursiver nimmt die Kursivschrift nur
  weg, wenn der Untertitel ganz kursiv war (einzelne kursive Wörter bleiben, wie Inline-Tags in Aegisub).
- **Position**: nur oben ↔ unten. Ein von Hand etwas höher gesetzter Untertitel (Custom, untere zwei Drittel) bleibt
  bei einem unteren Style, wo er ist.
- **Overlap = Spur 3**: so erwartet es die Grid-Erweiterung. Spur 3 kommt in **keine DFXP-Datei**.
- **Farbe**: die Textfarbe des Styles; Export ASS schreibt dafür keinen Farb-Tag. Die Umrandungsfarbe kann OOONA
  nicht pro Untertitel speichern, sie kommt beim Export aus dem Style.
- **Narrator**: Die Grid-Erweiterung kann Narrator nicht aus OOONA ableiten. Deshalb schreibt das Makro in ihre
  **ASS-Spalte** (die „ASS-Line“ der Typeset-Leiste):
  - den eigenen Style `S=Narrator` mit der Definition aus der Vorlage, damit Export ASS `Style: Narrator` schreibt;
  - die Tags `\3c&H000050&\4c&H000050&` (Umrandung und Schatten rotbraun), die OOONA nicht anders halten kann.
  Vorhandene Tags bleiben erhalten (die beiden werden an den ersten Tag-Block angehängt; ein eigenes `\3c` / `\4c`
  dort ersetzen sie). Ein anderer Style der Vorlage nimmt genau diese beiden Tags und `S=Narrator` wieder heraus;
  alles andere in der Spalte (z. B. `\pos`, ein fremder eigener Style) bleibt.
  Hat das Projekt noch keine ASS-Spalte, legt das Makro sie an, wie es die Grid-Erweiterung beim ersten Typesetting
  tut (OOONAs Aktion „Project Settings > Apply“).
- **FO**: Alle Styles wirken auch auf FO-Zeilen (Schilder, Credits, Songs). Jeder Style außer Forced macht
  daraus wieder eine Dialogzeile: FO, der Font und die Position des Schilds gehen weg, die Zeile bekommt den gewählten
  Style. `\pos` und andere Tags in der ASS-Spalte bleiben.
- **Forced**: wie Top, dazu FO. Läuft gleichzeitig eine Zeile auf Spur 1, kommt der Untertitel auf **Spur 2**, sonst
  auf Spur 1. Auch ein vorhandenes Schild rückt dabei nach oben in die Mitte und bekommt Font 1. In der ASS-Spalte
  steht der Style `TypePlaceholder` mit dem Aussehen von Top: Export ASS und Kopieren schreiben TypePlaceholder. In
  einem Aegisub-Script gilt für kopierte Zeilen dessen eigener TypePlaceholder (CR-Vorlage: schwarz, ohne Border).

### Automatische Zeilenumbrüche, Umbruch nach links / rechts – aus `cr_linebreak.lua` 3.1.1 (lachs0r, Shadet)
Wirken wie in Aegisub nur auf die **ausgewählten** Untertitel. Im Menü öffnen sie die Vorschau; per Tastenkürzel
werden sie sofort angewendet (ein Schritt für OOONAs Undo, Meldung unten links).
- **Automatische Zeilenumbrüche:** dieselbe Entscheidung Wort für Wort wie im Script, mit seinen Grenzen (30 / 50 /
  90 % der Breite). Gemessen wird mit Schrift und Größe des Default-Styles der Stilvorlage der Grid-Erweiterung, die
  Breite ist ihr `PlayResX` (ohne Grid-Erweiterung: Arial Bold 23 auf 640). Aegisub nimmt die Breite des geladenen
  Videos; das passt zur Schriftgröße nur, wenn das Video so breit ist wie das Script. Passt ein Untertitel in eine
  Zeile, wird er wie im Script einzeilig. Kursiv bleibt an seinen Wörtern; bei mehr oder weniger Zeilen folgen die
  Zeilen der Position (unten / oben).
- **Umbruch nach links:** das letzte Wort der ersten Zeile rückt in die zweite; **nach rechts:** das erste Wort der
  zweiten Zeile rückt in die erste. Nichts passiert, wenn dabei eine Zeile leer würde.

### Dialogstriche
Setzt „- “ (mit Leerzeichen) vor jede Zeile der ausgewählten Untertitel; „-Text“ wird zu „- Text“. Haben schon alle
Zeilen „- “, werden die Striche entfernt. OOONAs eigenes „Add dialogue dashes“ (in der Grid-Erweiterung Alt+6) setzt
den Strich ohne Leerzeichen. Wer dieses Makro auf Alt+6 legen will, nimmt die Taste in der Grid-Erweiterung vorher
weg, sonst reagieren beide.

### Umbruch entfernen
Macht die ausgewählten Untertitel einzeilig: die Wörter aller Zeilen mit einem Leerzeichen verbunden, Kursiv bleibt an
seinen Wörtern, die Position (unten / oben) bleibt.

### Stottern – aus `M-Make_stutter.lua` 0.1 (Shadet)
Verdoppelt den ersten Buchstaben der ausgewählten Untertitel mit Bindestrich: „Hallo“ → „H-Hallo“. Korrigiert
gegenüber dem Original: Es nimmt den ersten Buchstaben, nicht das erste Byte (Umlaute wurden zerstört), und überspringt
einen Dialogstrich, Anführungszeichen oder Leerzeichen davor („- Ä-Äh“, „„J-Ja““). Auch per Tastenkürzel.

### Tagworks – aus `tagworks.lua` 0.1 (shadet)
**Makros → Typeset → Tagworks…** (auch per Tastenkürzel). Dieselben Felder wie im Original: Art (in / out /
custom), Dauer, Start / Ende, Buchstabe für Buchstabe mit Dauer je Buchstabe, Alpha (FF-00 / 00-FF / custom / none)
und die Tags des Übergangs (Von / Bis). Die Vorschau zeigt das Ergebnis für die ersten ausgewählten Untertitel; die
Einstellungen bleiben gespeichert.
- Das Ergebnis kommt als **Free text** der Grid-Erweiterung in die ASS-Spalte, wie nach einem Klick auf „Free text“:
  Ausgangspunkt ist der Free text, den der Untertitel schon hat, sonst OOONAs Text so, wie Export ASS ihn schreibt
  (Kursiv als `{\i1}`, Umbrüche als `\N`), mit den Tags, die schon in der ASS-Spalte stehen. OOONAs Text, die DFXP
  und die Prüfungen bleiben unverändert. Ändert sich OOONAs Text später, zeigt die Grid-Erweiterung den Free text
  als veraltet an.
- Wirkt auf alle ausgewählten Untertitel (Schilder eingeschlossen); ein Untertitel ohne Text wird übersprungen.
  Ein Schritt für OOONAs Undo. Braucht die Grid-Erweiterung.
- Zeiten in ms ab dem Start des Untertitels; die Länge des Untertitels kommt aus OOONA.
- **Dauer je Buchstabe „automatisch“** (Standard; im Original gibt es das nicht): für jede Zeile aus der Dauer und
  ihrer Zahl an Buchstaben berechnet. Jeder Buchstabe blendet über ein Drittel der Dauer ein, die Starts verteilen
  sich über den Rest; lägen sie dabei weniger als ein Videobild auseinander, starten sie ein Bild auseinander und
  blenden über die übrige Zeit ein. Reicht die Dauer nicht einmal für einen Buchstaben pro Bild, sagt es der Hinweis
  im Dialog (mit der nötigen Dauer). Ohne Haken gilt der eingetragene Wert für alle Zeilen, wie im Original.
- Korrigiert gegenüber dem Original: Alpha „custom“ endete auf den Start-Tags plus dem End-Alpha; ein Text mit Tags
  nicht am Anfang wurde leer; ein einzelner Buchstabe teilte durch null.

### Verlauf pro Zeichen
**Makros → Typeset → Verlauf: Setzen / Entfernen** (auch per Tastenkürzel). Farbe, Transparenz, Größe, Drehung,
Rand, Blur … gleiten Buchstabe für Buchstabe von einem Tag-Block des Free text zum nächsten: aus
`{\c&HFF0000&}Tex{\c&H0000FF&}t` bekommen „e“ und „x“ die Zwischenfarben.
- Die Zeile braucht mindestens zwei Tag-Blöcke. Fehlt der Startwert, gilt der des Styles. Mehrere Blöcke
  hintereinander gehen auch; Winkel nehmen den kurzen Weg.
- Die eingefügten Blöcke beginnen mit `{*`. Nochmal „Setzen“ rechnet sie neu, „Entfernen“ nimmt nur sie heraus.
- Wirkt auf die eigene Zeile aller ausgewählten Untertitel, nicht auf zusätzliche ASS-Zeilen. Ein Schritt für OOONAs
  Undo. Braucht die Grid-Erweiterung.

### Perspektive im Video
Ein eigener Knopf unter den Video-Werkzeugen der Grid-Erweiterung (Player auf **ASS** gestellt), auch im Menü und per
Tastenkürzel. Um den Untertitel liegt ein Viereck: eine Ecke ziehen verzerrt ihn, im Viereck ziehen verschiebt ihn. Das
Bild zeigt das Ergebnis schon beim Ziehen; jedes Ziehen ist ein Schritt für OOONAs Undo.
- **Umgebende Ebene:** ein größeres Viereck, z. B. für das ganze Schild. Seine Ecken geben die Perspektive vor, der
  Text lässt sich darin verschieben und in der Größe ändern. **Schloss:** umgekehrt. **Raster:** Hilfslinien.
- **Org:** wo `\org` liegt. „ohne Schrägung“ (Standard) kommt ohne `\fax` aus und ist bei mehreren Zeilen genau; geht
  das bei einem Viereck nicht, nimmt das Werkzeug die Mitte. Außerdem „Mitte“ und „behalten“.
- **Zurücksetzen** entfernt Drehung, Schrägung, Skalierung und `\org`.
- Geschrieben werden `\pos \org \frz \frx \fry \fscx \fscy \fax`. Nicht möglich bei `\move`, bei `\t` auf Drehung oder
  Größe, bei solchen Tags mitten im Text und bei Zeichnungen mit Kurven; der Grund steht dann im Player.
- Wie stark `\frx` und `\fry` wirken, hängt von der Videohöhe ab. Hat das Video in OOONA eine andere Höhe als das beim
  Encodieren, sieht die Perspektive dort etwas anders aus.

## Zeilen und Timing
Alle ohne voreingestellte Taste (im Tastenkürzel-Fenster selbst vergeben), ein Schritt für OOONAs Undo.
- **Duplizieren:** die ausgewählten Untertitel noch einmal, mit denselben Zeiten und allem, was sie haben (ASS-Spalte,
  Sprecher, FO …); die Kopien werden ausgewählt. Wie Kopieren + Einfügen, ohne die Zwischenablage. Braucht die
  Grid-Erweiterung.
- **Zusammenführen:** die ausgewählten Untertitel (mindestens zwei) zu einem, vom ersten Start bis zum letzten Ende,
  ihre Zeilen untereinander (Kursiv und Font bleiben). Spur, Position, Sprecher, FO und ASS-Spalte kommen vom
  ersten; hatten die anderen etwas in der ASS-Spalte, sagt es die Meldung. OOONAs eigenes Merge up / Merge down
  nimmt immer nur den Nachbarn.
- **Am Videobild auswählen:** wählt den Untertitel, der auf dem gezeigten Videobild läuft (bei mehreren den auf der
  niedrigsten Spur), und hebt die übrige Auswahl auf.
- **1 Bild früher / später:** verschiebt Start und Ende der ausgewählten Untertitel um ein Bild; **ab Auswahl** auch
  alle folgenden. Nichts geschieht, wenn ein Untertitel vor 0 anfinge oder einem nicht verschobenen Untertitel
  derselben Spur näher als 2 Bilder käme (oder ihn überlappte); die Meldung nennt ihn.

## Rechtsklick im Grid
Rechtsklick auf eine Zeile der Grid-Liste öffnet ein Menü: Kopieren, Ausschneiden, Einfügen, Einfügen und
überschreiben…, Einfügen am Videobild, Duplizieren, Zusammenführen, Free text abgleichen (beide Richtungen),
1 Bild früher / später, Löschen (OOONAs eigenes,
mit seiner Rückfrage). Rechts stehen die im Tastenkürzel-Fenster vergebenen Tasten.
- **Großbuchstaben (FO)** erscheint nur, wenn FO-Zeilen ausgewählt sind: schreibt ihren OOONA-Text in
  Großbuchstaben. Der Free text bleibt unverändert und gilt weiter als aktuell. Andere ausgewählte Zeilen bleiben, wie
  sie sind; ß wird zu SS.
  Auch als eigene Taste belegbar.
  Wie Alt+Umschalt+U in OOONA, aber nur auf FO-Zeilen. Daneben steht die eigene Taste; ist keine vergeben, OOONAs
  Taste (mit „OOONA:“ davor).
- Ist die angeklickte Zeile nicht ausgewählt, wird sie es; in einer Mehrfachauswahl bleibt die Auswahl.
- Was gerade nicht geht, ist grau (der Tooltip sagt warum), z. B. Zusammenführen bei nur einer Zeile.
- Einfügen aus dem Menü liest die Zwischenablage selbst: Chrome fragt beim ersten Mal, ob OOONA sie lesen darf.
- **Umschalt+Rechtsklick** zeigt das normale Browser-Menü. Im Textfeld bleibt der normale Rechtsklick.

## Markieren im gefilterten Grid
Mit einem Filter oder einer Suche im Grid markieren Umschalt+Klick, Ziehen und Umschalt+Pfeiltasten nur noch die
**angezeigten** Zeilen. OOONA kennt den Filter nicht und markiert die ausgeblendeten dazwischen mit; die Erweiterung
nimmt sie gleich danach wieder heraus. So treffen auch Löschen und die Knöpfe des Grids nur, was zu sehen ist. Wer
erst markiert und danach filtert, behält die ganze Markierung.

## Erweiterter Free text
**Makros → Einstellungen → Erweiterter Free text** (Haken, an als Standard). Klickt man in das Tag-Feld der
Grid-Erweiterung (Typeset-Leiste), klappt darüber ein Fenster auf, das die ganze Zeile mehrzeilig und farbig zeigt wie
Aegisubs Bearbeitungsfeld: Klammern und `\` rosa, Tag-Namen blau, Werte grün, `\N` `\h` und Notizen grau. Ab 9
Zeilen gibt es einen Scrollbalken. Das Grid darunter bleibt, wo es ist; verlässt man das Feld, klappt es wieder zu.
- Eingetippt wird weiter im Feld der Grid-Erweiterung (es behält Fokus und Tasten), die Anzeige liegt nur darüber:
  Speichern (Enter, Klick daneben), die Vorschau und die Knöpfe, die am Cursor wirken, funktionieren wie bisher.
  Klicken, Ziehen, Doppelklick (Wort) und Dreifachklick (alles) setzen Cursor und Auswahl im Feld.
- Pfeil hoch/runter springen nicht zwischen den angezeigten Zeilen (das Feld ist einzeilig); Pos1/Ende gehen an
  Anfang/Ende der ganzen Zeile.
- Ohne Haken sieht das Feld aus wie vorher. Die Vorschau in Tagworks ist ebenfalls farbig.

### Free text und OOONA-Text abgleichen
Für die ausgewählten Untertitel mit Free text (Menü **Text → Free text**, Rechtsklick im Grid oder eigene Tasten),
mit Vorschau und einem Undo:
- **OOONA → Free text…**: überträgt nur die Textänderungen aus OOONA in den Free text (Wort für Wort verglichen).
  Tags, `\h`-Einrückungen und `\N`-Abstände bleiben, wo sie sind; ein in OOONA verschobener Umbruch wandert mit.
  Anders als **Update** der Grid-Erweiterung, das die Zeile aus dem ersten Tag-Block und OOONAs Text neu baut.
- **Free text → OOONA…**: schreibt den Text des Free texts in OOONA, so wie Einfügen ihn lesen würde (Kursiv aus
  `\i1`, ohne `\h` am Rand und ohne Leerzeilen).
- Danach passt der Fingerabdruck wieder: die Grid-Erweiterung zeigt die Zeile nicht mehr als geändert.
- Kursiv-Änderungen in OOONA kommen nicht als Tags in den Free text. Bei stark umgeschriebenen Sätzen bleiben Tags
  an ihrer alten Stelle stehen: die Vorschau zeigt es vorher.

## Prüfen

### Lange einzeilige Zeilen – aus `Micha_lange_Zeile.lua` 1.2
Menü **Makros → Fenster → Lange einzeilige Zeilen**. Statt einer Markierung im Effekt-Feld öffnet sich eine
**Prüfliste**; das Projekt wird nicht verändert.
- Listet einzeilige Untertitel (eine Zeile, kein Umbruch) mit **36 Zeichen oder mehr, ohne Leerzeichen** – wie das
  Original. Grenze und „Leerzeichen mitzählen“ sind einstellbar; „FO (Schilder, Credits …) auslassen“ ist an
  und gilt für alle FO-Untertitel, egal in welchem Font.
- Klick auf einen Fund wählt ihn in OOONA aus (Video, Timeline und Grid springen mit); **▲ / ▼** = voriger / nächster
  Fund ab dem aktuellen Untertitel; **Alle auswählen** wählt alle Funde in OOONA aus.
- Die Liste aktualisiert sich live: ein umgebrochener Untertitel verschwindet sofort.
- Das Fenster bleibt offen, während du arbeitest; an der Titelleiste verschieben, an der Ecke unten rechts vergrößern.
  Position, Größe und Einstellungen werden gespeichert.

## Helles Design
Schaltet man OOONA auf sein helles Design (OOONAs Lampen-Knopf oder **Light theme** in den Einstellungen der
Grid-Erweiterung), werden die Fenster der CR-Makros ebenfalls hell: Menü, Dialoge, Tastenkürzel, Set Styles, Tagworks,
Rechtsklick-Menü und der erweiterte Free text (mit dunkleren Tag-Farben). Zurück auf dunkel folgen sie ebenso.

## Hinweise
- Untertitel mit freiem ASS-Text in der ASS-Spalte der Grid-Erweiterung werden dort danach als veraltet markiert
  („Update“ baut sie neu), wie bei jeder Textänderung in OOONA.
- Die Erweiterung nutzt OOONAs interne Schnittstellen (wie die Grid-Erweiterung). Ändert OOONA diese, meldet das
  Makro „Untertitelliste nicht gefunden“ und ändert nichts.
