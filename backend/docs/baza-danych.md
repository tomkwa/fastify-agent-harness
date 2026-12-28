# Baza danych i wdrożenie

## Na co dzień

Testy i przykład uruchamiają własną, tymczasową bazę PostgreSQL i po sobie sprzątają. Nie dotykają Twoich prawdziwych danych. Jeśli chcesz mieć na komputerze bazę, która zostaje, poproś: „Postaw mi lokalną bazę w Dockerze”. Agent poda, gdzie leży plik z hasłami. Bez niego nie uruchomisz jej ponownie.

Każda część programu ma w bazie własne konto. Może czytać i dopisywać tylko swoje dane, więc błąd w jednej części nie zepsuje danych drugiej.

## Gdy zmiana dotyczy danych

Zmiany w budowie bazy agent pisze i sprawdza na bazie tymczasowej. **Na prawdziwej bazie niczego nie uruchamia.** W specyfikacji i raporcie dostajesz listę kroków, które wykonuje osoba mająca do niej dostęp. Zwykle wyglądają tak:

1. Próba na kopii danych.
2. Umówiona przerwa: zatrzymanie ruchu, dokończenie trwających zamówień i kopia zapasowa, którą da się odtworzyć.
3. Zmiana bazy, a potem uruchomienie nowej wersji programu.
4. Sprawdzenie na prawdziwym przykładzie, np. ponowienie starego zamówienia. Dopiero teraz ruch wraca.

**Do chwili powrotu ruchu** można wrócić do starej wersji i kopii. Później są już nowe zamówienia, których w kopii nie ma. Sam powrót do starego programu może wtedy zablokować zapis nowych. Zapytaj agenta o drogę powrotu, zanim zaczniesz.

Zapytaj też, czy przerwa jest potrzebna. Nie każda zmiana jej wymaga.

## Własna baza i serwer

Osoba, która uruchamia program na serwerze, ustawia adresy baz w `ORDERS_DATABASE_URL` i `BILLING_DATABASE_URL`, zakłada konta i tabele, a potem używa `pnpm build` i `pnpm start`. Haseł i adresów nie wpisuj do plików projektu ani do rozmowy. [Szczegóły techniczne](agents/database.md) są po angielsku.
