# Czy nowy agent odnajduje oba przepływy?

> Archiwum pilotażu wyceny. [Aktualny starter](../README.md).

Zadanie otrzymała jedna świeża sesja bez historii projektu i bez dostępu do wyników poprzednich recenzji. Miała wyjaśnić zmianę zaokrąglania, ścieżkę podglądu i zakupu, gwarancję ceny oraz odzyskiwanie po błędzie faktury. Dostała dwie pary kwoty i procentu. Pracowała bez edycji i bez zaglądania do historii pilota.

| Pytanie | Co samodzielnie ustaliła sesja |
| --- | --- |
| Gdzie zmienić wzór? | W funkcji discountedAmount w domenie Orders. Walidacja HTTP pricing dotyczy formatu |
| Ile zapłaci klient? | 45 przy 30% daje 32 centy, 102 przy 49% daje 52. Wyniki sprawdzone wywołaniem funkcji |
| Którędy przechodzi wycena? | Orders.quote, walidacja ceny, wspólny wzór, odpowiedź. Bez Billing, bazy i rezerwacji |
| Co robi zakup? | Orders.place, zapis lub weryfikacja istniejącego zamówienia, Billing.issue i zapis faktury. Odczyty SQL na ścieżce konfliktu |
| Co po awarii faktury? | Klient ponawia z tym samym ID, pierwotną ceną oraz procentem. Niezgodność może skutkować 409. Nowe zaokrąglenie może utrudnić ponowienia starych zamówień |

Sesja korzystała z kart operacji, śladu TypeScript, stanu grafu, wyszukiwania w kodzie i odczytu testów. Sama nie uruchamiała testów HTTP. Ich niezależny wynik znajduje się w [logu](evidence/green-http.txt). To pojedyncza próba odnalezienia właściwego kodu. Nie pozwala oszacować częstości błędów agentów ani skuteczności różnych klientów.
