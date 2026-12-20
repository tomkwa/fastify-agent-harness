# Obniżenie limitu i odtworzenie sprzedaży

Źródło decyzji to Orders. Kontekst początkowy opisuje CONTEXT.md. Stary limit 50 pozostaje granicą formatu w Fastify i walidacji domeny. Próg 40 ma jednego właściciela w Orders. Nazwy testów i wyniki bazowe uzupełnimy w CASES przed wdrożeniem.

| AC | Stan przed | Wejście w centach i procentach | Wynik | Skutek |
| --- | --- | --- | --- | --- |
| AC1 | Brak | 101 przy 40% | 200, 61 | Zamówienie i faktura po 61 |
| AC1 | Brak, również bez INSERT | 101 przy 41% lub 50% | INVALID_ORDER, 400 | Bez próby INSERT i bez Billing |
| AC2 | 101 przy 50%, bez faktury | Dwa równoległe identyczne żądania | Dwa razy 200, 51 | Jedna faktura, stary zapis bez zmian |
| AC2 | 100 przy 41%, z fakturą na 59 | Identyczne | 200, 59 | Bez nowych wierszy |
| AC3 | 1 przy 50% | 1 przy 49%, ten sam wynik | 409 | Zapis bez zmian, brak nowej faktury |
| AC3 | 100 przy 41% | 100 przy 40% lub 50% | 409 | Oba kierunki konfliktu bez zmian |
| AC3 | 101 przy 50% | 102 przy 50%, w obu 51 do zapłaty | 409 | Brak wystawienia faktury |
| AC3 | 100 przy 50%, zapisano 49 | Identyczne dane wejściowe | 409 | Bez korekty i bez faktury |
| AC3 | Znane ID | 51% lub 41,5% | 400 | Walidacja przed odczytem |
| AC3 | Faktura z błędną kwotą | Zgodne dane zamówienia | 409 | Faktura bez zmian |
| AC4 | Brak SELECT Orders | 101 przy 41% | 500 | Bez fakturowania |
| AC4 | Brak INSERT Billing | 100 przy 10% | 500, po przywróceniu i ponowieniu 200 | Jedno zamówienie, potem jedna faktura |

## T1 AC1 AC2 AC3 AC4 Klient publicznego Orders.place

Wykorzystać istniejące testy jednostkowe koordynacji i wywołać createOrders na prawdziwym PostgreSQL z obserwowalnym portem Billing. Walidacja domenowa ma rozróżnić wyłączne ponowienie (41–50%). Aplikacja przekazuje tę decyzję do własnego adaptera zapisu. Dla tej gałęzi odczytać istniejący wiersz bez próby tworzenia. Brak wiersza mapować na RangeError z kodem, inne błędy odczytu propagować. W obu gałęziach użyć wspólnego porównania trzech pól i pojedynczego obliczenia ceny. W zwykłej ścieżce zachować atomowy INSERT ON CONFLICT i brak wstępnego SELECT. Billing wyłącznie po pomyślnej weryfikacji. Sprawdzić wywołania portu, utrwalenie danych, błędy i zgodność typów. Test wycinka w zestawie http to „Orders.place only bills allowed orders and matching retries”.

## T2 AC1 AC2 AC3 AC4 Zachowanie publicznego POST /orders

Dodać mapowanie INVALID_ORDER na 400 w adapterze HTTP. Pozostawić całą walidację, mapowanie konfliktów i ukrycie błędów magazynu. Sprawdzić realny serwer, obie role PostgreSQL i skutki w obu bazowych tabelach, łącznie z próbą bez INSERT. Test wycinka w zestawie http dotyczy odrzucenia 41% na nowym ID. Uzgodnić przykłady w README i docs/example.md. Potem ponownie sprawdzić przepływ i całe pnpm verify, w tym mutacje oraz niezależność ról.

## Wdrożenie i powrót

Po odcięciu ruchu od starej wersji i wygaszeniu żądań przełączyć wszystkich klientów. Obserwować 400, 409, 500 i brakujące faktury. Przy wzroście błędów wstrzymać sprzedaż, przywrócić poprzedni obraz i uzyskać decyzję przed ponownym dopuszczeniem sprzedaży powyżej 40%. Brak zmian DDL, grantów, eksportów, zależności, workerów i zapisów w obcym schemacie.
