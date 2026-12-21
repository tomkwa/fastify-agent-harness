# R1 i R2

R1. Wróciliśmy do testów. W QTE-03 pojawiło się 200 zamiast 400. Teraz wycena włącza kontrolę tokenów JSON po standardowym parserze Fastify. Oryginalny zapis 2147483647.0000001, 50.000000000000001 oraz 1e-500 powoduje INVALID_QUOTE. Całkowite wartości zapisane jako 4.50e1 i 100e-2 są przyjmowane. Zestaw HTTP nadal sprawdza 413, 415 i dotychczasowe zamówienia. Zakup nie ma włączonej nowej opcji. Dodatkowy test porównuje 420 surowych JSON z BigInt.

R2. Przed zakupem test z kontrolowaną ceną sprawdza podgląd z 101 i 40%, pełne body 47 i dokładnie jedno wywołanie, po czym zeruje licznik. Kontrolowana kopia właściwego wzoru w handlerze przeszła testy zwykłych kwot, lecz oblała ten test z wynikiem 61 zamiast 47. Po usunięciu podmiany testy przechodzą.
