# Mapa systemu

Jeden proces Node.js z Fastify, dwa moduły i dwie role aplikacyjne PostgreSQL. Każdy moduł ma własny schemat i migracje. Łączy się z bazą i zapisuje tylko przez wspólny pakiet [documents](packages/documents/src/documents.ts), a skutek w innym module dokańcza w tle ten sam proces.

## Zanim zmienisz kod

| Zadanie | Otwórz | Sprawdź |
| --- | --- | --- |
| Rabat, zaokrąglenie lub kwota | [Reguła ceny w Orders](packages/orders/src/domain/discountedAmount.ts) i [walidacja ceny](packages/orders/src/domain/validatePrice.ts) | `pnpm test` i rzeczywiste kwoty w obu tabelach |
| Podgląd ceny | [Wycena](packages/orders/src/operations/quote/execute.ts) i [trasa](apps/api/src/routes/orders/quote.route.ts) | `pnpm card POST /orders/quote` i [brak efektów](docs/features/orders.quote.md). Bez portów zapisu, bazy i Billing |
| Zmiana dokumentu, np. notatka | [Jak zapisać](docs/operations.md#operacja-która-zapisuje) i [fabryka Orders](packages/orders/src/infrastructure/createOrders.ts) | `pnpm card PUT /orders/:orderId/note` i `pnpm test:http` |
| Składanie zamówienia | [Przebieg](packages/orders/src/operations/place/execute.ts), [porównanie danych](packages/orders/src/operations/place/decision.ts), [SQL](packages/orders/src/operations/place/postgres.ts) | `pnpm card POST /orders` i [scenariusze klienta](docs/features/orders.place.md) |
| Wystawienie faktury | [Billing.issue](packages/billing/src/operations/issue/execute.ts) i [SQL](packages/billing/src/operations/issue/postgres.ts) | Powtórka zgodna oraz konflikt kwoty, `pnpm test:http` |
| HTTP | [Trasa zamówienia](apps/api/src/routes/orders/place.route.ts), [składanie modułów](apps/api/src/app.ts) i [zatwierdzony kontrakt](tools/routes/public.json) | `pnpm check:routes`, `pnpm check:flow` i `pnpm check:cards` |
| Import lub tabela | [Kierunki zależności](tools/architecture/modules.json) i [uprawnienia](docs/database.md) | `pnpm check:architecture` i `pnpm test:db` |

## Trzy decyzje

1. **Orders ustala należność.** Wejściowe `amountCents` oznacza cenę sprzed rabatu. Kwota wychodząca oznacza należność. Prywatny typ `Payable` rozróżnia je wewnątrz Orders. Sprawdź również mapowanie do Billing na przykładzie 101 centów i 50% rabatu. Oczekujemy 51 w obu tabelach.
2. **Billing odpowiada za fakturę.** Dostaje ID zamówienia i wyliczoną kwotę. Nie zna ceny wyjściowej ani procentu. Orders korzysta z publicznego portu `Billing.issue`. Zależność odwrotna i dostęp do cudzej tabeli są zabronione.
3. **Zapis zamówienia i faktury to osobne transakcje.** Zlecenie faktury zapisuje się razem z zamówieniem. Serwer wystawia ją od razu, a po błędzie próbuje sam, 8 razy przez około 6 godzin. Potem zamówienie pokazuje `stuck`, a log woła człowieka. Inne dane pod tym samym ID to konflikt nawet przy takiej samej należności.

[Jak dodać operację](docs/operations.md) · [Reguły importów](docs/architecture.md) · [Ślad wywołań](docs/flow.md) · [Praca w czacie](docs/factory-loop.md)

Zadania w `.features/` i odtworzenia w `examples/` mogą dotyczyć wcześniejszych wersji. Bieżące zachowanie potwierdź w kodzie i testach.
