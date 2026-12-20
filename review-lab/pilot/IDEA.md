# Limit rabatu przy składaniu zamówienia

Klient korzystający z `POST /orders` może dziś złożyć zamówienie z rabatem aż do 50%. Sprzedawca chce ograniczyć rabat do 40% włącznie i móc polegać na tej granicy także przy ponowieniu żądania.

Dla poprawnego nowego zamówienia na 1000 centów z rabatem 40% oczekujemy HTTP 200 i kwoty 600 centów. Przy 41%, 50% i każdej wartości powyżej 40% oczekujemy HTTP 400 bez zapisu zamówienia ani faktury, również przy ponowieniu z tym samym identyfikatorem, w tym dla dawnego zamówienia z takim rabatem.

Zachowujemy historyczne zamówienia i faktury bez zmian. Poza zakresem są migracja danych, zmiana sposobu zaokrąglania, fakturowania i reguł ponowień dla dopuszczalnych rabatów.
