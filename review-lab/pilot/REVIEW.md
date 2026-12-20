# Przegląd limitu rabatu

Porównałem indeks z bazą `d8076b2`, sprawdziłem zmiany poza indeksem i listę nowych plików. Siedem plików objętych T1 i T2, w tym dwa pliki produkcyjne. Poza nimi są wyłącznie dokumenty i wyniki tej funkcji. Brak rozbieżności z AC1–AC5 wymagających poprawek.

## Próby podważenia zmiany

- **Pominięcie HTTP.** `createOrders` przekazuje `Orders.place` do `placeOrder`. Przy 41% już `validateOrder` odrzuca wywołanie, więc nie dochodzi do obliczenia, zapisu ani fakturowania. W HTTP oddzielny limit w schemacie zapewnia 400 zamiast 500. Oba miejsca mają testy po obu stronach granicy.
- **Stary klucz.** Dla zamówienia z rabatem 50% bez faktury wadliwy kod mógłby wystawić fakturę przy ponowieniu. W obu wariantach rekordu historycznego odpowiedź to 400, audyt pozostaje pusty i rekordy się nie zmieniają. Dla próby obniżenia rabatu do 40% pozostaje 409.
- **Ta sama należność z różnych danych.** Przy 40% kwoty 103 i 104 dają po 62 centy. Identyczne próby równoległe wystawiają jedną fakturę, zmiana ceny zwraca 409. Zmiana 40% na 39% przy jednym cencie także daje 409. Utrzymano testy zaokrąglania, w tym połowy centa.
- **Awaria zapisu.** Przy odmowie zapisu faktury zamówienie zostaje. Późniejsze 41% daje 400. Dopiero powrót do pierwotnego 10% uzupełnia fakturę. Testy nadal sprawdzają role, kolejność i brak dodatkowych zapisów.

## Zakres kontroli

Sprawdziłem rejestr, eksporty, wywołania, adaptery, reguły SQL i zamykanie połączeń. Nie zmieniono zależności, migracji, uprawnień, progów ani kontroli negatywnych. Wstawienie historycznych zamówień przez administratora dotyczy jedynie bazy tymczasowej, przed włączeniem audytu.

`git diff --cached --check` i `pnpm check` przeszły. Pełne wyniki `pnpm factory prove order-discount-cap` są w BUILD i proof.json. Po zmianie `pnpm impact orders validateOrder` zwróciło błąd nieaktualnego indeksu Graphify. Nie ma lokalnego ekstraktora. Wywołania sprawdziłem w aktualnych źródłach i przez `pnpm flow POST /orders` z analizą TypeScript.

Nie sprawdzano ruchu na mieszanych wersjach ani środowiska produkcyjnego. Ryzyko dla klientów wysyłających 41–50% dotyczy również ponowień historycznych. Wycofanie wersji przywróci wcześniejszą granicę.
