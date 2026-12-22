# Przebieg decyzji w próbie price-preview

> Archiwum pilotażu wyceny. [Aktualny starter](../README.md).

Werdykty pochodzą z niezależnych sesji recenzentów. Obie odpowiedzi produktowe to oznaczone dane demonstracyjne. Pełne odpowiedzi i odwołania do wersji są w [dzienniku](stages/ledger.json).

## 1. IDEA · recenzent · APPROVE

Klient sklepu chce poznać należność przed zakupem. Obecne POST /orders zapisuje zamówienie i wystawia fakturę. Wynik podglądu można porównać z należnością dla tych samych danych i reguł oraz sprawdzić brak zmian w danych po kolejnych i błędnych żądaniach. Zakres obejmuje jedną cenę i opcjonalny rabat. Wyłączenia są jasne.

## 2. REFINE · recenzent · APPROVE

Porównano obliczenie w sklepie, flagę dryRun i osobne Orders.quote. Wybrany POST /orders/quote pozwala wykorzystać istniejące validatePrice i discountedAmount bez przekazywania operacji zapisu ani fakturowania. Założono zaufanego klienta serwerowego, jedną cenę w centach i opcjonalny rabat 0–50%. Podgląd służy wyłącznie do prezentacji. Zakup wymaga osobnego żądania z pierwotną ceną. Wykluczono utrwalanie wyceny, rezerwację, gwarancję przyszłej ceny i zmianę uprawnień. Do SPEC pozostają kształt odpowiedzi, błędy wejścia i sposób wykazania braku efektów ubocznych.

## 3. SPEC · recenzent · APPROVE

AC1–AC4 są spójne z regułami Orders. Dla 101 i 102 centów przy 50% wycena wynosi 51, lecz zmiana ceny przy ponowieniu zakupu z tym samym ID nadal skutkuje 409. Po awarii zapisu faktury wycena nie uzupełnia brakującego dokumentu. Robi to ponowienie zakupu z pierwotnymi danymi. AC2 i AC3 określają reakcję na błędne wejście i niedostępność bazy.

## 4. SPEC · symulacja produktu · APPROVE

DEMO. Symulowana odpowiedź klienta testowego. Brak rzeczywistej decyzji użytkownika.

## 5. PLAN · recenzent · CHANGES

T1 obejmuje AC1–AC4 od publicznego kontraktu Orders przez trasę Fastify po testy HTTP i kontrolę obu tabel. Ścieżka zakupu zachowuje Billing, a wycena ma dostać wyłącznie dane wejściowe. Brak migracji i zmian uprawnień jest spójny z projektem. Wycofanie klienta i poprzedni artefakt z rejestrem przywracają stare API. W tabeli decyzji brakuje dwóch rozróżniających przykładów.

**P1 (P2)** — .features/price-preview/PLAN.md:7–8,13 (AC1, AC4)

Każdy przykład z dodatnim rabatem daje dokładnie pół centa. Wycena zaokrąglająca każdą niecałkowitą należność w górę przejdzie te przykłady i porównanie z zakupem za 101 przy 50%. Dla 102 przy 49% poda 53 zamiast 52. Ten przypadek jest już sprawdzany dla zakupu w tools/db/http.test.mjs.

Dodać do T1 wycenę 102 przy 49% z oczekiwanym HTTP 200, dokładnie {"amountCents":52} i bez efektów ubocznych.

**P2 (P2)** — .features/price-preview/PLAN.md:9,12,19 (AC4)

Bez Fastify plan sprawdza jedynie cenę 0 i rabat 51. Cena 0 powoduje RangeError także w samym verifyPayable. Metoda sprawdzająca tylko rabat i przekazująca cenę wprost do discountedAmount przejdzie oba przykłady, a dla 2147483648 bez rabatu zwróci niedozwoloną kwotę. Schemat apps/api/src/pricing.ts zatrzyma takie żądanie przed wywołaniem metody, więc test HTTP nie wykryje luki.

Dodać bezpośrednie wywołanie Orders.quote({amountCents:2147483648}) z oczekiwanym odrzuceniem RangeError i brakiem wywołania Billing. Dla rabatu 51 ustalić cenę 100, by sam wynik obliczenia nie powodował wyjątku.

## 6. PLAN · recenzent · APPROVE

P1 rozwiązano w PLAN.md:8. Dla 102 centów i 49% rabatu należność 52,02 zaokrągla się do 52. Wymaganie HTTP 200 z jedynym polem amountCents równym 52 wykryje błędne zaokrąglenie do 53. P2 rozwiązano w PLAN.md:13. Bezpośrednie quote dla 2147483648 bez rabatu oraz 100 przy 51% musi odrzucić wejście przez RangeError bez wywołania Billing i bez zapisu. Sam verifyPayable przepuściłby oba wyniki. T1 obejmuje AC1–AC4 od kontraktu Orders.quote po trasę Fastify, testy HTTP i kontrolę obu tabel. Wycenę i zakup łączą validatePrice oraz discountedAmount. Tylko zakup zachowuje porty zapisu i Billing.issue. Plan sprawdza też błędy transportowe, równoległość i działanie bez bazy. Nie wymaga migracji ani zmian uprawnień. Wycofanie obejmuje wyłączenie klienta podglądu i przywrócenie poprzedniego API z rejestrem tras.

Zamknięte uwagi — P1, P2

## 7. PLAN · symulacja produktu · APPROVE

DEMO. Symulowana odpowiedź klienta testowego. Brak rzeczywistej decyzji użytkownika.

## 8. CASES · recenzent · CHANGES

RED potwierdza brak metody i trasy oraz błędną treść odpowiedzi 400. QTE-03 sprawdza obie tabele i dziennik po odrzuceniach. ORD-02 potwierdza po błędzie zamówienie na 90 bez faktury, brak zmian po konflikcie i jedną fakturę po ponowieniu. Pozostaje luka w sprawdzeniu kwoty zwracanej przez HTTP.

**C1 (P2)** — tools/db/http.test.mjs:313–335, packages/orders/tests/quote.test.ts:19–29

Podmiana wyniku domeny na 47 obejmuje wyłącznie bezpośrednie Orders.quote. Test tools/db/price-owner.test.mjs sprawdza tylko POST /orders. Trasa podglądu może wywołać poprawne Orders.quote, a następnie zwrócić kwotę obliczoną ponownie jako Math.round(amountCents * ((100 - (discountPct ?? 0)) / 100)). Ten wzór daje wszystkie oczekiwane wyniki QTE-01–04. Dla 45 centów przy 30% mnożenie daje jednak 31.499999999999996, więc klient zobaczy 31, a zakup wyniesie 32. Narusza to AC1 i AC4.

Dodaj do QTE-02 przypadek [45, 30, 32] wykrywający wskazany błąd. Alternatywnie sprawdź w tools/db/http.test.mjs, że POST /orders/quote przekazuje podmieniony wynik domeny 47 dla 101 przy 40% po dokładnie jednym wywołaniu.

## 9. CASES · recenzent · APPROVE

C1 rozwiązano. QTE-02 i CASES.md wymagają 32 centów dla 45 przy 30%. Błędne mnożenie przez 0,7 daje 31,499999999999996 i po zaokrągleniu 31, więc asercja odpowiedzi HTTP wykryje rozbieżność z zakupem. RED potwierdza brak metody i trasy oraz błędną treść odpowiedzi 400. QTE-03 porównuje obie tabele i dziennik zapisów po odrzuceniach. ORD-02 potwierdza po błędzie zamówienie na 90 bez faktury, brak zmian po konflikcie i dokładnie jedną fakturę na 90 po ponowieniu pierwotnego żądania.

Zamknięte uwagi — C1

## 10. BUILD · recenzent · APPROVE

Zmiany odpowiadają planowi T1. Skrót zatwierdzonych testów zgadza się z red.json. AC1. QTE-01 i QTE-02 przeszły z 404 do 200 z dokładną kwotą, w tym 51 dla 101 przy 50% i 32 dla 45 przy 30%. AC2. QTE-03 zamiast domyślnego błędu Fastify potwierdza 400 INVALID_QUOTE oraz odpowiedzi 413 i 415. AC3. Po początkowych 404 QTE-01 i QTE-04 potwierdzają równoległe wyceny i pracę bez dostępnej bazy. Migawki obu tabel, dziennik INSERT i licznik pobrań połączeń pozostają bez zmian także po odrzuceniach. AC4. Dwa testy zgłaszały brak Orders.quote. Teraz potwierdzają RangeError, jedno użycie reguły zwracającej kontrolne 47 i brak wywołań Billing. Kod współdzieli validatePrice i discountedAmount z zakupem. Po podglądzie zakup tworzy po jednym rekordzie na 51. ORD-01–03 przeszły. Według logów dokładny test QTE-01 przeszedł dla tego samego drzewa co pnpm verify z kodem 0. Przeszło 51 testów Vitest, 189 testów narzędzi, 25 pozycji HTTP z testem nadrzędnym i 26 prób odmowy PostgreSQL. Stryker wykrył 120/120 mutacji, w tym 117 wyników z pamięci podręcznej. Dodatkowe próby błędnego zapisu i zaokrąglenia oraz 10 302 porównania z BigInt są poza prove. Ocena opiera się na kodzie i dostarczonych wynikach lokalnego pilota.

## 11. REVIEW · recenzent · CHANGES

Wycena korzysta ze wspólnej reguły Orders i nie ma dostępu do zapisu. AC2 nie jest spełnione dla części ułamków przesłanych w JSON. Brakuje też kontroli, czy odpowiedź HTTP przekazuje wynik domeny bez ponownego liczenia.

**R1 (P1)** — apps/api/src/routes/orders/quote.route.ts:8–14 oraz tools/db/http.test.mjs:338–353

Wyślij surowy JSON przez curl -sS -i http://127.0.0.1:3000/orders/quote -H 'content-type: application/json' --data-binary '{"amountCents":2147483647.0000001}'. Wynik to 200 z {"amountCents":2147483647}, choć cena jest ułamkiem i przekracza maksimum. Podobnie {"amountCents":101,"discountPct":50.000000000000001} daje 200 z kwotą 51. AC2 wymaga 400 INVALID_QUOTE. Parser zaokrągla liczbę do reprezentowalnego Number przed walidacją schematu.

Sprawdź dokładną wartość tokenów liczbowych w parserze JSON dla wyceny przed utratą precyzji. Zachowaj obsługę poprawnych zapisów liczb całkowitych, limit body i błędy transportowe. Dodaj obie próby do QTE-03 jako surowe napisy JSON.

**R2 (P2)** — tools/db/price-owner.test.mjs oraz packages/orders/tests/quote.test.ts:19–32

Podmiana wyniku na 47 obejmuje Orders.quote bez Fastify, a osobny test HTTP z podmianą obejmuje tylko zakup. Zamiana send(quote) w quote.route.ts na send({ ...quote, amountCents: Math.round(request.body.amountCents * (100 - (request.body.discountPct ?? 0)) / 100) }) ponownie liczy cenę w handlerze i zachowuje wszystkie wyniki QTE-01–04, także 32 dla 45 przy 30%. Po podmianie domeny na 47 taki handler zwróci 61 dla 101 przy 40%.

W istniejącym teście price-owner przed zakupem wyślij POST /orders/quote z 101 i 40%, sprawdź dokładnie {"amountCents":47} i jedno wywołanie domeny. Wyzeruj licznik przed dotychczasową próbą zakupu.

## 12. CASES · recenzent · APPROVE

QTE-03 wysyła ułamki jako surowy JSON. Walidacja dopiero po JSON.parse przepuściłaby 2147483647.0000001 jako 2147483647. Log fraction-red potwierdza w QTE-03 odpowiedź 200 zamiast 400. QTE-02 chroni poprawne zapisy wykładnicze przed odrzuceniem. Po każdym odrzuceniu ułamka test porównuje obie tabele i dziennik zapisów. ORD-02 sprawdza, że po błędzie fakturowania i konflikcie pozostaje zamówienie na 90 bez faktury, a ponowienie pierwotnego żądania tworzy jedną fakturę na 90. Kontrola przekazania wyniku domeny przez HTTP pozostaje do weryfikacji w BUILD zgodnie z CASES.md.

## 13. CASES · recenzent · APPROVE

W QTE-03 zapis String.raw zachowuje identyczną treść żądania z jednym ukośnikiem przed u0043. Walidator sprawdzający surową liczbę wyłącznie przy dosłownym kluczu amountCents pominąłby ten przypadek. JSON.parse odczytuje klucz jako amountCents i zaokrągla ułamek do 1. Test wymaga 400 INVALID_QUOTE oraz niezmienionych obu tabel i dziennika INSERT. Log fraction-red potwierdza 200 zamiast 400 w QTE-03, bez wskazania konkretnego wejścia. Ponowny RED na bazie potwierdza dwie nieudane asercje jednostkowe i cztery przypadki HTTP. ORD-02 nadal sprawdza zamówienie na 90 bez faktury po błędzie i konflikcie oraz jedną fakturę na 90 po ponowieniu pierwotnego żądania.

## 14. BUILD · recenzent · APPROVE

Skrót zatwierdzonej łatki testów zgadza się z red.json. T1 ma ten sam identyfikator QTE-01 co RED i to samo drzewo co udane pnpm verify. AC1. QTE-01 i QTE-02 przeszły z 404 do 200, w tym 51 dla 101 przy 50%, 32 dla 45 przy 30% i 1 dla 100e-2. AC2. QTE-03 wykrył domyślną treść błędu Fastify, a przed R1 również 200 dla ułamka. Teraz podgląd sprawdza oryginalny zapis liczb i zwraca 400 INVALID_QUOTE, zachowując 413 i 415. AC3. QTE-01 i QTE-04 po wcześniejszych 404 potwierdzają równoległą wycenę i działanie bez bazy. Migawki, dziennik INSERT i licznik połączeń pozostają bez zmian także po odmowach. AC4. Dwa testy wykazały brak Orders.quote. Teraz metoda współdzieli validatePrice i discountedAmount z zakupem, odrzuca błędne liczby przez RangeError i nie wywołuje Billing. Kontrola R2 potwierdza jedno wywołanie i odpowiedź 47. Dodatkowy wzór dałby 61 i oblał test. Dopiero zakup tworzy po jednym rekordzie na 51. ORD-01–03 przeszły. Według logów przeszło 51 testów Vitest, 189 testów narzędzi, 25 pozycji HTTP z testem nadrzędnym oraz 26 prób odmowy PostgreSQL. Stryker ponownie użył wszystkich 120 wyników. Poza prove pilot wykazał zgodność 420 surowych wartości i 10 302 wycen z BigInt. Ocena na podstawie kodu i zapisanych wyników.

## 15. REVIEW · recenzent · APPROVE

R1 rozwiązano. Tylko wycena sprawdza oryginalny zapis liczb w JSON. QTE-03 potwierdza 400 INVALID_QUOTE dla obu zgłoszonych ułamków i 1e-500, a QTE-02 potwierdza przyjęcie 4.50e1 i 100e-2. Zachowano limit treści, błędy transportowe i reguły zakupu. R2 rozwiązano. Test HTTP wymaga kwoty 47 i dokładnie jednego wywołania domeny dla 101 przy 40%, po czym zeruje licznik przed zakupem. Dostarczona próba ponownego obliczenia w handlerze wykazała, że test wykrywa 61 zamiast 47. W wynikach weryfikacji przeszły też kontrole braku zapisów, konfliktów i ponowień.

Zamknięte uwagi — R1, R2

## 16. PR · recenzent · APPROVE

Opis PR odpowiada zmianom i wynikom weryfikacji. Orders.quote korzysta ze wspólnej reguły ceny bez portów zapisu. QTE-01–04 potwierdzają zgodność z zakupem, obsługę błędów i brak pobrań połączeń. Logi potwierdzają podane liczby testów, 10 302 wyceny i 420 prób zapisu liczb. Próba z podmienioną regułą wykryła ponowne obliczenie w handlerze. Opisano kolejność wdrożenia i wycofania, brak migracji, ograniczenia zaufania do klienta i informacyjny charakter wyceny. Obie decyzje produktowe oznaczono jako symulacje.
