# Jak dodać operację HTTP

Najpierw ustal właściciela decyzji. Kolejny sposób użycia tej samej reguły zwykle należy do istniejącego modułu. Otwórz [mapę](../ARCHITECTURE.md) i sprawdź najbliższą działającą operację.

```sh
pnpm card POST /orders
pnpm brief orders place billing
pnpm flow POST /orders --json
```

## Przed edycją

[Factory](factory-loop.md) prowadzi zadanie od pomysłu do PR. Dla każdej operacji podaj wejście, wynik, skutki uboczne i sytuację, która obaliłaby błędną implementację. Określ, czy operacja potrzebuje zapisu, odczytu czy wyłącznie obliczeń. Brak zapisu sprawdzaj również przy poprawnej odpowiedzi HTTP.

Dla istniejącej trasy agent zapisuje kontekst przed recenzją SPEC. Dla nowej trasy opisuje kontrakt i odwołuje się do działającego przykładu. Użytkownik zatwierdza w czacie SPEC. PLAN zatwierdza recenzent. Przy publicznym kontrakcie lub pieniądzach wybierz [tryb high](high-risk.md). Przy nowej operacji HTTP wskaż w PLAN [test powiązany z każdym zadaniem](slice-evidence.md). Po akceptacji planu zacznij od testów CASES i ich niezależnego review. Kod produkcyjny powstaje w BUILD.

## W trakcie wdrożenia

| Miejsce | Co zmienić | Czego pilnować |
| --- | --- | --- |
| `packages/<owner>/src/contracts/` | Dodaj metodę do publicznego interfejsu. [Generator](../tools/routes/registry.mjs) oczekuje, że właściciel tras eksportuje dokładnie jeden typ serwisu o nazwie zaczynającej się wielką literą | Klient zna tylko dane wejścia i wyniku |
| `operations/<method>/execute.ts` wewnątrz `src` | Dodaj nazwaną funkcję operacji. Wspólną regułę pobierz z własnej domeny | Przekaż wyłącznie potrzebne funkcje. Czyste obliczenie przyjmuje same dane |
| `decision.ts` lub `postgres.ts` obok `execute.ts` | Dodaj wyłącznie przy potrzebie odrębnej decyzji lub zapytania do własnego schematu | Zapytanie dostaje `tx`. Decyzję biznesową podejmuje moduł. Nie importuj wnętrza innej operacji |
| `infrastructure/create*.ts` | Powiąż metodę z operacją i potrzebnymi portami | Fabryka zwraca jawny obiekt. Metoda jest funkcją strzałkową, jak `note` [niżej](#operacja-która-zapisuje) |
| `apps/api/src/routes/<owner>/<method>.route.ts` | Według [przykładu](../apps/api/src/routes/orders/place.route.ts) wyeksportuj funkcję `register<Owner><Method>`, np. `registerOrdersPlace`. W środku umieść jedno wywołanie `api.post` lub odpowiednika z literalną ścieżką, opcjami i funkcją strzałkową. Zadeklaruj schemat i obsługę błędów. Pole `type: 'integer'` w treści samo włącza ścisłą kontrolę liczb całkowitych. ID w ścieżce ma do 256 jednostek UTF-16 (`maxParamLength`), a emoji liczy się podwójnie. Zdekodowane ID ze znakiem NUL (`%00`) odrzuca schemat, inaczej klient dostanie 500 | Handler wywołuje metodę właściciela. Przyjmij tylko `Pick<Orders, 'place'>` lub odpowiednik, bez fabryki, URL bazy i innych metod |
| [Kontrakt tras](../tools/routes/public.json) | Zadeklaruj zatwierdzone metodę, adres, kolejność wywołań publicznych, miejsca zapisu oraz tryb dostępu. Przy zapisie dodaj `example`: dwie różne poprawne treści i, dla zmiany, SQL przykładowego dokumentu | Na każdej takiej trasie same ruszają [wspólne wypadki](../tools/db/accidents.test.mjs). Przy obliczeniu bez I/O użyj `"access": "pure"` i `"writes": []`. Uzgodnij zmianę z recenzentem |
| `docs/features/<owner>.<method>.md` | Opisz scenariusze z perspektywy klienta, metodę i ścieżkę w pojedynczym znaczniku kodu, np. `POST /orders` | Każdy identyfikator z pierwszej kolumny tabeli, np. `ORD-01`, rozpoczyna dokładnie jeden literalny tytuł `t.test` w [zestawie HTTP](../tools/db/http.test.mjs). Zachowaj testy zatwierdzone w CASES |

### Operacja, która zapisuje

Moduł nie ma połączenia z bazą. Czyta i zapisuje tylko przez [`@app/documents`](../packages/documents/src/documents.ts): `open`, `create`, `save`. Tak powstała notatka do zamówienia:

```sql
SELECT documents.is_module('orders');               -- raz w module
SELECT documents.is_document('orders.orders');      -- raz na tabelę
GRANT UPDATE (note) ON orders.orders TO orders_app; -- i ta sama linia w tools/db/test.mjs
```

```ts
const orders = documents.document('orders', readOrder); // look: wszystko, na podstawie czego człowiek decyduje
note: (input) =>
  noteOrder(input, (note) =>
    orders.save(input.orderId, input, 'note', note, ({ tx }) => writeNote(tx, input.orderId, note)),
  ),
```

Do tego reguła `validateNote`, zapytanie `writeNote`, [trasa](../apps/api/src/routes/orders/note.route.ts) z `changeHeaders` i wpis nowej migracji w `db/compose-init.sql`. `write` dostaje `{ tx, doc, later }`: `doc` to dokument z `look`, taki jaki jest teraz, pod blokadą. Na nim oprzyj regułę, np. ile zostało do zwrotu. Trasa, która tworzy dokument, używa `createHeaders`. Resztę robi wspólny kod: rozpoznaje powtórkę po `Idempotency-Key`, odrzuca stary ekran po `If-Match` i ustawia zapisy jednego dokumentu w kolejce. `input` podany do `save` musi zawierać wszystko, od czego zależy zapis.

| Potrzebujesz | Napisz |
| --- | --- |
| Tabela z częścią dokumentu | `SELECT documents.is_part('shop.refunds', 'shop.orders', 'order_id')` |
| Pole, które zmienia się samo, np. stan magazynu | `is_document('shop.products', live => '{stock}')`. Jego zmiana nie unieważnia ekranu, który go nie zapisuje |
| Tabela, której nikt nie edytuje | `is_no_document('shop.rates', 'powód')` |
| Drugi dokument w tym samym zapisie | `orders.with({ product: products.at(id) }).save(…, ({ tx, others }) => …)`. Regułę oprzyj na `others.product`: to jego stan pod blokadą |
| Zapis w innym module, płatność, e-mail | `await later('issueInvoice', {…})` w `write` i funkcja o tej nazwie w `openDocuments`. Rusza po zapisie, ponawiana w tle pod stałym numerem, który odbiorca musi rozpoznać. Stan (`waiting`, `done`, `stuck`) jest w polu `effects` odczytanego dokumentu, [przykład](../packages/orders/src/domain/viewOrder.ts) |
| Zewnętrzny operator | Funkcję, która go woła, napisz w `apps/api/src` i podaj przez `buildApi` do fabryki modułu, a stamtąd do `openDocuments`. Moduł sam nie łączy się z siecią |

Tryb `pure` ogranicza powiązanie w fabryce do `(input) => compute(input)`. Funkcja z `execute.ts` nie dostaje portu SQL, callbacku ani innego serwisu. Tryb `read` zezwala na odczyt. W `write` kontrakt podaje oczekiwane miejsca zapisu.

Uruchom `pnpm routes:generate` i obejrzyj różnicę w `apps/api/src/routes.generated.ts`. Ten plik powstaje z deklaracji tras. Jeśli to pierwszy endpoint danego właściciela, porównaj nową sygnaturę `registerRoutes` z jej wywołaniem w [app.ts](../apps/api/src/app.ts). Przekaż serwisy w kolejności z sygnatury. Kontraktu nie nadpisuj mechanicznie wynikiem z uruchomionego API.

## Weryfikacja i wycofanie zmiany

Po każdym zadaniu trybu high sprawdź wskazany test przez [`pnpm factory slice <id> T1 http 'pełny tytuł'`](slice-evidence.md), podstawiając właściwy numer zadania i tytuł z Proof. Porównaj kartę nowej trasy z założeniami.

- `pnpm check:routes`, `pnpm check:flow` i `pnpm check:cards` sprawdzają odpowiednio wykaz tras, ślad i powiązania z testami. `pnpm test:http` potwierdza skutek na rzeczywistym serwerze i bazie.
- Przed recenzją BUILD wykonaj `pnpm check:task` i `pnpm factory prove <id>`. Uwzględnij nowy plik trasy, rejestr, kontrakt, dokumentację i testy w indeksie. W PR opisz wpływ na klienta oraz dane.
- Przed publikacją zaplanuj wycofanie. Gdy zapisy już powstały, osobno rozstrzygnij ich zachowanie oraz zgodność ze starszą wersją.

## Kiedy powstaje moduł

Nowego właściciela wydziel po uzasadnieniu jego odpowiedzialności, granicy transakcji i praw do danych. Uzgodnij zależności w [rejestrze modułów](../tools/architecture/modules.json). Przejdź przez [procedurę](../.agents/skills/create-module/SKILL.md) i [listę integracji](architecture.md#rozbudowa-projektu).
