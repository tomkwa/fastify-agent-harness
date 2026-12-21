# T1. Przykłady wykonane na niezmienionym API

Dane prób HTTP obejmują istniejące rekordy i dziennik INSERT w tymczasowej bazie. Migawki odczytuje niezależny klient administracyjny. Każdy test można też uruchomić oddzielnie. Pomiar Pool.connect w QTE-01 ma pozytywną kontrolę na prawdziwym zakupie.

| AC | Dokładna nazwa testu | RED | Wymagany GREEN i stan |
| --- | --- | --- | --- |
| AC1 AC3 AC4 | QTE-01 previews the same price without writes | 404 | Dwa żądania 101 przy 50% równolegle. Oba 200 i 51. Brak zmian i pobrań połączeń. Potem zakup i po jednym zapisie na 51 |
| AC1 AC3 | QTE-02 rounds once and accepts both price limits and optional zero | 404 | 2 i 6 przy 25% dają 2 i 5. 102 przy 49% daje 52. 45 przy 30% daje 32. 1 i maksimum przy 50% dają 1 i 1073741824. 99 przy 0% lub bez rabatu daje 99. Bez połączeń i zapisów |
| AC2 AC3 | QTE-03 rejects malformed previews and never acquires a connection | 400 z domyślną treścią Fastify FST_ERR_CTP_EMPTY_JSON_BODY | Uszkodzone JSON, typy, dodatkowe klucze i zakresy dają 400 INVALID_QUOTE, XML 415, zbyt duże body 413. Migawki i liczba pobrań bez zmian |
| AC3 | QTE-04 previews even when neither database is reachable | 404 | Uruchomione API z nieosiągalnymi URL, 101 przy 50% daje 200 i 51 bez połączenia |
| AC4 | uses the Orders domain price once even when it differs from the usual answer | Brak publicznego quote | Podmieniona reguła ma zwrócić 47 dla 101 przy 40%, dokładnie jedno wywołanie, zero wywołań Billing |
| AC4 | validates preview inputs without Fastify or an invoice port | Brak publicznego quote | Złe ceny w tym 2147483648 i rabaty w tym 51% przy 100 odrzucone przez RangeError. 99 bez rabatu daje 99. 102 przy 49% daje 52. Bez faktury |

Pierwsza próba kompilacji samych testów nie przeszła przy opcjonalnej metodzie. Poprawiono zawężenie w testach przed rejestracją RED. Właściwy RED po poprawnym buildzie zawiera dwie nieudane asercje jednostkowe i cztery HTTP. Kontrole starego API przeszły. T1 jest powiązane z dokładnym tytułem QTE-01, pozostałe przypadki weryfikuje pełny zestaw.

Po REVIEW wróciliśmy do CASES. R1 rozszerza QTE-03 (AC2) o surowe liczby ułamkowe zaokrąglane przez JSON.parse do liczb całkowitych, w tym 2147483647.0000001, 50.000000000000001 i 1e-500. QTE-02 (AC1) sprawdza poprawne liczby całkowite 4.50e1 przy 30.00% oraz 100e-2 przy 0e500%. R2 w BUILD rozszerzy istniejącą, dodatkową kontrolę architektury tools/db/price-owner.test.mjs poza patchem CASES. Dla 101 przy 40% HTTP ma przekazać dokładnie 47 po kontrolowanej podmianie domeny oraz jednym wywołaniu. Asercje zakupu pozostają.
