# Jak działa kontrola architektury

[Mapa obecnego systemu](../ARCHITECTURE.md) · [Jak dodać operację](operations.md) · [Mechanika śladu i karty](flow.md)

## Trzy osobne kontrole importów

1. **Node i TypeScript** udostępniają tylko `@app/orders` oraz `@app/billing`. Pakiety opisują zależności przez `workspace:*`, a projekty TS przez `references`. Kompilator buduje kod do lokalnego `dist`. Nie ma aliasów `paths`.
2. **dependency-cruiser** rozwiązuje ścieżki i widzi graf plików. Warunek eksportu `harness-source` kieruje analizator na rzeczywisty `src/index.ts`, a zwykły Node ładuje `dist/index.js`. Opcja `tsPreCompilationDeps` zachowuje także krawędzie typu `import type`. Raport `err-long` drukuje komentarze z instrukcją naprawy. Uruchom `pnpm check:graph`.
3. **Kontrola AST TypeScript** odczytuje oryginalną formę importu przed kompilacją. Nawet jeśli ścieżka względna prowadzi do publicznego pliku sąsiada, trzeba użyć nazwy pakietu. Narzędzie agreguje zaobserwowane krawędzie po modułach i osobno sprawdza cykle w zadeklarowanej polityce. Uruchom `pnpm check:policy`.

Obie kontrole statyczne korzystają z [rejestru modułów](../tools/architecture/modules.json). Rejestr wskazuje dozwolone kierunki, nazwę schematu oraz eksportowane symbole. [Kontrola TS](../tools/architecture/check.ts) weryfikuje m.in. zgodność deklaracji z pakietami i wpisami `references`. [Konfiguracja dependency-cruiser](../.dependency-cruiser.cjs) tworzy reguły grafu dla każdej pozycji rejestru.

## Co wolno importować

| Miejsce | Zasada |
|---|---|
| `apps/api/src/app.ts` | Tworzy Fastify, składa serwisy przez publiczne fabryki i wstrzykuje konfigurację |
| `apps/api/src/routes/<owner>/<method>.route.ts` | Typy Fastify i właściciela oraz pomocnicze pliki `errors.ts`, `order.ts`, `pricing.ts` i `saving.ts`. Metodę dostarcza wygenerowany rejestr |
| `packages/*/src/index.ts` | Jawne kontrakty z `contracts/<Nazwa>.ts` oraz fabryki z `infrastructure/create<Nazwa>.ts`. Nazwa eksportu odpowiada nazwie pliku |
| `contracts` | Wyłącznie własne kontrakty |
| `domain` i `operations/<method>/decision.ts` | Własna domena oraz typy własnych kontraktów. Bez I/O |
| `operations/<method>/execute.ts` | Własna domena, typy własnych kontraktów i dozwolonych sąsiadów, decyzja z tego samego katalogu. Zależności przekazane przez argumenty |
| `operations/<method>/postgres.ts` | Typy Kysely, własnych kontraktów, domeny i tej samej operacji. Transakcję `tx` dostaje z `@app/documents` |
| `infrastructure` | Fabryka otwiera dokumenty przez `openDocuments` i składa operacje z adapterami. Może używać publicznych typów dozwolonych sąsiadów |
| `tests` | Własne pliki, Vitest i publiczne API dozwolonych modułów. Testy bazodanowe z surowym SQL działają osobno w `tools/db` |

Przykład zgodnego importu po stronie Orders w fabryce serwisu

```ts
import type { Billing } from '@app/billing';
export type BillingPort = Pick<Billing, 'issue'>;
```

Dostęp do `createBilling` w kodzie produkcyjnym innego modułu narusza regułę. Odpowiednią implementację przekazuje [punkt składania aplikacji](../apps/api/src/app.ts).

## Diagnostyka

| Identyfikator | Co zrobić |
| --- | --- |
| ARCH-001 | Użyj nazwy publicznego pakietu. Usuń ścieżkę do cudzego pliku |
| ARCH-002 | Sprawdź kierunek zależności, deklaracje workspace i references. Wstrzyknij usługę przez typ kontraktu |
| ARCH-003 | Przerwij cykl plików, cykl modułów albo cykl w rejestrze. Przenieś koordynację wyżej |
| ARCH-004 | Sprawdź, czy import daje się rozwiązać po czystej instalacji |
| ARCH-005 / 006 | Przenieś I/O poza domenę i wstrzyknij funkcję do `execute.ts` |
| ARCH-007 / 008 | Sprawdź dozwolone biblioteki i strukturę modułu. Dodaj nową zależność do polityki po przeglądzie |
| ARCH-009 | Przywróć dokładną listę eksportów. Nie wystawiaj repozytorium |
| ARCH-010 / 012 | Z bazą łączy się tylko `@app/documents`. Zapytanie zostaw w `postgres.ts`, a odczyt środowiska w aplikacji |
| ARCH-011 | Użyj jawnego, statycznego ESM zamiast dynamicznego ładowania |
| ARCH-013 | Zarejestruj trasę we właściwym katalogu. Wstrzyknij jedną metodę, zostaw fabryki w `app.ts`. Do serwisu przekaż wybrane dane, bez całego żądania ani serwera |
| ARCH-014 | Moduł jest podłączony tylko częściowo. Komunikat podaje moduł i brakujący element: role i schemat, prawo do zgłaszania dokumentów, hasło w Compose, tabelę we własnym schemacie, jej zgłoszenie, trasę w kontrakcie, wywołanie fabryki i adres bazy w `apps/api` albo testy. Uzupełnij krok z [procedury dodania modułu](../.agents/skills/create-module/SKILL.md#add-a-module) |
| ROUTE-001 | Sprawdź katalog właściciela, nazwę funkcji, unikalność i dosłowną ścieżkę. Odtwórz plik przez `pnpm routes:generate` |
| ROUTE-002 | Porównaj [kontrakt](../tools/routes/public.json), ślad `pnpm flow` i uruchomione Fastify. Przy `pure` usuń dodatkowe porty, przy zapisie dodaj `example` |
| MAP | Sprawdź nazwę pliku scenariusza, metodę i ścieżkę oraz unikalne ID powiązane z tytułem testu |
| HARNESS-001 | Przywróć ścisłą konfigurację i rozwiązywanie pakietów NodeNext |
| TS-004 / 005 | Usuń wyciszenie diagnostyki lub podwójne rzutowanie. Sprawdź dane i zawęź typ |
| QUALITY-003 / 004 | Propaguj błędy. Zweryfikuj kwotę przed użyciem, zamiast ukrywać błędne dane przez podstawienie zera |
| DB-002 | Sprawdź numer, właściciela, transakcję migracji i rejestrację w Compose |
| DB-003 | W `postgres.ts` podawaj lokalne nazwy tabel bez prefiksów. `saves` i `effects` należą do `@app/documents`, skutek zleca `later` |

## Rozbudowa projektu

- **Kolejny moduł.** Po zatwierdzeniu specyfikacji i planu wykonaj po kolei [kroki dodania modułu](../.agents/skills/create-module/SKILL.md#add-a-module). Listę modułów, ich role, schematy, katalogi migracji i adresy baz wyprowadza z rejestru [jeden plik](../tools/architecture/modules.ts). `pnpm check:policy` wymaga m.in. pliku `.test.ts` w katalogu testów modułu lub własnej trasy. Moduł z trasą może przejść bez testów jednostkowych. `pnpm test:db` automatycznie obejmuje nowy login i tabele. Scenariusze HTTP dodaj do [zestawu testów](../tools/db/http.test.mjs).
- **Biblioteka zewnętrzna.** W starterze lista jest zamknięta. Rozszerz funkcję `edge` w kontroli AST tylko dla potrzebnej warstwy i dopisz przypadek negatywny. Analogicznie potraktuj nowe, świadomie dopuszczane użycia I/O.
- **Migracje.** Użyj numeru z co najmniej trzech cyfr oraz składni jak w istniejących plikach. Kontrola statyczna sprawdza konwencję pliku. PostgreSQL weryfikuje uprawnienia przy wykonaniu zapytania. Nie uruchamiaj niezaufanych migracji z dostępem administratora do trwałej bazy.
- **Duplikacja.** JSCPD odrzuca każdy wykryty klon w kodzie produkcyjnym przy progach 8 linii i 70 tokenów. Krótsze fragmenty i odmienne implementacje tej samej reguły mogą przejść. Dla niezależnych kontekstów biznesowych oceń najpierw, czy reguła naprawdę ma jednego właściciela.
- **Martwy kod.** Knip traktuje pliki wejściowe workspace'ów jako korzenie. Punkty wejścia to server.ts i demo.ts. Po dodaniu kolejnego sprawdź konfigurację trybu produkcyjnego i porównaj `pnpm exec knip --production --debug`.
- **Analiza typów.** Schematy Zod walidują konfiguracje samego harnessu. Przykład używa JSON bez komentarzy dla konfiguracji czytanych przez kontrolę AST.

## Granice gwarancji

Są to reguły dla utrzymywanego repozytorium. Zamknięta lista nazw, zakaz dynamicznych importów i kontrola komentarzy są celowo konserwatywne. Mogą odrzucać poprawny kod lub komentarz z przykładem wyciszenia reguły. Własne reguły Oxlint wykrywają konkretne formy wyrażeń. Nie dowodzą braku wszystkich ukrytych wartości zastępczych, przypadków refleksji ani błędów biznesowych.

Testy architektury nie tworzą izolacji procesów. Kod z pełną kontrolą nad procesem może sięgnąć po inne poświadczenia. Wymuszanie ograniczeń zależy również od ochrony workflow i plików reguł. Wynik Strykera dotyczy mutacji we wskazanych plikach, a nie całej poprawności systemu.
