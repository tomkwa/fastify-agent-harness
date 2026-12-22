# Jak zaprojektować modularny monolit Fastify, w którym agent łatwo znajduje właściwą zmianę

> Archiwum sprzed migracji. [Obecna architektura](../backend/ARCHITECTURE.md).

**Decyzja projektowa do oceny · 20 grudnia 2026**  
Zakres obejmuje Node 24, TypeScript, Fastify, pnpm, Kysely i PostgreSQL, bez workerów. Punktem odniesienia jest lokalna wersja Fastify Factory Vertical z jednym endpointem i modułami Orders oraz Billing. Prototypy opisane poniżej są częścią dokumentacji. Zachowanie aplikacji, publiczne API, struktura katalogów produkcyjnych oraz obowiązujące bramki pozostały bez zmian.

## 1. Rekomendacja

**Moduł jest właścicielem danych i reguł. Operacja jest miejscem pracy agenta. Scenariusz klienta jest jednostką weryfikacji.** Te trzy pojęcia odpowiadają na różne pytania. Kto może zmienić należność? Gdzie zaimplementować ponowienie? Co musi zobaczyć klient po częściowej awarii?

Najpierw zainwestowałbym w trzy rzeczy.

1. Zawęzić API wewnętrzne, zwłaszcza gdy strukturalnie zgodne wartości znaczą co innego. Dziś TypeScript przyjmuje cenę sprzed rabatu jako kwotę faktury.
2. Dać każdej operacji łatwy do znalezienia punkt wejścia. Generować z niego odnośniki do kodu i sprawdzać kompletność wykazu tras na uruchomionym Fastify.
3. Zostawić przy operacji małą mapę zachowań. Agent ma w pierwszym odczycie widzieć, co wolno zmienić, kto odpowiada za stan i jaki błąd musi umieć odtworzyć.

Zachowałbym jeden proces, jedno wdrożenie, osobne schematy i role oraz obecny kierunek Orders → Billing. Przy stałym stosie opłaca się napisać jedno narzędzie do dodawania operacji i jeden sposób badania skutków zapisu. Najpierw potwierdziłbym ich użyteczność na drugiej rzeczywistej funkcji. Pełny generator i relokacja wszystkich plików byłyby teraz przedwczesne.

## 2. Czego rzeczywiście dowiedzieliśmy się o Dune

Dune to wewnętrzny framework kliencki Grok Bot dla Electron. Lauren Tan opisuje go w [rozmowie z Mattem Pocockiem, 29:38–32:02](https://mwolf.dev/library/live-poteto-creator-of-pstack-on-shipping-1-000-s-of-pr-s-a-month-at-spacex/live-poteto-creator-of-pstack-on-shipping-1-000-s-of-pr-s-a-month-at-spacex). Publicznie dostępne są wypowiedzi autorki, warsztat i materiały pstack. Nie miałem dostępu do repozytorium z implementacją Dune. Poniższe decyzje backendowe są propozycją dla naszego projektu.

### Jak Dune ogranicza liczbę błędnych wyborów

W [prezentacji AI Engineer](https://ai.engineer/code/2026/talks/lauren-tan) i [nagraniu od 5:00](https://www.youtube.com/watch?v=O_zcc6Xl12g&t=300s) Tan pokazuje dwie różne interwencje. W kodzie produktu ograniczyła użycie problematycznego API React do wybranych wnętrz frameworka. Z kolei przepływ kodu między procesami Electron kontroluje przez strukturę katalogów oraz analizę zależności. W pierwszym przypadku bezpieczna operacja ma dedykowane API. W drugim nawet pozornie poprawny import musi być legalny w danym miejscu.

W [drugim wystąpieniu, od 27:11](https://www.youtube.com/watch?v=NjoZoUm85x0&t=1631s) i jego [transkrypcji](https://www.textpurr.com/transcript/how-i-shipped-2000-prs-last-month-trusting-ai-agentsgrok-botlauren-tan) przedstawia funkcję, punkt wejścia, kartę w rozmowie, klienta i hosta. Przyczyną podziału były konkretne problemy z wydajnością oraz rozrastające się wspólne pliki. Odpowiednikiem w naszym API jest np. rosnący handler błędów, który potrafi nazwać niewłaściwy produkt.

[Warsztat od 41:00](https://maven.com/p/e23d9c) oraz dwie rekonstrukcje pokazanego dokumentu [Cantue35](https://gist.github.com/Cantue35/6bc5b6a3c8f04fdaa1d8501afc5272c7/) i [michaelaflores](https://gist.github.com/michaelaflores/5bfed43ea91f89f425be0915c025d2d6) pomagają odtworzyć intencję. Oba zapisy są wtórne i dotyczą tego samego materiału. Nie dają niezależnego potwierdzenia nazw plików ani algorytmu wykrywania funkcji.

| Obserwacja z Dune | Odpowiednik w naszym systemie | Sposób wykrycia błędu |
| --- | --- | --- |
| Agent kopiuje najbliższy przykład | Jeden aktualny przykład komendy i jeden odczytu. Przykłady historyczne poza ścieżką podpowiedzi | Przykład kompiluje się i przechodzi ten sam test co produkt |
| Wiele osób zmienia wspólne miejsce | Osobny plik rejestracji dla operacji. Składanie API jest mechaniczne | Dwie nowe trasy powstają bez edytowania centralnego rozgałęzienia |
| Każda trwała wartość ma odpowiedzialnego właściciela | Orders decyduje o należności, Billing pilnuje spójności faktury | Próba obcej operacji w PostgreSQL oraz porównanie kwot po żądaniu |
| Niewłaściwa zależność ma być trudna do wyrażenia | Typowany port o najmniejszym potrzebnym zakresie, prywatny klient SQL | Kompilator, AST, graf zależności i próba wykonania zapytania |
| Wyjątek musi być widoczny | Osobna decyzja dotycząca ścieżki, właściciela i czasu trwania | Test zawężenia wyjątku. Zmiana reguły podlega review polityki |

Nie przenosiłbym zakazu komentarzy ani podziału procesów Electron. W backendzie warto zachować komentarz dokumentujący subtelny powód zachowania transakcji. Komentarz zabraniający wywołania prywatnego repozytorium można za to zastąpić egzekwowanym ograniczeniem.

### Jak korzystać z pstack

[Publiczny pstack](https://raw.githubusercontent.com/cursor/plugins/main/pstack/README.md) opisuje sposób pracy agenta. Dune jest środowiskiem, w którym powstaje produkt. Warto połączyć ich praktyki bez kopiowania całego zestawu procedur do każdej sesji.

| Materiał | Co przenieść do Factory |
| --- | --- |
| [Projektowanie](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/04-design.md) i [architect](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/architect/SKILL.md) | Dla ważnej zmiany naszkicować dwie sygnatury i miejsca przechowywania stanu. Wybrać tę, która wymaga od klienta mniej wiedzy i ma jednoznacznego właściciela |
| [Opis pracy od przykładu użycia](https://threadnavigator.com/thread/2097732320606507506/) i [technical-writing](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/technical-writing/SKILL.md) | Zacząć projekt interfejsu od krótkiego przykładu klienta. Gdy do jego napisania potrzeba pięciu obejść, wrócić do kontraktu |
| [why](https://raw.githubusercontent.com/cursor/plugins/main/pstack/skills/why/SKILL.md) | Osobno pokazywać bieżące zachowanie wyczytane z kodu i powody potwierdzone decyzją lub PR. Brak zapisu oznacza nieznaną intencję |
| [correct](https://github.com/cursor/plugins/blob/main/pstack/skills/correct/SKILL.md) | Grupować powtarzalne błędy z review. Najpierw usunąć możliwość błędu z API, dalej użyć typów i kontroli mechanicznej, następnie testu. Sprawdzić regułę na autentycznym błędzie |
| [Przykład mapy](https://github.com/cursor/plugins/blob/main/pstack/skills/create-verification-skill/references/feature-map-example/README.md) i [weryfikacja](https://github.com/cursor/plugins/blob/main/pstack/docs/guide/06-verify-and-ship.md) | Opisać działanie z perspektywy klienta, stan początkowy i obserwowalny rezultat. Dla API oznacza to żądanie, odpowiedź i niezależny odczyt danych |
| [Utrzymanie mapy](https://github.com/cursor/plugins/blob/main/pstack/skills/maintain-verification-skill/SKILL.md) | Oddzielić nieaktualny opis od regresji produktu i braku narzędzia pomiarowego. Redaktor dokumentacji nie powinien automatycznie zatwierdzać aktualnego zachowania jako poprawnego |

Ważne rozróżnienie. **Mapa funkcji pstack opisuje to, co da się zrobić i sprawdzić.** Katalog kodu pozwala odnaleźć implementację. Graf wywołań pokazuje możliwe przejścia. Połączenie tych widoków w odpowiedzi dla agenta ma sens. Utrzymywanie ich wszystkich ręcznie w każdym dokumencie tworzy trzy miejsca do aktualizacji.

## 3. Co wykazały próby na naszym kodzie

### 3.1. Które trasy faktycznie są dostępne?

Wersja bazowa ma tylko POST /orders. Skrypt `tools/flow/analyze.ts` przegląda wywołania w `apps/api/src/app.ts` i obsługuje podzbiór składni Fastify. Kontrola `tools/flow/check.mjs` z założenia śledzi dwie publiczne operacje i kolejność miejsc zapisu dla konkretnego endpointu. Sama ta kontrola nie jest spisem wszystkich tras.

W osobnej próbie dodałem plugin z GET /status. Fastify zwróciło 200, `pnpm flow` pokazało tylko POST /orders, a całe `pnpm check` przeszło. Następnie w dziewięciu wariantach sprawdziliśmy zarejestrowane trasy, statyczny wykaz, istniejące `check:flow` i odpowiedzi na cztery próby HTTP w każdym wariancie. Badaliśmy jedną konfigurację, bez produkcyjnego ruchu.

| Wariant | Obecna kontrola śladu | Porównanie rejestracji Fastify z analizą |
| --- | --- | --- |
| Baza, zwykły GET, GET bez domyślnego HEAD | 3 zgodne | 3 zgodne |
| GET w osobnej wtyczce lub przez obiekt route | Przepuszcza oba | Wykrywa obie brakujące trasy |
| Plugin z prefiksem /v1 | Przepuszcza | Wykrywa inną ścieżkę |
| Osobny, jawny HEAD | Przepuszcza | Wykrywa brak HEAD w analizie |
| GET wewnątrz niewykonanej gałęzi | Przepuszcza | Wykrywa trasę obecną tylko w źródle |
| POST przeniesiony na /archived-orders | Odrzuca | Obie listy zgodne. Samo porównanie przepuszcza zmianę publicznego adresu |

**Potrzebujemy obu kontroli.** Rejestr uruchomionej aplikacji wykrywa niepełną mapę. Test stabilności publicznego kontraktu wykrywa zgodnie przeprowadzoną, ale niezatwierdzoną zmianę adresu. Dopiero scenariusz klienta wykrywa niewłaściwy skutek.

Prototyp korzysta z [onRoute](https://fastify.dev/docs/latest/Reference/Hooks/#onroute) i [inject](https://fastify.dev/docs/latest/Guides/Testing/). Automatyczne wpisy HEAD trzeba rozróżnić od jawnych. [Fastify oferuje obie postaci](https://fastify.dev/docs/latest/Reference/Routes/). W laboratorium użyliśmy wewnętrznego znacznika wersji 5.12.10. W docelowym rozwiązaniu wolałbym jawnie ustalić zachowanie HEAD w konwencji tras. Jeśli wystąpi wersjonowanie lub routing po hoście, do klucza trzeba dołączyć ograniczenia trasy. Warianty uruchomienia zależne od konfiguracji należy sprawdzać osobno.

### 3.2. Kiedy prawidłowe typy prowadzą do złej faktury

Dziś `OrderInput.amountCents` oznacza cenę sprzed rabatu, a `InvoiceInput.amountCents` należność. Oba obiekty mają też orderId. Dzięki [strukturalnej zgodności typów TypeScript](https://www.typescriptlang.org/docs/handbook/type-compatibility.html) kompilator akceptuje przekazanie obiektu wejściowego bezpośrednio do Billing.

| Próba na publicznych modułach i PostgreSQL | Wynik Orders.place | Kwota w Orders | Kwota na fakturze |
| --- | --- | ---: | ---: |
| Obecny kod, cena 101, rabat 50% | invoiced, 51 | 51 | 51 |
| Celowo podmieniony port, który ignoruje wyliczoną kwotę | invoiced, 51 | 51 | 101 |

Poprawne ponowienie drugiego zamówienia ujawniło konflikt faktury. Błędne połączenie wprowadziliśmy wyłącznie w jednorazowej próbie. Wykonano odczyt administracyjny w izolowanej bazie testowej. Żadna rola aplikacji nie dostała dostępu do obcego schematu. Nie wykonano płatności.

Sześć prób kompilatora pozwala wybrać rozwiązanie. Sama zmiana nazwy na `payableCents` blokuje przekazanie wejściowego obiektu, ale nadal pozwala przypisać do pola błędną liczbę. Prywatny typ nominalny `Payable` w Orders odrzuca obie pomyłki przy wywołaniu zawężonego portu. Wartość tego typu powinna powstawać wyłącznie przy obliczeniu lub kontrolowanym odtworzeniu należności. Adapter przekłada ją na kontrakt Billing. Ograniczenie działa w miejscu wywołania. Nie wykryje celowo błędnego połączenia w samym adapterze, dlatego zostaje próba HTTP z odczytem bazy.

### 3.3. Czy krótsza dokumentacja pomaga pisać kod?

Cztery świeże sesje tego samego modelu napisały w izolacji funkcję decydującą o ponowieniu dla istniejącego zamówienia. Dostały identyczne zadanie, wyłącznie swój pakiet informacji i jedną próbę. Oceniliśmy pierwsze odpowiedzi zestawem ustalonym przed eksperymentem.

| Pakiet wiedzy | Bajty UTF-8 | Pierwsza sesja | Druga sesja |
| --- | ---: | ---: | ---: |
| Dotychczasowy CONTEXT oraz przykład API | 10 272 | 48/48 | 48/48 |
| Karta z trzema scenariuszami i bieżącymi lokalizacjami | 2 828 | 48/48 | 48/48 |

W tych warunkach karta była o 72,5% krótsza. To liczba bajtów, bez pomiaru kosztu, czasu i tokenów całej rozmowy. Zadanie było niewielkie, niektóre dane były podobne do przykładów. Wynik to remis. Próba nie sprawdzała wyboru plików, współbieżności ani poprawności całego PR. Odpowiedzi z tej próby odtwarzają wzór w izolacji. W produkcji szczególnie ważne jest ponowne użycie istniejącego obliczenia.

To ostrożne podejście jest zgodne z rozbieżnymi wynikami badań. [Gloaguen i in., wersja 2](https://arxiv.org/abs/2602.11988v2) nie znaleźli ogólnej poprawy skuteczności przez pliki kontekstu i mierzyli średnio ponad 20% wyższy koszt inferencji. [Badanie 124 PR w 10 repozytoriach](https://arxiv.org/abs/2601.20404) odnotowało niższą medianę czasu o 28,64% i mniej tokenów wyjściowych o 16,58% przy porównywalnym wykonaniu. To różne zadania i mierniki. U nas proponuję porównywać koszt doprowadzenia poprawnej zmiany do PR.

### 3.4. Pozostałe obserwacje, które wpływają na projekt

- W `apps/api/src/app.ts` wszystkie błędy walidacji trafiają dziś do INVALID_ORDER. To rozsądne przy jednej operacji. Druga operacja wymaga lokalnej mapy błędów. Inaczej błąd kuponu może zostać przedstawiony jako błąd zamówienia.
- Kontrola architektury dopuszcza np. `tax_rules`, a selektor CASES dopuszcza `tax-rules`. Każdy odrzuca wariant drugiego. Przed generatorem należy ujednolicić regułę, np. małe litery, cyfry i podkreślenia, z pierwszą literą i limitem 63 znaków. Objąć tą samą próbą rejestr, ścieżkę do testu, CLI i identyfikator SQL.
- Po neutralnej zmianie pliku TS bez odświeżenia grafu `impact` zwrócił kod 1. `tools/delivery/context.mjs` składa trzy wyniki synchronicznie, więc w tym stanie opcjonalne wskazówki mogą zatrzymać automatyczne przygotowanie dokumentu. Karta laboratoryjna zachowała bieżący ślad TS i oznaczyła nieaktualny graf jako `stale`. W wersji docelowej tylko znany brak aktualnego indeksu powinien prowadzić do takiej degradacji. Uszkodzenie polityki lub nierozpoznana operacja wymaga jawnego błędu.
- Obecny mechanizm CASES potwierdza nieudaną asercję oraz później wybrany zielony test. Nie gwarantuje, że to ten sam scenariusz ani że złapał wymaganą usterkę. Dla wysokiego ryzyka warto wiązać ID scenariusza z AC, zadaniem, tożsamością testu i wynikiem obu uruchomień. Kontrola regresji może być zielona od początku.

## 4. Architektura od zera

### Wybór układu

| Podejście | Kiedy pomaga | Jak agent może popełnić błąd | Decyzja |
| --- | --- | --- | --- |
| Pakiet modułu i foldery warstw jak dziś | Kilka operacji, stabilna polityka | Zmiana jednego zachowania wymaga wyszukania wielu części. Rośnie wspólna fabryka | Zachować w obecnym wydaniu |
| Pakiet modułu, wewnątrz folder konkretnej operacji | Wiele niezależnych zmian w jednym obszarze | Powielanie reguły wspólnej dla kilku operacji | **Docelowy układ dla nowych systemów** z regułami wspólnymi u właściciela |
| Osobna paczka na endpoint | Operacje są faktycznie odrębnymi produktami | Dwie trasy zapisują ten sam stan lub wymieniają się prywatnymi modelami | Nie przyjmować jako domyślnego podziału |
| Uniwersalny silnik komend, zdarzeń i pośredników | Wiele faktycznie różnych sposobów uruchomienia logiki | Trudniej prześledzić odbiorców, zależności i kolejność efektów | Dziś brak uzasadnienia |

Folder funkcji wystarczy, gdy zmienia się jeden fragment zachowania. Nowy moduł ma sens, gdy da się wskazać odrębną odpowiedzialność, trwałe dane, ich właściciela i kontrakt wykorzystywany przez inne obszary. Sam drugi endpoint, inny ekran albo kolejny rabat nie przesądzają o tworzeniu paczki.

### Podział kodu i zależności

Poniższy diagram przedstawia projekt docelowy. Strzałki pokazują przepływ wywołań, a nie pozwolenia na wszystkie możliwe importy.

```mermaid
flowchart TD
    A["Fastify • trasa i format HTTP"] --> O["Orders.place • przebieg zakupu"]
    O --> P["Orders • wyliczenie należności"]
    O --> S["Orders • zapis lub odczyt"]
    S --> OD[("orders.orders")]
    O --> D["Orders • decyzja o ponowieniu"]
    O --> B["Billing.issue • spójność faktury"]
    B --> BD[("billing.invoices")]
```

| Proponowana ścieżka | Zawartość | Kiedy jej potrzebujemy |
| --- | --- | --- |
| `apps/api/src/app.ts` | Konfiguracja Fastify, cykl życia, instalacja wygenerowanych tras | Raz dla całego procesu |
| `apps/api/src/routes/orders/place.route.ts` | Lokalny schemat HTTP, wywołanie publicznej metody, odpowiedzi i błędy operacji | Jedna trasa HTTP |
| `packages/orders/src/index.ts` i `contracts/Orders.ts` | Jawny eksport fabryki i kontraktu publicznego. Bez repozytorium i klienta DB | Raz na granicę modułu |
| `packages/orders/src/operations/place/execute.ts` | Konkretna sekwencja, potrzebne typy wejścia i prywatne porty | Każda operacja |
| `packages/orders/src/operations/place/decision.ts` | Czysta decyzja lub porównanie wymagające osobnych przypadków | Dopiero gdy jest co rozstrzygać |
| `packages/orders/src/operations/place/postgres.ts` | Kysely, własny schemat, odczyt lub zapis potrzebny operacji | Gdy operacja używa bazy |
| `packages/orders/src/domain/discountedAmount.ts` | Jedyny wzór domenowy, używany również przy innych operacjach | Dla wspólnego pojęcia lub istotnej reguły |
| `packages/orders/src/infrastructure/createOrders.ts` | Jedno połączenie z własnym schematem, powiązanie portów i kontraktu | Raz na moduł |
| `packages/orders/tests/place.test.ts` | Czyste reguły i zachowanie koordynacji | Gdy istnieje wynik do sprawdzenia |
| `tools/db/scenarios/orders.place.test.mjs` | Przejście przez klienta i rzeczywistą bazę, osobne odczyty obu stron | Dla zewnętrznych skutków operacji |

W prostej operacji odczytu wystarczą handler, operacja i zapytanie. Nie generujemy pustych repozytoriów, klas bazowych, osobnych klas komend ani folderu na każdą przyszłą potrzebę. Bliskość plików nie znosi ograniczeń zależności.

- `decision.ts` oraz domena nie wykonują I/O. Operacja przyjmuje potrzebne funkcje, nie dostaje kontenera z dostępem do wszystkich usług.
- `postgres.ts` może zależeć od prywatnych typów portu i własnego klienta. Nie wywołuje kolejnego modułu ani nie rozstrzyga konfliktu biznesowego. Poznanie stanu wiersza jest rolą SQL. Interpretowanie stanu jest rolą Orders.
- Operacje jednego modułu nie importują swoich prywatnych adapterów nawzajem. Wspólna reguła trafia do domeny tego modułu. Osobną operację publiczną wybieramy tylko wtedy, gdy jest samodzielnym przypadkiem użycia.
- W innym module można zaimportować wyłącznie zatwierdzony typ publiczny przez nazwę pakietu. Faktyczne połączenie serwisów powstaje w aplikacji. Jeśli dodanie odwrotnej zależności tworzy cykl, trzeba ustalić właściciela procesu. Nie wolno przenosić kalkulacji pieniędzy do handlera HTTP.
- Moduły zachowują własne migracje, loginy i klientów PostgreSQL. Przy odczycie łączonym klient zleca jawny odczyt przez dwie publiczne operacje. Przy wielu rekordach drugie wywołanie jest zbiorcze. Złożenie dwóch odczytów nie daje automatycznie jednego obrazu danych w tym samym momencie.

### Jak dodać trasę bez wspólnego pliku pełnego wyjątków

Rozważyłem ręczny spis, skanowanie katalogów podczas startu oraz wygenerowanie zwykłych importów ESM w trakcie budowania. Wybrałbym ostatni wariant po potwierdzeniu go na drugim endpoincie. Ma jeden dodatkowy krok budowania, za to pokazuje kompilatorowi i narzędziom konkretne zależności bez dynamicznego wyszukiwania za każdym startem.

1. Rejestr modułów pozostaje ręczną polityką uprawnień. Każdy nowy moduł i kierunek zależności pozostają jawną decyzją.
2. Generator odczytuje wyłącznie znane pliki `<owner>/<operation>.route.ts`, weryfikuje je przez AST i tworzy w stabilnej kolejności statyczne importy oraz wywołania. Nie uruchamia obcego kodu podczas skanowania. Kod tras nie rejestruje się efektem ubocznym importu.
3. Plik trasy otrzymuje wąski kontrakt operacji. Adres i metoda HTTP mają jedną literalną deklarację w trasie. Identyfikator operacji jest stabilny przy zmianie adresu. W razie dwóch wersji HTTP każda ma własne ID wejścia, oba mogą delegować do tego samego przypadku użycia.
4. Generowanie kończy się błędem przy nierozpoznanej rejestracji, powtórzonym kluczu albo nieznanym module. Lokalnie i w CI uruchamiamy ten sam krok. Zmiana publicznego adresu wymaga odrębnego sprawdzenia wobec zatwierdzonego kontraktu.
5. Przy starcie testowym API rejestrujemy oficjalny `onRoute` przed instalacją tras. Po `ready()` porównujemy listy w obu kierunkach. Testy pozytywne i negatywne uruchamiamy także na zbudowanym artefakcie.

Wprowadzamy tę konwencję po rozbudowie obecnego analizatora. Dziś skorzystanie z proponowanego katalogu tras bez zmiany narzędzi usunęłoby go z widoku agenta. Zwykła rejestracja ręczna pozostaje punktem odniesienia do oceny kosztu generatora.

### Kontrakt, który ogranicza szkody

Przykład intencji typów w obrębie Orders, do uzgodnienia przy wdrożeniu. Symbol i typy pozostają prywatne. Pierwszą wartość tworzy walidator, drugą obliczenie domenowe lub zaufany dekoder utrwalonej decyzji cenowej.

```ts
declare const kind: unique symbol
type Original = number & { readonly [kind]: 'original' }
type Payable = number & { readonly [kind]: 'payable' }

type PricedOrder = Readonly<{
  orderId: string
  originalAmountCents: Original
  discountPct: number
  payableCents: Payable
}>

type Issue = (data: {
  orderId: string
  payableCents: Payable
}) => Promise<void>
```

Konsument po walidacji powinien mieć pod ręką wycenione zamówienie. Wywołujący Billing otrzymuje tylko jego identyfikator i należność. Mapowanie do zewnętrznego `amountCents` istnieje w jednym adapterze. Jeśli konieczne jest rzutowanie, koncentrujemy je w zweryfikowanym konstruktorze. Nie udostępniamy uniwersalnej funkcji zamiany dowolnego number na Payable. Nie wprowadzamy osobnych marek dla każdej liczby w systemie.

Dla typowych błędów biznesowych rozważyłbym rozłączny wynik operacji z przypadkami `invoiced`, `invalidOrder`, `orderConflict` oraz `invoiceConflict`. Handler mapuje wszystkie warianty i ma sprawdzaną przez kompilator kompletność. Awarie połączenia i inne nieoczekiwane błędy są propagowane do wspólnej obsługi 500. Jeśli istniejący konsument oczekuje wyjątków, zmianę publicznego kontraktu trzeba uzgodnić i przeprowadzić osobno.

### Decyzja najważniejsza dla przyszłych zmian cen

Dziś porównanie dotyczy ceny wejściowej, rabatu i wyliczonego wyniku. Nie wolno po prostu wziąć kwoty z bazy i uznać jej za prawidłową. Jednak po zmianie wzoru obliczenie starego zamówienia według nowych zasad może odebrać prawidłowemu klientowi możliwość uzupełnienia faktury.

Dopóki nie zmienia się wzór, nie dodawałbym wersjonowania na zapas. Przy pierwszej takiej zmianie ustaliłbym w SPEC, czy umowa obowiązuje według dnia złożenia oraz jak odróżnić starszą, poprawną wycenę od uszkodzonych danych. Przykładowym rozwiązaniem jest przechowywanie wersji reguły i danych użytych do jej wykonania razem z zaakceptowaną kwotą. Starsze rekordy wymagają jawnej, przetestowanej interpretacji. Jeżeli brak danych pozwalających odtworzyć wynik, potrzebna jest decyzja produktowa.

Dla nowych zamówień zachowujemy unikalność w bazie oraz atomową próbę zapisu. Na ścieżce dopuszczającej tylko ponowienie najpierw sprawdzamy zapis bez tworzenia nowego. W razie wyścigu zwykłej ścieżki wybieramy zwycięski rekord i weryfikujemy pełną tożsamość. Nie zamieniamy arbitrażu bazy na dwie niezależne operacje „sprawdź, potem utwórz”. Trzeba uwzględnić [widoczność konkurencyjnych transakcji PostgreSQL](https://www.postgresql.org/docs/18/transaction-iso.html) i przetestować to na dwóch połączeniach.

Przy dwóch transakcjach i braku workera po przerwaniu żądania może pozostać zamówienie bez faktury. Gwarantujemy możliwość bezpiecznego ponowienia przy sprawnych zależnościach. Samo API nie gwarantuje, że klient wróci. Wymóg „każde przyjęte zamówienie zawsze dostanie fakturę mimo braku ponowienia” zmieniłby projekt. Zmiana opisu w dokumentacji ani kolejna runda recenzji tego nie zapewnią.

## 5. Dokumentacja przydatna podczas zmiany

Z [Diátaxis](https://diataxis.fr/) biorę podział według celu czytelnika. Z [praktyki zespołu Codex](https://openai.com/index/harness-engineering/) i [ARCHITECTURE.md Matklada](https://matklad.github.io/2021/02/06/ARCHITECTURE.md.html) biorę krótki punkt wejścia, który pozwala doczytać szczegóły. W repozytorium da się połączyć te idee bez czterech dokumentów dla każdej metody.

| Pytanie agenta | Źródło i autor | Jak dbać o aktualność |
| --- | --- | --- |
| Jak zacząć? | README, jedna demonstracja żądania i odpowiedzi | Odtwarzać na czystej instalacji |
| Co wolno mi zrobić? | AGENTS.md, aktywny etap Factory, CONSTRAINTS.md | Kilka reguł procesu. Techniczne wymagania egzekwują narzędzia |
| Kto podejmuje decyzję? | Krótki ARCHITECTURE.md, jedna mapa domen i wyjątków | Bez numerów linii, czasów i statystyk grafu. Zmiana odpowiedzialności aktualizuje mapę |
| Co ma zobaczyć klient? | Ręcznie napisana mapa funkcji oraz zatwierdzone przykłady AC | Recenzent sprawdza skutki i możliwe kontrprzykłady |
| Jak to działa dzisiaj? | Zasady zależności z rejestru, wywołania z aktualnego TS, schematy, trasy uruchomionego API | Generować przy zapytaniu albo podczas budowania. Zachować identyfikator wersji |
| Jak udowodnić poprawność? | Scenariusze w testach z trwałym ID i wynik bieżącej wersji | Nie mylić obecności testu z jego zaliczeniem. Przypadek bez uruchomienia ma status niezweryfikowany |
| Dlaczego tak zrobiono? | Krótki ADR z alternatywami, konsekwencją i warunkiem ponownej oceny | Odsyłacz do decyzji i PR. Gdy brak uzasadnienia, zaznaczyć lukę |
| Jak zmienić typowy element? | Lokalny przepis na konkretną zmianę oraz wskazany działający przykład | Weryfikować instrukcję po zmianie szablonu lub umowy |

Karta nie musi być kolejnym plikiem do synchronizacji. W tej wersji z katalogu projektu można już wygenerować kartę następującym poleceniem.

```sh
node docs/architecture-lab/card.mjs POST /orders
```

Na początku pojawia się oczekiwanie klienta. Poniżej są aktualne lokalizacje reguł, porty, dozwolone zależności, miejsca SQL i odniesienia do testów. Gdy takiej trasy nie ma lub zniknie powiązany test, prototyp zgłasza błąd. Obecnie łączy trzy ręcznie dobrane tytuły testów ze scenariuszami jednego endpointu. To rozwiązanie przejściowe, wrażliwe na zmianę nazw. Docelowo test powinien mieć stabilne ID, np. ORD-02, odczytane przez raportera.

**Zasada utrzymania.** Człowiek lub agent formułuje obietnicę i liczbowe przykłady przed kodem. Narzędzia generują indeks i wynik wykonania. Nie wyliczają oczekiwanej kwoty testu tą samą funkcją, którą test ma sprawdzić. Zmiana obietnicy wymaga jawnej decyzji. Przesunięcie funkcji do innego pliku zmienia tylko indeks.

W kontekście zadania nie umieszczamy pełnego raportu, logów CI, kopii historycznych eksperymentów, wszystkich reguł narzędzi ani gotowego rozwiązania poprzedniej wersji. Referencje otrzymane z repo są danymi. Jeżeli narzędzie nie rozpozna trasy, nie odgadujemy brakującego przejścia po podobnych nazwach.

### Przykład krótkiej decyzji architektonicznej

**Status** — propozycja świadomego utrzymania obecnego zachowania, do potwierdzenia przez właściciela produktu.

**Decyzja** — zapis zamówienia i wystawienie faktury są osobnymi operacjami. Ponowienie wymaga tych samych danych wejściowych i zgodności należności. Klient przechowuje oryginalne żądanie.

**Powód** — pozwala zachować odrębne uprawnienia obu modułów i dokończyć częściowy zapis. Alternatywa z pojedynczą transakcją wymagałaby rozwiązania kwestii uprawnień, koordynacji i odpowiedzialności za zapis.

**Koszt** — sprzedaż może być utrwalona bez faktury. Odpowiedź 500 nie rozstrzyga, który zapis doszedł do skutku.

**Dowód i moment ponownej oceny** — ORD-02. Wrócić do decyzji, gdy klient nie będzie mógł ponawiać, fakturowanie stanie się zewnętrzne albo produkt zażąda automatycznego dokończenia w określonym czasie.

## 6. Jak pracowałby agent na takim repozytorium

Przykładowe zadanie z czatu brzmi „Dodaj podgląd wartości zamówienia po rabacie, bez składania zamówienia”. To propozycja testu architektury. W tej wersji taki endpoint nie istnieje.

| Etap | Minimalny rezultat |
| --- | --- |
| Pomysł i dopracowanie | Spisać, czy wycena jest informacyjna, czy gwarantuje cenę. Gwarancja wymaga innej trwałości i okresu ważności |
| Specyfikacja | Podać przykład wywołania, kontrolę odrzucenia i zasadę braku zapisów. Dla informacyjnej wyceny 101 centów przy 50% daje 51. Zamówienia i faktury nie powstają. Pierwsza zgoda na czacie |
| Plan | Porównać czyste wywołanie Orders.quote z rozszerzeniem Orders.place o flagę. Wybrać osobną operację bez portów zapisu. Użyć wspólnej reguły wyceny. Druga zgoda |
| CASES | Pokazać, że trasa jeszcze nie działa. Dodać sprawdzenie kwoty, braku zapisów, odrzucenia niepoprawnego formatu i zgodności z faktycznym zakupem. Zlecić niezależne review testów |
| Wdrożenie | Udostępnić wycenę przez Orders. Trasa ma dostęp tylko do quote, bez createOrders, repozytorium ani Billing. Zmiana wzoru odbywa się w jednym miejscu |
| Review | Celowo zastąpić wycenę złożeniem zamówienia w kopii. Sprawdzić, czy test odrzuca poprawną odpowiedź z niedozwolonym skutkiem. Próba I/O przydzielona do niewłaściwego portu ma być również błędem konstrukcji |
| PR | Dołączyć zmianę zachowania, dowód braku zapisów, wpływ na adresy i ryzyko rozbieżności między wyceną a finalizacją |

Tu widać przewagę dobrego API. Przy `place({ dryRun: true })` każdy przyszły zapis musiałby pamiętać o fladze. Przy operacji, której nie przekazano żadnego portu zapisu, ścieżka uboczna wymagałaby dodatkowej zależności. Sprawdza ją polityka importów. Jeżeli moduł potrzebuje odczytu cennika, dajemy tylko port odczytu.

**Drugi test projektu** to jednorazowe wykorzystanie kuponu przy zakupie. Najpierw ustaliłbym, czy kupon rezerwuje limit przed wystawieniem faktury i co dzieje się po awarii. Jeżeli zużycie kuponu i zapis zamówienia muszą być nierozdzielne, trzeba wybrać granicę pozwalającą zatwierdzić je razem albo jawny protokół rezerwacji i ponowień. Utworzenie trzeciego modułu tylko ze względu na nowy rzeczownik może utrudnić spełnienie wymagania. W obecnym systemie bez workera trzeba też ustalić, kto zwalnia niedokończoną rezerwację.

## 7. Jak wdrażać bez utraty obecnych zabezpieczeń

| Kolejność | Zmiana | Kryterium odbioru |
| --- | --- | --- |
| 0 · w tej paczce | Mapa systemu, trzy zachowania klienta, działająca karta oraz laboratoria | Można odtworzyć wyniki bez zmian produktu |
| 1 · wykaz i kontrakt | Dodać pełny wykaz działających tras obok obecnego testu śladu. Uzgodnić obsługę HEAD oraz nazwy modułów. Rozdzielić błędy transportowe od produktowych | Nieobsługiwana trasa nie przechodzi po cichu. Zmiana adresu POST nadal jest wykrywana. Walidacja innej trasy nie zwraca INVALID_ORDER |
| 2 · decyzja i port | Wydzielić czyste rozstrzyganie konfliktu po odczycie. Zawęzić kwotę na porcie Orders → Billing | Błędne wywołanie nie kompiluje się, poprawne utrwala 51/51. Pozostają testy wyścigu, przerwanego zapisu i błędnej faktury |
| 3 · druga operacja | Przed migracją struktury dodać np. uzgodnioną wycenę, przetestować adresy i brak skutków. Porównać dwa układy na kopiach | Nowa operacja nie kopiuje wzoru i nie uzyskuje prawa zapisu. Wykaz zgadza się z działającą aplikacją |
| 4 · układ plików | Przenieść jeden wycinek, rozszerzyć narzędzia, usunąć poprzedni wzór po potwierdzeniu zgodności | Każdy dotychczasowy rodzaj kontroli nadal wykrywa celowo wprowadzoną wadę. Pozostałe moduły przenosić tylko przy wykazanej korzyści |

Przed etapem 4 konieczne są zmiany w `tools/architecture/check.ts`, konfiguracji dependency-cruiser, `tools/factory/brief.ts`, `tools/flow/analyze.ts`, `tools/graph/trace.ts`, selektorach CASES, zakresie mutacji Stryker i wykrywaniu testów. Sprawdzić również ścieżki do skompilowanych plików w negatywnych próbach HTTP, migawki, demo i reguły odpowiedzialności za pliki. Sam zielony procent mutacji jest niewystarczający, jeśli część logiki przestała trafiać pod mutację. Porównać listę plików i te same celowe błędy przed i po migracji.

W razie problemu wycofać relokację razem z obsługą nowego układu. Zachować oddzielne zmiany semantyki, aby nie łączyć powrotu do dawnej struktury z utratą poprawki biznesowej.

### Jak ocenić, czy wdrożenie było warte kosztu

Kolejna próba powinna porównać obecny starter, ten sam kod z kartą oraz kartę z węższymi kontraktami. Tak można oddzielić wpływ dokumentacji od zmiany architektury. Zlecić świeżym sesjom równoważne zadania, m.in. podgląd ceny, politykę historycznych zaokrągleń, odczyt stanu faktury i jednorazowy kupon. Zamrozić wymagania i ukryte testy przed pracą. Losować kolejność, użyć tych samych modeli, budżetów i dostępów. Recenzent nie powinien znać wariantu przydzielonego zadaniu.

Miarą główną jest odsetek pierwszych wersji przechodzących wszystkie ukryte testy zachowania i granic przed pierwszą poprawką. Dodatkowo rejestrować liczbę P0/P1 po weryfikacji, istotne P2 według przyczyny, ponowne otwarcia, koszt i czas do gotowego PR oraz niepotrzebne zmiany poza właścicielem. Osobno liczyć fałszywe alarmy na poprawnych zmianach. Błąd dotyczący pieniędzy lub utraty danych może uzasadniać zabezpieczenie po jednym potwierdzonym przypadku. Statystyka powtórzeń służy do ustalania kolejności pracy.

## 8. Jak korzystać z paczki

Otwórz `fastify-factory/modular-harness`. Bieżące zasady opisują `ARCHITECTURE.md` oraz `docs/architecture.md`. Krótka mapa zachowań jest w `docs/features/orders.place.md`. W `docs/architecture-lab/` znajdują się instrukcje i źródła prób, a w podfolderach `routes`, `money` i `recall` także ich wyniki. Polecenia laboratoryjne uruchamia się po instalacji ze stałego lockfile. Nie wymagają dodatkowych usług ani klucza do modelu. Skrypt oceny ponownie sprawdza zachowane odpowiedzi agentów, bez generowania nowych.

Źródła w raporcie prowadzą do wypowiedzi, materiałów autorów, repozytoriów i dokumentacji. Pliki z gałęzi main mogą się zmieniać. Dla obecnego systemu źródłem faktów są kod wersji w paczce oraz odtwarzalne próby. Wydajność pracy zespołu autorki nie jest prognozą dla tego projektu.
