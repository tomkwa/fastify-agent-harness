# Publikacja na GitHubie

Agent wysyła zmianę jako PR, czyli propozycję zmiany na GitHubie. Gdy testy są zielone, dołącza ją do głównej wersji (`main`). To się nazywa scalenie. **Scalone nie znaczy wdrożone:** u klientów nic się nie zmienia, dopóki ktoś nie uruchomi nowej wersji.

Bez GitHuba praca kończy się na zmianie zapisanej na Twoim komputerze.

## Co przygotować raz

1. **Repozytorium.** Załóż je na GitHubie i umieść w nim ten projekt tak, żeby `AGENTS.md` leżał w katalogu głównym. Inaczej GitHub nie uruchomi testów. Włącz GitHub Actions.
2. **Dostęp.** Zaloguj się na swoim komputerze poleceniem `gh auth login`. Git i `gh` muszą działać bez pytania o hasło.
3. **Ochrona `main`.** Poproś agenta, żeby przeprowadził Cię przez ustawienia Rulesets: zmiany tylko przez PR, zielone `verify` i gałąź zgodna z aktualnym `main`. W prywatnym repozytorium na darmowym planie GitHub tego nie oferuje. Agent i tak czeka na zielone testy.

Kto może zmienić same testy na GitHubie, może je też osłabić. Zmiany w `tools/`, `.github/` i `AGENTS.md` przeglądaj uważniej niż inne.

## Co się dzieje po zgodzie

| Sytuacja | Co robi agent |
| --- | --- |
| Test wykrył błąd | Naprawia przyczynę w tym samym PR. Po trzech nieudanych próbach się zatrzymuje |
| Ktoś zostawił uwagę | Sprawdza ją w kodzie, naprawia albo odpowiada z dowodem |
| Ktoś się sprzeciwia | Nie scala i pisze do Ciebie |

Agent nie nadpisuje cudzych zmian i niczego nie wdraża.
