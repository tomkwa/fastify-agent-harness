# Od żądania do zapisu

Zacznij od `pnpm card POST /orders`. Na jednej karcie są oczekiwania klienta, ślad bieżącego kodu i miejsca testów. Gdy diagnozujesz błąd, wybierz narzędzie według pytania.

| Pytanie | Narzędzie | Co można ustalić |
| --- | --- | --- |
| Jak ma się zachować aplikacja? | [Scenariusze zamówienia](features/orders.place.md) i `pnpm check:cards` | Oczekiwanie i powiązanie ID z testem. Istnienie testu nie przesądza o jego wyniku |
| Które ścieżki widzi API? | `pnpm check:routes` | Zgodność rejestracji Fastify z wykazem i zatwierdzonym kontraktem |
| Jaki kod może się wykonać? | `pnpm flow POST /orders --json` | Drzewo wywołań TypeScript z bieżących plików, także przed kompilacją do `dist` |
| Gdzie są pokrewne funkcje? | `pnpm graph:query "POST /orders"` po [konfiguracji](graphify.md) albo [MCP](graph-mcp.md) | Natywne połączenia grafu i osobne krawędzie wyliczone przez kompilator |
| Które zapisy faktycznie zaszły? | `pnpm test:http` | TCP, triggery audytowe w PostgreSQL oraz odczyt danych po żądaniu |

## Jak czytać ślad zamówienia

1. [Aplikacja](../apps/api/src/app.ts) składa moduły. [Wygenerowany rejestr](../apps/api/src/routes.generated.ts) przekazuje [trasie zamówienia](../apps/api/src/routes/orders/place.route.ts) wyłącznie `place`.
2. [Analizator](../tools/flow/analyze.ts) używa TypeScript Compiler API z warunkiem `harness-source`. Wiąże wywołanie z [kontraktem Orders](../packages/orders/src/contracts/Orders.ts) oraz właściwością obiektu zwróconego przez [fabrykę](../packages/orders/src/infrastructure/createOrders.ts). Podąża za argumentami konkretnych wywołań.
3. [placeOrder](../packages/orders/src/operations/place/execute.ts) waliduje, oblicza należność, uruchamia zapis i przekazuje należność do wystawienia faktury. [SQL Orders](../packages/orders/src/operations/place/postgres.ts) w razie konfliktu klucza pobiera dotychczasowe dane. [Decyzja o ponowieniu](../packages/orders/src/operations/place/decision.ts) należy do Orders.
4. [Billing](../packages/billing/src/infrastructure/createBilling.ts) udostępnia `issue`. [Operacja](../packages/billing/src/operations/issue/execute.ts) sprawdza poprawność faktury, [adapter](../packages/billing/src/operations/issue/postgres.ts) zapisuje ją we własnym schemacie. Oba adaptery mogą zakończyć się po udanym INSERT. Obecność SELECT w analizie nie oznacza odczytu w każdym wywołaniu.

W JSON `at` wskazuje użycie, `target` implementację, `contract` sygnaturę, `wiring` utworzenie obiektu, a `schemaAt` wybór schematu. `parent` to indeks kroku nadrzędnego od zera. Analizator śledzi łańcuch od wykonania zapytania do tabeli oraz `withSchema`. [Rozszerzenie grafu](../tools/flow/overlay.mjs) dodaje osobne krawędzie `flow_step` oznaczone `INFERRED`. [Raport](../tools/flow/report.ts) oddziela od nich połączenia `ast / EXTRACTED` potwierdzone przez Graphify.

## Co robić przy rozbieżności

- Po dodaniu trasy użyj [procedury dodawania operacji](operations.md). Wykaz sprawdza adres i metodę. [Test śladu](../tools/flow/check.mjs) pilnuje również publicznych wywołań i miejsc zapisu dla zamówienia. Obie kontrole są potrzebne.
- `FLOW-001` sygnalizuje brak jednoznacznego dopasowania, `FLOW-002` problem analizy źródeł, `FLOW-003` niepełny ślad, `FLOW-004` naruszenie wymagania przykładu. Ustal miejsce przerwania analizy, zanim uznasz brak SQL za potwierdzenie braku zapisów.
- Rejestracje dynamiczne, dowolne pluginy, `api.route({...})`, rozbudowane kontenery DI i surowy SQL wykraczają poza wzorce startera. Przed ich dopuszczeniem trzeba rozszerzyć analizę oraz próby negatywne. Kontrola uruchomionej aplikacji dotyczy testowanej konfiguracji. Automatyczny HEAD jest wyłączony. Jeśli dodasz go jawnie, musi wystąpić w wykazie. Przed wprowadzeniem wariantów zależnych od hosta lub wersji trzeba rozszerzyć klucz trasy.
- `pnpm flow` pokazuje obie strony granicy wyłącznie do analizy. Zależności dopuszczone przez projekt określa [polityka modułów](architecture.md).

[Dokumentacja Fastify](https://fastify.dev/docs/latest/Reference/Routes/) · [TypeScript Compiler API](https://github.com/microsoft/TypeScript/wiki/Using-the-Compiler-API) · [Graphify](https://github.com/Graphify-Labs/graphify)
