# Od pomysłu do PR · historical-discounts

**Rezultat** — `ready` po [kontroli lokalnej](check-pilot.json) i [lokalnej próbie CI](ci-pilot.json) ze skryptem z commita bazowego. [Szkic PR](PR.md) i [zmiany w ośmiu plikach](change.patch) są dostępne do przejrzenia. Repozytorium pilota było jednorazowe i nie miało zdalnego serwera. Nie utworzono zewnętrznego PR ani merge.

## Co się wydarzyło

Koordynator przekazał poszczególne etapy świeżym subagentom w tej sesji. Używał profilu recenzenta oraz pakietów zwracanych przez Factory. Dwie decyzje użytkownika zostały zasymulowane w kontrolowanym teście. To jedyne dwie pozycje oznaczone jako kanał `chat` w [dzienniku](record/ledger.json). Nie potwierdzają zgody właściciela na wdrożenie. Nie testowano zewnętrznego okna T3 Code, osobnej instancji Claude Code ani Cursor.

| Etap | Wynik przyjęty do dziennika |
| --- | --- |
| [Pomysł](record/IDEA.md) | Zdefiniowano koszt nowych promocji i ochronę klientów powracających po awarii |
| [Dopracowanie](record/REFINE.md) | Wykluczono przeliczanie dawnych kwot i samą zmianę walidatora HTTP |
| [Specyfikacja](record/SPEC.md) i [ślad wywołań](record/CONTEXT.md) | AC1–AC4, recenzja i pierwsza symulowana akceptacja |
| [Plan](record/PLAN.md) | Tabela decyzji, T1 i T2, druga symulowana akceptacja. Sugestię P3 dotyczącą dawnych danych uwzględniono w testach |
| [Testy przed wdrożeniem](record/CASES.md) | CHANGES, następnie APPROVE. W drugiej rundzie recenzent dostał różnicę w dwóch plikach, wcześniejszą uwagę C1 i pełny kontekst |
| [Implementacja](record/BUILD.md) | Przeszły [testy obu zadań](record/slices.json) oraz [pełna weryfikacja](verify.txt) |
| [Review całego diffu](record/REVIEW.md) | Bez blokad. Uwaga P3 o ścieżce zapisu nie wymusiła dodatkowej rundy |
| [Wersja PR z recenzji](record/PR.md) | APPROVE. Uwaga P3 o kwocie w opisie testu |

Łącznie przyjęto dziewięć recenzji ośmiu etapów. Odpowiedź wysłana na nieaktualny wariant testów [została odrzucona](stale.txt). Nie wliczono jej do dziennika. Identyfikator uwagi, np. P1, dotyczy jednej recenzji. O ważności decyduje osobne pole `priority`.

## Co dała recenzja testów

Recenzent opisał błąd P2, któremu wcześniejsze testy nie zapobiegały. Przy ponowieniu sprzedaży z dawnym rabatem można było pominąć konflikt kwoty wystawionej faktury. Po dodaniu C1 to samo celowo błędne zachowanie jest wykrywane. [Wynik próby](probe.jsonl) i [pełny opis](../modular-harness/docs/pilot.md) rozdzielają zachowanie klienta, kontrole techniczne i zapisy w PostgreSQL.

Polecenia poniżej są opcjonalne, wyłącznie do odtworzenia prób. Uruchom z katalogu `fastify-factory` na świeżym rozpakowaniu, poza repozytorium nadrzędnym. Skrypt sam tworzy kopię, instaluje zależności i usuwa kopię po próbie. Wymaga Node 24, Git, pnpm 11.25.0 i możliwości uruchomienia lokalnego PostgreSQL na zwykłym koncie systemowym.

```sh
node pilot/probe.mjs
```

[Drugi scenariusz](standard/result.json) sprawdził ścieżkę standardową na zmianie dokumentacji. W nim wszystkie werdykty i zgody były symulowane, a testy i sprawdzenie CI rzeczywiste. [Skrypt](standard/smoke-standard.mjs) przyjmuje ścieżkę do ZIP-a i wymaga zapełnionego cache pnpm oraz polecenia unzip.

## Pliki i powtarzalność

- [Oryginalny zapis](record/ledger.json) odpowiada dokładnie dokumentom w `record/`. Zawiera decyzje powiązane z historyczną bazą i nie służy do zatwierdzania nowego zadania. Nie kopiuj go do aktywnego projektu.
- [Wersja do czytania](PR.md) rozdziela dwa wejścia próby 41% zgodnie z uwagą P3. [Opcjonalne doprecyzowanie opisu](docs-R1.patch) pasuje po zastosowaniu `change.patch`. Pozostawiono je osobno, aby odróżnić redakcję po przeglądzie od wersji testowanej.
- [Stan RED](record/red.json), [poświadczenie procesu](record/proof.json), [przebieg po odświeżeniu grafu](flow.txt) i [392 dodatkowe kontrole](grade.json) dokumentują próbę. Ostatnie wykonano skryptem `grade.mjs limits` z archiwum wcześniejszego eksperymentu, w katalogu skompilowanego wariantu.
- Podstawą przykładu był wariant L21 z wcześniejszego eksperymentu. Ponowiono go w aktualnym procesie, rozwinięto testy i dokumentację. Po rozpoczęciu pilota w starterze dopracowano instrukcje i materiały pomocnicze. Identyfikatory starej bazy i skróty plików nie muszą odpowiadać nowemu repozytorium. Próba C1 stosuje patch do świeżo rozpakowanego wydania.
- W `release/` znajdują się osobne logi z testu czystego startera, bez zmiany limitu. Logi tekstowe oczyszczono z lokalnych ścieżek i kolorów konsoli.
