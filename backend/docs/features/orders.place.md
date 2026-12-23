# Złóż zamówienie i uzyskaj fakturę

Klient sklepu wysyła `POST /orders`. Zapamiętuje pierwotne dane aż do potwierdzenia. Wejściowe `amountCents` to cena przed rabatem. Odpowiedź pod tym samym kluczem pola zawiera należność. Rabat jest całkowity, pominięcie oznacza 0%. W dostarczonym starterze limit wynosi 50%. Połówkę centa zaokrąglamy w górę raz, od należności.

Podgląd i zakup odrzucają ułamki także wtedy, gdy konwersja do liczby JavaScript ukryłaby część ułamkową. Na przykład rabat `50.000000000000001` zwraca 400 na obu trasach. Poprawne całkowite wartości zapisane jako `4.50e1` pozostają dozwolone. Treść, która nie jest poprawnym UTF-8, np. „ó” zapisane jednym bajtem przez stary program kasowy, także zwraca 400. Inaczej dwa różne ID mogłyby stać się jednym.

Każdy wiersz poniżej zaczyna się od nowego ID. W obrębie wiersza używaj tego samego ID. Sprawdź w izolowanej bazie zapisy obu stron.

| Scenariusz | Działanie klienta i stan końcowy |
| --- | --- |
| ORD-01 | Wyślij 101 centów przy 50% dwukrotnie równolegle. Obie odpowiedzi 200, jedno zamówienie i jedna faktura na 51. Zmiana ceny na 102 daje 409 mimo tej samej należności. Dane bez zmian. |
| ORD-02 | Wyślij 100 przy 10% bez prawa zapisu faktury. Po 500 zostaje zamówienie na 90. Przywróć zapis. Próba 90 przy 0% daje 409 i nadal brak faktury. Ponowienie 100 przy 10% daje 200 i jedną fakturę na 90. |
| ORD-03 | Po zakupie za 99 bez rabatu zasymuluj w bazie testowej fakturę na 1. Ponowienie daje 409 i zachowuje 1. Nie naprawiaj jej przez nadpisanie. |

Weryfikacja z katalogu projektu — `pnpm test:http`. Zestaw tworzy własny serwer i tymczasową bazę, wykonuje operacje oraz odczytuje dane. Zachowaj wynik testu przed zakończeniem zadania. Sam kod odpowiedzi nie potwierdza stanu faktury.
