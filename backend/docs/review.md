# Review zmian w logice biznesowej

Starter zachowuje limit 50%. W [pilotażu na osobnej kopii](pilot.md) limit 40% dotyczy nowych zamówień. Identyczne ponowienie zamówienia z dawnym rabatem 41–50% nadal pozwala wystawić brakującą fakturę.

## Co wymaga poprawki

Recenzent wskazuje miejsce w kodzie lub dokumencie, konkretny warunek, naruszoną regułę, skutek i najmniejszą wystarczającą poprawkę. Gdy test zostaje usunięty lub zastąpiony, opisuje błędną implementację, którą dotąd wykrywał. Sprawdza, czy da się ją rozpoznać na danych dozwolonych po zmianie.

| Priorytet | `severity` | Decyzja | Przykład |
| --- | --- | --- | --- |
| P0 | `blocker` | Wstrzymaj etap | Krytyczna utrata lub ujawnienie danych |
| P1 | `blocker` | Wstrzymaj etap | Naruszenie wymagania, uprawnień, integralności lub granicy modułów albo brak dowodu niezbędnego do oceny |
| Istotne P2 | `should` | Wstrzymaj etap | Po wymianie testu konkretna regresja pozostanie niewidoczna lub ważne twierdzenie utraciło potwierdzenie |
| Opcjonalne P2 lub P3 | `nit` | Zakończ bez dodatkowej rundy, jeśli pozostały tylko te uwagi | Ułatwienie utrzymania bez wykazanego skutku dla zachowania lub ochrony testami |

Po poprawce [nowy recenzent](reviewer.md) sprawdza otwarte uwagi, zmieniony fragment i jego wpływ na zależności. Zgłasza także nowo wykazane P0 i P1. Pomija czysto stylistyczne sugestie. Podobieństwo walidatorów na dwóch publicznych wejściach samo nie uzasadnia rozszerzania API. Ponowne wyliczanie należności w adapterze narusza odpowiedzialność Orders, nawet gdy oba wzory dają obecnie ten sam wynik.

Przy recenzji ponowień sprawdź także zmianę ceny wyjściowej bez zmiany należności. Zarówno 101, jak i 102 centy przy 50% dają po zaokrągleniu 51 centów. Dla zapisanych 101 centów ponowienie z kwotą 102 powinno zwrócić 409, nawet jeśli końcowa należność się zgadza. Jeśli brakowało faktury, konflikt nie może spowodować jej wystawienia.

W `REVIEW.md` koordynator zapisuje, gdzie zapada decyzja i które miejsca korzystają z wyniku. Na przykład „Orders wylicza należność raz. Adapter zapisuje tę kwotę, Billing otrzymuje ją do wystawienia faktury, a Fastify zwraca ją klientowi”. Wymienia też niesprawdzone ścieżki.

Częstość podawaj z okresem, źródłem i liczbą sytuacji narażonych na problem. Dla ponowienia po błędzie Billing policz zamówienia z takim ponowieniem. Udział we wszystkich żądaniach ma inne znaczenie. Przy braku danych wystarczy warunek wyzwalający. Rzadkość występowania nie usuwa potwierdzonego naruszenia umowy.

## Dwie kontrole uruchamiane przez pnpm verify

1. Testy modułu i HTTP sprawdzają oba przypadki połówki centa przy rabacie 25%. Dla 2 centów należność 1,5 zaokrągla się do 2. Dla 6 centów należność 4,5 zaokrągla się do 5. Dopiero drugi przypadek odróżnia przyjętą regułę od zaokrąglania do parzystej.
2. W odizolowanym procesie testowym `tools/db/price-owner.test.mjs` zastępuje wynik obliczenia Orders kwotą 47 centów. Dla 101 centów i 40% zwykły wynik to 61. Test sprawdza dokładnie jedno wywołanie funkcji domenowej oraz 47 w zamówieniu, fakturze i HTTP. Wykrywa ponowne liczenie ceny na tej ścieżce nawet wtedy, gdy oryginalne wzory są zgodne. Po zmianie nazwy funkcji lub ścieżki kompilacji dostosuj podmianę modułu w teście. Za poprawność wzoru odpowiadają niezależne testy liczbowe.

Test przekazywania ceny obejmuje jeden scenariusz. Dla własnego projektu wybierz tylko kluczowe decyzje wymagające takiej kontroli. Nadal sprawdzaj zależności, uprawnienia SQL i przepływy warunkowe.

## Wyniki

Zobacz [pilotaż trybu high](pilot.md) oraz [zakres weryfikacji](verification.md).

### Wcześniejsze wydanie z kontrolą obliczeń

`pnpm verify` przeszedł 132 testy mechanizmów projektu, 21 testów HTTP z PostgreSQL i 78 mutacji objętych konfiguracją. W oddzielnym przebiegu wykonano 6 testów Graphify i wymuszono ponowne uruchomienie mutacji. Testy z celowo wprowadzonymi usterkami oraz wyniki porównania instrukcji są w katalogu `../review-lab` obok `modular-harness` w tamtym wydaniu.
