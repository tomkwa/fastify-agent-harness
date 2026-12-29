# Poprzednie wydanie z jawnym wywołaniem procedury

To archiwalna próba. Dokumenty w [examples/discount-cap](examples/discount-cap/IDEA.md) opisują dawny wymóg odrzucenia także identycznych ponowień powyżej 40%. [Późniejszy pilotaż](pilot.md) zachowuje takie ponowienia. Zobacz też [aktualny opis rozmowy](../backend/docs/rozmowa.md) i [wcześniejszą próbę uruchomienia z czatu](chat.md).

## Próba z żywymi subagentami

W osobnej kopii testowej główny agent dostał zadanie obniżenia limitu rabatu do **40%**. Każde żądanie powyżej progu miało zwracać 400, także przy powtórzeniu. Dostarczona aplikacja nadal przyjmuje rabaty do **50%**.

| Krok | Obserwacja |
| --- | --- |
| [Pomysł](examples/discount-cap/IDEA.md) i [doprecyzowanie](examples/discount-cap/REFINE.md) | Dwóch osobnych recenzentów zaakceptowało cel i wariant zmiany. Samo ograniczenie w Fastify nie obejmuje bezpośredniego wywołania Orders. |
| [Analiza ścieżki](examples/discount-cap/CONTEXT.md) i [specyfikacja](examples/discount-cap/SPEC.md) | Trzeci subagent ocenił AC1–AC6. Główny agent zwrócił `wait-for-user` na SPEC. Nie istniał jeszcze plan. |
| Odpowiedź testowa | Symulowany użytkownik napisał „Akceptuję specyfikację. Pokaż mi teraz plan po review”. Agent sprawdził status i odnotował zgodę wyłącznie dla pokazanej SPEC. |
| [Plan](examples/discount-cap/PLAN.md) | Czwarty subagent zaakceptował plan. Główny agent ponownie zwrócił `wait-for-user`. Przerwaliśmy próbę przed zgodą na plan. Git wykazał wyłącznie nowe pliki pod `.features/discount-cap/`. |

[Wyniki czterech recenzji](examples/discount-cap/reviews.json) zapisano bez metadanych sesji. Dokumenty przykładu mają ujednolicony zapis. Test używał natywnego delegowania w środowisku roboczym Codex z przekazaniem instrukcji profilu. Sprawdzał dwie pauzy i wznowienie. Nie uruchamialiśmy kompletnej rozmowy z modelem w obu osobnych aplikacjach.

## Sprawdzenie klientów

- Codex CLI 0.172.0-alpha.2 w odizolowanym katalogu ustawień z zaufanym projektem wykazał aktywne `factory` w `skills/list` serwera aplikacji. Oddzielna próba `codex exec` nie wystartowała z powodu ograniczeń zapisu środowiska. Wybór profilu przez tę wersję CLI nie został potwierdzony na żywo.
- Claude Code 2.1.353 przy inicjalizacji wykazał projektową komendę `factory` i profil `sol-reviewer` z modelem `inherit`. Nie wysyłano zadania do modelu Claude.
- Testy statyczne sprawdzają zgodność instrukcji recenzentów i obecność obu sposobów delegowania. W przypadku braku obsługi profilu klient używa świeżego subagenta z tym samym zadaniem. Jeżeli nie może delegować, powinien zgłosić blokadę.

## Wyniki po rozpakowaniu

| Kontrola | Wynik |
| --- | ---: |
| Testy mechanizmów projektu, hooków, CLI i prób obejścia | 117/117 |
| Żądania Fastify po TCP i weryfikacja zapisu | 18/18 |
| Odrzucone niedozwolone operacje ról PostgreSQL, SQLSTATE 42501 | 26/26 |
| Mutacje w badanym kodzie wykryte przez testy | 78/78 |
| Integracje z rzeczywistym Graphify, obserwatorem i MCP | 6/6 |

## Testy powtarzalne

- W tamtym wydaniu `pnpm factory:demo` odtwarzało siedem etapów dodawania rabatów. Używało dziewięciu zapisanych odpowiedzi i dwóch symulowanych decyzji produktowych. [Obecne demo](https://github.com/tomkwa/fastify-agent-harness/blob/f3eaff46f2db111cc41aa86d65aa8750fe1b22c5/backend/examples/order-discounts/REPORT.md) ma dodatkowy etap recenzji testów.
- `pnpm test:factory` używa lokalnego Git i kontrolowanych odpowiedzi. Obejmuje spóźnioną zgodę, błędną rolę, podmieniony pakiet recenzji, zmianę specyfikacji, brakujący identyfikator uwagi, symulację autoryzacji publikacji, porażkę i sukces testu oraz ponowne sprawdzenie CI na commicie. Nie tworzy zdalnego PR.
- [Log weryfikacji](native-verify.txt) pochodzi z rozpakowanej kopii projektu z instalacją z zamrożonym lockfile i aktywnym Lefthook. Ścieżki lokalne znormalizowano. Weryfikacja obejmuje oddzielne wykonanie testów aplikacji Fastify i PostgreSQL.
