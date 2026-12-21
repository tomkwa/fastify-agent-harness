# Publikacja po review

Celem polecenia jest jeden otwarty PR na `main`. Publikacja wymaga zgody właściciela repozytorium i jawnego `--confirm`. Polecenie nie scala zmian, nie włącza automatycznego merge i nie edytuje istniejącego PR. Odmowa lub błąd pomiędzy wysłaniem gałęzi i utworzeniem PR może pozostawić gałąź na serwerze.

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
2. Odczytuje [PR-y przez API](https://docs.github.com/en/rest/pulls/pulls) dla tej gałęzi. Istniejący otwarty PR z tą samą treścią, bazą i commitem zwraca jako `created: false`. Inna treść, inny commit, zamknięty PR albo niejednoznaczność zatrzymują działanie. Pierwsze otwarcie zwraca `created: true`.
3. Dla nowej gałęzi wysyła zatwierdzony commit bez wymuszania zapisu. Ponownie odczytuje identyfikatory obu gałęzi i tworzy PR. Zwraca adres, numer PR i SHA. W razie timeoutu sprawdź serwer. Powtórzenie z identycznym stanem pozwala odzyskać wynik.
4. Przed ręcznym merge sprawdź aktualny SHA, wyniki CI oraz decyzje recenzentów na serwerze. Samo otwarcie PR nie potwierdza tych warunków.

Zmiana `main` wymaga wprowadzenia go do gałęzi, aktualizacji bazy przez `pnpm factory rebase <id>` oraz ponownej weryfikacji, zgodnie z [przebiegiem rozmowy](factory-loop.md). Jeśli istniejący PR wymaga poprawek, wykonaj review zmienionego zakresu i zaktualizuj go oddzielnie. Publikator odmawia nadpisania istniejącej gałęzi z innym SHA. Dla historii sięgającej limitu jednej strony wyników zatrzymuje się i wymaga sprawdzenia ręcznego. Git push i REST są oddzielnymi operacjami. Równoległy zapis na serwerze po ostatnim odczycie może zmienić wynik. Uprawnienia i ochrona gałęzi pozostają po stronie hostingu.

## Lokalna próba Gitea

```sh
pnpm factory publish order-discounts gitea --confirm
```

Wariant testowy obsługuje wyłącznie repozytorium `http://127.0.0.1:32681/starter/demo.git`. Do odtworzenia potrzebujesz lokalnej instancji [Gitea](https://docs.gitea.com/development/api-usage/), użytkownika `starter`, repozytorium `demo` z właściwą bazą `main` oraz gałęzi funkcji w kopii roboczej. Skonfiguruj uwierzytelnianie Git oddzielnie, np. przez systemowy magazyn poświadczeń. Do REST przekaż tymczasowy token we własnym środowisku `FACTORY_GITEA_TOKEN`. Publikator usuwa tę zmienną ze środowiska uruchamianych procesów Git i gh. Nie zapisuj jej w repozytorium. ZIP nie zawiera serwera, kont ani tokenów.
