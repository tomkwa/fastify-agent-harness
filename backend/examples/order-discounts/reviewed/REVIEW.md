# Kontrola zmiany ceny

Zmiana obejmuje Fastify, Orders, migrację i testy. Klient przekazuje cenę wyjściową, odpowiedź zawiera końcową należność. Billing zachowuje dotychczasowe API, tabele i uprawnienia.

- Domena oblicza należność raz. Dla int4 mnożenie przez 100 mieści się w bezpiecznym zakresie. Przy dodatnim wejściu i rabacie do 50% kwota wynosi co najmniej jeden cent.
- Po konflikcie ID adapter porównuje pierwotną kwotę, procent i wynik przed wywołaniem Billing. Testy obejmują zmianę samego procentu, kolizje po zaokrągleniu, brak i jawne zero oraz równoczesne żądania.
- Dla klientów bez rabatu pozostaje możliwe poprawne ponowienie. Po awarii fakturowania zamówienie już istnieje, ponieważ zapisy odbywają się w osobnych transakcjach.
- Próby celowych usterek wykrywają zamianę kolejności zapisów i pominięcie faktury. Korekty testów przepływu i mutacji widać w różnicach kodu. Demo nie wykonuje tych dwóch zestawów.
- Migracja wymaga wyłączenia starego procesu. Nie zmierzono czasu blokady na dużej tabeli. Publiczny sklep wymaga osobnego sprawdzenia uprawnienia do rabatu.
