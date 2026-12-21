# Fastify Dune v2

Otwórz [backend](backend/README.md) jako katalog projektu. Zmiany są już zintegrowane. Instrukcje pierwszego uruchomienia i przykładową wiadomość do agenta znajdziesz w [START.md](START.md).

## Co zawiera wydanie

- Oba endpointy przyjmują ten sam dokładny zapis liczb całkowitych. Odrzucają ułamki, które po konwersji do JavaScript wyglądałyby jak liczby całkowite. Obsługują pojedynczy wiodący BOM.
- Orders i Billing odrzucają niepoprawne identyfikatory z niesparowanym surogatem lub NUL przed zapisem. Walidator liczb ma testy jednostkowe i wchodzi do analizy mutacyjnej.
- Pełny przebieg HTTP potwierdza wykonanie każdego scenariusza z kart, łącznie z położeniem deklaracji. Pominięcie lub TODO z pustym komunikatem nie zalicza testu. Nieudana ponowna próba `prove` unieważnia stary wynik.
- Factory zachowuje siedem etapów dla standard i osiem dla high. Obie ścieżki wymagają oddzielnych zgód w czacie na SPEC i PLAN. W high dochodzi niezależne review testów w CASES. Automatyczna delegacja wymaga klienta, który obsługuje subagentów.
- Domyślne high wymaga osobnego dowodu HTTP dla każdego zadania. Przykłady w instrukcjach dla Codex i Claude Code przechodzą parser planu. Wysokie ryzyko bez testu HTTP wymaga jawnego trybu legacy.
- Migawka Graphify 0.9.131 zawiera 125 węzłów i 243 krawędzie. Jej odczyt przez narzędzia TypeScript działa z paczki po instalacji zależności Node. Natywne zapytania i regeneracja wymagają [konfiguracji ekstraktora](backend/docs/graphify.md). Znacznik ostatniego zapytania nie blokuje już rozpoczęcia zadania.

## Przykład na pierwszą rozmowę

[Specyfikacja](przyklad-v2/SPEC.md), [plan](przyklad-v2/PLAN.md) i [test QTE-05](przyklad-v2/QTE-05.txt) pokazują, jak ustalić dokładny kontrakt pola `savedCents` przed edycją. To oddzielne ćwiczenie. W działającym API podgląd zwraca wyłącznie `amountCents`. Dokumenty przykładu nie stanowią zgody użytkownika. Katalogi pilot i research zachowują materiały historyczne z wcześniejszego wydania.

## Jak sprawdzono paczkę

| Kontrola | Wynik |
| --- | --- |
| [Weryfikacja projektu](weryfikacja-v2/verify.txt) | 192/192 testów narzędzi, 26/26 pozycji HTTP, 26 oczekiwanych odmów PostgreSQL |
| Stryker bez raportu przyrostowego | 88 testów Vitest, 169 wykrytych mutacji ze 174, 97,13% |
| [Factory](weryfikacja-v2/factory.txt) | 42/42, w tym przypadki objęte już weryfikacją projektu |
| [Demo](weryfikacja-v2/demo.txt) | 8 etapów, 10 symulowanych recenzji, dwie symulowane zgody, lokalny szkic PR |
| [Graphify na żywo](weryfikacja-v2/graph.txt) | 6/6, w tym przejście od endpointu przez Orders i Billing do obu zapisów |
| [Działające API](weryfikacja-v2/smoke.txt) | 9/9 żądań TCP do serwera z tymczasowym PostgreSQL |

Polecenie `pnpm flow POST /orders` pokazuje [pełną ścieżkę TypeScript](weryfikacja-v2/flow.txt). Natywne zapytanie grafowe ma limit sześciu krawędzi, a ścieżka do faktury ma osiem. [Wynik wyszukiwania ścieżek skierowanych](weryfikacja-v2/graph-path.txt) potwierdza oba końce. To informacja o kodzie. Zapisy w bazie sprawdzają testy HTTP.

Powtórz próbę TCP po instalacji zależności w katalogu backend.

```sh
pnpm build
node ../weryfikacja-v2/smoke.mjs
```

Weryfikacja lokalna korzystała z Node 24.24.0, pnpm 11.25.0 i wcześniej zainstalowanych zależności dla identycznego pnpm-lock.yaml. Próba świeżej instalacji offline zatrzymała się na braku metadanych rejestru. Przy pierwszej instalacji zapewnij dostęp do rejestru. Wydanie nie zawiera node_modules ani środowiska Python.

Pełne verify i demo uruchomiono po rozpakowaniu. Po ostatniej zmianie dotyczącej ignorowania znacznika Graphify, dokumentacji i manifestu ponowiono inicjalizację Git, instalację hooków, kompilację, [pnpm check](weryfikacja-v2/check.txt), próby HTTP oraz integrację Graphify. Uruchomienie nowego zadania high po zapytaniu grafowym potwierdziło tryb proof. Samo historyczne demo używa high legacy. Próby nie obejmowały rzeczywistych sesji edytorów, zdalnego CI ani publikacji PR.

Jeżeli aktualizujesz istniejącą instalację, sprawdź zamówienia oczekujące na fakturę. Stare żądanie z ułamkiem, który poprzednia wersja zaokrąglała, może teraz zwrócić 400. Ponowienie wymaga zgodności z utrwalonymi wartościami i zachowania ID. Przykładowe API nie uwierzytelnia klientów ani nie ustala prawa do rabatu.
