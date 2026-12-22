# Jak sprawdzić operację bez czytania całego repozytorium

Archiwalne instrukcje. Użyj [wymaganej wersji startera](../README.md). [Obecna architektura](../../backend/ARCHITECTURE.md).

Po instalacji z lockfile uruchom polecenia z katalogu projektu. Poniżej pokazano badanie `POST /orders`. Żaden ze skryptów w tym katalogu nie zastępuje istniejących bramek. Nie są podłączone do CI ani wywoływane automatycznie przy każdej wiadomości.

## Pierwsze przejście

1. Wygeneruj kartę przez `node docs/architecture-lab/card.mjs POST /orders`. Na początku zobaczysz trzy scenariusze z mapy `docs/features/orders.place.md`. Poniżej znajdziesz ślad wywołań z aktualnego TypeScript, politykę zależności z rejestru oraz miejsca testów. Indeks Graphify wzbogaca wynik, gdy jest aktualny.
2. Otwórz przypadek ORD-02 w podanym pliku. Zobacz, co zostaje w bazie po odmowie zapisu faktury. Porównaj to z kolejnością operacji w `placeOrder`.
3. Uruchom `pnpm test:http`. Sprawdź wynik testu „discount retries require the original inputs after a failed invoice”. Próbę wykonuje klient HTTP na prawdziwej bazie lokalnej. Odczyty po błędzie, niewłaściwym i prawidłowym ponowieniu są odrębnymi dowodami.
4. Dla pełnego śladu użyj `pnpm flow POST /orders --json`. Porównaj hipotetyczne ścieżki SQL z wykonanym scenariuszem. Miejsce instrukcji INSERT w kodzie nie przesądza o zapisie w konkretnej próbie.

## Ograniczenia karty

Prototyp ma trzy powiązania między identyfikatorami a literalnymi tytułami testów. Lokalizuje je przez AST. Pilnuje unikalności tytułu i zgodności listy identyfikatorów. Nie ocenia znaczenia asercji. Po zmianie tytułu, usunięciu testu, częściowym śladzie lub wywołaniu bez obsługiwanej trasy zgłasza problem. W docelowym rozwiązaniu ID powinno znajdować się w samym teście, żeby usunąć ręczne mapowanie. Po zmianie pliku TypeScript bez odświeżenia Graphify karta pokazuje `stale` oraz zero potwierdzeń z grafu. Ślad kompilatora pozostaje dostępny.

Jeśli stan produktu i oczekiwanie się różnią, ustal, czy zmieniła się zatwierdzona umowa, zepsuł się test czy wystąpiła regresja. Nie aktualizuj oczekiwań wyłącznie po to, aby odpowiadały bieżącemu wynikowi.

## Eksperymenty

| Pytanie | Próba i materiały |
| --- | --- |
| Czy wykaz tras obejmuje działające API? | [9 wariantów Fastify](routes/README.md) |
| Czy kompilator odrzuci złą kwotę? | [6 prób typów i pomiar w PostgreSQL](money/README.md) |
| Czy mały opis wystarczył do napisania funkcji? | [4 sesje, 48 sprawdzeń na odpowiedź](recall/README.md) |

[Wersja projektu](../README.md) · [Wnioski i plan zmian](../architektura-fastify-dune.md)
