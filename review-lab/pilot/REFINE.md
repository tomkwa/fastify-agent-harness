# Gdzie ograniczyć rabat

Dziś zarówno schemat Fastify, jak i moduł zamówień dopuszczają 0–50%. W teście HTTP na tymczasowej bazie PostgreSQL żądanie z rabatem 50% na 101 centów zakończyło się fakturą na 51 centów. Wszystkie 18 dotychczasowych testów przeszło. Historia Git zawiera tylko stan początkowy, więc nie znamy uzasadnienia dawnego limitu.

## Rozważane warianty

- Zmiana tylko w HTTP jest najmniejsza, ale bezpośrednie wywołanie `Orders.place` nadal przyjęłoby 41%. Sama walidacja w domenie dałaby przez HTTP 500, ponieważ obecny handler nie mapuje `RangeError` na 400.
- Wybieramy zmianę granicy w regule `orders` i odpowiadającym jej schemacie HTTP. Zachowujemy `Orders.place`, obsługę błędu `INVALID_ORDER` i kolejność walidacji przed zapisem. Granica jest zapisana w dwóch miejscach, więc trzeba potwierdzić ją zarówno przez HTTP, jak i bezpośrednio w module zamówień.
- Zaostrzenie ograniczenia SQL kolidowałoby z prawidłowymi historycznymi rekordami. Dotychczasowy zakres 0–50 w bazie pozostaje. Bezpośrednie zapisy SQL są poza zakresem zmiany.

## Decyzja produktowa do potwierdzenia

Limit dotyczy rabatu z każdego żądania, także ponowienia. Powyżej 40% zawsze odpowiadamy 400 przed sprawdzaniem konfliktu identyfikatora. Dawne zamówienie z rabatem 50% pozostaje bez zmian. Jeśli brakuje mu faktury, ponowienie z 50% jej nie uzupełni, a próba obniżenia rabatu do 40% pod tym samym identyfikatorem pozostanie konfliktem 409. Nie przewidujemy wyjątku ani automatycznego przeliczenia.

Zakładamy jak dotąd całkowite procenty, domyślnie zero, zaokrąglenie kwoty należnej do centa i dotychczasowe zasady ponowień prawidłowych zamówień. Bez zmian schematu bazy, danych, praw dostępu i sposobu wystawiania faktur. Nie ma innych otwartych pytań produktowych.
