# Decyzja o podglądzie

Przyjmujemy taki sam zaufany system sprzedaży i zakres danych jak przy zakupie. Cena jest wejściem klienta serwerowego. Użytkownik sklepu nie ustala sam uprawnień do rabatu. Wyliczenie służy wyłącznie do prezentacji. Sprzedaż nadal wymaga oddzielnego wywołania z pierwotną ceną.

| Wariant | Spójność wzoru | Ryzyko zapisu | Koszt |
| --- | --- | --- | --- |
| Liczyć w sklepie | Dwa miejsca do synchronizacji | Brak | Rozjazd zaokrągleń po zmianie |
| Flaga dryRun w place | Jeden wzór | Zapis przy pominięciu warunku | Niejednoznaczne ID i faktura |
| Osobna Orders.quote | Reguła i walidacja Orders | Operacja nie dostaje portów zapisu | Jeden nowy kontrakt i trasa |

Wybieramy osobny POST /orders/quote z body JSON. Jest spójny z formatem zakupu i nie wymaga zmian istniejącego adresu. Brak identyfikatora, utrwalonej wyceny, ważności, rezerwacji i migracji. Przykład liczy jedną cenę przy rabacie 0–50% zgodnie z bieżącą regułą. Wyliczamy należność raz. Nie ma zmiany źródła autoryzacji ani obietnicy niezmienności po aktualizacji reguł.

Do rozstrzygnięcia w SPEC pozostają kształt odpowiedzi, błędy wejścia i dowód braku efektów. Warunkiem zmiany projektu byłoby wymaganie honorowania historycznej wyceny.
