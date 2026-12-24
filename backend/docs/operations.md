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
| `decision.ts` lub `postgres.ts` obok `execute.ts` | Dodaj wyłącznie przy potrzebie odrębnej decyzji lub zapytania do własnego schematu | Funkcja SQL zwraca stan. Decyzję biznesową podejmuje moduł. Nie importuj wnętrza innej operacji |
| `infrastructure/create*.ts` | Powiąż metodę z operacją i potrzebnymi portami | Fabryka zwraca jawny obiekt. Metoda jest funkcją strzałkową, np. `place: (input) => placeOrder(input, save, issue)` |
| `apps/api/src/routes/<owner>/<method>.route.ts` | Według [przykładu](../apps/api/src/routes/orders/place.route.ts) wyeksportuj funkcję `register<Owner><Method>`, np. `registerOrdersPlace`. W środku umieść jedno wywołanie `api.post` lub odpowiednika z literalną ścieżką, opcjami i funkcją strzałkową. Zadeklaruj schemat i obsługę błędów. Dla ścisłej kontroli całkowitych liczb JSON jak w wycenie ustaw `config: { exactIntegers: true }`. Gdy ID jest częścią ścieżki, ustaw `routerOptions.maxParamLength`, bo Fastify domyślnie odrzuca segment dłuższy niż 100 jednostek UTF-16. ID zamówienia ma do 128 znaków, a emoji liczy się podwójnie, więc potrzeba co najmniej 256. Zdekodowane ID ze znakiem NUL (w ścieżce to `%00`) obsłuż według uzgodnionego kontraktu, zanim trafi do PostgreSQL. Inaczej klient dostanie 500 | Handler wywołuje metodę właściciela. Przyjmij tylko `Pick<Orders, 'place'>` lub odpowiednik, bez fabryki, URL bazy i innych metod |
| [Kontrakt tras](../tools/routes/public.json) | Zadeklaruj zatwierdzone metodę, adres, kolejność wywołań publicznych, miejsca zapisu oraz tryb dostępu | Przy obliczeniu bez I/O użyj `"access": "pure"` i `"writes": []`. Uzgodnij zmianę z recenzentem |
| `docs/features/<owner>.<method>.md` | Opisz scenariusze z perspektywy klienta, metodę i ścieżkę w pojedynczym znaczniku kodu, np. `POST /orders` | Każdy identyfikator z pierwszej kolumny tabeli, np. `ORD-01`, rozpoczyna dokładnie jeden literalny tytuł `t.test` w [zestawie HTTP](../tools/db/http.test.mjs). Zachowaj testy zatwierdzone w CASES |

Tryb `pure` ogranicza powiązanie w fabryce do `(input) => compute(input)`. Funkcja z `execute.ts` nie dostaje portu SQL, callbacku ani innego serwisu. Tryb `read` zezwala na odczyt. W `write` kontrakt podaje oczekiwane miejsca zapisu. Sprawdź testem skutki również w gałęzi obsługi błędu.

Uruchom `pnpm routes:generate` i obejrzyj różnicę w `apps/api/src/routes.generated.ts`. Ten plik powstaje z deklaracji tras. Jeśli to pierwszy endpoint danego właściciela, porównaj nową sygnaturę `registerRoutes` z jej wywołaniem w [app.ts](../apps/api/src/app.ts). Przekaż serwisy w kolejności z sygnatury. Zatwierdzony kontrakt przechowujemy osobno, żeby przypadkowe przemianowanie adresu nadal zostało zauważone. Nie nadpisuj go mechanicznie wynikiem z uruchomionego API.

## Weryfikacja i wycofanie zmiany

Po każdym zadaniu trybu high sprawdź wskazany test przez [`pnpm factory slice <id> T1 http 'pełny tytuł'`](slice-evidence.md), podstawiając właściwy numer zadania i tytuł z Proof. Porównaj kartę nowej trasy z założeniami. Przy niedostępnym grafie kieruj się śladem z TypeScript i kodem. Gdy ekstraktor jest zainstalowany, odśwież go przez `pnpm graph:refresh`.

- `pnpm check:routes`, `pnpm check:flow` i `pnpm check:cards` sprawdzają odpowiednio wykaz tras, ślad i powiązania z testami. `pnpm test:http` potwierdza skutek na rzeczywistym serwerze i bazie.
- Przed recenzją BUILD wykonaj `pnpm check:task` i `pnpm factory prove <id>`. Uwzględnij nowy plik trasy, rejestr, kontrakt, dokumentację i testy w indeksie. W PR opisz wpływ na klienta oraz dane.
- Przed publikacją zaplanuj wycofanie. Przy nowej trasie bez zmian danych wycofaj wywołania klienta i przywróć razem zgodną wersję aplikacji, rejestru, kontraktu i testów. Gdy zapisy już powstały, osobno rozstrzygnij ich zachowanie oraz zgodność ze starszym czytnikiem.

## Kiedy powstaje moduł

Nowego właściciela wydziel po uzasadnieniu jego odpowiedzialności, granicy transakcji i praw do danych. Uzgodnij zależności w [rejestrze modułów](../tools/architecture/modules.json). Przejdź przez [procedurę](../.agents/skills/create-module/SKILL.md) i [listę integracji](architecture.md#rozbudowa-projektu). Dodaj test zachowania nowej operacji. Sprawdź migrację i uruchom `pnpm test:db`, które obejmie dostęp loginu aplikacji do własnych tabel i odmowy odczytu przez inne loginy.
