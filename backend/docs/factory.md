# Zanim agent zmieni kod

Zwykła prośba o wdrożenie funkcji uruchamia [prowadzenie od pomysłu do PR](factory-loop.md). Poniższe polecenia wykonuje agent jako część tej pracy.

Dla istniejącego endpointu zacznij od karty operacji `pnpm card POST /orders` i [raportu HTTP](flow.md). Przy tworzeniu trasy otwórz [opis dodawania operacji](operations.md). Użyj `[flow POST /orders]` albo `pnpm flow POST /orders`. Następnie dla każdego zmienianego właściciela przygotuj osobny brief. Do automatyzacji możesz pobrać wynik `node tools/flow/cli.mjs POST /orders --json`. Sprawdź kod wyjścia przed odczytem JSON.

Otwórz [samodzielny projekt](../README.md#przygotuj-projekt) po `pnpm install --frozen-lockfile`. Sprawdź zaufanie do hooków, a potem zleć jedno zachowanie po polsku. Zwykła rozmowa nie wymaga dodawania znaczników.

> Dodaj w billing odczyt kwoty faktury po orderId. Przy braku faktury zwróć null. Błąd bazy przekaż wyżej.

Agent przygotowuje pomysł i specyfikację, ustala właściciela i pobiera kontekst. Z planem i pierwszym testem czeka na akceptację specyfikacji, a potem pracuje sam. [Oczekiwane wyniki](skills.md#wybór-procedury) bierze z zatwierdzonych kryteriów. W [trybie high](high-risk.md) najpierw pokazuje niezależnemu recenzentowi testy i ich wynik na dotychczasowym kodzie. Po pozytywnej recenzji wdraża kolejne zachowania z planu. Możesz dołączyć opcjonalny nagłówek, aby wskazać moduł i operację.

```text
[feature billing getInvoiceAmount]
Dodaj odczyt kwoty faktury po orderId. Brak faktury daje null. Awaria bazy jest błędem.
```

W Codex i Claude Code aktywny hook `UserPromptSubmit` odczytuje identyfikatory z nagłówka i dokłada kontekst przy przekazaniu zadania modelowi. Dalsza treść promptu nie trafia do komendy, pliku ani odpowiedzi hooka. W Cursor krótka reguła [feature.mdc](../.cursor/rules/feature.mdc) zleca agentowi uruchomienie tej samej komendy. W przypadku zwykłego języka wybór właściciela i uruchomienie komendy zależą od wykonania instrukcji [AGENTS.md](../AGENTS.md).

## Gdzie wpiąć istniejącą automatyzację

**Jeżeli masz zewnętrzny system przydzielający zadania**, zapisz w zadaniu trzy osobne pola techniczne. To `owner`, `method` i opcjonalne `dependency`. W systemie uruchom generator z tymi polami jako osobnymi argumentami. Wymagaj kodu wyjścia 0. Do promptu wykonawcy dodaj wynik i kryteria akceptacji. W ten sposób przy złej zależności wykonawca może w ogóle nie dostać zadania. Nie składaj komendy powłoki z tekstu użytkownika. Pracuj na zaufanym checkoutcie.

Przykład integracji po stronie Node.js, w katalogu repozytorium lub poza nim

```js
import { execFileSync } from 'node:child_process';

function prepareTask(repoDir, { owner, method, dependency, acceptance }) {
  const args = ['tools/factory/cli.mjs', owner, method];
  if (dependency !== undefined) args.push(dependency);
  const context = execFileSync(process.execPath, args, {
    cwd: repoDir, encoding: 'utf8', timeout: 8000, maxBuffer: 65536,
  });
  return [context, 'Acceptance criteria', acceptance].join('\n\n');
}
```

**Jeżeli używasz pluginu Addy'ego**, jego wskazówki dotyczące planowania i podziału pracy możesz wykorzystać w PLAN. Zachowaj decyzję o specyfikacji w czacie oraz recenzje wymagane dla poziomu ryzyka. Dla każdej małej zmiany użyj lokalnego [implement-feature](../.agents/skills/implement-feature/SKILL.md) przy kroku 2 polecenia [build](https://github.com/addyosmani/agent-skills/blob/57d90c8b288b6d87787e6451f24af6e095ef4488/.claude/commands/build.md). Do planu lub opisu zadania dopisz komendę do wygenerowania kontekstu. Odśwież wynik po zmianie kontraktu. Uruchom `pnpm check:task` przed każdym autoryzowanym commitem, bo po commicie hook Stop może widzieć czyste drzewo.

Ten starter nie rejestruje poleceń pluginu w klientach, nie włącza automatycznych commitów i nie wymaga globalnej instalacji. Zawiera 21 procedur lokalnych i cztery procedury referencyjne na żądanie. Nie instaluj ponownie całego katalogu upstream do `.agents/skills`, ponieważ synchronizacja projektu wymaga jawnego rejestrowania lokalnych procedur.

## Jak odróżnić poprawny projekt od kodu, który tylko przechodzi testy

Przy zadaniu „zwróć kwotę faktury przy zamówieniu” możliwe są dwa kroki.

| Krok | Kontekst | Pierwsze kryterium |
|---|---|---|
| Odczyt w module właściciela | `pnpm brief billing getInvoiceAmount` | Dla istniejącej faktury odczyt zwraca zapisaną kwotę. Brak faktury zwraca null |
| Udostępnienie wyniku w zamówieniach | `pnpm brief orders invoiceTotal billing` | Orders wywołuje wstrzykniętą metodę Billing z identyfikatorem zamówienia. Propaguje błąd bazy |

Po pierwszym kroku generator przeczyta już rozszerzony interfejs. Drugi krok powinien użyć nowej metody. Próba `pnpm brief billing loadOrder orders` zwraca kod 1 i `FACTORY-001`. Hook informuje o błędzie i kieruje do zmiany planu. Sam komunikat hooka nie blokuje zapisu pliku. Zasady zależności pozostają egzekwowane przez narzędzia architektoniczne.

## Jakie dane dostaje model

- Rejestr modułów określa właściciela, schemat i kierunki zależności. Parser TypeScript czyta deklaracje interfejsów w plikach kontraktów według konwencji startera. Drukuje sygnatury bez komentarzy.
- Dopasowanie po dokładnej nazwie sygnalizuje możliwe ponowne użycie istniejącej metody. Agent ma sprawdzić również równoważne zachowanie pod inną nazwą.
- [Graphify](graphify.md) wskazuje połączenia w module właściciela. Jeżeli odnajdzie istniejący symbol, pierwszeństwo ma powiązany przykład z testem. Dla nowej operacji podpowiedzi dotyczą przykładu. Agent powinien otworzyć wskazany walidator i sprawdzić, czy pasuje do nowej operacji. Po zmianie kodu użyj `pnpm graph:refresh` albo uruchom wcześniej `pnpm graph:watch`. Bez aktualnej mapy agent korzysta z bieżących plików.
- W pozostałych przypadkach przykład kodu jest dobierany z katalogów `src/operations/<method>/` na podstawie powiązania z zadaniem. To prosta heurystyka, więc zawsze sprawdź znaczenie przykładu.
- Dla istniejącej metody właściciela generator wskazuje fragment o TDD. Dla nowej wskazuje fragment o podziale pracy, jeśli podano zależność, a w pozostałych przypadkach o projektowaniu kontraktu. Przykład z upstream jest wskazówką. Architekturę kodu wyznacza działający przykład w projekcie.
- Jedno wywołanie dotyczy istniejącego właściciela i co najwyżej jednego wskazanego sąsiada. Wiele zależności podziel na etapy. Nowe moduły zacznij od procedury create-module.

## Jak mierzyć skuteczność

Porównuj te same zadania na osobnych kopiach projektu, z tym samym modelem i budżetem. Utrwal stan po pierwszej implementacji przed automatycznymi poprawkami. W fazie TDD celowe niepowodzenie pierwszego testu jest oczekiwane.

1. Jaki odsetek pierwszych implementacji spełnił wcześniej przygotowane testy zachowania i `pnpm check:task`?
2. Ile razy pierwszy projekt zmiany wybrał niewłaściwy moduł albo powielił istniejącą operację?
3. Ile iteracji wymagała naprawa i ile trwało całe zadanie?

Taką ocenę trzeba prowadzić w orkiestratorze rejestrującym kolejne wersje kodu. Sam końcowy wynik CI nie odtwarza kolejności pracy.
