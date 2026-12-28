# Limit 40% w zamówieniach

> Archiwalny przykład. [Aktualny przebieg pracy](../../../backend/docs/rozmowa.md).

## Granica zmiany

Moduł `orders` odpowiada za próg, a Fastify odzwierciedla go w schemacie żądania, aby odrzucić błędne dane kodem 400. Bez zmian sygnatury `Orders.place(input: OrderInput): Promise<PlacedOrder>`, pola `discountPct?: number` ani publicznych eksportów. Tak wygląda wywołanie przez istniejący port.

```ts
await orders.place({ orderId: 'A', amountCents: 101, discountPct: 40 })
```

Wynik to `{ orderId: 'A', amountCents: 61, status: 'invoiced' }`. Port `Billing.issue` nadal przyjmuje wyłącznie identyfikator i 61 centów po zapisie zamówienia. Wywołujący nadal korzystają z tych samych typów, ale muszą obsłużyć odrzucenie dawnego przedziału 41–50%.

## Zadania i dowody

### T1. Walidacja w module zamówień (AC1, AC2, AC3, AC6)

- W `packages/orders/tests/placeOrder.test.ts` zacząć od testu „rejects 41 percent before saving or billing”. Wykazać, że `placeOrder` dziś akceptuje rabat. Sprawdzić RangeError i brak wywołań obu zależności dla 41–50% oraz zachować dotychczasowe błędne dane.
- Przenieść przypadki sukcesu z rabatami 49–50% na dozwolone wartości przy zachowaniu pokrycia. Sprawdzić kwotę pierwotną, rabat, kwotę wynikową, kolejność zapisu i faktury oraz odpowiedź. Przykłady (centy, procent, wynik) to (101, 40, 61), (1, 40, 1), (2, 25, 2), (102, 40, 61) i (2 147 483 647, 40, 1 288 490 188). Zachować przypadki braku rabatu oraz błędów zapisu i fakturowania.
- W `packages/orders/src/domain/validateOrder.ts` zmienić górną granicę oraz komunikat RangeError na 40. Przed zmianą i po niej uruchomić `pnpm exec vitest run packages/orders/tests/placeOrder.test.ts`.

### T2. Żądania i ponowienia przez API (AC1, AC2, AC3, AC4, AC5, AC6)

- W `tools/db/http.test.mjs` rozpocząć od testu zwracającego 400 `INVALID_ORDER` dla 41%. Po T1 stary schemat przepuści żądanie do modułu i spowoduje 500. Sprawdzić wszystkie wartości 41–50% dwukrotnie pod tym samym identyfikatorem, zachować przypadki złych typów, ułamków i wartości poza zakresem. Sprawdzić brak wpisów w obu tabelach i audycie.
- Przygotować w jednorazowej bazie po migracjach, przed założeniem wyzwalaczy audytu, dwa zamówienia z rabatem 50% (101 centów, należne 51), jedno z fakturą, drugie bez. Użyć administratora testowego i osobnych identyfikatorów. Powtórzyć każde bez zmian oraz z inną kwotą przy 50% i oczekiwać 400. Powtórzyć z 40% i oczekiwać 409 `ORDER_CONFLICT`. Przez `persisted` i audyt sprawdzić niezmienione dane oraz brak nowych wpisów. Dla dowodu odrzucenia przed SQL powtórzyć błędne żądanie przy tymczasowo odebranym SELECT i INSERT na orders.orders roli orders_app, przywracając je w finally. Potwierdzić w kodzie walidację Fastify przed wejściem do handlera.
- Zachować testy sukcesu i pokrycie zaokrągleń z T1. Sprawdzić dokładny JSON 200, zgodność kwot i kolejność pojedynczych zapisów jako `orders_app` i `billing_app` przez `checkWrites`. Zachować równoległe duplikaty oraz brak pola równoważny 0. Dla 101 i 102 przy 40% wynik to 61, dla 1 przy 40% i 39% wynik to 1. W obu parach drugie żądanie pod tym samym ID ma dać 409. Zachować konflikt z inną kwotą faktury i obecne próby odmowy zapisu przez każdą rolę, dokładny błąd 500 `INTERNAL_ERROR` i poprawne ponowienie bez duplikatów po przywróceniu dostępu.
- W `apps/api/src/app.ts` ustawić `discountPct.maximum` na 40. Przed zmianą i po niej uruchomić `pnpm test:http` z istniejącymi kontrolami negatywnymi. Następnie wykonać `pnpm flow POST /orders`, `pnpm check:fast`, `pnpm check:task` i po przygotowaniu zmian w indeksie `pnpm factory prove discount-cap`. W BUILD odróżnić wyniki przed i po poprawce od kontroli regresji przechodzących w obu wersjach.

## Migracja, wdrożenie i wycofanie

Bez migracji, zmian uprawnień produkcyjnych, adapterów, zaokrągleń i fakturowania. SQL nadal dopuszcza do 50% dla istniejących danych. Obie walidacje należy wydać razem i przełączyć ruch po wycofaniu starych instancji z obsługi nowych żądań. Sprawdzić na środowisku testowym 40% → 200 i 41% → 400 oraz obserwować po wdrożeniu błędy 400 i 500. Stare niepełne zamówienia z rabatem ponad 40% nie odzyskają faktury przez ponowienie. Powrót do poprzedniego wydania przywróci akceptację do 50% bez odtwarzania danych.
