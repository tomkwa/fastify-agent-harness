# Czy `flow` widzi zarejestrowane trasy?

> Archiwum sprzed migracji. [Obecna architektura](../../../backend/ARCHITECTURE.md).

Wtyczka z osobnego pliku zwróciła 200 dla `GET /status`, choć `analyze()` pokazał wyłącznie `POST /orders`. Spośród dziewięciu wariantów `pnpm check:flow` odrzucił tylko przeniesienie `POST /orders`. Porównanie list tras wykryło rozbieżności w pięciu innych wariantach.

| Wariant | Wynik porównania po `ready()` |
| --- | --- |
| Baza, zwykłe `api.get`, wyłączony automatyczny HEAD | Zgodność |
| Osobna wtyczka, `api.route` | Brak `GET /status` w analizie |
| Wtyczka w `app.ts` z prefiksem | Fastify ma `GET /v1/status`, analiza wskazuje `GET /status` |
| Jawny HEAD przez `api.route` obok GET | Brak `HEAD /status` w analizie |
| GET w niewykonanym warunku | Tylko analiza wskazuje `GET /status`, odpowiedź 404 |
| Przeniesienie POST na `/archived-orders` | Listy zgodne. Dotychczasowy test zgłasza `FLOW-004` |

**Wniosek.** Zachować dotychczasowe sprawdzenie i osobno porównywać obie różnice zbiorów `metoda + ścieżka`. W [wynikach](results.json) `combinedPass` wymaga obu kontroli. Skrypt zwraca kod 0, jeśli zachowanie zgadza się z oczekiwaniami eksperymentu, w tym dla prób negatywnych.

## Odtworzenie

Polecenia uruchom w katalogu `modular-harness` po instalacji zależności startera. Próba korzysta z lokalnego magazynu pnpm. Pomiar wykonano na Node 24.24.0 i pnpm 11.25.0.

```sh
node docs/architecture-lab/routes/run.mjs . > /tmp/routes.json
diff -u docs/architecture-lab/routes/results.json /tmp/routes.json
```

Skrypt sprawdza sumę kontrolną wybranych plików z wersji vertical, instaluje zależności offline i kompiluje warianty w tymczasowej kopii. Wersja Node jest częścią wyniku. `fastify.initialization` pozwala dołączyć `onRoute` przed rejestracją. `inject` sprawdza odpowiedzi w pamięci. Puste zamówienie celowo wywołuje błąd walidacji 400. Po przeniesieniu trasy ten sam adres zwraca 404.

**Ograniczenia.** Tylko automatyczny HEAD przy odpowiadającym mu GET pomijamy w porównaniu. Znacznik `isGeneratedHeadRoute` jest wewnętrzny w Fastify 5.12.10. Sprawdzenie obejmuje jedną konfigurację startową. Nie rozróżnia wariantów według hosta ani wersji i nie weryfikuje zapisów SQL. Prototyp pozostaje poza CI.
