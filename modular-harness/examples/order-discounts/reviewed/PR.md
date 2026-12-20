# Zachowaj tożsamość zamówienia z rabatem przy ponowieniu
Przy tej samej kwocie końcowej dwa różne zlecenia mogłyby wystawić fakturę po częściowej awarii. Orders zapisuje teraz podstawę, procent i wynik. Różne wejścia dla tego samego ID kończą się 409 przed Billing. Dotychczasowy klient zachowuje rabat 0%.

## Weryfikacja
Przykład 101 centów z rabatem 50% daje 51. Po awarii fakturowania dla 100 i 10% zmiana na 90 i 0% daje 409 bez faktury. Oryginalne ponowienie uzupełnia jedną fakturę na 90. W tym przykładzie lokalne verify sprawdza typy, reguły architektury, lint, Vitest, Fastify przez TCP, obie role PostgreSQL oraz migrację starszego wiersza. Pełny zestaw startera i Graphify są poza zakresem odtworzenia.

## Wdrożenie i ograniczenia
Przed migracją 002 zatrzymaj zapisy i wykonaj kopię bazy. Wgraj migrację i nowy proces API w jednym oknie serwisowym. Starszy proces nie uzupełnia wymaganych kolumn. Powrót do poprzedniego zapisu wymaga odtworzenia zgodnych danych. Pole rabatu jest przeznaczone dla zaufanego wywołującego. Próba lokalna, bez merge.
