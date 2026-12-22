# Powiązanie planu ze sprawdzeniem HTTP

W domyślnym trybie `high` wybierz po jednym rozstrzygającym przykładzie na każdy etap wykonania T1, T2 itd. W sekcji zadania w `PLAN.md` umieść osobny wiersz `Proof T1 http | tytuł`. Po pionowej kresce wpisz dosłowny tytuł testu bez cudzysłowów i formatowania Markdown. Wstaw trwałe ID na początku tytułu.

```markdown
| AC | Dane | Wynik | Zapisy |
| --- | --- | --- | --- |
| AC1 | 101 centów, 50% | 200 i 51 centów | brak |
| AC2 | rabat 51% | 400 | brak |

## T1 AC1 Podgląd ceny

Proof T1 http | QTE-01 returns 51 cents without writes

## T2 AC2 Odrzucenie błędnego rabatu

Proof T2 http | QTE-02 rejects a discount above 50 percent
```

To przykład planu sprzed dodania podglądu. W starterze oba zachowania już działają, a ID `QTE-01` i `QTE-02` są zajęte. Dla nowej zmiany wybierz własne ID i oczekiwania z zatwierdzonych AC. Każde T musi odpowiadać osobnej zmianie. Jeśli oba przypadki wprowadza ta sama zmiana, umieść oba AC w jednym nagłówku i wybierz jeden przypadek jako dowód. Zachowaj testy dla wszystkich AC.

1. **PLAN**. `pnpm factory new <id> high` zapisuje w `config.json` pole `"evidence": "proof"`. Wtedy już przy zgłoszeniu PLAN każde zadanie wymaga dokładnie jednego zwykłego wiersza `Proof Tn http | tytuł` z własnym, unikalnym tytułem o długości do 160 znaków. Brak wiersza lub formatowanie Markdown, np. `**Proof T1**`, odrzuca plan z nazwą zadania. Ten tryb obsługuje wyłącznie HTTP. Zadanie wysokiego ryzyka bez testu HTTP utwórz jako `pnpm factory new <id> high legacy`. Funkcje oznaczone `legacy` oraz starsze, bez pola `evidence`, działają po staremu: pierwszy wiersz `Proof Tn` włącza tryb dla całego planu. Zgodność tytułu z testem sprawdza `pnpm factory red <id>`.
2. **CASES**. Po obu decyzjach w rozmowie dodaj testy do `tools/db/http.test.mjs`, np. przez `await t.test('QTE-01 returns 51 cents without writes', …)` pod głównym testem. `pnpm factory red <id>` wymaga, żeby każdy wskazany test wykonał się dokładnie raz i zakończył błędem asercji na kodzie bazowym. Identyczność wyznaczają plik i pełny tytuł. Dodatkowe kontrole regresji mogą być od razu zielone. Do czasu dodania nowego ID do karty `pnpm check:cards` zgłasza brak wiersza w `docs/features/`. [Hook Stop](hooks.md#kiedy-i-co-działa) dopuszcza ten brak dla tytułów z Proof tylko podczas recenzji CASES. Dopisz wiersz w BUILD.
3. **BUILD**. Po niezależnym zatwierdzeniu prób uruchom np. `pnpm factory slice <id> T1 http 'QTE-01 returns 51 cents without writes'`. Program odrzuci skrót tytułu, inny test, zmianę zestawu lub nieaktualny dowód. Kolejne zadania zachowują kolejność z planu. Pole `anchors` w `red.json` i `slices.json` pozwala porównać identyfikatory testów. Po zmianie testów trzeba ponowić RED i review CASES.

Identyfikacja testu nie rozstrzyga, czy asercja sprawdza właściwy skutek. Recenzent nadal porównuje scenariusz, dane i rodzaj porażki z kryterium akceptacji. Pełne `pnpm factory prove <id>` sprawdza także przypadki spoza wybranych tytułów.
