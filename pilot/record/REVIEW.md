# Przegląd przed szkicem PR

Prześledzono POST /orders, publiczne Orders.place, regułę validateOrder, placeOrder, adapter Orders oraz port Billing aż do dwóch oddzielnych schematów. Tylko Orders wylicza należność i podejmuje decyzję o progu 40%. Fastify nadal przyjmuje format do 50%. Nie ma nowego eksportu, uprawnienia, zależności, migracji ani zapytania do obcego schematu.

Sprawdzono cztery kontrprzykłady.

1. Zmiana samego maximum na 40 odcięłaby klienta po przerwanym fakturowaniu. Próby na wcześniej utworzonych 41 i 50% potwierdziły obsługę ponowień.
2. Porównanie samej należności przepuściłoby zmianę 101 na 102 przy 50% oraz zmianę procentu przy jednym cencie. Testy sprawdzają oba konflikty oraz wynik w bazie.
3. Traktowanie błędu SELECT jak braku zamówienia ukryłoby błąd uprawnień pod 400. Przy odebranym SELECT poprawne wejście daje 500. Przy odebranym INSERT nowy wysoki rabat nadal daje 400.
4. Recenzent CASES zgłosił C1. Celowe pominięcie konfliktu faktury przeszło bez tej kontroli i zostało wykryte po jej przywróceniu. Zachowano także kontrolę dla zerowego rabatu i wcześniejsze przypadki zaokrąglenia.

Pełne wyniki w BUILD.md. Brak danych o częstotliwości takich zdarzeń w ruchu produkcyjnym. Zakładamy istniejące zaufanie do klienta i odcięcie starszych procesów przy przełączeniu. Zapisy nie są jedną transakcją. Nie gwarantujemy dostarczenia faktury bez ponowienia przez klienta.
