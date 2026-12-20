# Raport wdrożenia w kopii pilotażowej

Zmiana opiera się na wariancie L21 z wcześniejszego eksperymentu. Oddzielnie zastosowałem i rozszerzyłem testy, następnie po akceptacji CASES przeniosłem logikę do Orders i dopiero później zmieniłem HTTP. Pilot sprawdza skuteczność procedury. Nie mierzy pracy autora nad nowym rozwiązaniem od zera.

## RED

W bazowej wersji 50% po uwzględnieniu C1 wystąpiło 13 nieudanych asercji portu zapisu w 43 testach Vitest. Wśród 29 pojedynczych kontroli integracyjnych cztery wykazały różnicę w zachowaniu. Nowe 41 i 50% przechodziły, bezpośrednie Orders.place przyjmowało 41%, a odcięcie INSERT powodowało 500 zamiast 400. AC2, AC3 i AC4 zawierają kontrole zachowań, które już działały. Rozpiska w CASES.md i red.json.

## GREEN

- T1, AC1–AC4. W domenie rozróżniamy żądania dopuszczalne tylko przy ponowieniu. Własny adapter zamiast próby utworzenia zamówienia odczytuje wówczas zapis i sprawdza jego tożsamość. Błąd bazy przerywa operację przed fakturowaniem. Test „Orders.place only bills allowed orders and matching retries” przeszedł na rzeczywistym PostgreSQL z obserwowanym portem Billing.
- T2, AC1–AC4. Fastify mapuje INVALID_ORDER na 400. Test „rejects a new 41% discount without either write” przeszedł. W pełnym zestawie potwierdzono poprawne ponowienia, równoległość, konflikty i awarie. Zaktualizowano przykłady. Nie zmieniono Billing, eksportów, zależności, uprawnień ani DDL.

Po obu zadaniach odświeżono Graphify. Analiza TypeScript pokazuje możliwe operacje w Orders i Billing. Skutki konkretnych ścieżek potwierdzają testy, w tym ponowienie dawnego zamówienia z niespójną fakturą. Dwa lokalne wyniki zadań w slices.json. Kontrola całej wersji w proof.json.

Wyniki lokalnego pnpm verify to 43 testy Vitest, 140 testów harnessu, 26 odmów PostgreSQL, 30 pozycji zestawu HTTP (włącznie z grupą nadrzędną) oraz 82/82 wykrytych mutacji w pięciu plikach domeny i aplikacji. Dodatkowa próba limits z wcześniejszego eksperymentu dała 297 kontroli HTTP, 91 SQL i 4 przez Orders bez błędów. W osobnej kopii celowo zignorowano INVOICE_AMOUNT_CONFLICT przy retryOnly. Zestaw HTTP bez kontroli C1 przeszedł, z kontrolą C1 zakończył się błędem. To jeden defekt odnotowany przez test i grupę nadrzędną. Logi do lokalnej recenzji są w .git/factory-session/qa. Do paczki testowej dołączono je poza projektem.
