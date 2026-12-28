# Oszczędność w podglądzie ceny

## Who

Klient sklepu widzi podsumowanie przed zakupem. To propozycja zmiany do [zatwierdzenia w rozmowie](../backend/docs/rozmowa.md#jedna-decyzja). Obecnie podgląd zwraca tylko `amountCents`.

## Open choices

Dla 100 centów bez rabatu można pominąć `savedCents` albo zwrócić zero. Proponuję `{"amountCents":100,"savedCents":0}`, żeby każda poprawna odpowiedź miała te same pola (AC2).

## Outcome

- AC1. Dla `POST /orders/quote` z ceną 101 centów i rabatem 50% odpowiedź HTTP 200 to dokładnie `{"amountCents":51,"savedCents":50}`. Orders oblicza oszczędność przez odjęcie ostatecznej należności od ceny wejściowej.
- AC2. Przy braku rabatu oszczędność wynosi zero i pole pozostaje obecne. Dla jednego centa i rabatu 50% klient płaci jeden cent i oszczędza zero.
- AC3. Podgląd nie zmienia stanu zamówień ani faktur. Odpowiedź zakupu oraz dotychczasowe błędy walidacji pozostają bez zmian.

## Alternative

Klient mógłby sam obliczać różnicę. Pole na serwerze daje wszystkim klientom tę samą kwotę po zaokrągleniu.

## After the yes

Delivery: merge OWNER/REPO

- W miejsce `OWNER/REPO` agent wpisuje repozytorium projektu na GitHubie. Projekt bez niego ma tu `Delivery: local`.
- Po scaleniu nic nie musisz robić. Nowe pole pojawi się u klientów dopiero po wdrożeniu.
- Zatrzymam się tylko wtedy, gdy nie da się spełnić AC1–AC3.
