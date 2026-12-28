# Zmiana wysokiego ryzyka od planu do sprawdzonych zachowań

Agent wybiera tryb `high` przed rozpoczęciem zadania dotyczącego pieniędzy, uprawnień, ponowień, częściowego zapisu, współbieżności, migracji, ryzyka utraty danych, odpowiedzialności modułów lub publicznych kontraktów. O klasyfikacji decydują skutki. Zmiana jednego limitu rabatu wpływa na rozliczenia i ponowienia. Domyślne `pnpm factory new <id> high` wymaga [dowodu HTTP dla każdego zadania](slice-evidence.md). Dla zmiany bez testu HTTP od początku użyj `pnpm factory new <id> high legacy`.

**W [rozmowie](factory-loop.md) zatwierdzasz SPEC, a PLAN ocenia niezależny recenzent.** Potem agent pisze testy na dotychczasowym kodzie i zleca ich niezależną recenzję (`cases`). Dopiero po jej pozytywnym wyniku zmienia kod produkcyjny. Polecenia poniżej wykonuje agent.

## 1. Co widać w PLAN.md

W [historycznym pilotażu](pilot.md) nowe zamówienie może otrzymać do 40% rabatu. Przy ponowieniu wcześniej przyjętego zamówienia z rabatem 41–50% klient zachowuje uzgodnioną cenę. Orders porównuje pierwotną kwotę, procent i należność z zapisanym zamówieniem. Poniżej przykładowy skrót planu. Każdy wiersz opisuje osobną sytuację.

```markdown
| AC | Stan | Wejście | Wynik | Po |
| --- | --- | --- | --- | --- |
| AC1 | Nowe ID | 101 centów, 40% | HTTP 200, 61 centów | Zamówienie i faktura po 61 |
| AC1 | Brak zamówienia pod tym ID | 101 centów, 41–50% | HTTP 400 INVALID_ORDER | Bez zapisu i bez wywołania Billing |
| AC2 | Zapisane 101 centów, 50%, należność 51, brak faktury | Dwa równoległe ponowienia 101 centów, 50% | Dwa razy HTTP 200, 51 centów | Jedna faktura na 51, zamówienie bez zmian |
| AC2 | Zapisane 100 centów, 41%, należność 59 i zgodna faktura | Ponowienie 100 centów, 41% | HTTP 200, 59 centów | Bez duplikatów |
| AC3 | Zapisane 101 centów, 50%, należność 51, brak faktury | Ponowienie 102 centy, 50% | HTTP 409 ORDER_CONFLICT | Bez zmian, nadal bez faktury |
| AC3 | Zapisane 100 centów, 41%, należność 59 | Ponowienie 100 centów, 40% lub 50% | HTTP 409 ORDER_CONFLICT | Bez zmian i bez wywołania Billing |
| AC3 | Zapisana błędna należność 49 dla 100 centów i 50% | Ponowienie 100 centów, 50% | HTTP 409 ORDER_CONFLICT | Bez nadpisania i bez wywołania Billing |
| AC3 | Znane ID | 51% lub 41,5% | HTTP 400 INVALID_ORDER | Odrzucenie przed odczytem |
| AC4 | Błąd odczytu zamówienia | 101 centów, 41% | HTTP 500 INTERNAL_ERROR | Bez wywołania Billing |

## T1 AC1 AC2 AC3 AC4 Wprowadź nowy limit i zachowaj zgodne ponowienia przez POST /orders

Proof T1 http | ORD-04 rejects 41 percent on a new order before either write
```

Dla 101 i 102 centów przy 50% po zaokrągleniu wychodzi po 51 centów. Test ze zmienioną ceną wykrywa zatem błąd polegający na porównywaniu wyłącznie należności. Przy 41–50% wolno sprawdzić istnienie zamówienia. Samo odrzucenie rabatu w schemacie HTTP odcięłoby klientowi możliwość uzupełnienia faktury.

Każde kryterium z SPEC musi wystąpić w wierszu danych tabeli oraz w co najmniej jednym nagłówku zadania. Użyj co najmniej czterech komórek w wierszu i kolejnych nagłówków drugiego poziomu od `## T1`. Jedno zadanie może obejmować kilka AC. Każde prowadzi przez potrzebne warstwy do wyniku, który da się sprawdzić. Dopisz właściciela reguły, miejsca wywołań, pliki, testy, wpływ na dane, sposób wdrożenia i wycofania.

## 2. Po recenzji planu powstają testy i CASES.md

Przed utworzeniem `CASES.md` polecenie `pnpm factory run <id>` wskazuje [procedurę write-tests](skills.md#wybór-procedury). Ustal oczekiwany wynik z zatwierdzonego AC. Jeśli kryterium pozostawia wybór, wróć do SPEC.

W `CASES.md` zachowaj identyfikatory AC ze specyfikacji. Dla każdego z nich zapisz stan początkowy, wejście i nazwę testu. Podaj oczekiwaną porażkę na wersji bazowej (`RED`) oraz wynik po zmianie (`GREEN`), włącznie ze skutkami w bazie. W AC1 nowe zamówienie z rabatem 41% daje w starterze 200 i dwa zapisy. Po zmianie oczekujemy 400 i żadnego zapisu. Nowe zamówienie z 40% oraz zgodne ponowienie zapisanego zamówienia z 50% powinny przejść już na początku. Te przypadki chronią dotychczasowe zachowanie. Faktyczne wyniki porównaj z oczekiwaniami.

Do indeksu Git dodaj **tylko pliki testowe** z `packages/*/tests/*.test.ts` lub `tools/db/http.test.mjs`. Podaj każdą ścieżkę wprost w `git add --`. Dokumenty funkcji pozostają w `.features/<id>/`. Na tym etapie nie edytuj kodu produkcyjnego, migracji, narzędzi testowych ani reguł projektu.

```sh
pnpm factory red historical-discounts
pnpm factory run historical-discounts
```

`red` buduje projekt i uruchamia testy jednostkowe oraz HTTP. Wymaga działającego testu kontrolnego i co najmniej jednej nieudanej asercji. W domyślnym trybie high każdy tytuł wskazany w Proof musi wystąpić dokładnie raz jako nieudana asercja HTTP. Błąd instalacji, uruchomienia bazy lub kompilacji trzeba najpierw usunąć. Program zapisuje w `red.json` wyniki obu zestawów, skróty raportów i przykładowe nazwy testów z błędami. Pełny komunikat asercji odczytaj z właściwego testu. Unikaj danych wrażliwych w nazwach testów i treści dokumentów. Podczas recenzji CASES hook kończenia tury akceptuje dokładnie zapisany RED, także w testach HTTP. W trakcie recenzji CASES przyjmuje też brak wiersza karty scenariusza dla ID z wierszy Proof, bo ten wiersz dopisuje się w BUILD ([szczegóły](hooks.md)). Nie zmieniaj testów, żeby go uciszyć.

Sam licznik porażek nie mówi, czy test sprawdza właściwą regułę. Przy `spawn` główny agent przekazuje subagentowi przypadki, testy i wynik RED. Recenzent sprawdza m.in., czy test wykryje zwrócenie 400 **po** zapisaniu nowego zamówienia z rabatem 41% albo 200 bez uzupełnienia brakującej faktury przy poprawnym ponowieniu. Dopiero `APPROVE` dla tej wersji CASES otwiera BUILD.

## 3. Jedno zadanie, jeden sprawdzalny wynik

Pracuj w kolejności z planu. Przy pierwszym wdrożeniu każde zadanie musi dawać odrębną zmianę w indeksie Git. Dodaj do indeksu wszystkie zamierzone zmiany wykonane do tej pory, również nowe pliki. Po każdym zadaniu użyj jego numeru i dokładnego tytułu HTTP z wiersza Proof. W tym przykładzie wykonaj `pnpm factory slice <id> T1 http 'ORD-04 rejects 41 percent on a new order before either write'`. Stosuj pełny, unikalny tytuł testu bez wyrażenia regularnego (1–160 znaków). W nowym planie HTTP powiąż test z zadaniem przez [jawne wskazanie dowodu](slice-evidence.md). Sprawdź, który test rzeczywiście przeszedł, zanim rozpoczniesz następne zadanie.

Wariant `high legacy` bez wierszy Proof dopuszcza także dowód jednostkowy. Historyczne demo korzysta z tego trybu. Żeby prześledzić oba typy testów w działaniu, uruchom [osobne demo](../examples/order-discounts/REPORT.md) poleceniem `pnpm factory:demo`. Zadanie `order-discounts` odtwarza dodanie obsługi rabatów do 50% w tymczasowej kopii aplikacji sprzed wprowadzenia rabatów. Skrypt uruchamia w niej poniższe polecenia dla zadań z [planu](../examples/order-discounts/reviewed/PLAN.md) i [przypadków](../examples/order-discounts/reviewed/CASES.md).

```sh
# Po wdrożeniu i dodaniu do indeksu zachowania T1
pnpm factory slice order-discounts T1 unit 'charges 101 cents at 50 percent off as 51 cents'

# Po wdrożeniu i dodaniu do indeksu zachowania T2
pnpm factory slice order-discounts T2 http 'discount retries require the original inputs after a failed invoice'
```

`slice` sprawdza politykę projektu i lint, buduje kod oraz sprawdza wskazany test w Vitest lub w `tools/db/http.test.mjs`. Dla zagnieżdżonego `t.test` w HTTP wskaż konkretny podtest. Nazwa całej grupy nie potwierdza jego wykonania. Wyniki kolejnych zadań trafiają do `slices.json`. Pominięty test albo brak dopasowania nie wystarczą. Zaliczenie wybranego testu nie oznacza jeszcze spełnienia wszystkich kryteriów.

## 4. Pełna weryfikacja i powrót po poprawkach

Po ostatnim zadaniu wykonaj `pnpm check:task`. Uzupełnij `BUILD.md` o faktyczne wyniki RED i GREEN dla każdego AC, pliki i ograniczenia. Po sprawdzeniu indeksu uruchom `pnpm factory prove <id>`. W starterze to pełne `verify`, w tym testy bazodanowe, HTTP i mutacje. Wróć do `pnpm factory run <id>` po osobne recenzje BUILD, REVIEW i PR.

| Co się zmieniło | Co trzeba powtórzyć |
| --- | --- |
| Implementacja po ostatnim zadaniu Tn | Dodaj poprawkę do indeksu. Sprawdź dotknięte zachowanie, powtórz `slice` dla Tn i `prove`, następnie wymagane recenzje. |
| Testy zgłoszone do CASES | Wstrzymaj wdrażanie, dodaj zmienione testy do indeksu, ponów `red` i zleć ponownie recenzję przez `run`. Po akceptacji powtórz kontrole `slice` od T1, `prove` i późniejsze recenzje. |
| Baza po zmianie `main` | Wprowadź `main` do gałęzi i wykonaj `pnpm factory rebase <id>`. Ponów `red` na nowej bazie i zleć recenzję CASES przez `run`. Powtórz kontrole `slice` od T1, `prove` i późniejsze recenzje. Zasady dla SPEC i PLAN opisuje [przebieg rozmowy](factory-loop.md). |
| Oczekiwany wynik produktu lub zakres planu | Wróć do odpowiedniego dokumentu. `pnpm factory status <id>` wskazuje pierwszy brakujący krok. Pokaż użytkownikowi zmienioną wersję po recenzji. |

Po wcześniejszym zatwierdzeniu CASES można zachować wdrożenie przy zmianie testów. Wtedy `pnpm factory red <id>` sprawdza poprawione testy na kodzie bazowym w katalogu tymczasowym. Używa `pnpm install --frozen-lockfile`, więc potrzebuje działającego pnpm i dostępu do zależności z pamięci podręcznej lub rejestru. W tym przypadku powtórz kontrole zadań na zachowanym wdrożeniu. Nie usuwaj pracy z katalogu roboczego. Zmiana przypadków unieważnia późniejsze oceny. Niezmienione SPEC i PLAN zachowują zgody.

## Nowy moduł

Test jednostkowy pakietu, którego jeszcze nie ma, nie kompiluje się na kodzie bazowym i nie dochodzi do żadnej asercji. `red` wymaga udanego `build`, a Vitest zgłasza wtedy jedynie brak pliku źródłowego. Taka porażka nie dowodzi, że test wykrywa brak zachowania, więc `red` jej nie przyjmuje. Do tego czasu `pnpm check` odrzuca też katalog pakietu bez wpisu w rejestrze.

Zachowanie nowego modułu opisz w CASES testami w `tools/db/http.test.mjs`, przez jego nową trasę albo przez istniejącą trasę, która z niego skorzysta. Pamiętaj, że [kontrola architektury](architecture.md#rozbudowa-projektu) wymaga własnej trasy lub pliku testów jednostkowych w pakiecie. Sama trasa innego modułu nie wystarczy. Na kodzie bazowym trasa nie istnieje albo działa po staremu, więc asercje statusu, treści i zapisów w bazie zawodzą zgodnie z zasadami RED. Kroki tworzenia modułu w BUILD opisuje [procedura dodania modułu](../.agents/skills/create-module/SKILL.md#add-a-module). Testy jednostkowe reguł nowego pakietu napisz w BUILD, razem z jego kodem. Nie potrzebują `red` ani powrotu do CASES. Ocenia je recenzja BUILD i kontrola mutacji, która liczy nowy pakiet od razu. Dotyczy to wyłącznie pakietu, którego na gałęzi bazowej nie było przy pierwszej akceptacji CASES. Testy istniejących pakietów i testy HTTP pozostają zamknięte po CASES.

## Zakres kontroli

Ścieżka `high` obsługuje podane wyżej pliki i dwa sposoby uruchamiania testów. Jeśli brakujące zachowanie da się wykazać dopiero przez zmianę infrastruktury lub narzędzia spoza tego zakresu, zgłoś przeszkodę. Nie zastępuj nieudanej asercji błędem konfiguracji ani zmianą poziomu ryzyka. Weryfikacja stanu Git i nazw testów nie rozstrzyga, czy małe zadania są dobrze dobrane, wszystkie asercje trafne, a zmiany faktycznie powstawały w deklarowanej kolejności. Oceniają to autor i [recenzent](reviewer.md) na podstawie konkretnych przykładów.
