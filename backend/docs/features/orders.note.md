# Zmień notatkę do zamówienia

Klient wysyła `PUT /orders/:orderId/note` z `{ note }`, numerem zapisu w `Idempotency-Key` i wersją z ekranu w `If-Match`, np. `"7.120"`. Notatka ma do 500 znaków i może być pusta. Odpowiedź to całe zamówienie z nową wersją.

| ID | Zachowanie klienta i wynik |
| --- | --- |
| NTE-01 | Zapisz notatkę, odczytaj ją i wyczyść. Każda zmiana daje nową wersję, a zapis tej samej treści daje 200 i zostawia starą. Należność i faktura bez zmian. |
| NTE-02 | Dwie osoby zapisują z tego samego ekranu. Jedna dostaje 200, druga 412 CHANGED. Tak samo kończy się zapis po imporcie, który zmienił notatkę. Nowsza treść zostaje. |
| NTE-03 | Ten sam zapis wysłany 10 razy daje 10 razy 200 i jedną zmianę. Późna powtórka oddaje obecny stan. Ten sam numer z inną treścią lub wersją daje 409 SAVE_ID_REUSED. Gdy zamówienie potem usunięto, powtórka daje 410 GONE. |
| NTE-04 | Zła treść, brak nagłówka lub wersja bez cudzysłowu daje 400 INVALID_NOTE. Nieznane zamówienie daje 404 NOT_FOUND. |

Weryfikacja: `pnpm test:http`.
