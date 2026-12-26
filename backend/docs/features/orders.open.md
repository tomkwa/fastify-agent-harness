# Pokaż zamówienie

Klient wysyła `GET /orders/:orderId`. Odpowiedź to `{ orderId, amountCents, note, invoice, version }`. `amountCents` to należność, a `version` to nieprzejrzysty tekst, który odsyła się przy zmianie zamówienia.

| ID | Zachowanie klienta i wynik |
| --- | --- |
| OPN-01 | Złóż zamówienie i odczytaj je. ID może mieć do 128 znaków, także ukośnik, spację i emoji. |
| OPN-02 | Nieznane ID daje 404 NOT_FOUND. ID puste, za długie lub ze znakiem NUL daje 400 INVALID_ORDER. |

Weryfikacja: `pnpm test:http`.
