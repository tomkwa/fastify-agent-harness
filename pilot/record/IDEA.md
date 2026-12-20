# Obniżamy maksymalny rabat nowych zamówień do 40%

Dzisiaj sklep pozwala na 50%. Chcemy ograniczyć koszt przyszłych promocji, zachowując obietnice dla zamówień już przyjętych. Klient musi móc ponowić identyczne żądanie po awarii, również kiedy zamówienie z rabatem 50% zostało zapisane, ale nie wystawiono jeszcze faktury. Dotyczy POST /orders oraz klientów modułu Orders. Miernikiem jest brak nowego zapisu powyżej 40%, zachowana kwota i dokładnie jedna faktura po poprawnym ponowieniu. Bez migracji danych, nowych endpointów, workerów i dodatkowych usług.
