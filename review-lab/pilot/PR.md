# Ogranicz rabat w POST /orders do 40% także przy ponowieniach

Dotychczas API i moduł zamówień przyjmowały rabaty do 50%. Po zmianie przyjmują całkowite wartości od 0 do 40 włącznie. Pominięcie pola `discountPct` nadal oznacza 0%.

Schemat Fastify odrzuca wyższy rabat przed sprawdzeniem identyfikatora. Klient otrzymuje HTTP 400 z `{"error":"INVALID_ORDER"}`. Ta sama granica w module zamówień chroni bezpośrednie wywołania przed zapisem i fakturowaniem. Sposób liczenia należności oraz zapisane dane pozostają bez zmian.

## Weryfikacja

- `pnpm exec vitest run packages/orders/tests` przeszło dla 33 przypadków. Testy potwierdzają m.in. 600 centów do zapłaty przy cenie 1000 i rabacie 40%.
- `pnpm test:http` przeszło dla 22 testów na tymczasowym PostgreSQL. Dwukrotne 41% nie zajmuje identyfikatora. Ponowienie dawnego zamówienia z rabatem 50% daje 400, również gdy nie ma faktury. Testy sprawdzają oba zapisy, konflikty i awarie.
- `pnpm check:fast`, `pnpm check:task`, `pnpm check` i pełna weryfikacja przez `pnpm factory prove order-discount-cap` zakończyły się powodzeniem. Wykryto 78 z 78 mutacji w badanych warstwach. [Wyniki przed poprawką i po niej](BUILD.md) i [przegląd zmian](REVIEW.md).

## Wdrożenie i ryzyko

Wydać razem API i moduł zamówień. Bez migracji i zmian uprawnień. Klienci wysyłający rabat 41–50% otrzymają 400. Ponowienie nie uzupełni brakującej faktury dla takiego zamówienia, a zmiana zapisanego rabatu na 40% pod tym samym identyfikatorem zwróci 409. Wycofanie całej wersji przywróci limit 50% bez przeliczania zapisów.

Weryfikacja była lokalna. Nie sprawdzano ruchu na mieszanych wersjach ani środowiska produkcyjnego.
