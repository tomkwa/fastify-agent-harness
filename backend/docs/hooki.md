# Zabezpieczenia i zaufanie do projektu

Hooki to małe programy z tego projektu, które Twój klient (Codex, Claude Code albo Cursor) i Git uruchamiają same w wybranych chwilach:

- **Gdy wysyłasz wiadomość,** przypominają agentowi zasady. Nie zapisują Twojej treści ani zgody.
- **Przed zmianą pliku** blokują kod, bazę i testy, dopóki nie zaakceptujesz specyfikacji, a inny agent nie sprawdzi planu. Przy zmianie ryzykownej także testów.
- **Po zmianie i na koniec pracy** uruchamiają kontrole i oddają agentowi błędy do poprawy.
- **Przed zapisem i wysłaniem w Git** sprawdzają, czy zmiana jest gotowa. Wyjątkiem jest gałąź `blocked/…`, na której agent odkłada przerwaną pracę.

To pomoc, a nie zamek. Agent może je ominąć, zapisując pliki inną drogą, a zgodę zapisuje sam agent. Dlatego ostateczną kontrolę daje [ochrona `main` na GitHubie](publikacja.md#co-przygotować-raz).

## Czy zaufać

Hooki działają z prawami Twojego konta. Włącz je tylko w projekcie z pewnego źródła. Przed zgodą możesz poprosić: „Przejrzyj hooki tego projektu i powiedz, co uruchamiają. Niczego nie zmieniaj”.

| Klient | Gdzie włączyć i sprawdzić |
| --- | --- |
| Codex | Zaufaj projektowi, wpisz `/hooks` i zatwierdź cztery pozycje. Po zmianie hooków zrób to ponownie |
| Claude Code | Zaufaj projektowi i sprawdź listę w `/hooks` |
| Cursor | Ustawienia, Hooks. Nie ma tu przypomnienia przy wiadomości, zasady podaje reguła projektu |
| Git | Agent włącza je sam przy pierwszym zadaniu |

Otwieraj zawsze główny folder projektu. W Windows pracuj w WSL.

## Gdy coś nie działa

- Nie widać hooków: otwórz nową rozmowę. W firmie mogą je blokować zasady organizacji.
- Agent pisze, że nie może zlecić sprawdzenia: praca stoi, bo nie wolno mu sprawdzać samego siebie. Sprawdź w kliencie, czy wolno mu uruchamiać innych agentów i czy otwarty jest właściwy folder. Potem napisz „Kontynuuj”.
- Po aktualizacji klienta poproś o uruchomienie `pnpm test:hooks`.

Opisy producentów: [Codex](https://developers.openai.com/codex/hooks/), [Claude Code](https://code.claude.com/docs/en/hooks), [Cursor](https://cursor.com/docs/agent/hooks), [T3 Code](https://t3.codes/docs/subagents).
