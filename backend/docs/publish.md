# Publikacja po review

Agent używa tych poleceń w ramach [zgody na specyfikację](factory-loop.md#od-zgody-do-scalonego-pr). Ta strona opisuje, co sprawdzają.

| Polecenie | Działanie |
| --- | --- |
| `pnpm factory publish <id> github --confirm` | Otwiera jeden PR na `main`. Uruchomione ponownie wysyła do niego sprawdzoną poprawkę |
| `pnpm factory ready <id>` | Tylko odczyt. Zwraca `ready`, `waiting`, `blocked`, `merged` albo `closed` z powodami |
| `pnpm factory merge <id> <commit>` | Scala dokładnie podany commit, gdy zatwierdzona SPEC ma linijkę `Delivery: merge` z tym repozytorium. W innym razie wymaga `--confirmed` po Twojej zgodzie na pokazany commit |

## GitHub

W zaufanej kopii repozytorium przygotuj dostęp do Git oraz [GitHub CLI](https://cli.github.com/manual/gh_api). Włącz weryfikację wymaganych testów i review w regułach ochrony `main`. Przejrzyj treść PR, logi testów i wszystkie commity, które mają zostać udostępnione. Sprawdź zgodność adresu pobierania i wysyłania. Repozytorium `origin` musi mieć pojedynczy adres github.com w HTTPS lub SSH. Użyj dokładnej pisowni właściciela oraz repozytorium z GitHub.

Po zamknięciu wszystkich rund i zapisaniu zaakceptowanych plików w commicie sprawdź stan. Poniżej przykład dla `order-discounts`.

```sh
git remote -v
git status --short --branch
git log --oneline origin/main..HEAD
gh auth status --hostname github.com
pnpm factory publish order-discounts github --confirm
```

Identyfikator `order-discounts` oznacza gałąź `feature/order-discounts`. W przypadku innej funkcji wstaw jej identyfikator. Git i CLI muszą działać bez pytań interaktywnych.

1. Publikator sprawdza aktualny commit, brak lokalnych zmian i zgodność bazy z bieżącym `main` na serwerze.
2. Odczytuje [PR-y przez API](https://docs.github.com/en/rest/pulls/pulls) dla tej gałęzi. Bez PR wysyła zatwierdzony commit, tworzy PR i zwraca `created: true`.
3. Istniejący otwarty PR aktualizuje tylko wtedy, gdy lokalna historia zawiera jego ostatni commit, a opis na serwerze jest taki jak w `PR.md` z tego commitu. Najpierw zmienia opis, potem wysyła kod bez wymuszania. Cudzy commit, cudza edycja opisu, zamknięty PR albo włączony auto-merge zatrzymują działanie. Przerwane polecenie można powtórzyć.

`ready` wymaga zielonych zadań `verify` i `factory` z najnowszego uruchomienia `quality.yml` dla tego commitu, także w repozytorium bez ochrony gałęzi. Blokują: inny nieudany test, zmiana `main`, konflikt, szkic PR, prośba o zmiany, otwarty wątek i kolejka scalania. Trwające testy i brakująca wymagana akceptacja oznaczają `waiting`. Pole `feedback` podaje ostatnie komentarze i recenzje, które agent musi przeczytać.

`merge` powtarza te sprawdzenia i używa [scalenia z podanym SHA](https://docs.github.com/en/rest/pulls/pulls#merge-a-pull-request), bez planowania na później. SHA zabezpiecza gałąź PR, ale nie `main`. Bez ochrony gałęzi inna zmiana może trafić na `main` między ostatnim odczytem a scaleniem. Zamyka to reguła ochrony wymagająca aktualnej gałęzi. W prywatnym repozytorium na darmowym planie GitHub nie jest dostępna.

GitHub uruchamia testy tylko z katalogu głównego repozytorium. Jeśli `.github/workflows/quality.yml` leży głębiej, `ready` zawsze zgłosi brakujące testy. Git push i API są oddzielnymi operacjami, więc równoległa zmiana na serwerze tuż po ostatnim odczycie może zmienić wynik. Dla historii sięgającej limitu jednej strony wyników polecenia zatrzymują się.

## Lokalna próba Gitea

```sh
pnpm factory publish order-discounts gitea --confirm
```

Wariant testowy obsługuje wyłącznie repozytorium `http://127.0.0.1:32681/starter/demo.git`. Do odtworzenia potrzebujesz lokalnej instancji [Gitea](https://docs.gitea.com/development/api-usage/), użytkownika `starter`, repozytorium `demo` z właściwą bazą `main` oraz gałęzi funkcji w kopii roboczej. Skonfiguruj uwierzytelnianie Git oddzielnie, np. przez systemowy magazyn poświadczeń. Do REST przekaż tymczasowy token we własnym środowisku `FACTORY_GITEA_TOKEN`. Publikator usuwa tę zmienną ze środowiska uruchamianych procesów Git i gh. Nie zapisuj jej w repozytorium. ZIP nie zawiera serwera, kont ani tokenów.
