# Rabaty, wykonanie T1 i T2

**RED** na starej wersji ujawnił brak walidacji domenowej (AC1) i przekazanie 101 zamiast 51 centów do zapisu (AC2). Jawne 0% wywoływało HTTP 400 przy ponowieniu (AC3). Scenariusz awarii zapisu dla 100/10% kończył się na pierwszym 400 zamiast 500 (AC4). Testy po recenzji CASES pozostały bez zmian.

**GREEN dla T1** potwierdził test `charges 101 cents at 50 percent off as 51 cents`. Operacja Orders sprawdza procent, zaokrągla wynik i przekazuje 51 do Billing. Kontrolowany port zapisu odbiera też cenę wyjściową i procent.

**GREEN dla T2** potwierdził test `discount retries require the original inputs after a failed invoice`. Po odmowie zapisu faktury dla 100/10% żądanie 90/0% daje 409 bez nowej faktury. Powtórzenie oryginału wystawia jedną fakturę na 90 centów.

Weryfikacja przykładu obejmuje typy, reguły architektury, lint, testy jednostkowe, role PostgreSQL i HTTP. Przechodzą także testy migracji starszego wiersza, zaokrągleń w obu kierunkach, współbieżnych ponowień i dwóch celowych usterek kolejności lub kompletności zapisów.

Pozostają oddzielne transakcje, potrzeba przerwy w zapisie podczas migracji i założenie o zaufanym wywołującym. Ta próba nie mierzy blokad na dużej tabeli ani czasu przestoju.
