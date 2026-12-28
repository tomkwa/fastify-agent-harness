# Pierwsze uruchomienie

## Czego potrzebujesz

- Komputera z Linuksem, macOS albo Windows z WSL i zwykłego konta użytkownika, nie konta `root`.
- Programów Git, Node 24 (od 24.14) i pnpm 11.25.0. Przy pierwszej instalacji potrzebny jest internet.
- T3 Code, Codex albo Claude Code z zalogowanym kontem. Agent musi móc zmieniać pliki, uruchamiać polecenia i zlecać zadania innym agentom.

Nie potrzebujesz osobnego klucza do modelu, Pythona ani Dockera.

## Krok po kroku

1. Otwórz w programie folder, w którym leżą `AGENTS.md` i `pnpm-workspace.yaml`. Musi być osobny, poza innymi repozytoriami Git. Jeśli to folder `backend` w większym repozytorium, skopiuj go najpierw w inne miejsce razem z ukrytymi plikami. Inaczej przygotowanie zatrzyma się z komunikatem `[SETUP] A parent directory is already a Git repository.`
2. Niczego w nim jeszcze nie zmieniaj. Przygotowanie sprawdza, czy pliki są oryginalne.
3. Przejrzyj [zabezpieczenia projektu](hooki.md) i włącz je, jeśli mu ufasz. Potem otwórz nową rozmowę.
4. Pierwszą rozmowę prowadź lokalnie, bez osobnej kopii projektu (worktree). Napisz, [co ma się zmienić](rozmowa.md). Agent sam zainstaluje potrzebne pakiety i zapisze stan początkowy.

Później T3 Code proponuje osobną kopię projektu dla każdej rozmowy. To dobre ustawienie: jedna rozmowa, jedna kopia, jedna zmiana. Gdy poprosi o import akcji projektu, przejrzyj je i zgódź się, jeśli im ufasz.

## Wypróbuj przykład

W środku jest mały sklep: podgląd ceny, zamówienie i faktura. Rabat może wynosić najwyżej 50%. Napisz:

> Uruchom przykład i pokaż mi podgląd ceny za 101 centów z rabatem 50%. Niczego nie zmieniaj.

Wynik to 51 centów, a w bazie nie powstaje ani zamówienie, ani faktura. Przykład działa na tymczasowej bazie, która znika po zatrzymaniu.

**Zanim pokażesz to prawdziwym klientom:** przykład nie sprawdza, kto zamawia, wierzy w przysłaną cenę i daje rabat każdemu. Poproś agenta o logowanie, ceny z pewnego źródła i sprawdzanie prawa do rabatu.

## Ręcznie, dla osoby technicznej

```sh
node tools/delivery/setup.mjs
pnpm install --frozen-lockfile
pnpm hooks:install
pnpm dev
curl -sS http://127.0.0.1:3000/orders/quote -H 'content-type: application/json' -d '{"amountCents":101,"discountPct":50}'
```

Ostatnie polecenie wpisz w drugim oknie. Gdy port jest zajęty, użyj `PORT=3001 pnpm dev`. Ctrl+C zatrzymuje serwer. `pnpm verify` sprawdza cały projekt. W projekcie, który ma już historię Git, pierwsze polecenie niczego nie robi. Nie zastępuj w nim istniejących hooków.
