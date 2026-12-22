# Od pytania w koszyku do lokalnego PR

> Archiwum pilotażu wyceny sprzed v2. Liczby i ścieżki dotyczą wersji z [pakietu Git](price-preview.bundle). Zobacz [aktualny starter](../README.md) i [bieżące wyniki](../WYDANIE-V2.md).

**Czy da się pokazać cenę po rabacie bez utworzenia zamówienia?** Dla 45 centów przy 30% należność wynosi 32 centy. Kupując, klient ponownie wysyła 45 i 30% oraz nowe ID. Wycena nie rezerwuje kwoty ani uprawnień.

W katalogu [backend](../backend/README.md) jest gotowa wersja z wyceną. Ten katalog zawiera wyłącznie dowody z osobnego pilota. Nie trzeba importować jego historii, uruchamiać modelu, zakładać konta ani publikować PR, aby sprawdzić wynik.

## Co rzeczywiście uruchomiono

Próba objęła lokalny silnik Factory, oddzielne sesje recenzentów, pracę w Git, serwer Fastify, rzeczywiste tymczasowe klastry PostgreSQL, ekstrakcję Graphify oraz narzędzia CI. Pilot ma osiem etapów, bo publiczny kontrakt i pieniądze kwalifikują się do trybu high. Zobacz [werdykty po kolei](rounds.md) i [gotowy PR](PR.md).

**Granice próby.** Odpowiedzi użytkownika na SPEC i PLAN zostały zasymulowane w odizolowanym projekcie i oznaczone jako DEMO. Przy każdym z tych dwóch etapów odrzucono nieaktualny identyfikator decyzji. W normalnej pracy są wymagane dwie osobne zgody w głównym czacie. Testy nie potwierdzają działania interfejsu T3 Code, sesji Claude Code ani zdalnego GitHub Actions. Publikację przetestowano na lokalnym serwerze Git z testowym odpowiednikiem API GitHub. Nie wykonano zewnętrznego push, PR ani merge.

| Etap | Co sprawdzono |
| --- | --- |
| [IDEA](stages/IDEA.md) i [REFINE](stages/REFINE.md) | Potrzeba klienta, alternatywy, zakres gwarancji. Osobna operacja bez dostępu do zapisu wygrywa z flagą w zakupie |
| [SPEC](stages/SPEC.md) | Przykłady kwot, błędy wejścia, brak efektów i zgodność z zakupem. [Kontrola pierwszej decyzji](evidence/spec-fixture.json) |
| [PLAN](stages/PLAN.md) | Zależności i tabela danych wejściowych, rezultatu i stanu dla AC1–AC4. Jeden pionowy zakres T1. [Kontrola drugiej decyzji](evidence/plan-fixture.json) |
| [CASES](stages/CASES.md) | [RED](stages/red.json) w wersji bez podglądu. Dwie porażki jednostkowe przy 49 przejściach i cztery porażki HTTP przy 20 przejściach. Po ponownym otwarciu CASES uruchomiono łatkę testów na bazie w osobnej kopii Git |
| [BUILD](stages/BUILD.md) | Zmiana w Orders, trasa, karta i rejestr. [Odrzucenie innego tytułu mimo poprawnego testu](evidence/wrong-green.txt). Właściwy [GREEN dla T1](stages/slices.json) i [pełny dowód](stages/proof.json) |
| [REVIEW](stages/REVIEW.md) | Utrata dokładności JSON i brak kontroli przekazywania wyniku do HTTP. [Porównanie po poprawce](stages/REVIEW.reply.md). Nowe testy ponownie przeszły review |
| [PR](PR.md) | Sprawdzenie z kodem weryfikatora z gałęzi bazowej w osobnym worktree. [Wynik CI](ci.json). [Ponowienie lokalnej publikacji](local-pr.json) z tym samym SHA i bez drugiego PR |

## Co widzi agent

Porównaj [kartę podglądu](evidence/quote-card.md) z [kartą zakupu](evidence/place-card.md). Obie korzystają z reguły w Orders. Podgląd nie ma portu bazy i nie wywołuje Billing. Przy zakupie występują dwa oddzielne zapisy. Po błędzie faktury ponowienie tych samych danych z tym samym ID dokończy proces. [Ślad wyceny](evidence/quote-trace.json) i [ślad zakupu](evidence/place-trace.json) opisują możliwe ścieżki z TypeScript. Rzeczywiste skutki potwierdzają testy HTTP. [Próba z nowym agentem](agent.md) sprawdza odnajdywanie właściwego kodu.

## Jak obalaliśmy błędne implementacje

| Podstawiona usterka | Obserwacja |
| --- | --- |
| Podgląd wykonuje zakup i zwraca prawidłowy JSON | Kod się kompiluje. ROUTE-002 oraz porównanie tabel po żądaniu wykrywają zapis |
| Handler liczy drugi raz ze współczynnikiem zmiennoprzecinkowym | Dla 45 i 30% wychodzi 31 zamiast 32. QTE-02 odrzuca ten wariant |
| Handler kopiuje właściwy wzór | Zwykłe przykłady kwot przechodzą. Kontrolowana domena zwraca 47 dla 101 i 40%, a kopia formuły daje 61. Test price-owner odrzuca kopię |
| Zarejestrowano dodatkowy endpoint przez plugin w skompilowanym serwerze | Lista rzeczywistych tras odbiega od dozwolonej |
| Usunięto oznaczenie QTE-02 albo przekazano trasie całe Orders | Kontrola karty lub generator przerywa sprawdzanie |
| Do API trafia 2147483647.0000001 | W pierwszej implementacji [test kończy się błędem](evidence/fraction-red.txt). Po poprawce wycena sprawdza tokeny przed użyciem liczb. Wartości całkowite takie jak 100e-2 są poprawne |

[Wyniki kontrolowanych usterek](probe-results.json) obejmują również udany start i powrót do poprawnego stanu. Kod 1 przy celowo uszkodzonym wariancie oznacza oczekiwaną odmowę. Te próby są dodatkiem do weryfikacji projektu.

## Weryfikacja

- [Pełny przebieg Factory](evidence/prove.txt) i [czysta instalacja startera](evidence/verify-zip.txt). 51 testów Vitest, 189 testów narzędzi, 25 pozycji node:test dla HTTP z testem nadrzędnym, 26 zabronionych operacji PostgreSQL. Każda próba odmowy wymaga właściwego kodu 42501.
- Stryker obejmuje domenę oraz pliki execute i decision w operacjach. 120 wykrytych mutacji na 120 w czystej instalacji. Ten wynik nie obejmuje parsera transportowego ani SQL.
- [10 302 wyceny](price-results.json) obejmują 202 ceny i 51 procentów od 0 do 50. Wartość oczekiwaną obliczono niezależnie przez odjęcie rabatu w arytmetyce BigInt. [420 surowych reprezentacji JSON](raw-results.json) porównano z arytmetyką dokładną. W obu dodatkowych seriach użyto Fastify inject. [Osobna seria HTTP](evidence/green-http.txt) korzysta również z TCP i PostgreSQL.
- [Testy Graphify](evidence/glive-q.txt) obejmują prawdziwą ekstrakcję, wykrycie starego grafu, MCP i dotarcie do obu zapisów. Wynik nie świadczy o pełności analizy dowolnego programu.
- Raporty mogą zawierać nazwy testów z innych przykładów. Ścieżki bezwzględne w logach skrócono. Dziennik wersji potwierdza spójność lokalnych kroków. Nie stanowi potwierdzenia tożsamości człowieka.

## Sprawdzenie po rozpakowaniu

Wersja z czystego rozpakowania przeszła pełne pnpm verify z ograniczoną współbieżnością, łącznie z 120 mutacjami bez użycia poprzedniego wyniku. [Log startu](evidence/release0.txt) zachowuje także wcześniejszą nieudaną próbę domyślną oraz późniejszy start nowego zadania smoke-order. W tym zadaniu Factory zarejestrowało kartę wyceny z lokalizacją QTE-01. Katalog .features z tej próby pozostaje poza starterem.

[Pięć odpowiedzi serwera developerskiego](smoke.json) obejmuje podgląd 45 przy 30%, odmowę dla surowego ułamka, zakup za 32, powtórzenie i 409 przy zmianie danych mimo identycznej należności. Skrypt tworzy jednorazową bazę, uruchamia lokalny serwer na wolnym porcie i sprawdza usunięcie bazy po zakończeniu.

## Jak powtórzyć

W terminalu w katalogu pilot uruchom poniższe polecenia. Potrzebne są Git, Bash, Node 24 i pnpm w wersji projektu. Skrypt tworzy tymczasową kopię, weryfikuje zapisany proces i uruchamia testy. Nie generuje nowych recenzji ani decyzji.

```sh
bash recheck.sh
node test-pr.mjs
```

Jeśli wszystkie paczki są już w lokalnej pamięci pnpm, można użyć `bash recheck.sh --offline`. Dodatkowe eksperymenty dotyczą historycznego backendu. Polecenia poniżej zakładają zainstalowane zależności w kopii gałęzi `feature/price-preview` z pakietu Git, w katalogu obok `pilot/`. Ostatnie polecenie instaluje zależności w kopii w trybie offline i wymaga wcześniej zapełnionej pamięci pnpm.

```sh
pnpm build
node ../pilot/smoke.mjs
node ../pilot/prices.mjs
node ../pilot/raw-numbers.mjs
node ../pilot/probes.mjs
```

[price-preview.bundle](price-preview.bundle) zawiera gałąź main z architekturą przed wyceną i feature/price-preview po wdrożeniu. [price-preview.patch](price-preview.patch) przedstawia zmianę produktu, jego testów i map poza katalogiem .features. Nie stosuj łatki w dołączonym backendzie, bo zawiera już te zmiany. Do rozpoczęcia nowej pracy służy [README.md](../README.md).

## Kontrola wersji i zasobów

Katalog [packets](packets/) zawiera materiały przekazane przy każdym niezależnym review. Numer pliku odpowiada pozycji w dzienniku, dlatego dwie pozycje decyzji produktowych nie mają osobnego pakietu recenzenta. W katalogu pilot uruchom `node verify-packets.mjs`, by przeliczyć zgodność treści, poprzedniej odpowiedzi i wpisu. [Sprawdzono 14 materiałów](packet-results.json). Treść pierwotnego zgłoszenia i poprawioną wersję znajdziesz obok siebie. [Żądanie pobrania zmian Git](request-pull.txt) wskazuje lokalny Git bundle.

Na tym samym obciążonym hoście dwie równoległe pełne weryfikacje trafiły na limity czasu. W jednym przebiegu przekroczenie limitu w przygotowaniu wspólnej kopii przez test narzędzi spowodowało również serię wtórnych błędów. W drugim test hooka Codex przekroczył 12 sekund. Żaden z tych przebiegów nie posłużył do zatwierdzenia zmiany. W [zestawieniu](evidence/timeouts.txt) zachowano komunikaty z prób. Po osobnym uruchomieniu w rozpakowanym projekcie na tym samym hoście zawiodły czasowo dwa testy hooków (187/189). Przy następnej próbie ograniczyłem współbieżność przez przypisanie procesu do czterech CPU. Node widział wtedy cztery dostępne CPU zamiast dziewięciu. Weryfikacja obejmuje te same pliki, testy i limity czasu.

Na maszynie z współdzielonym CPU wykonuj pełne przebiegi kolejno. W tym środowisku Linux polecenie to `taskset -c 0-3 pnpm verify`. Numery dozwolonych CPU zależą od hosta. Na innym systemie zacznij od `pnpm verify`. W przypadku przekroczenia limitu sprawdź osobno `pnpm test:flow`.

W rozpakowanym projekcie z ograniczoną współbieżnością test przekazania śladu przez hook Codex trwał 10,7 s, a przez hook Claude Code 9,8 s. Limit testu to 12 s. Czasy dotyczą wywołań procesów w tym środowisku testowym. Nie wyznaczają czasu odpowiedzi modelu ani opóźnienia w typowej sesji klienta.

[Kontrola pre-commit](evidence/pre-commit.txt) zadziałała w repozytorium pilota. Gałąź źródłowa po zatwierdzeniu zmian była czysta. Zgodność z bazą skontrolował osobny checkout polityki z main. W tamtym wydaniu katalog backend był czystą dystrybucją z nowym manifestem startowym, bez historii pilota. Przed spakowaniem porównano jego pliki z projektem rozpakowanym do testów.
