# Jak agent przechodzi od żądania do zapisu

Wykonaj `pnpm flow POST /orders` po instalacji zależności. Otrzymasz bieżące miejsca wywołań, deklaracje metod, przekazane implementacje i operacje Kysely. [Przykładowy wynik hooka](flow-context.json) można porównać z rzeczywistym zapisem w [logu testów](chat-verify.txt). Wyszukaj w nim `POST /orders 200`.

## Jeden przykład, trzy rodzaje dowodów

| Pytanie | Narzędzie | Wynik |
| --- | --- | --- |
| Co wywołuje handler, jaki obiekt został wstrzyknięty i gdzie jest zapytanie? | `pnpm flow POST /orders --json` | Drzewo wywołań z bieżących plików TS, także po zmianach bez kompilacji do dist |
| Czy graf jest przeszukiwalny przez narzędzia agenta? | `pnpm graph:query "POST /orders"` po setupie lub [MCP](graph-mcp.md) | 14 węzłów trasy wraz z obiema gałęziami SQL |
| Które zapisy faktycznie zaszły i na jakich kontach? | `pnpm test:http` | Prawdziwy serwer Fastify, żądania przez TCP, testowe triggery oraz niezależny odczyt danych |

W raporcie JSON `at` oznacza miejsce użycia, `target` prowadzi do implementacji, `contract` do sygnatury w interfejsie, `wiring` do utworzenia obiektu, a `schemaAt` do wyboru schematu. `parent` to numer kroku nadrzędnego od zera. Drzewo pokazuje możliwe operacje w porządku odwiedzania kodu. Nie jest rejestracją czasu wykonania.

## Ścieżka w dostarczonym kodzie

| Krok | Miejsce do sprawdzenia |
| --- | --- |
| Rejestracja i obsługa `POST /orders` | [app.ts](../apps/api/src/app.ts), wiersze 78–79. Fabryki w wierszach 52–53 |
| `Orders.place` | [Kontrakt](../packages/orders/src/contracts/Orders.ts) w wierszu 15 i [implementacja](../packages/orders/src/infrastructure/createOrders.ts) w wierszu 56 |
| `placeOrder` | [Operacja](../packages/orders/src/application/placeOrder.ts), wiersze 19–23. Walidacja, obliczenie należności, zapis, wywołanie Billing |
| `discountedAmount` | [Domena Orders](../packages/orders/src/domain/discountedAmount.ts), wiersz 1. Kwota wejściowa i procent dają należność zaokrągloną do pełnych centów |
| `save` | [Adapter orders](../packages/orders/src/infrastructure/createOrders.ts), wiersze 19–39. Wybór schematu, próba INSERT, warunkowy SELECT |
| `Billing.issue` | [Kontrakt](../packages/billing/src/contracts/Billing.ts) w wierszu 7 i [implementacja](../packages/billing/src/infrastructure/createBilling.ts) w wierszu 37 |
| `issueInvoice` | [Operacja](../packages/billing/src/application/issueInvoice.ts), wiersze 10–11. Sprawdza dane i wywołuje `record` |
| `record` | [Adapter billing](../packages/billing/src/infrastructure/createBilling.ts), wiersze 15–29. Drugi schemat i niezależna próba INSERT |

Po zmianach odśwież numery linii przez `pnpm flow POST /orders`. Po konflikcie klucza Orders odczytuje kwotę wyjściową, rabat i należność, a Billing sprawdza należność. Dla nowego zamówienia z nową fakturą oba adaptery mogą zakończyć się po udanym INSERT. Zasady ponowień są w [opisie operacji](example.md).

## Skąd bierze się połączenie przez Pick

1. [Analizator](../tools/flow/analyze.ts) tworzy program TypeScript od `apps/api/src/app.ts`. Warunek `harness-source` kieruje importy pakietów do ich publicznych źródeł. Analizator korzysta z kompilatora zainstalowanego w projekcie. Nie uruchamia aplikacji.
2. Dla metody Fastify sprawdza pochodzenie sygnatury. W handlerze `getResolvedSignature` wiąże `orders.place` z interfejsem `Orders`. Kod śledzi stałą `orders` do wywołania fabryki, a następnie odszukuje właściwość zwracanego obiektu. Sygnatura kontekstowa funkcji strzałkowej musi wskazywać tę samą deklarację.
3. Dla wywołania `placeOrder(input, save, billing)` skrypt zapamiętuje, który argument odpowiada symbolowi każdego parametru. W ten sposób dochodzi do funkcji zapisu, a przez argument `billing` do obiektu zbudowanego w Fastify. Typ `Pick<Billing, 'issue'>` pozostaje bez zmian.
4. Od metod `execute`, `executeTakeFirst` i `executeTakeFirstOrThrow` skrypt idzie wstecz do konstrukcji zapytania i literalnego `withSchema`. Nie zalicza samego utworzenia obiektu zapytania jako dowodu operacji na bazie.
5. Przy budowie grafu [rozszerzenie](../tools/flow/overlay.mjs) dodaje osobne węzły dla miejsc wywołań oraz krawędzie `flow_step` z oznaczeniami `ts-compiler` i `INFERRED`. Nie skleja funkcji po nazwach. [Raport](../tools/flow/report.ts) osobno sprawdza natywne krawędzie `ast / EXTRACTED`. Graphify niezależnie potwierdza pięć bezpośrednich wywołań, w tym obliczenie rabatu. Pozostałe wskazania wynikają z analizy TypeScript.

## Co się stanie po zmianie projektu

- Dodaj kolejną trasę jako wywołanie metody Fastify z literalną ścieżką i funkcją strzałkową bezpośrednio w pliku aplikacji. Uruchom `pnpm flow`, potem raport dla nowej trasy. W przypadku nowej operacji określ wymaganie w teście, niezależnie od wyniku analizatora.
- [Warunek przykładowego endpointu](../tools/flow/check.mjs) wymaga dwóch publicznych operacji w ustalonej kolejności oraz dwóch miejsc zapisu. Działa w `pnpm check`. Wymaganie jest jawne, a ścieżkę i numery wierszy wylicza analizator. Przy zatwierdzonej zmianie procesu zaktualizuj warunek i testy razem.
- `FLOW-001` oznacza brak jednej rozpoznanej trasy, `FLOW-002` problem kompilacji lub rozwiązywania źródeł, `FLOW-003` niepełny ślad, `FLOW-004` naruszenie wymagania przykładu. Dla niepełnej analizy sprawdź ręcznie miejsce przerwania. Przebudowa grafu z nierozwiązanym śladem kończy się błędem.
- Trasy budowane dynamicznie, rejestracja przez osobne pluginy, `api.route({...})`, złożone kontenery DI, nadpisywanie obiektów po utworzeniu, funkcje uruchamiane pośrednio przez biblioteki i surowy SQL wykraczają poza wzorce startera. Takie ścieżki mogą zostać pominięte. Przed ich użyciem rozbuduj rozpoznawanie oraz próby negatywne. Limit rozwijania wywołań to 18 poziomów i 120 kroków.
- Kontrola przepływu nie daje uprawnień do importowania prywatnego kodu. `pnpm impact` pozostaje lokalne dla modułu. `pnpm flow` pozwala zobaczyć obie strony granicy na potrzeby analizy.

[Dokumentacja Fastify](https://fastify.dev/docs/latest/Reference/Routes/) · [TypeScript Compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) · [Graphify](https://github.com/Graphify-Labs/graphify)
