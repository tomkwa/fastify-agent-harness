# Rabat do 40% przy składaniu zamówienia

> Archiwalny przykład. [Aktualny przebieg pracy](../../../backend/docs/rozmowa.md).

Kryteria dotyczą `POST /orders` z obsługiwanym żądaniem JSON, poprawnym `orderId` i kwotą początkową `amountCents` od 1 do 2 147 483 647 pełnych centów. O ile nie opisano konfliktu lub awarii, zakładamy nowy identyfikator i dostępne usługi.

## Kryteria akceptacji

**AC1. Dopuszczalny rabat.** Pole `discountPct` przyjmuje liczby całkowite od 0 do 40 włącznie. Pominięcie pola oznacza 0. Zapisujemy zamówienie z kwotą początkową, rabatem i należnością, następnie fakturę na tę samą należność. Zaokrąglamy raz kwotę po rabacie do najbliższego centa, z połową w górę. Dla `{"orderId":"A","amountCents":1000,"discountPct":40}` odpowiedź to HTTP 200 z `{"orderId":"A","amountCents":600,"status":"invoiced"}`. Ta sama postać odpowiedzi obowiązuje dla pozostałych poprawnych zamówień. Jeden cent przy 40% daje jeden cent, a 101 centów przy 10% daje 91 centów. Przy 25% z 2 centów pozostają 2 centy.

**AC2. Odrzucenie przed zapisem.** Każdy rabat powyżej 40%, w tym 40,5%, 41%, 50% i 51%, zwraca HTTP 400 z `{"error":"INVALID_ORDER"}`. Ten sam błąd nadal dotyczy wartości ujemnych, niecałkowitych, tekstu (także `"40"`), `null`, wartości logicznych, tablic i obiektów. Bez zaokrąglania rabatu ani obcinania do limitu. Żadna taka próba nie zapisuje zamówienia ani nie uruchamia fakturowania. Przy bezpośrednim wywołaniu `Orders.place` niepoprawny rabat liczbowy, w tym NaN lub nieskończoność, powoduje `RangeError` przed zapisem i fakturowaniem.

**AC3. Ponowienie powyżej limitu.** AC2 obowiązuje przy każdej próbie, przed sprawdzeniem zajętości identyfikatora. Dwie próby z nowym identyfikatorem i rabatem 41% dają kolejno 400 i 400, bez rezerwacji identyfikatora. Dotyczy to też powtórzenia wcześniej zaakceptowanego zamówienia z rabatem 50% oraz podania 41% przy identyfikatorze użytym z rabatem 40%. Nie zmieniamy historycznych rekordów. Jeśli dawne zamówienie z rabatem 50% nie ma faktury, ponowienie z 50% zwraca 400 i nie uzupełnia faktury.

**AC4. Prawidłowe ponowienia i konflikty.** Przy dozwolonym rabacie identyczne dane wejściowe z tym samym identyfikatorem (również równolegle, a brak rabatu i zero są równoważne) dają HTTP 200 jak w AC1 oraz łącznie jedno zamówienie i jedną fakturę. Zmiana kwoty początkowej lub rabatu na inną dopuszczalną wartość dla zapisanego zamówienia daje HTTP 409 z `{"error":"ORDER_CONFLICT"}`, nawet przy tej samej kwocie po zaokrągleniu. Dotyczy to także zmiany dawnego rabatu 50% na 40%. Istniejąca faktura z rozbieżną kwotą również daje 409 przy ponowieniu prawidłowych danych. Nie nadpisujemy zapisów.

**AC5. Częściowa awaria.** Dla poprawnego nowego zamówienia odmowa zapisu zamówienia daje HTTP 500 z `{"error":"INTERNAL_ERROR"}` bez obu zapisów. Odmowa zapisu faktury daje taki sam błąd i pozostawia tylko zamówienie. Po przywróceniu zapisu identyczne prawidłowe żądanie zwraca 200 i tworzy wyłącznie brakujące rekordy. Zmienione żądanie z rabatem ponad limit zawsze podlega AC2–AC3.

## Poza zakresem

Nie zmieniamy schematu ani danych historycznych w bazie, uprawnień, bezpośrednich zapisów SQL, walidacji pozostałych pól, zaokrąglania, fakturowania ani obsługi błędów transportu. Brak automatycznej naprawy dawnych zamówień z rabatem powyżej limitu.
