# Graphify przed pierwszą edycją

Pełną trasę HTTP pokaże `pnpm flow POST /orders`. Poniższe przykłady `brief` oraz `impact` służą do pracy wewnątrz jednego modułu. Załóżmy, że chcesz ograniczyć kwotę wystawianej faktury. Po instalacji zależności sprawdź, co agent zobaczy przed edycją.

```sh
pnpm brief billing issue
pnpm impact billing issue
```

W pierwszym wyniku szukaj `REUSE`. Metoda `Billing.issue` już istnieje. Drugi wynik pomaga zdecydować, gdzie umieścić zmianę i który test uruchomić.

| Co sprawdzić | Miejsce w tej wersji |
| --- | --- |
| Publiczna sygnatura | [Billing.ts](../packages/billing/src/contracts/Billing.ts) |
| Wywołanie operacji z fabryki | [createBilling.ts](../packages/billing/src/infrastructure/createBilling.ts) |
| Wywołanie walidatora przed zapisem | [issueInvoice](../packages/billing/src/operations/issue/execute.ts) |
| Istniejąca reguła kwotowa | [validateInvoice.ts](../packages/billing/src/domain/validateInvoice.ts) |
| Testy i zachowanie po błędzie | [issueInvoice.test.ts](../packages/billing/tests/issueInvoice.test.ts) |
| Konsument fasady | `@app/orders`. Sprawdź wstrzyknięty port poleceniem `pnpm brief orders place billing` i przeczytaj [placeOrder](../packages/orders/src/operations/place/execute.ts) |

W aktywnym hooku Claude Code lub Codex poniższa wiadomość dołącza ten sam brief do zadania. W Cursor komendę zleca reguła projektu.

```text
[feature billing issue]
Sprawdź, czy ujemna kwota jest odrzucana przed zapisem.
Pokaż test i miejsce walidacji. Jeżeli są wystarczające, zostaw kod bez zmian.
```

Przy aktualnym grafie w wyniku `pnpm brief billing getInvoiceAmount` dla nowej operacji zobaczysz oznaczenie `example`. Reguły wystawiania faktury mogą być nieodpowiednie dla odczytu. Zacznij od kontraktu i określ, co oznacza brak faktury. Przy zmianie istniejącego zachowania oznaczenie `symbol` sugeruje przejście od konkretnej nazwy do powiązanych plików. Zawsze potwierdź dopasowanie w źródłach.

## Codzienna praca

1. **Po [przygotowaniu projektu](../README.md#przygotuj-projekt)** i instalacji zależności wykonaj `pnpm graph:status`. Stan `starter` oznacza, że dołączony [graf](../tools/graph/starter/graph.json) jest aktualny. Obsługuje brief i impact bez Pythona.
2. Jeśli chcesz **odświeżać graf**, zainstaluj [uv](https://docs.astral.sh/uv/getting-started/installation/) i uruchom `pnpm graph:setup`. Polecenie synchronizuje oddzielne środowisko Python 3.12 w `node_modules/.cache/graphify-venv` i buduje lokalny graf. Pierwsza instalacja może pobrać Pythona i pakiety. Zmiana katalogu projektu albo usunięcie node_modules może wymagać ponownego setupu.
3. **Podczas pracy** zostaw `pnpm graph:watch` w drugim terminalu lub używaj `pnpm graph:refresh` po zmianach. Obserwator czeka 850 ms po ostatnim sygnale i odbudowuje indeks w całości, gdy tego wymaga stan plików. Zatrzymasz go przez Ctrl+C. Obserwuje istniejące katalogi źródeł i testów objęte indeksem oraz `modules.json`. Po zmianie listy modułów lub dodaniu katalogu testów uruchom go ponownie. Po zmianie manifestów lub analizatora użyj `pnpm graph:refresh`. Przy problemach z powiadomieniami systemu plików użyj ręcznego odświeżenia.
4. **Przed kolejnym zadaniem** sprawdź `pnpm graph:status`. Wynik `local` oznacza aktualny plik `graphify-out/graph.json`, pomijany przez Git. Podczas pracy nad dostawcą i odbiorcą odśwież indeks między zadaniami i pobierz kontekst odbiorcy po zmianie kontraktu.
5. **Do poszerzonego wyszukiwania** użyj `pnpm graph:query "issueInvoice"` albo [lokalnego serwera MCP](graph-mcp.md). Surowe wyniki obejmują cały indeks. Parametr budżetu w natywnym CLI jest orientacyjny. W zwykłym briefie podpowiedź grafowa zajmuje najwyżej 480 znaków.

Aktualizacja wymaga samego zainstalowanego ekstraktora. Nie uruchamiaj samodzielnie `graphify install`, `graphify extract .` ani natywnego `graphify watch` na głównym katalogu. Starter buduje graf we własnym formacie z metadanymi i filtrowaniem wejścia. Nie potrzebuje dodatkowych hooków ani klucza API.

## Co trafia do agenta

| Etap | Zachowanie |
| --- | --- |
| Rejestr i kontrakt | [Generator](../tools/factory/brief.ts) sprawdza właściciela, kierunek i aktualny interfejs. `pnpm brief billing loadOrder orders` kończy się błędem `FACTORY-001` niezależnie od grafu. |
| Nawigacja | [Kod analizy](../tools/graph/trace.ts) wyszukuje symbol u właściciela. Rozwija do trzech kroków po wywołaniach w obie strony i uwzględnia testy importujące powiązane pliki. Parę implementacja–test z tego zbioru preferuje przed podobieństwem nazw. |
| Precyzja | Wskazówki bazują na `_origin=ast` i `confidence=EXTRACTED`. Numery linii dotyczą wskazanego miejsca wywołania lub definicji. `impact` zwraca do 8 dopasowań, 12 wywołań, 8 plików testowych i 12 modułów importujących fasadę. |
| Granice | Automatyczna podpowiedź podaje ścieżki właściciela. `impact` może dodatkowo wymienić nazwy zarejestrowanych konsumentów jego fasady. Sprawdź rzeczywiste użycie portu, nazwy metod i obsługę błędów w źródłach. |
| Procedura | [trace-impact](../.agents/skills/trace-impact/SKILL.md) wspiera [implement-feature](../.agents/skills/implement-feature/SKILL.md), refaktoryzację, wyszukiwanie powtórzeń i review. Procedury Addy’ego pomagają wybrać kontrakt, podział pracy i pierwszy test. |
| Egzekwowanie | `pnpm check:architecture` sprawdza politykę i graf importów dependency-cruiser. `pnpm graph` wciąż generuje diagram Mermaid. Uprawnienia weryfikuje prawdziwy PostgreSQL. `pnpm verify` działa bez instalacji Graphify. |

Graf nie rekonstruuje całego przepływu wykonania. W tym przykładzie rozpoznaje import typu `Billing` i powiązanie z fasadą. Wywołanie `billing.issue` przechodzi przez `Pick<Billing, 'issue'>`. Sam import nie wystarcza do ustalenia powiązania z `issueInvoice`. [Dodatkowa analiza TypeScript](flow.md) rozpoznaje to wywołanie przez definicję fabryki i wstrzyknięty argument. Umieszcza je w osobnym drzewie `flow_step` z etykietą `INFERRED`, używanym m.in. przez `pnpm graph:query "POST /orders"`. Import pliku przez test też nie dowodzi, że test sprawdza wymagane zachowanie. Do oceny użyj kodu, testów behawioralnych i mutacji.

## Gdy zapytanie kończy się przed zapisem faktury

W Graphify 0.9.131 zapytanie `pnpm graph:query "POST /orders"` przeszukuje do sześciu krawędzi. W tym starterze od trasy do zapisu zamówienia jest sześć, a do zapisu faktury jedenaście. Brak końca ścieżki w wyniku zapytania może zatem wynikać z limitu. Sprawdź `pnpm graph:status`, potem `pnpm flow POST /orders`. W aktywnym środowisku Graphify `pnpm test:graph:live` sprawdza obie pełne ścieżki skierowane komendą `path`. Wykonanie zapisów w PostgreSQL potwierdza `pnpm test:http`.

## Zakres indeksowania i awarie

[Skrypt](../tools/graph/build.mjs) używa [graphifyy 0.9.131](https://pypi.org/project/graphifyy/0.9.131/) z zależnościami zapisanymi w [uv.lock](../tools/graph/uv.lock). W katalogu tymczasowym umieszcza wyłącznie pliki TS z `apps/api/src` oraz `src` i `tests` zarejestrowanych pakietów. Dodaje tymczasowy tsconfig z mapą `@app/*` do fasad dla ekstraktora. Rzeczywista konfiguracja kompilatora pozostaje bez zmian. Wywołanie `graphify extract . --code-only --no-cluster --max-workers 1` wykonuje analizę kodu. Pomijane są materiały Addy’ego, dokumenty, migracje SQL, pliki środowiska, narzędzia i zależności. Nie ma wysyłania treści do LLM przez ten skrypt ani osobnego magazynu wektorowego. Do agenta trafiają ścieżki oraz wybrane metadane. Sam klient agenta może przesłać je do swojego modelu.

[Kontrola aktualności](../tools/graph/snapshot.ts) uwzględnia ścieżki, treści plików po ujednoliceniu CRLF, rejestr, manifesty aplikacji i modułów, kod analizy i rozszerzenia grafu oraz wersję ekstraktora. Działa również dla plików poza Git. Po odczycie źródeł i budowie sprawdzany jest ponownie skrót wejścia, a zapis używa podmiany gotowego pliku. Zwykła suma kontrolna pomaga wykryć uszkodzenia. Zakłada zaufaną kopię kodu i nie uwierzytelnia autora. Nie przechowuj sekretów w źródłach.

| Stan | Co zrobić |
| --- | --- |
| `stale` | Zmieniło się co najmniej jedno z powyższych wejść. Do odświeżenia grafu `brief` i `flow` pomijają jego wskazówki. Nadal działają analiza TypeScript, karty operacji i dobór przykładów po nazwie. |
| `missing` | Brak obu plików. Uruchom setup albo kontynuuj z bieżącym kodem. |
| `invalid` | Sprawdź symlinki, kompletność plików i format grafu. Uszkodzony lokalny indeks ma pierwszeństwo przed kopią startową, więc jego błąd jest widoczny. |
| Brak dopasowania symbolu | Użyj dokładnej nazwy u właściciela. Dla nowej operacji uruchom `brief`. Przeszukaj też pliki nieśledzone przez Git. |

`impact`, `graph:query` oraz start serwera MCP wymagają poprawnego indeksu. Działający serwer MCP sprawdza aktualność źródeł tylko przy starcie. Używaj obserwatora albo odświeżaj graf przed zapytaniem. Hook nigdy nie instaluje zależności ani nie uruchamia serwera.

Zakres startera jest celowo mały. Budżet to 2 MiB na plik TS, 32 MiB sumarycznie i 32 MiB na graf. Skrypt wymaga zwykłych plików oraz prostych nazw ścieżek z literami ASCII, cyframi, kropką, podkreśleniem lub łącznikiem. Dla dużego repozytorium zmierz czas odczytu i rozważ indeksy per moduł. Pełne haszowanie każdego wejścia przy każdym briefie ma koszt proporcjonalny do rozmiaru kodu.

## Sprawdzenie instalacji

```sh
pnpm test:graph
pnpm graph:setup
pnpm test:graph:live
```

Pierwszy zestaw obejmuje przypadki negatywne bez Pythona. Drugi zestaw testów uruchamia ekstrakcję, zapytanie CLI, automatyczną przebudowę i rzeczywisty proces MCP. Zobacz [zakres weryfikacji](verification.md). Po zmianie nazwy przykładowego walidatora dostosuj test integracyjny MCP do własnego kodu.

[Repozytorium Graphify](https://github.com/Graphify-Labs/graphify) · [Źródło procedur Addy’ego](addy/README.md) · [Powrót do README](../README.md)
