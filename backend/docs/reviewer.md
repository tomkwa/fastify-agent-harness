# Recenzent w bieżącym kliencie

Mechanizm korzysta z delegowania w kliencie, w którym zaczynasz rozmowę. Nie uruchamia drugiego klienta. Subagenci zużywają zasoby bieżącego konta według zasad dostawcy. SOL Loop oznacza tu sposób prowadzenia kolejnych recenzji. Profil recenzenta dziedziczy model sesji, nie wymusza konkretnego modelu GPT ani dostępu Claude Code do OpenAI.

| Klient | Opcjonalny skrót w samodzielnym kliencie | Jak odbywa się delegowanie |
| --- | --- | --- |
| [Codex](https://developers.openai.com/codex/subagents) | `$factory` z [katalogu projektu](../.agents/skills/factory/SKILL.md) | Natywny subagent z [profilem TOML](../.codex/agents/sol-reviewer.toml). Tryb odczytu jest instrukcją, uprawnienia zależą od sesji nadrzędnej. |
| [Claude Code](https://code.claude.com/docs/en/sub-agents) | `/factory` w głównym wątku | `Agent` z `subagent_type: sol-reviewer`. [Profil](../.claude/agents/sol-reviewer.md) ogranicza narzędzia do Read, Grep i Glob. |

W [T3 Code](https://t3.codes/docs/subagents) zacznij zwykłą wiadomością. W pierwszej kolejności agent używa narzędzia dostawcy. Jeśli dostępne jest tylko `delegate_task` T3, przekazuje tą drogą instrukcje recenzenta oraz materiał z bieżącego katalogu. Zgody produktowe zbiera główny wątek.

Przy braku wyboru nazwanego profilu agent może przekazać pełne instrukcje świeżemu subagentowi ogólnemu. Jeżeli delegowanie jest niedostępne, praca zatrzymuje się z otwartą recenzją. Nie ma automatycznego przełączenia na zewnętrzną usługę ani zastępowania recenzenta autorem.

## Kryteria i testy

W SPEC recenzent porównuje każde kryterium akceptacji z dosłownym zleceniem w IDEA. Jeśli możliwe są różne wyniki, a autor przedstawił jeden jako przesądzony, recenzent blokuje etap. Takie przypadki trafiają do `Open choices` i [rozpoczynają decyzję o SPEC](factory-loop.md#jedna-decyzja-specyfikacja).

W CASES i w standardowym BUILD recenzent najpierw ustala oczekiwany wynik z zatwierdzonego AC, potem czyta asercję. Rozbieżność lub oczekiwanie oparte wyłącznie na bieżącym kodzie blokuje etap.

## Jedna runda

1. `pnpm factory run <id>` przygotowuje pakiet w lokalnym katalogu Git `factory-session`. Zawiera dokumenty do tego etapu i wcześniejsze uwagi. Na etapie CASES dochodzą zmiany testów i RED. Od BUILD recenzent dostaje wynik pełnej weryfikacji, listę plików i zmiany w indeksie względem wersji bazowej. W trybie `high` widzi też wyniki kolejnych zadań. Jeśli po zmianie bazy `main` zmienił pliki, które zmienia też funkcja, pakiet PLAN zawiera pole `main` z listą tych plików i ich zmianą.
2. Dla `spawn` główny agent przekazuje dokładne zlecenie jednemu nowemu recenzentowi i czeka. Jeśli recenzent nie może odczytać ścieżki z pakietem, agent przekazuje cały pakiet narzędziem delegowania. Recenzent tylko czyta. Brak dostępu do wymaganego dowodu zgłasza z podaniem lokalizacji.
3. Recenzent zwraca dwie linie. Pierwsza zawiera pełny identyfikator zlecenia (`ticket`), druga jeden zwarty obiekt JSON. Główny agent porównuje pierwszą linię z wysłanym identyfikatorem i podaje wyłącznie drugą, bez zmian, na standardowym wejściu `pnpm factory submit <id> <ticket> -`. Przy niezgodności lub nieaktualnej odpowiedzi sprawdza stan i ponawia zlecenie.
4. Od drugiego odrzucenia tego samego etapu `run` wskazuje [rozjemcę](#rozjemca-od-drugiego-odrzucenia), zanim autor zacznie poprawiać. Przy pierwszym autor od razu odtwarza problem. Wprowadza najmniejszą wystarczającą poprawkę i uruchamia test dotyczący zmiany albo przedstawia kontrdowód w pliku takim jak `SPEC.reply.md`. Szuka tej samej przyczyny w kodzie, który już istnieje. Gdy druga uwaga trafia w ten sam mechanizm, nie dokłada kolejnego wyjątku, tylko go upraszcza albo zawęża obietnicę. Miejsca spoza zmiany nie rusza. Wymienia je z przykładem w raporcie końcowym. Odświeża wymagane wyniki i wraca do `run` po niezależną ocenę.
5. Limit to trzy odrzucenia danego etapu, a dla `high` pięć. Akceptacja po drodze go nie odnawia. Decyzje rozjemcy się nie liczą. Po wyczerpaniu limitu tylko użytkownik może otworzyć kolejny cykl. Jeśli rozjemca zamknął wszystkie uwagi, etap dostaje jeszcze jedną, ostatnią recenzję. Zgoda na wznowienie dotyczy tylko dodatkowych rund. `APPROVE` dla SPEC uruchamia oczekiwanie na [decyzję użytkownika](factory-loop.md#jedna-decyzja-specyfikacja), chyba że to zatwierdzona już następna część. Dla pozostałych etapów pozytywna ocena recenzenta wystarcza. Zadanie bez linijki `Delivery` pyta też o PLAN.

## Rozjemca od drugiego odrzucenia

Recenzent ma szukać dziur, więc zawsze jakąś znajdzie. Pierwsza recenzja etapu wykrywa prawdziwe błędy i autor naprawia wszystko, co ona wykazała. Gdy etap zostaje odrzucony drugi raz, o każdej otwartej uwadze decyduje świeży subagent `sol-arbiter`, który nie pisał ani kodu, ani recenzji.

| Decyzja | Kiedy | Co dalej |
| --- | --- | --- |
| teraz | Ktoś trafi na to w zwykłym użyciu albo po zwykłej awarii. Zawsze przy utracie lub ujawnieniu danych, złej kwocie, złym dostępie, niedziałającym produkcie i pozornie udanym odtworzeniu | Uwaga wraca do autora pod tym samym identyfikatorem |
| później | Prawda, ale wymaga nietypowej wartości lub momentu, a szkoda jest mała | Trafia do `## Put off` w PR.md, a po publikacji do GitHub Issues z etykietą `edge-case` i warunkiem, przy którym stanie się ważna. Jeśli SPEC obiecuje inaczej, ten wyjątek otwiera raport końcowy |
| wcale | Uwaga jest błędna albo dotyczy wymyślonego wariantu | Zamknięta z uzasadnieniem |

Decyzja jest osobnym wpisem w `ledger.json` w tym samym formacie co recenzja. Nie zatwierdza etapu, robi to nadal recenzent. Późniejsi recenzenci widzą zamknięte uwagi w `previous.settled` i mogą do nich wrócić tylko z nowym dowodem. W Claude Code rozjemca pracuje na Opus 5.6 z wysokim wysiłkiem, w innych klientach na modelu sesji. Dzienniki sprzed wprowadzenia rozjemcy pozostają ważne.

## Jedno spojrzenie na uproszczenia

Pod koniec BUILD, gdy testy zmiany przechodzą, a pełna weryfikacja jeszcze nie ruszyła, świeży subagent `sol-simplifier` czyta zmianę z jednym pytaniem: czy ten sam wynik da się mieć prościej. Autor sprawdza każdy pomysł w kodzie, wprowadza te, które się bronią, i zapisuje decyzje w `BUILD.md` pod `## Simplified`. Odbywa się to raz na funkcję, niczego nie blokuje i o nic nie pyta użytkownika. W Claude Code ten subagent pracuje na Opus 5.6 z wysokim wysiłkiem, w innych klientach na modelu sesji.

## Co sprawdzić po poprawce

Pole `scope` zwracane przez `run` odpowiada `focus.mode` w pakiecie. Tryb `full` oznacza sprawdzenie całego materiału dla danego etapu. Jest używany przy pierwszej ocenie, gdy w bieżącym katalogu Git brakuje wiarygodnej wersji do porównania oraz po wykryciu zmian wcześniejszych wymagań, publicznych kontraktów, bazy lub reguł projektu. [Mechanizm porównania](../tools/delivery/focus.mjs) rozpoznaje wybrane pliki i ścieżki.

W trybie `delta` recenzent sprawdza każdą otwartą uwagę, różnice względem poprzedniej oceny, usunięte pliki, zależności i miejsca wywołań dotknięte zmianą. Pełny materiał pozostaje dostępny do weryfikacji kontekstu. Nowo wykazane P0 lub P1 trzeba zgłosić także w takiej rundzie. Nie wracaj do niezwiązanych z poprawką decyzji projektowych.

Powtórzenie tego samego zarzutu wymaga przykładu możliwego do uruchomienia na bieżącej wersji, z wynikiem oczekiwanym i faktycznym. Recenzent wskazuje dowód lub sposób odtworzenia. Polecenia wykonuje autor. Wcześniejszy błąd musi pozostać otwarty pod tym samym identyfikatorem albo trafić do `resolved` z uzasadnieniem w `summary`. Nie można obniżyć wagi otwartego `blocker`. Niezależnie od poprawek pierwsza recenzja etapu REVIEW obejmuje cały zakres wdrożenia.

## Format odpowiedzi

Pola główne JSON to `stage`, `verdict`, `summary`, `findings` i `resolved`. Każda uwaga zawiera `id`, `severity`, `where`, `evidence` i `fix`. Profile recenzentów proszą także o [priorytet](review.md). Pole `priority` jest opcjonalne w protokole i musi odpowiadać `severity`, jeśli występuje. Przykład samej drugiej linii odpowiedzi dla CASES wygląda tak.

```json
{"stage":"cases","verdict":"CHANGES","summary":"Test pomija zapis po odmowie.","findings":[{"id":"C1","priority":"P2","severity":"should","where":"AC1, nowe ID i rabat 41%","evidence":"Zapis przed zwróceniem 400 przeszedłby test sprawdzający wyłącznie status.","fix":"Sprawdź brak zamówienia i faktury po odpowiedzi."}],"resolved":[]}
```

Odpowiedź może zawierać do 20 uwag w `findings` i do 60 identyfikatorów w `resolved`. Pola tekstowe `summary`, `where`, `evidence` i `fix` muszą być niepuste i mieć najwyżej 1600 znaków każde. Dopuszczalne identyfikatory mają jedną wielką literę i od jednej do trzech cyfr. Użyj różnych identyfikatorów w obu listach. `resolved` może zawierać tylko wcześniejsze otwarte uwagi. Obecność `blocker` lub `should` wymaga `CHANGES`. Przy samych `nit` albo braku uwag obowiązuje `APPROVE`.

## Granice oceny

W różnicach wdrożenia od BUILD program pomija treść wygenerowanego pliku `tools/graph/starter/graph.json`. Pełna weryfikacja obejmuje go w indeksie Git. Dokumenty zadania są osobną częścią pakietu. Git może pokazać jedynie informację o zmianie pliku binarnego. Przejrzyj potrzebne pliki źródłowe i sprawdź stan katalogu. Limit tekstu różnic wynosi 180 000 znaków dla CASES i 360 000 dla wdrożenia. Większy zakres podziel przed kolejną recenzją. Lokalny zapis nie poświadcza wykonania pracy przez konkretny model.

Jeśli w interfejsie nie widzisz uruchomienia, sprawdź listę subagentów, zaufanie do projektu, wybór katalogu głównego i politykę narzędzi w kliencie. Sprawdź `pnpm factory status <id>`. Po przerwaniu wróć w czacie do tego samego identyfikatora. Zobacz [przebieg rozmowy](factory-loop.md).

Projekt adaptuje [SOL Loop tstack](https://github.com/t3dotgg/tstack/tree/main/skills/sol-loop) do siedmiu etapów standardowych i dodatkowej [recenzji testów](high-risk.md) w trybie `high`. Wykorzystuje też rozdzielenie dopracowania pomysłu i przeglądu planu inspirowane [pstack](https://github.com/poteto/plugins/tree/main/pstack) oraz [procedury projektowania i testów](addy/README.md).
