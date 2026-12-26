# Złóż zamówienie i uzyskaj fakturę

Klient sklepu wysyła `POST /orders` z numerem zapisu w nagłówku `Idempotency-Key` (uuid). Zapamiętuje numer i pierwotne dane aż do potwierdzenia, a powtórka wysyła to samo. Wejściowe `amountCents` to cena przed rabatem. Odpowiedź pod tym samym kluczem pola zawiera należność. Rabat jest całkowity, pominięcie oznacza 0%. W dostarczonym starterze limit wynosi 50%. Połówkę centa zaokrąglamy w górę raz, od należności.

Podgląd i zakup odrzucają ułamki także wtedy, gdy konwersja do liczby JavaScript ukryłaby część ułamkową. Na przykład rabat `50.000000000000001` zwraca 400 na obu trasach. Poprawne całkowite wartości zapisane jako `4.50e1` pozostają dozwolone. Treść, która nie jest poprawnym UTF-8, np. „ó” zapisane jednym bajtem przez stary program kasowy, także zwraca 400. Inaczej dwa różne ID mogłyby stać się jednym.

Odpowiedź to całe zamówienie, takie jak w [odczycie](orders.open.md). Zlecenie faktury zapisuje się razem z zamówieniem. Pole `invoice` mówi, co się z nią dzieje: `issued` to wystawiona, `waiting` oznacza, że serwer dokończy ją sam, `stuck` wymaga człowieka. Serwer próbuje 8 razy przez około 6 godzin, zawsze pod tym samym numerem.

Każdy wiersz poniżej zaczyna się od nowego ID. W obrębie wiersza używaj tego samego ID. Sprawdź w izolowanej bazie zapisy obu stron.

| Scenariusz | Działanie klienta i stan końcowy |
| --- | --- |
| ORD-01 | Wyślij 101 centów przy 50% dwukrotnie równolegle pod tym samym numerem. Obie odpowiedzi 200, jedno zamówienie i jedna faktura na 51. Druga odpowiedź może jeszcze pokazać `waiting`. Zmiana ceny na 102 daje 409 mimo tej samej należności: pod tym samym numerem `SAVE_ID_REUSED`, pod nowym `ORDER_CONFLICT`. Dane bez zmian. Powtórka po usunięciu zamówienia daje 410 `GONE`, bo zapis się udał. |
| ORD-02 | Wyślij 100 przy 10% bez prawa zapisu faktury. Odpowiedź 200 z `waiting`, zostaje zamówienie na 90. Przywróć zapis. Próba 90 przy 0% daje 409. Ponowienie 100 przy 10% daje 200 i nadal `waiting`. Serwer sam wystawia jedną fakturę na 90, bez udziału klienta. |
| ORD-03 | Zasymuluj w bazie testowej fakturę na 1 pod ID, którego jeszcze nie użyto, i kup za 99 bez rabatu. Odpowiedź 200 z `waiting`. Faktura zostaje na 1, nie naprawiaj jej przez nadpisanie. Po ostatniej próbie serwer staje, zapisuje błąd w logu, a zamówienie pokazuje `stuck`. Gdy człowiek poprawi fakturę i wznowi zlecenie, zamówienie pokazuje `issued`. |

Weryfikacja z katalogu projektu — `pnpm test:http`. Zestaw tworzy własny serwer i tymczasową bazę, wykonuje operacje oraz odczytuje dane. Zachowaj wynik testu przed zakończeniem zadania. Sam kod odpowiedzi nie potwierdza stanu faktury.
