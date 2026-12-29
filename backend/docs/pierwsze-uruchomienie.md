# Pierwsze uruchomienie

## Czego potrzebujesz

- Komputera z Linuksem, macOS albo Windows z WSL i zwykłego konta użytkownika, nie konta `root`.
- Programów Git, Node 24 (od 24.20) i pnpm 11.25.0. Przy pierwszej instalacji potrzebny jest internet.
- T3 Code, Claude Code, Codex albo Cursora z zalogowanym kontem. Agent musi móc zmieniać pliki, uruchamiać polecenia i zlecać zadania innym agentom.

## Krok po kroku

1. Skopiuj folder projektu w osobne miejsce, poza innymi repozytoriami Git, razem z ukrytymi plikami.
2. Otwórz go w swoim programie i napisz, [co ma się zmienić](rozmowa.md). Agent sam zainstaluje pakiety i zapisze stan początkowy.

W T3 Code najwygodniej jest tak: jedna rozmowa, jedna kopia projektu (worktree), jedna zmiana.

## Wypróbuj przykład

W środku jest mały sklep: podgląd ceny, zamówienie i faktura. Rabat może wynosić najwyżej 50%. Napisz:

> Uruchom przykład i pokaż mi podgląd ceny za 101 centów z rabatem 50%. Niczego nie zmieniaj.

Wynik to 51 centów, a w bazie nie powstaje ani zamówienie, ani faktura. Przykład działa na tymczasowej bazie, która znika po zatrzymaniu.

**Zanim pokażesz to prawdziwym klientom:** przykład nie sprawdza, kto zamawia, wierzy w przysłaną cenę i daje rabat każdemu. Poproś agenta o logowanie, ceny z pewnego źródła i sprawdzanie prawa do rabatu.

## Ręcznie, dla osoby technicznej

```sh
git init -b main && git add -A && git commit -m "Start"
pnpm install --frozen-lockfile
pnpm dev
curl -sS http://127.0.0.1:3000/orders/quote -H 'content-type: application/json' -d '{"amountCents":101,"discountPct":50}'
```

Ostatnie polecenie wpisz w drugim oknie. Gdy port jest zajęty, użyj `PORT=3001 pnpm dev`. Ctrl+C zatrzymuje serwer. `pnpm verify` sprawdza cały projekt.
