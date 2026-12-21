# Oszczędność w podglądzie ceny

## Who

Klient sklepu widzi podsumowanie przed zakupem. Ten przykład przyjmuje nazwę pola `savedCents` jako decyzję do zatwierdzenia.

## Outcome

- AC1. Dla `POST /orders/quote` z ceną 101 centów i rabatem 50% odpowiedź HTTP 200 to dokładnie `{"amountCents":51,"savedCents":50}`. Orders oblicza oszczędność przez odjęcie ostatecznej należności od ceny wejściowej.
- AC2. Przy braku rabatu oszczędność wynosi zero i pole pozostaje obecne. Dla jednego centa i rabatu 50% klient płaci jeden cent i oszczędza zero.
- AC3. Podgląd nie zmienia stanu zamówień ani faktur. Odpowiedź zakupu oraz dotychczasowe błędy walidacji pozostają bez zmian.

## Alternative

Klient mógłby sam obliczać różnicę. Pole na serwerze daje wszystkim klientom tę samą kwotę po zaokrągleniu.
