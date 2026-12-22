# Podgląd ceny po rabacie bez utworzenia zamówienia

> Archiwum pilotażu wyceny. [Aktualny starter](../README.md).

## Problem i zmiana dla klienta

Koszyk potrzebuje kwoty do wyświetlenia przed zakupem. POST /orders utworzyłby zamówienie i fakturę. Dodajemy POST /orders/quote dla zaufanego klienta serwerowego. Dla {"amountCents":101,"discountPct":50} zwraca HTTP 200 z {"amountCents":51}. Nie wymaga orderId, połączenia z bazą ani faktury. Przy zakupie wyślij pierwotne 101, 50% i nowe ID. Wycena nie gwarantuje ceny po zmianie reguły.

Cena wejściowa to 1–2147483647 centów, opcjonalny rabat to 0–50% z domyślnym zerem. Podgląd wymaga liczb całkowitych. Odrzuca dodatkowe pola i wartości ułamkowe, także zaokrąglane przez JSON.parse. Błędne dane to 400 INVALID_QUOTE. Obowiązują 413 PAYLOAD_TOO_LARGE i 415 UNSUPPORTED_MEDIA_TYPE.

## Implementacja i weryfikacja

Fastify przekazuje żądanie do Orders.quote. Ta operacja dostaje wyłącznie dane i korzysta z istniejących validatePrice oraz discountedAmount. Kontrakt pure wyklucza pobranie portu zapisu. Brak zmian w Billing, schemacie i uprawnieniach. Warstwa transportowa dodaje obsługę ścisłej reprezentacji liczb włączoną dla podglądu.

- QTE-01–04 sprawdzają równoległość, kwoty, błędy transportowe, migawki tabel i pobrania połączeń oraz działanie przy niedostępnej bazie. Dopiero zakup tworzy po jednym rekordzie na 51. Zachowano próby konfliktów i ponowień.
- Wykonano pnpm factory prove z pnpm verify. Przeszło 51 testów Vitest, 189 testów narzędzi, 25 pozycji HTTP z nadrzędnym testem oraz 26 prób odmowy w PostgreSQL. Stryker dotyczy domeny i wskazanych operacji.
- Niezależnie od powyższego w laboratorium sprawdzono 10 302 wyceny i 420 surowych reprezentacji pól liczbowych. Próba kontrolna wykrywa drugi wzór w handlerze nawet wtedy, gdy zgadzają się wszystkie zwykłe przykłady. Po podmianie domeny oczekiwana jest kwota 47.

## Wdrożenie i wycofanie

Wymień wersję API przed włączeniem wywołań klienta. Sprawdź podgląd 101 i 50% oraz stan tabel. Brak migracji. Przy wycofaniu wyłącz wywołania klienta i przywróć poprzedni artefakt z poprzednim rejestrem tras. Nie trzeba migrować danych z podglądu.

## Ograniczenia i ryzyka

Kontrola surowych liczb kosztuje dodatkowy odczyt JSON na wycenie, przy limicie 16 KiB. Zakup zachowuje dotychczasową interpretację JSON. Podgląd jest informacyjny. Brak uwierzytelnienia i sprawdzania prawa do ceny w tym przykładzie. Nie należy traktować danych z przeglądarki jako źródła ceny do rozliczeń.

Pilotaż lokalny. Obie decyzje produktowe to oznaczone symulacje. Weryfikacja nie obejmuje klienta graficznego, publicznej sprzedaży, zdalnej publikacji ani wdrożenia.
