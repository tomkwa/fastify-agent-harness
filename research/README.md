# Badanie poprzedniej architektury

To archiwum. [Obecna mapa systemu](../backend/ARCHITECTURE.md) opisuje starter po migracji.

[Raport](architektura-fastify-dune.md) przedstawia stan sprzed migracji. [Eksperymenty](architecture-lab/README.md) dotyczą wcześniejszego układu, nazw funkcji i numerów testów. Ich kopie zachowujemy jako materiał porównawczy.

Aby odtworzyć eksperymenty, rozpakuj [wcześniejszy ZIP](fastify-factory-dune.zip) poza repozytorium Git, otwórz `fastify-factory/modular-harness`, uruchom `node tools/delivery/setup.mjs` i `pnpm install --frozen-lockfile`. Użyj znajdującego się tam katalogu `docs/architecture-lab/`. Ścieżki z tego raportu odnoszą się do tamtego startera. Próba tras odrzuci zmianę wersji bazowej.

W [przygotowanym projekcie](../README.md) po instalacji zależności użyj `pnpm card POST /orders`. Nie kopiuj skryptów historycznych do nowego repozytorium.
