# Limit 40% w zamówieniach

Klient dalej używa `POST /orders`, np. `{"orderId":"A","amountCents":1000,"discountPct":40}`. Fastify przekazuje poprawne dane do `Orders.place(input: OrderInput): Promise<PlacedOrder>`. `discountPct?: number` pozostaje opcjonalne. Wynik to HTTP 200 z należnością 600 centów i statusem `invoiced`. Przy 41% walidacja żądania daje 400 z `INVALID_ORDER` przed obsługą identyfikatora. Bez nowych interfejsów, zależności i eksportów.

## T1. Reguła modułu zamówień i testy domenowe (AC1, AC2, AC4, AC5)

W `packages/orders/tests/placeOrder.test.ts` najpierw sprawdzić, że 41%, 49% i 50% powodują `RangeError` bez wywołań zapisu i `Billing.issue`. Zachować odrzucanie ułamków, wartości ujemnych, niebezpiecznych liczb i nieskończoności. Zastąpić nieaktualne przypadki sukcesu przy 49–50% przykładami w nowym zakresie. Sprawdzić brak rabatu, 0%, 40%, jeden cent, maksimum int4, 101 centów przy 10% oraz połowę centa przy 2 centach i 25%. Zachować kontrolę kwot, kolejności operacji i powtórki po błędzie.

Po zaobserwowaniu błędów obu zestawów testów zmienić granicę i treść błędu w `packages/orders/src/domain/validateOrder.ts`. Właścicielem reguły jest `orders`. Walidacja pozostaje przed obliczeniem i zapisem. Bez zmian w obliczeniach i w `billing`.

## T2. Kontrakt HTTP i ponowienia (AC1, AC2, AC3, AC4, AC5)

Przed zmianami kodu rozszerzyć `tools/db/http.test.mjs` na jednorazowej bazie PostgreSQL. Potwierdzić statusy, pełne odpowiedzi, zawartość obu tabel przez własne role i kolejność faktycznych zapisów przez istniejący audyt.

- 40% daje 200. Powtórzyć przypadki kwot z T1. Dla 40,5%, 41%, 50%, 51% i błędnych typów oczekiwać 400 bez zapisów. Dwukrotnie odrzucić 41% z tym samym ID, przyjąć 40% dla tego ID, potem ponownie odrzucić 41%.
- Wyłącznie w bazie testowej przygotować przez administratora dwa dawne zamówienia z rabatem 50%, z fakturą i bez niej. Porównać rekordy i audyt przed próbami i po nich. Przy 50% ma być 400, przy 40% dla tych ID ma być 409, bez uzupełniania faktury.
- Zachować testy równoległych ponowień, zera i braku rabatu, rozbieżnej faktury oraz konfliktów 409 mimo identycznej należności. Przy 40% zarówno 103, jak i 104 centy dają 62 centy. Przy 1 cencie zarówno 39%, jak i 40% dają 1 cent.
- Zachować odmowy zapisu obu ról z błędem 500. Po nieudanym fakturowaniu sprawdzić, że ponowienie z 41% daje 400 i pozostawia tylko zamówienie, a po przywróceniu zapisu ponowienie pierwotnych dozwolonych danych uzupełnia tylko fakturę.

W `apps/api/src/app.ts` ustawić maksimum 40 w schemacie żądania. Pozostawić istniejące mapowanie błędów i wstrzykiwanie usług. W `README.md` oraz `docs/example.md` podać aktualny zakres, poprawny przykład i zachowanie ponowień. W `docs/native.md` odnieść dawny limit do wersji historycznej.

## Weryfikacja i wdrożenie

T1 i T2 stanowią jedną zmianę wydawaną razem. Przed poprawką i po niej uruchomić `pnpm exec vitest run packages/orders/tests` i `pnpm test:http`. Zaobserwować przyjmowanie rabatu ponad limit w obu warstwach, potem jego odrzucenie. Odróżnić przypadki regresji przechodzące już przed zmianą. Powtórzyć `pnpm flow POST /orders`, wykonać `pnpm check:fast`, `pnpm check:task` i po dodaniu zamierzonych plików do indeksu `pnpm factory prove order-discount-cap`.

Wydać razem API i moduł zamówień, unikając równoczesnej obsługi żądań przez wersje z różnymi limitami. Brak migracji i zmian uprawnień. Zakres w bazie pozostaje 0–50 dla historycznych danych. Dawnych faktur powyżej limitu nie da się uzupełnić przez ponowienie. Wycofanie całej wersji przywraca dopuszczanie rabatu do 50% bez przeliczania zapisów.
