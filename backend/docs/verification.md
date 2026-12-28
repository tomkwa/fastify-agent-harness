# Weryfikacja startera

[Historyczne wyniki pilotażu](pilot.md) opisują pracę w [trybie high](high-risk.md). Uruchomienia lokalne wykonuj po instalacji zależności, na zwykłym koncie systemowym z możliwością uruchomienia tymczasowego PostgreSQL.

| Polecenie | Co sprawdza |
| --- | --- |
| `pnpm test:factory` | Etapy, odpowiedzi recenzentów, decyzje w czacie, stan Git i gotowość do PR w repozytoriach testowych |
| `pnpm test:hooks` | Lokalne reakcje na wybrane zdarzenia klientów i Git |
| `pnpm check:routes` | Aktualność rejestru oraz zgodność adresów i wywołań z kontraktem HTTP |
| `pnpm check:cards` | Obecność kart i powiązanie ID z tytułami testów |
| `pnpm test:http` | Testy HTTP na tymczasowym PostgreSQL. Każde ID scenariusza z kart musi wykonać się i przejść dokładnie raz |
| `pnpm factory:demo` | [Dodanie obsługi rabatów](../examples/order-discounts/REPORT.md) w kopii. Osiem etapów, dziesięć symulowanych recenzji i dwie symulowane zgody. Rzeczywiste testy jednostkowe, HTTP i PostgreSQL dla przykładu |
| `pnpm verify` | Pełna kontrola bieżącego startera, w tym testy narzędzi projektu, bazy, HTTP i mutacje. Poza zakresem są demo i integracja z natywnym Graphify |
| `pnpm test:graph:live` | Osobne sprawdzenie ekstraktora, obserwacji zmian i MCP po `pnpm graph:setup` |

Dla aktywnego zadania użyj `pnpm factory prove <id>`, żeby powiązać pełną weryfikację z zawartością indeksu Git poza `.features/`. Samodzielne `pnpm verify` nie zapisuje takiego potwierdzenia. Tuż przed uruchomieniem `verify` polecenie `prove` unieważnia stary wynik. Po błędzie lub przerwaniu ponów `prove`.

W kontroli HTTP używaj zwykłego `await t.test(...)` z dosłownym tytułem. Pełny przebieg porównuje nazwę i położenie zarejestrowanego podtestu z deklaracją w źródle. Pominięcie lub TODO powoduje błąd `[MAP]` także w teście HTTP bez ID scenariusza. Przy błędzie raportu w Factory uruchom `pnpm test:http` bez niestandardowego reportera w NODE_OPTIONS, aby zobaczyć szczegóły.

## Siła testów

- `pnpm check:lint` sprawdza [pliki Vitest](../oxlint.config.ts). Zgłasza m.in. brak rozpoznanej asercji, warunkowe lub samodzielne `expect`, pominięte i zakomentowane testy, TODO, powtarzające się tytuły oraz zakazane metody, np. `toBeTruthy` i `toMatchSnapshot`. Lint nie rozpozna, że oczekiwaną kwotę obliczył kod poddawany testowi. [Recenzent](review.md) wyprowadza ją z zatwierdzonego kryterium akceptacji.
- `pnpm test:mutation` wymaga łącznego wyniku co najmniej 80% dla [domeny, plików execute i decision oraz walidatora liczb JSON](../stryker.config.json). Mierzy zawsze wszystko od nowa, tak samo jak w CI, bo zapamiętany wynik potrafi ukryć za słaby test.
- Potem `pnpm check:survivors` czyta `reports/mutation/mutation.json`. Nawet jeden wynik `Survived` dla mutacji logiki powoduje błąd `[TEST-001]`. [Skrypt](../tools/harness/survivors.mjs) pomija tylko mutacje literału tekstowego na początku wywołania `new Error`, `new TypeError` lub `new RangeError`. Zmiana tekstu statusu nadal się liczy. Dla `NoCoverage` skrypt wypisuje `NOTE`. Sprawdź, który test HTTP wykonuje ten kod. Stryker uruchamia tylko Vitest. Pakiet, którego reguł nie wykonuje żaden test jednostkowy, daje błąd `[TEST-002]`.

## Co sprawdzają pozostałe kontrole

`pnpm test:db` sprawdza odmowy PostgreSQL i [efektywne uprawnienia do tabel i kolumn](database.md#jak-odczytać-wynik-testu). [Hook pre-push](hooks.md#pierwsze-uruchomienie) uruchamia `pnpm check` dla wysyłanego commitu. Ten zestaw obejmuje lint i Vitest. Pełne testy HTTP, uprawnień i mutacji wykonują `pnpm verify` oraz [zadanie CI verify](../README.md#ochrona-zmian-na-githubie).

## Materiały z wcześniejszych wydań

[Kontrola obliczeń i przykłady regresji](review.md) · [Próby uruchomienia z czatu](chat.md) · [Log pnpm verify i Graphify](chat-verify.txt) · [Próby z jawnym wywołaniem /factory](native.md) · [Log pnpm verify](native-verify.txt).

Historyczne wyniki dotyczą ówczesnego kodu. W szczególności dawne opisy siedmioetapowego demo odnoszą się do poprzedniego mechanizmu.

## Archiwalna weryfikacja wersji bazowej

Poniższy zapis do końca strony pochodzi z pierwszego startera Fastify sprzed rabatów i /factory. Ścieżki i wyniki dotyczą tamtej wersji. Linki do kodu prowadzą do dzisiejszych odpowiedników. Wróć do [aktualnych kontroli](#weryfikacja-startera).

Weryfikacja obejmowała rozpakowanie archiwum do nowego katalogu, utworzenie repozytorium Git oraz instalację z zamrożonym lockfile. Wykonano demo z bazą, generowanie kontekstu dla trasy, testy jednostkowe i pełne sprawdzenie przez `pnpm verify` oraz oddzielne testy `pnpm test:graph:live`. Lista testów oraz ich czasy są w [zapisie przebiegu](test-run.txt).

**Środowisko** Linux x86-64, Node 24.24.0, pnpm 11.25.0, Fastify 5.12.10, TypeScript 6.0.3, PostgreSQL 18.7, uv 0.13.15, Python 3.12.16 oraz graphifyy 0.9.131. Zależności instalowano z uwzględnieniem lokalnego magazynu pnpm.

| Zakres | Wynik | Co potwierdza |
| --- | ---: | --- |
| Vitest | 24/24 | Kwoty graniczne, brak identyfikatora, konflikty i propagacja awarii |
| Testy kodu, reguł i wariantów negatywnych | 55/55 | Poprawny projekt przechodzi, naruszenia zwracają oczekiwane identyfikatory lub błędy |
| Testy kontraktów hooków i Git | 9/9 | Zdarzenia edycji i końca tury, limit ponowień, obsługa ścieżek, commit i pre-push |
| Kontekst przed edycją | 11/11 | 5 przypadków generatora, 6 sprawdzeń komend hooków Codex i Claude Code |
| Obsługa grafu w Node | 11/11 | Pierwszeństwo powiązanego testu, izolacja modułów, integralność, świeżość i kontekst hooka bez zewnętrznych programów |
| Śledzenie z użyciem kompilatora | 6/6 | Kontrakty, fabryki, oba hooki, zmiana trasy i tabeli, zerwanie wstrzyknięcia oraz brak wywołania |
| Fastify i PostgreSQL | 10/10 | Grupa HTTP i 7 podtestów, do tego 2 celowo uszkodzone warianty, które musiały wywołać konkretny błąd testu |
| Integracja Graphify | 6/6 | Dwie ścieżki od Fastify do SQL. Rzeczywista ekstrakcja, zapytanie CLI, odbudowa po zmianie oraz testy MCP przez stdio |
| SQLSTATE 42501 | 26/26 | Każdy z dwóch loginów otrzymał dokładnie 13 oczekiwanych odmów |
| StrykerJS | 59/59 | Wszystkie wygenerowane mutacje w czterech plikach domeny i aplikacji zostały wykryte |

W `pnpm test:harness` mieszczą się 92 testy, w tym 6 testów kompilatora, 11 grafu i 11 kontekstu przed edycją. PostgreSQL, HTTP, mutacje i integrację Graphify uruchomiono osobno. Wyników nie sumujemy.

## Czy agent rzeczywiście widzi cały przepływ

**Próba z ograniczonym kontekstem.** Agent w nowym wątku bez historii dostał wyłącznie [JSON zwrócony przez hook](flow-context.json). Nie mógł przeglądać repozytorium. Wskazał poprawnie wejście w `app.ts:77`, obie fabryki, publiczne operacje, oba walidatory oraz funkcje `save` i `record`. Zlokalizował INSERT zamówienia w `createOrders.ts:23`, a faktury w `createBilling.ts:19`. Odróżnił możliwe miejsca zapytań od potwierdzenia ich wykonania.

**Próba z repozytorium.** Drugi agent w nowym wątku otrzymał pytanie o działanie i awarię `POST /orders`. Korzystał z instrukcji projektu, bez README i dokumentacji opisującej rozwiązanie. Sam uruchomił `pnpm flow`, `pnpm flow POST /orders`, sprawdził wskazane źródła, migracje i testy, wykonał `pnpm graph:query "POST /orders"` oraz `pnpm test:http`. Potwierdził 13 węzłów ścieżki, kolejność zapisów, odczyt po konflikcie i uzupełnienie brakującej faktury po powtórzeniu żądania. Próbę przeprowadzono przed korektą zamykania bezczynnych połączeń w trybie dev. Po tej korekcie ponownie wykonano próbę z samym JSON-em oraz wszystkie testy.

Te próby potwierdzają działanie dla przykładowego endpointu. Nie są pomiarem skuteczności różnych modeli. Hooki Codex i Claude Code sprawdzono przez rzeczywiste komendy z plików konfiguracji i symulowane zdarzenia. W Cursor przygotowanie przed edycją wynika z reguły projektu.

## Co zapisał PostgreSQL

Podczas [testu HTTP](../tools/db/http.test.mjs) klient połączył się przez TCP na localhost z losowym portem. Testowe triggery rejestrowały `session_user`, tabelę, identyfikator i kwotę. Odczyty wykonano następnie oddzielnie na obu loginach. Dla HTTP 200 w logu znalazły się kolejno

| Kolejność | Login | Tabela | ID | Kwota w centach |
| ---: | --- | --- | --- | ---: |
| 1 | orders_app | orders.orders | http-001 | 12990 |
| 2 | billing_app | billing.invoices | http-001 | 12990 |

Odebranie INSERT roli orders_app dało HTTP 500 i brak obu rekordów. Odebranie INSERT roli billing_app dało 500 i pozostawiło zamówienie bez faktury. Po przywróceniu grantu ponowienie dało 200, jeden rekord zamówienia i jedną fakturę. Testy obejmują równoczesne żądania, sprzeczną kwotę, niewłaściwy typ treści, zbyt duże ciało i błędy walidacji.

[Dwa warianty negatywne](../tools/db/http-negative.test.mjs) zmieniają kod w pamięci osobnego procesu testowego. Pierwszy odwraca kolejność zapisów, drugi usuwa wywołanie billing. Oba zwracały 200 ze statusem `invoiced`. Wymagano, aby audyt wykrył dokładnie zamienioną kolejność lub brak faktury. Przypadkowe zakończenie procesu błędem nie zalicza testu. Triggery istnieją jedynie w testowej bazie.

## Odtworzenie grafu

Przed instalacją narzędzi Pythona `pnpm flow POST /orders` zadziałało bez `dist` i odczytało graf startowy. Po `pnpm graph:setup` i kolejnym `pnpm graph:refresh` plik lokalny był identyczny bajt po bajcie z kopią w ZIP-ie na testowanej platformie. Graf zawierał 15 plików TS, 64 węzły i 112 relacji. Natywne polecenie `path` znalazło obie drogi do SQL. Przez stdio MCP przetestowano negocjację protokołu, listę narzędzi, `graph_stats`, `affected`, `shortest_path` do faktury oraz `query_graph` dla całej trasy. Start ze starym indeksem został odrzucony.

W niezależnej kopii podmieniono ścieżkę endpointu i nazwę tabeli. Kompilator wskazał zmienione źródła i odrzucił stary graf. Po podstawieniu obiektu o tej samej nazwie metody bez prawidłowej fabryki zwrócił niepełny ślad. Usunięcie wywołania fakturowania uruchomiło błąd `FLOW-004`. [Zakres analizatora](flow.md).

## Próby obejścia zabezpieczeń

| Zmiana w odizolowanej kopii | Oczekiwany sygnał |
| --- | --- |
| Załadowanie prywatnego podkatalogu z zainstalowanego pakietu przez Node | `ERR_PACKAGE_PATH_NOT_EXPORTED` |
| Import względny do sąsiada, prywatny typ, także przez `import(...).Type` | `ARCH-001` |
| Odwrotna krawędź w niezależnym pliku bez cyklu plikowego | `ARCH-003` z opisem rzeczywistego cyklu modułów |
| Cykl wewnątrz jednego pakietu | `ARCH-003-file-cycle` |
| Import adaptera z domeny lub aplikacji | `ARCH-005-domain`, `ARCH-006-application` |
| Reeksport z aliasem, eksport gwiazdkowy, dodanie podścieżki w package.json | `ARCH-009` |
| Dynamiczny import, nazwa składana podczas działania, CommonJS | `ARCH-011` |
| Dodanie niezarejestrowanego modułu shared lub pliku JS poza klasyfikacją | `ARCH-008` |
| Wyłączenie strict, podmiana paths | `HARNESS-001` |
| Odwołanie do bazy poza infrastrukturą, próba odczytu sekretów | `ARCH-010`, `ARCH-012` |
| Zła rola właściciela w migracji | `DB-002` |
| Puste przechwycenie błędu, ukrycie odrzucenia Promise, ciche podstawienie zera | `QUALITY-003`, `QUALITY-004` |
| Pominięte Promise, zbędny fallback, jawne any, podwójne rzutowanie | Konkretne reguły Oxlint i lokalny plugin |
| Wyeksportowany helper używany wyłącznie przez testy | Zwykły Knip przechodzi, tryb produkcyjny odrzuca wariant |
| Skopiowanie adaptera do kolejnego pliku | JSCPD zwraca błąd, raport JSON zawiera klon |
| Rozbieżne kopie skilla | `check:skills` wykrywa różnicę |
| Zastąpienie testów orders pojedynczym przypadkiem pozytywnym | Vitest przechodzi, Stryker wykrywa surviving mutants i zatrzymuje przebieg poniżej progu 80% |
| Nadanie USAGE do obcego schematu lub samego SELECT do obcej tabeli | W dwóch osobnych przebiegach test ACL odrzuca błędne granty |

[Implementacja testów](../tools/harness/boundaries.test.mjs) wymaga odpowiedniego sygnału porażki. Awaria wykonania procesu, brak komendy lub błędna składnia SQL nie liczą się jako skuteczna blokada. Testy z uszkodzonym kodem pracują na kopiach tymczasowych.

## Integracja i ograniczenia

- Dwa równoległe uruchomienia przykładu i kolejne ponowienie pozostawiły po jednym rekordzie w obu tabelach. Sprzeczne kwoty spowodowały błędy po obu stronach. Nowa tabela i sekwencja odziedziczyły zaplanowane granty.
- Testy Git wykorzystują prawdziwe lokalne repozytorium, Git, Lefthook i Oxlint. Adaptery agentów otrzymują przykładowy JSON na stdin. Wersja z briefem sprawdza komendy UserPromptSubmit z konfiguracji projektowej. W Cursor przygotowanie przed edycją jest regułą projektu.
- Nie wykonano interaktywnej sesji w programach agentowych. Testy nie potwierdzają zaufania użytkownika, widoczności interfejsu ani tego, czy dany model zawsze sam naprawi błąd.
- YAML dla GitHub Actions i Compose został odczytany przez parser. Testy uruchomiono lokalnie. Workflow nie został wysłany do GitHuba, a wariantu Docker Compose nie uruchamiano. Użyty w testach PostgreSQL to rzeczywisty serwer dostarczany przez pakiet embedded-postgres.
- Wynik 100% mutacji dotyczy `validateOrder`, `validateInvoice`, `placeOrder` i `issueInvoice`. Nie obejmuje adapterów bazodanowych, narzędzi ani wszystkich możliwych błędów biznesowych.
