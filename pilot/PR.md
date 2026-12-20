# Ogranicz nowe rabaty do 40% i zachowaj ponowienia dawnych zamówień

## Cel i zachowanie

Nowe zamówienie z rabatem 41–50% zostaje odrzucone przed zapisem i fakturowaniem. Fastify zwraca 400. Orders nadal rozpoznaje zgodne ponowienia objęte poprzednim limitem 50%. Po awarii fakturowania ponowienie może uzupełnić brakującą fakturę. Zmiana danych przy tym samym kluczu i poprawnym formacie daje 409, również przy identycznej należności. Błąd odczytu daje 500.

Próg jest w domenie Orders. W ścieżce 41–50% adapter sprawdza istniejący wiersz bez próby tworzenia. Przy 0–40% zachowano INSERT ON CONFLICT bez wstępnego odczytu. Billing przyjmuje wyliczoną kwotę przez swój kontrakt. Brak zmian DDL, grantów i zależności.

## Weryfikacja

- Wywołanie Orders.place i POST /orders sprawdzone niezależnie. Równoległe ponowienia historycznego zamówienia za 101 centów przy 50% zostawiają jedną fakturę na 51 centów.
- Konflikt z fakturą na 1 cent zwraca 409 i nie zmienia kwot. Przy 101 centach i rabacie 40% należność wynosi 61 centów. Nowy zakup z rabatem 41% zwraca 400. Potwierdzono to dla 101 centów przy zwykłych uprawnieniach oraz dla 15 centów bez uprawnienia INSERT.
- Pełne pnpm verify zakończone powodzeniem. 43 testy Vitest, 140 kontroli harnessu, 30 pozycji HTTP z grupą nadrzędną, 26 potwierdzonych odmów w PostgreSQL oraz 82 wykryte mutacje w pięciu plikach. Szczegóły w BUILD.md.

## Wdrożenie i ryzyka

Wstrzymać ruch do starszych procesów i zakończyć obsługę rozpoczętych żądań. Po przełączeniu wszystkich klientów obserwować 400, 409, 500 i zamówienia bez faktur. Klient nadal odpowiada za ponowienie po przerwaniu drugiego zapisu. Brak rezerwacji starego limitu dla zamówienia, które nie zostało zapisane.

W razie regresji zatrzymać sprzedaż i przywrócić poprzedni obraz. Przed przywróceniem ruchu potwierdzić zgodę na ponowne dopuszczenie nowych rabatów do 50%. Dane pozostają zgodne w obu wersjach.

Pozostaje uwaga dokumentacyjna R1. Ogólny opis w docs/example.md przedstawia standardową ścieżkę zapisu. Powyżej 40% po stronie Orders wykonywany jest wyłącznie odczyt.

## Zakres próby

Lokalny szkic z pilotażu w osobnym repozytorium. Obie decyzje produktowe zasymulowano. Brak publikacji i wdrożenia na produkcję.
