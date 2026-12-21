# Badanie poprzedniej architektury

[Raport](architektura-fastify-dune.md) przedstawia stan sprzed migracji. [Eksperymenty](architecture-lab/README.md) dotyczą wcześniejszego układu, nazw funkcji i numerów testów. Ich kopie zachowujemy jako materiał porównawczy.

Aby odtworzyć eksperymenty, rozpakuj wcześniejszy ZIP `fastify-factory-dune.zip`, otwórz `fastify-factory/modular-harness`, uruchom `node tools/delivery/setup.mjs` i `pnpm install --frozen-lockfile`. Użyj znajdującego się tam katalogu `docs/architecture-lab/`. Ścieżki z tego raportu odnoszą się do tamtego startera. Próba tras odrzuci zmianę wersji bazowej.

W obecnej paczce źródłem bieżących zasad jest `ARCHITECTURE.md` w katalogu projektu. Uruchom tam `pnpm card POST /orders`. Nie kopiuj skryptów historycznych do nowego repozytorium.
