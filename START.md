# Fastify Dune v2 · starter backendu

[Zmiany i wyniki weryfikacji v2](WYDANIE-V2.md) · [Przykładowy kontrakt i plan z Proof](przyklad-v2/PLAN.md)

Jeśli masz klon tego repozytorium z GitHuba, wyeksportuj sam starter. W katalogu głównym klonu wykonaj poniższe polecenia. Wybierz nowy katalog poza innymi repozytoriami Git.

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
```

Jeśli pobierasz ZIP, rozpakuj go poza repozytorium Git i wejdź do katalogu `backend`. Zachowaj ukryte pliki i katalogi. W obu wariantach otwórz w edytorze katalog z `AGENTS.md` i `pnpm-workspace.yaml`. Inicjalizacja w podkatalogu klonu zatrzyma się z komunikatem `[SETUP] A parent directory is already a Git repository.`

## Pierwsze uruchomienie z czatu

[Starter](backend/README.md) zawiera podgląd ceny i zakup. Potrzebujesz Git, Node 24 od wersji 24.14 i pnpm 11.25.0. Na pierwszą instalację potrzebny jest dostęp do paczek lub lokalna pamięć pnpm. W T3 Code, Claude Code lub Codex otwórz przygotowany projekt lokalnie, przejrzyj ustawienia i [hooki](backend/docs/hooks.md). Wybierz klienta umożliwiającego delegowanie. Uruchomienie w czacie korzysta z jego sesji. Zestaw nie wymaga osobnego klucza modelu.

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
| Jak przejść od scenariusza do testu? | Porównaj [scenariusze podglądu](backend/docs/features/orders.quote.md) i [zakupu](backend/docs/features/orders.place.md). Polecenia `pnpm card` poniżej wskazują miejsca testów | Identyfikator scenariusza musi wystąpić w tytule testu. Plan wysokiego ryzyka wiąże jego pełną nazwę z konkretnym etapem |
| Co zostaje po przerwaniu pracy? | Kontekst i decyzje są w katalogu .features dla danej gałęzi. [Historia przykładu](pilot/rounds.md) pozostaje poza starterem | Zmiana zatwierdzonego wejścia otwiera ponownie odpowiedni etap i unieważnia późniejsze dowody |

## Weryfikacja techniczna

Polecenia w przygotowanym katalogu projektu można zlecić również agentowi. Pierwsze inicjuje lokalny Git wyłącznie z plików zweryfikowanego startera. Przed pierwszym uruchomieniem nie edytuj plików dystrybucji.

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

Wynik to `{"amountCents":32}`. Serwer developerski pracuje na jednorazowym PostgreSQL. Po zmianie indeksowanych plików `brief` i `flow` pomijają wskazówki z nieaktualnej [migawki Graphify](backend/docs/graphify.md#zakres-indeksowania-i-awarie). Ślad TypeScript i karty pozostają dostępne.

## Nawigacja

- [Odpowiedzialność modułów](backend/ARCHITECTURE.md) i [dodanie operacji](backend/docs/operations.md).
- [Przebieg pilotażu i próby negatywne](pilot/README.md) oraz [lokalny PR](pilot/PR.md).
- [Poprzednia wersja i badanie projektu Lauren Tan](research/README.md). Ten starter jest niezależną implementacją dla Fastify.

To przykład dla zaufanego klienta serwerowego. Przed udostępnieniem publicznej sprzedaży ustal tożsamość klienta, źródło dopuszczalnej ceny i uprawnienia do rabatu. Przykład nie uwierzytelnia klientów i nie powinien rozstrzygać o płatnościach na podstawie kwot przesłanych wprost z przeglądarki.
