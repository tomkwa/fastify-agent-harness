# Rabaty od pomysłu do lokalnego szkicu PR

> Archiwalny przykład. [Jak dziś wygląda praca z agentem](../../docs/rozmowa.md).

W [katalogu projektu](../../docs/pierwsze-uruchomienie.md) użyj Git, Node.js 24 od wersji 24.14 i pnpm 11.25.0. Uruchom polecenia jako zwykły użytkownik, aby testy mogły wystartować PostgreSQL.

```sh
pnpm install --frozen-lockfile
pnpm factory:demo
```

Po instalacji demo działa offline. [Skrypt](../../tools/delivery/replay.mjs) tworzy tymczasowe repozytorium i uruchamia w nim testy z Fastify i PostgreSQL na adresie lokalnym. Po zakończeniu usuwa kopię. Bieżąca gałąź i jej indeks pozostają bez zmian. Demo kończy się lokalnym szkicem PR, bez publikacji.

## Co zobaczysz

Przykład dotyczy pieniędzy, migracji i ponowień, więc odtwarzamy go w trybie `high legacy`. Pojawi się osiem etapów, dziesięć [symulowanych odpowiedzi recenzenta](rounds.json) i dwie symulowane zgody. Skrypt sprawdza każdą odpowiedź oraz ponowną ocenę wszystkich sześciu uwag. Dziś w [pracy w czacie](../../docs/rozmowa.md) kolejne recenzje wykonują subagenci, a użytkownik zatwierdza tylko specyfikację. Druga zgoda, na plan, pochodzi z czasu tego przykładu.

| Etap | Rundy | Wynik |
| --- | ---: | --- |
| [Pomysł](reviewed/IDEA.md) | 1 | Zaufany system sprzedaży podaje rabat. HTTP, Orders i Billing mają pokazać tę samą należność. |
| [Doprecyzowanie](reviewed/REFINE.md) | 1 | Klient przesyła pierwotną kwotę i procent. Kupony i kampanie pozostają poza zakresem. |
| [Specyfikacja](reviewed/SPEC.md) | 2 | [Pierwsza wersja](spec.v1.md) wymaga poprawy. S1–S3 rozstrzygają zaokrąglanie, ponowienia i interpretację starszych zamówień. Po poprawkach następuje pierwsza zgoda. |
| [Plan](reviewed/PLAN.md) | 2 | [Pierwsza wersja](plan.v1.md) pomija zapis pierwotnych danych. P1–P3 dodają migrację, scenariusz częściowej awarii i testy graniczne. Po poprawkach następuje druga zgoda. |
| [Przypadki testowe](reviewed/CASES.md) | 1 | CLI uruchamia nowe testy na starym kodzie. Pakiet recenzenta zawiera tylko dwie zmiany testów, wynik RED i dokumenty. Po recenzji testy pozostają bez zmian. |
| [Wdrożenie](reviewed/BUILD.md) | 1 | T1 potwierdza w Vitest, że 101 centów po rabacie 50% daje 51. T2 sprawdza ponowienie po awarii przez TCP i odczyt obu tabel. Następnie `prove` sprawdza całą zmianę przykładu. |
| [Przegląd kodu](reviewed/REVIEW.md) | 1 | Po awarii fakturowania dla 100/10% żądanie 90/0% daje 409 bez faktury. Oryginał daje 200 i jedną fakturę na 90. |
| [Szkic PR](reviewed/PR.md) | 1 | Opis wskazuje potrzebę okna serwisowego i warunki wycofania migracji. Końcowy `check` wymaga stanu `ready`. |

## Które wyniki pochodzą z uruchomienia

Skrypt odtwarza [stan sprzed zmiany](before.patch) i nakłada [historyczną zmianę rabatową](discounts.patch) w trzech krokach. Najpierw dodaje dwa pliki z przypadkami testowymi do indeksu, potem kod T1 i na końcu pozostałe zmiany T2. [Dostosowanie testów](replay-tests.patch) przed RED pozwala wywołać obie wersje walidatora z tym samym zestawem argumentów. Odczyt całego wiersza Orders pozwala sprawdzić brak nowych pól przez asercję także przed migracją.

Na wersji bazowej skrypt wymaga w obu zestawach zarówno nieudanych asercji, jak i przechodzących prób kontrolnych. Po każdym zadaniu sprawdza jeden wskazany test. Recenzenci wdrożenia, kodu i PR dostają zmiany w 15 plikach, dwa wyniki zadań i dowód weryfikacji tej samej wersji.

W tymczasowym repozytorium `verify` obejmuje kontrolę różnic Git, kompilację TypeScript, reguły architektury, lint, testy Vitest, uprawnienia ról PostgreSQL i HTTP. Dwie dodatkowe próby sprawdzają, czy test HTTP wykryje odwróconą kolejność zapisów lub brak faktury.

Demo pomija m.in. pełny zestaw testów narzędzi startera, testy mutacyjne i Graphify. [Kontekst](reviewed/CONTEXT.md), [pierwsze błędy HTTP](red-http.txt), [pierwsze błędy jednostkowe](red-unit.txt) i [wynik zapytania Graphify](graph-query.txt) pochodzą z historycznego pilotażu. Nowe wyniki RED i GREEN zobaczysz w terminalu.

Aby sprawdzić bieżący kod startera, wykonaj `pnpm verify`. Po [przygotowaniu Graphify](../../docs/agents/flow.md#the-graph-is-optional) można osobno uruchomić `pnpm test:graph:live`.
