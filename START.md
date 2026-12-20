# Fastify Factory

**Otwórz w T3 Code katalog [modular-harness](modular-harness/README.md)**. Tam znajduje się cały starter TypeScript. Katalogi obok służą do czytania i odtwarzania eksperymentów. Zawierają także celowo wadliwe przykłady.

## Pierwsze zadanie z czatu

1. Rozpakuj ZIP poza istniejącym repozytorium i zachowaj ukryte katalogi. Przygotuj Git, Node.js 24 od wersji 24.14 i pnpm 11.25.0. Zależności są przypięte w lockfile. Instalacja wymaga dostępu do pakietów lub zapełnionej pamięci podręcznej.
2. W T3 Code otwórz **fastify-factory/modular-harness**. Do pierwszego uruchomienia użyj lokalnego wątku i zalogowanego klienta Codex albo Claude Code z dostępem do delegowania. Przejrzyj [hooki](modular-harness/docs/hooks.md) i zezwól na działanie zaufanych ustawień projektu. Nie trzeba dodawać osobnego API ani klucza modelu.
3. Napisz w czacie własne zadanie. Możesz powtórzyć przykład z pilotażu.

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

Starter zachowuje limit 50%. Po dopracowaniu pomysłu zatwierdzasz specyfikację i osobno plan. W tym przykładzie agent ma sprawdzić scenariusze na starym kodzie i zlecić ich recenzję, zanim zacznie implementację. Po zmianie w Orders sprawdza jego publiczny kontrakt, a następnie obsługę HTTP. Przy drobnej zmianie dokumentacji dodatkowy etap nie jest wymagany. Końcowy wynik to lokalny szkic PR. Publikacja i merge wymagają osobnego zlecenia.

## Materiały

| Co chcesz zobaczyć | Gdzie zajrzeć |
| --- | --- |
| Wynik pilota, przebieg decyzji i lokalny szkic PR | [Pilot](pilot/README.md) · [PR](pilot/PR.md) · [wyniki testów](modular-harness/docs/pilot.md) |
| Kiedy agent wraca do testów i jak ogranicza kolejne recenzje | [Rozmowa](modular-harness/docs/factory-loop.md) · [wysokie ryzyko](modular-harness/docs/high-risk.md) · [priorytety](modular-harness/docs/review.md) |
| Fastify, Orders, Billing i PostgreSQL | [Aplikacja](modular-harness/docs/example.md) · [TypeScript Compiler API i Graphify](modular-harness/docs/flow.md) |
| Przykład automatycznego odtworzenia dodania rabatów od zera | [Demo](modular-harness/examples/order-discounts/REPORT.md) |
| Wcześniejsze porównanie review na końcu i w trakcie pracy | [Raport](factory-review-experiment.md) · [komplet eksperymentu](factory-review-experiment.zip) |
| Historyczne testy instrukcji i pierwsze podejście do rabatów | [Raport](factory-review-raport.md) · [laboratorium](review-lab/REPRODUKCJA.md) |

Archiwalny wariant odrzucał również dawne ponowienia powyżej 40%. Bieżący pilot je obsługuje. Wersje bazowe w archiwach eksperymentów służą wyłącznie do odtworzenia podanych wyników.
