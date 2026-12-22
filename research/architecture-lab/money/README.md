# Którą kwotę przyjmie Billing?

> Archiwum sprzed migracji. [Obecna architektura](../../../backend/ARCHITECTURE.md).

Obecne `placeOrder` prawidłowo przekazuje cenę po rabacie. TypeScript dopuszcza jednak także `billing.issue(input)`, gdy `input` ma typ wejścia `Orders.place`. Oba kontrakty wymagają `orderId` i `amountCents`. Dodatkowe pole `discountPct` w przekazanej zmiennej tego nie zmienia.

Dla 101 centów i 50% rabatu oba wywołania `Orders.place` zwróciły 51 i status `invoiced`. Odczyt z jednorazowego PostgreSQL ujawnił różnicę.

| Podłączenie Billing | Zamówienie | Faktura |
| --- | ---: | ---: |
| Obecne | 51 | 51 |
| Celowo błędne, przekazuje wejście sprzed rabatu | 51 | 101 |

Ponowienie drugiego zamówienia z poprawnym podłączeniem zakończyło się błędem `INVOICE_AMOUNT_CONFLICT`. Próba dotyczy wystawienia faktury. Nie wykonuje płatności.

## Co wykrywa kompilator

- Pole `payableCents` w przykładowym kontrakcie Billing blokuje bezpośrednie przekazanie wejścia (TS2345). Przepisanie `payableCents: input.amountCents` nadal przechodzi.
- Prywatny port `Issue` w Orders przyjmuje wyłącznie `Payable`. Odrzuca zarówno `number`, jak i `Original` (TS2322). Akceptuje wynik obliczenia ceny. Adapter mapuje go na obecne `Billing.issue`, zachowując kierunek Orders → Billing bez nowej paczki i zmian publicznego API.

To wariant sprawdzony na poziomie typów. Ochrona obejmuje wywołania przez port. Poprawność obliczenia i mapowania trzeba nadal sprawdzać w działającym kodzie.

## Powtórzenie

W katalogu głównym projektu po instalacji zależności, na Node 24, uruchom

```sh
pnpm build
node docs/architecture-lab/money/run.mjs
```

Skrypt sprawdza sześć przykładów w pamięci, następnie uruchamia oba warianty na publicznych fabrykach modułów i porównuje zapisy. W [results.json](results.json) wartość `diagnostic: null` oznacza akceptację przez kompilator.
