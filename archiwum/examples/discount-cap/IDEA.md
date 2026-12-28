# Limit rabatu dla zamówień

> Archiwalny przykład. [Aktualny przebieg pracy](../../../backend/docs/rozmowa.md).

Osoba odpowiedzialna za sprzedaż chce ograniczyć rabat do 40%. Dziś klient API może wysłać do `POST /orders` zamówienie z rabatem nawet 50% i uzyskać fakturę na zbyt niską kwotę.

Za sukces uznamy przyjęcie poprawnego zamówienia z rabatem 40% i odrzucenie każdej wartości 41–50% kodem 400 bez zapisu ani fakturowania. Dotyczy to również ponowienia, nawet gdy pod tym samym identyfikatorem istnieje już zamówienie z takim rabatem.

Zachowujemy zapisane dane, zasady zaokrąglania, fakturowanie i odpowiedzi na poprawne żądania. Nie przeliczamy historycznych zamówień i nie uzupełniamy faktur dla odrzuconych ponowień.
