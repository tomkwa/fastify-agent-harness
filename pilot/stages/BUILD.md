# T1. Podgląd ceny w Orders

Po review CASES wdrożyłem jeden pionowy zakres. Najpierw metoda Orders.quote i testy pakietu Orders (39/39), następnie projekcja w Fastify, scenariusze i rejestr. Wygenerowałem importy i odświeżyłem migawkę Graphify.

| AC | RED na dotychczasowym kodzie | GREEN na bieżącym kodzie |
| --- | --- | --- |
| AC1 | QTE-01, QTE-02 dostawały 404 | Poprawny JSON 200, w tym 45 przy 30% daje 32, a 102 przy 49% daje 52 |
| AC2 | QTE-03 wykrywał domyślną treść Fastify przy pustym JSON | 400 INVALID_QUOTE, 413 i 415 bez zmian tabel i połączeń |
| AC3 | QTE-01 i QTE-04 dostawały 404 | Podgląd równoległy, niezależne migawki, dziennik i licznik połączeń, podgląd bez bazy. Dopiero rzeczywisty zakup używa puli |
| AC4 | Dwie asercje nieobecnej metody | Przekazanie kontrolnej kwoty 47 z reguły domenowej, odrzucenie złych liczb oraz brak wywołań Billing. Dla pary 101 i 50% zakup oraz podgląd zwracają 51, w obu tabelach 51 |

RED obejmował 2 porażki i 49 udanych prób jednostkowych oraz 4 porażki i 20 udanych liści HTTP. Próba zaliczenia T1 innym tytułem QTE-04 została odrzucona. Powiązany test QTE-01 przeszedł jako jeden liść w slices.json. SHA identyfikatora testu zgadza się z red.json. Factory prove uruchomiło pełne pnpm verify i utrwaliło wynik dla tego samego drzewa. Przeszło 51 testów Vitest, 189 testów narzędzi, 25 pozycji node:test HTTP wraz z testem nadrzędnym oraz 26 prób odmowy PostgreSQL. Stryker wykrył 120/120 mutacji w skonfigurowanym zakresie.

Dodatkowo wykonałem w kopii poza indeksem próby techniczne. Podmiana fabryki na zapis przed poprawną wyceną kompiluje się, lecz daje ROUTE-002 oraz błąd QTE-01 po wykryciu zmian w bazie. Ponowne liczenie w odpowiedzi przez mnożenie zmiennoprzecinkowe daje 31 zamiast 32 i nie przechodzi testów. W dodatkowym pomiarze przez Fastify inject sprawdziłem 10 302 wyceny względem osobnego obliczenia BigInt. Logi i skrypty są w katalogu pilota poza projektem. Te próby nie wchodzą do automatycznego dowodu prove.

Zachowano brak gwarancji między wersjami i założenie o zaufanym kliencie serwerowym. Bez sieciowego PR, wdrożenia i prawdziwych decyzji użytkownika.

## Poprawki po REVIEW

Ponownie otworzyłem CASES. Surowe liczby w QTE-03 spowodowały rzeczywistą porażkę wcześniejszego endpointu (200 zamiast 400). Factory w oddzielnej kopii zastosowało aktualną łatkę testów do wersji bazowej i odtworzyło RED. Ujednolicenie literału przez String.raw również wymagało ponowienia RED i werdyktu. T1 ponownie przeszło z identycznym tytułem testu.

R1. Podgląd włącza exactIntegers. Fastify nadal odpowiada za limit, typ treści i bezpieczne parsowanie. Tylko dla trasy z tą opcją dodatkowy odczyt tokenów JSON w Node 24 odróżnia ułamek od całkowitego Number. Koszt to dodatkowe parsowanie do 16 KiB na podglądzie. Nie zmieniamy dotychczasowych zasad przyjęcia danych zakupu. Próba 420 surowych wartości w obu polach zwróciła 73 zgodne przyjęcia i 347 zgodnych odmów w porównaniu z niezależnym BigInt. Ponownie przeszło też 10 302 porównań całkowitych.

R2. Test price-owner używa 47 z podstawionej funkcji dla 101 przy 40%, mierzy jedno wywołanie i zeruje licznik przed zakupem. W oddzielnej kopii wstawiono drugie obliczenie matematycznie zgodne z regułą. Przeszło zwykły zestaw http.test.mjs. Test z kontrolną podmianą domeny wykrył 61 zamiast 47. Dodatkowo przeszło sześć testów żywej integracji Graphify i pnpm check:task.

Weryfikacja poprawki. Dwie pełne weryfikacje uruchomione równolegle przekroczyły limity czasu testów hooków i przygotowania kopii. Nie wykorzystano tych przebiegów do zatwierdzenia. Po ponowieniu factory prove bez zmiany limitów wcześniejsze 189, 25 i 26 ponownie przeszły, podobnie jak 51 testów Vitest. Stryker w prove korzysta z raportu przyrostowego. W pilotażu weryfikujemy oddzielnie również czyste rozpakowanie i pełny zakres mutacji.
