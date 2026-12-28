# Fastify Factory · od wiadomości w czacie do gotowej zmiany

Opisujesz zmianę zwykłymi zdaniami. Agent pyta o wszystko na początku i pokazuje specyfikację. Gdy napiszesz „Akceptuję”, pisze plan, testy i kod, zleca sprawdzenie innym agentom i dołącza gotową zmianę do głównej wersji, bez kolejnych pytań. Dopóki projekt nie jest połączony z GitHubem, zmiana zostaje na Twoim komputerze.

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

## Dla Ciebie

1. [Pierwsze uruchomienie](docs/pierwsze-uruchomienie.md). Czego potrzebujesz i jak zacząć.
2. [Jak rozmawiać z agentem](docs/rozmowa.md). Co obejmuje jedna zgoda i kiedy agent się zatrzyma.
3. [Publikacja na GitHubie](docs/publikacja.md). Co ustawić raz i co się dzieje po zgodzie.
4. [Baza danych i wdrożenie](docs/baza-danych.md). Co robi agent, a co osoba z dostępem do serwera.
5. [Zabezpieczenia i zaufanie](docs/hooki.md). Co uruchamia się samo na Twoim komputerze.

## Co jest w środku

Mały sklep: podgląd ceny, zamówienie i faktura. Rabat wynosi najwyżej 50%, a połówkę centa zaokrąglamy w górę. Podgląd niczego nie zapisuje. Zamówienie i faktura zapisują się osobno: gdy faktura się nie uda, trzeba wysłać to samo zamówienie jeszcze raz i wtedy powstaje. Nic nie ponawia go samo. To przykład dla zaufanego systemu, który nie sprawdza, kto zamawia. [Oczekiwane zachowanie zamówienia](docs/features/orders.place.md) i [podglądu](docs/features/orders.quote.md).

## Dla agenta i osoby technicznej

[Zasady pracy](AGENTS.md) · [Mapa systemu](ARCHITECTURE.md) · [Dodanie operacji](docs/agents/operations.md) · [Baza i migracje](docs/agents/database.md) · [Wysokie ryzyko](docs/agents/high-risk.md) · [Importy i kody błędów](docs/agents/architecture.md) · [Ślad wywołań i Graphify](docs/agents/flow.md) · [Czego dowodzą testy](docs/agents/verification.md) · [Odtwarzany przykład](examples/order-discounts/REPORT.md)
