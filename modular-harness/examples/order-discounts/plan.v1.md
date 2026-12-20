# Pierwszy plan rabatów

| Kryterium | Wejście | HTTP | Zapis |
| --- | --- | --- | --- |
| AC1 | 51% | 400 | brak |
| AC2 | 101 centów, 50% | 200 z kwotą 51 | 51 w obu tabelach |
| AC3 | ponowienie z inną ceną końcową | 409 | bez zmian |
| AC4 | poprawne ponowienie po błędzie faktury | 200 | uzupełnić fakturę |

## T1 AC1 Walidacja

Dodać pole do schematu Fastify i kontraktu Orders. Test HTTP dla wartości spoza zakresu.

## T2 AC2 Obliczenie

Obliczyć wynik raz w domenie Orders, potem wykorzystać obecną ścieżkę zapisu i fakturowania, podając jej tylko kwotę końcową. Billing bez zmian, bez migracji. Sprawdzić 101 i 50%.

## T3 AC3 AC4 Ponowienia

Wykonać istniejące testy HTTP ponowień i konfliktu. Sprawdzić pnpm check i pnpm verify.
