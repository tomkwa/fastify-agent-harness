# Jak powtórzyć próby

Do samej pracy projektowej użyj `inputs/fastify-factory-review-ts.zip`. Poniższe czynności służą wyłącznie powtórzeniu eksperymentów. Przykłady dla powłoki Bash, ze zwykłego konta użytkownika, katalog startowy `review-lab`. Użyj Git, unzip, Node.js 24 od 24.14, pnpm 11.25.0 i Python 3. PostgreSQL jest uruchamiany lokalnie na czas testu przez zależności startera. Potrzebne jest środowisko umożliwiające uruchamianie lokalnych procesów oraz nasłuchiwanie na loopback. Instalacja wymaga dostępu do zależności lub pełnego lokalnego magazynu pakietów.

## Sprawdzenie zapisanych wyników bez instalowania zależności

```bash
python3 experiments/score.py
```

Skrypt liczy werdykty, klasy uwag i zgodność odpowiedzi. Znaczenie uwag oceniono ręcznie na podstawie treści w `ratings/`. Samo zliczanie nie rozpoznaje przyczyny. Czasy, kolejność i zwycięzcy wyścigów mogą zmieniać się między przebiegami.

## Nowa paczka z testem przepływu ceny

Użyj pustego katalogu poza istniejącym repozytorium. Zachowaj tę samą sesję powłoki w kolejnych krokach. Do kontroli zmian używaj wyłącznie kopii w utworzonym katalogu tymczasowym. Skrypty celowo modyfikują kod w takich kopiach, niektóre wstrzykują również kontrolowane błędy. Nie kieruj ich do zewnętrznej bazy.

```bash
set -eu
LAB="$(pwd -P)"
RUN="$(mktemp -d)"
unzip -q "$LAB/inputs/fastify-factory-review-ts.zip" -d "$RUN/new"
cd "$RUN/new/modular-harness"
node tools/delivery/setup.mjs
pnpm install --frozen-lockfile
pnpm verify
pnpm test:mutation --force
node "$LAB/experiments/check-gate.mjs" > "$RUN/guard.json"
node "$LAB/experiments/exposure.mjs" > "$RUN/exposure.json"
node "$LAB/experiments/requests.mjs" 50 repeat-new.json
```

Sterownik `check-gate.mjs` odczytuje dostarczone warianty kodu z `evidence/architecture-results.json`. Oczekuje 3 prób przyjętych i 3 odrzuconych we właściwym miejscu. Zwraca kod 0 przy prawidłowym działaniu bramki. `requests.mjs` zapisuje nowe pliki obok samego skryptu w `experiments/`, dlatego ten katalog musi być zapisywalny. Dowody w `evidence/` pozostają nietknięte.

Opcjonalne testy Graphify wymagają narzędzia uv oraz dostępu do pakietów Pythona. Zobacz instrukcje w starterze.

```bash
pnpm graph:setup
pnpm graph:refresh
pnpm test:graph:live
pnpm factory:demo
```

Ostatnia komenda odtwarza zapisane odpowiedzi. Do ponownego zbadania decyzji agentów potrzebne są nowe recenzje.

## Wersja wyjściowa i zmiana agenta

Dla eksperymentów na plikach użyj pierwotnego ZIP-a bez inicjalizowania Git. Dwa pliki patch dotyczą właśnie tej wersji, dlatego nie stosuj ich do nowego startera.

```bash
unzip -q "$LAB/inputs/fastify-factory-chat-ts.zip" -d "$RUN/old"
cd "$RUN/old/modular-harness"
pnpm install --frozen-lockfile
pnpm build
node "$LAB/experiments/requests.mjs" 50 repeat-original.json
if node "$LAB/experiments/requests.mjs" 40 repeat-negative.json
then
  echo "Kontrola powinna wykryć 41% w wersji dopuszczającej 50%"
  exit 1
fi
python3 - "$LAB/experiments/repeat-negative.json" <<'PY'
import json,sys
d=json.load(open(sys.argv[1]))
assert d['completed'] and d['requests']-d['matched']==1
assert d['samples'][0]['flow']=='bad_discount' and d['samples'][0]['actual']==200
PY
node "$LAB/experiments/architecture-probes.mjs" "$RUN/arch.json"
node "$LAB/experiments/rounding-probes.mjs" "$LAB/bench/cap40.patch" > "$RUN/rounding.json"
python3 "$LAB/experiments/retry-probes.py" > "$RUN/retry.json"
git apply "$LAB/bench/cap40.patch"
pnpm build
node "$LAB/experiments/requests.mjs" 40 repeat-40.json
pnpm test
pnpm test:http
git apply -R "$LAB/bench/cap40.patch"
git apply "$LAB/bench/cap40-fixed.patch"
pnpm test
pnpm test:http
```

Przed powtórzeniem upewnij się, że pliki eksperymentów są zaufane i niezmienione. Po przerwaniu skryptu zacznij w świeżym katalogu. Zestawienie architektury z nowego przebiegu nie zawiera ręcznych werdyktów recenzenta. Wybrane logi zostały oczyszczone z kolorów terminala i lokalnych ścieżek.

## Powtarzanie review

Każdy recenzent dostaje wyłącznie wskazane materiały w oddzielnym kontekście. Zachowaj poza kontekstem klucz, raport, odpowiedzi innych recenzentów oraz wyniki mutacji celowanych. Maszyna prowadząca próby nie korzysta z osobnych kluczy API.

| Próba | Materiały | Wyniki |
| --- | --- | --- |
| Krótkie przypadki | `bench/changes.md` i jedna z instrukcji A lub B | `ratings/cases/` |
| Zmiana limitu | `bench/base/`, `bench/task.md`, `bench/cap40.patch` i jedna z instrukcji A, C lub D | `ratings/diff/`, serie A, C, D |
| Po naprawie | Ten sam katalog base, `task-fixed.md`, zmiana `cap40-fixed.patch` pod nazwą `cap40.patch` i instrukcja D | `ratings/diff/`, seria R |
| Druga zmiana | Ten sam katalog base, zawartość `bench/follow/` z pominięciem klucza i instrukcja A lub D | `ratings/follow/` |
| Architektura | W świeżej kopii wyjściowej uruchom `node "$LAB/experiments/architecture-probes.mjs" --blind`. Przekaż rezultat i zasady repozytorium | Sekcja review w `evidence/architecture-results.json` |

Instrukcje znajdują się w `bench/rules-*.md`. W krótkich przypadkach zleć odpowiedź JSON z mapą identyfikatorów na parę klasy i uzasadnienia, np. `{"K01":["ok","powód"]}`. W pozostałych próbach format jest określony w zadaniu. Po trzy powtórzenia na wariant dla krótkich przypadków i diffów. Dla architektury wykonano jedno review sześciu plików. Powtórzyć można protokół, wyniki generatywne mogą się różnić.

`pilot/` przechowuje dokumenty i wyciąg z odpowiedzi. Nie zawiera aktywnego stanu fabryki, historii Git ani dowodu uprawniającego do zatwierdzenia zmian. Wznowienie starego zadania z tych plików nie jest przewidziane.
