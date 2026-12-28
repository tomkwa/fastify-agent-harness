# Publikacja na GitHubie

Agent wysyła zmianę jako PR, czyli propozycję zmiany na GitHubie. Gdy testy są zielone, dołącza ją do głównej wersji (`main`). To się nazywa scalenie. **Scalone nie znaczy wdrożone:** u klientów nic się nie zmienia, dopóki ktoś nie uruchomi nowej wersji.

## Co przygotować raz

1. **Repozytorium.** Załóż na GitHubie repozytorium i umieść w nim ten projekt tak, żeby `AGENTS.md` leżał w katalogu głównym, a jego stan początkowy był pierwszym zapisem na `main`. Inaczej GitHub nie uruchomi testów. Włącz GitHub Actions. Jeśli w repozytorium pracują już inni, uzgodnij z nimi te zasady wcześniej.
2. **Dostęp.** Zaloguj się na swoim komputerze poleceniem `gh auth login`. Git i `gh` muszą działać bez pytania o hasło.
3. **Ochrona `main`.** Poproś agenta, żeby przeprowadził Cię przez ustawienia Rulesets: zmiany tylko przez PR, zielone `verify` i `factory`, gałąź zgodna z aktualnym `main`, bez pomijania zasad przez konta agentów. W prywatnym repozytorium na darmowym planie GitHub tego nie oferuje. Agent sprawdza testy także wtedy, ale zmiana innej osoby może trafić na `main` tuż przed scaleniem.
4. **Zgoda drugiej osoby, jeśli jej chcesz.** Agent utworzy listę właścicieli plików poleceniem `pnpm run owners @org/team`, gdzie wpisuje istniejący zespół albo osobę z prawem zapisu, i dołączy ją do repozytorium. W ustawieniach wymagaj potem zgody właściciela kodu. Agent poczeka na nią przed scaleniem. Wybierz kogoś, kto nie jest autorem zmian.

Kto może zmienić same testy na GitHubie, może je też osłabić. Przy większych wymaganiach trzymaj je w osobnym, zaufanym repozytorium organizacji.

Do repozytorium trafiają też dokumenty zmiany i zapisy jej sprawdzania z folderu `.features`. Mogą zawierać szczegóły Twojego projektu.

## Co się dzieje po zgodzie

| Sytuacja | Co robi agent |
| --- | --- |
| Testy na GitHubie trwają | Czeka i wraca, gdy się skończą |
| Test wykrył błąd | Naprawia przyczynę i aktualizuje ten sam PR. Po trzech nieudanych próbach się zatrzymuje |
| Zawiodła sieć albo serwer testów | Ponawia test raz |
| Ktoś zmienił w tym czasie `main` | Dołącza tę zmianę i powtarza sprawdzenia, które przez nią straciły ważność |
| Ktoś zostawił uwagę | Sprawdza ją w kodzie, naprawia albo odpowiada z dowodem. Uwaga nie rozszerza zlecenia |
| Ktoś się sprzeciwia | Naprawia, jeśli mieści się to w specyfikacji. W przeciwnym razie nie scala i pisze do Ciebie |
| Testy się nie uruchomiły | Zgłasza to. Brak wyniku nigdy nie oznacza powodzenia |

Agent nie nadpisuje cudzych zmian i niczego nie wdraża. Testy na GitHubie działają przy każdym PR, po zmianie `main` i raz w tygodniu.

## Poprawka w samym opisie

Literówkę w `README.md` albo na stronie bezpośrednio w `docs/` agent poprawia bez całej drogi ze specyfikacją. Wszystko inne, także opisy w folderach pod `docs/`, wymaga zwykłej zmiany.
