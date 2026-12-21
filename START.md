# Fastify Dune v2 · starter backendu

[Zmiany i wyniki weryfikacji v2](WYDANIE-V2.md) · [Przykładowy kontrakt i plan z Proof](przyklad-v2/PLAN.md)

Otwórz w T3 Code, Claude Code lub Codex katalog [backend](backend/README.md). To jedyny projekt do dalszej pracy. Zawiera już podgląd ceny i zakup. `pilot` i `research` służą do niezależnego sprawdzenia wyników. Nie kopiuj ich do kodu aplikacji.

## Pierwsze uruchomienie z czatu

Rozpakuj całość poza istniejącym repozytorium i zachowaj ukryte katalogi. Potrzebujesz Git, Node 24 od wersji 24.14 i pnpm 11.25.0. Na pierwszą instalację potrzebny jest dostęp do paczek lub lokalna pamięć pnpm. Otwórz zaufany projekt lokalnie, przejrzyj ustawienia i [hooki](backend/docs/hooks.md). Wybierz klienta umożliwiającego delegowanie. Uruchomienie w czacie korzysta z jego sesji. Zestaw nie wymaga osobnego klucza modelu.

Przykładowe pytanie tylko do analizy

> Pokaż, gdzie podgląd i zakup wyliczają kwotę. Porównaj ścieżki dla 45 centów przy rabacie 30%. Co faktycznie zapisują?

Przykładowe nowe zadanie

> Dodaj do podglądu kwotę zaoszczędzoną na rabacie w polu `savedCents`. Dla 101 centów i 50% oczekuję `{"amountCents":51,"savedCents":50}`. Zostaw zakup bez zmian. Pokaż mi specyfikację i plan do osobnego zatwierdzenia.

Po rozpoznaniu zmiany agent uruchamia proces Factory. W normalnej pracy wyłącznie użytkownik zatwierdza w czacie najpierw specyfikację, potem plan. Ceny i publiczne API mają podwyższone ryzyko, więc dochodzi niezależna weryfikacja testów przed wdrożeniem. Agent pozostawia lokalny szkic PR do decyzji o publikacji. W środowisku bez delegowania automatyczna niezależna recenzja wymaga klienta, który ją udostępnia.

## Jak agent znajduje właściwy kod

| Pytanie przed edycją | Odpowiedź w tym starterze | Co wykrywa pomyłkę |
| --- | --- | --- |
| Gdzie wkleić nową operację? | Otwórz [wycenę](backend/packages/orders/src/operations/quote/execute.ts) jako przykład operacji bez zapisu albo [zakup](backend/packages/orders/src/operations/place/execute.ts) jako przykład z zapisem. Nowa trasa dostaje osobny plik | Generator rejestru i porównanie rzeczywistych tras Fastify z [kontraktem](backend/tools/routes/public.json) |
| Kto wylicza należność? | Orders ma [jedną regułę](backend/packages/orders/src/domain/discountedAmount.ts). Podgląd i zakup ją wywołują. Billing otrzymuje gotową kwotę | Typ Payable w Orders oraz test, w którym domena zwraca kontrolne 47 centów |
| Czy operacja może zapisać dane? | Podgląd dostaje wyłącznie dane wejściowe. Zakup dostaje funkcję zapisu i port wystawiania faktury | Analiza TypeScript, wywołania przez TCP, porównanie tabel i odmowy PostgreSQL |
| Jak przejść od scenariusza do testu? | Porównaj [kartę podglądu](pilot/evidence/quote-card.md) z [kartą zakupu](pilot/evidence/place-card.md). Kliknij wynikającą z mapy [specyfikację zachowania](backend/docs/features/orders.quote.md) | Identyfikator scenariusza musi wystąpić w tytule testu. Plan wysokiego ryzyka wiąże jego pełną nazwę z konkretnym etapem |
| Co zostaje po przerwaniu pracy? | Kontekst i decyzje są w katalogu .features dla danej gałęzi. [Historia przykładu](pilot/rounds.md) pozostaje poza starterem | Zmiana zatwierdzonego wejścia otwiera ponownie odpowiedni etap i unieważnia późniejsze dowody |

## Weryfikacja techniczna

Polecenia w katalogu backend można zlecić również agentowi. Pierwsze inicjuje lokalny Git wyłącznie z plików zweryfikowanego startera. Przed pierwszym uruchomieniem nie edytuj plików dystrybucji.

```sh
node tools/delivery/setup.mjs
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm card POST /orders/quote
pnpm card POST /orders
pnpm verify
pnpm dev
```

Przy domyślnym porcie sprawdź z drugiego okna

```sh
curl -sS http://127.0.0.1:3000/orders/quote -H 'content-type: application/json' -d '{"amountCents":45,"discountPct":30}'
```

Wynik to `{"amountCents":32}`. Serwer developerski pracuje na jednorazowym PostgreSQL. Dostarczona migawka Graphify działa od początku. Po edycjach źródeł do samodzielnego odświeżenia potrzebujesz [lokalnego ekstraktora](backend/docs/graphify.md). Ślad TS i karty pozostają dostępne przy nieaktualnej migawce.

## Nawigacja

- [Odpowiedzialność modułów](backend/ARCHITECTURE.md) i [dodanie operacji](backend/docs/operations.md).
- [Przebieg pilotażu i próby negatywne](pilot/README.md) oraz [lokalny PR](pilot/PR.md).
- [Poprzednia wersja i badanie projektu Lauren Tan](research/README.md). Ten starter jest niezależną implementacją dla Fastify.

To przykład dla zaufanego klienta serwerowego. Przed udostępnieniem publicznej sprzedaży ustal tożsamość klienta, źródło dopuszczalnej ceny i uprawnienia do rabatu. Przykład nie uwierzytelnia klientów i nie powinien rozstrzygać o płatnościach na podstawie kwot przesłanych wprost z przeglądarki.
