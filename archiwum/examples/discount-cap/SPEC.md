# Rabat do 40% przy składaniu zamówień

> Archiwalny przykład. [Aktualny przebieg pracy](../../../backend/docs/rozmowa.md).

Zmiana dotyczy każdego żądania `POST /orders` po wdrożeniu. Zakładamy ten sam limit dla bezpośrednich wywołań `Orders.place`. W przykładach pozostałe pola i nagłówki są poprawne. Powodzenie zakłada dostępność obu magazynów danych.

## Kryteria akceptacji

- **AC1. Dozwolony rabat.** Pole `discountPct` jest opcjonalne i przyjmuje liczby całkowite od 0 do 40 włącznie. Pominięcie pola oznacza 0. Dla nowego zamówienia o treści `{"orderId":"A","amountCents":101,"discountPct":40}` system zapisuje kwotę pierwotną 101, rabat 40 i kwotę należną 61, wystawia fakturę na 61 i zwraca HTTP 200 z dokładnie `{"orderId":"A","amountCents":61,"status":"invoiced"}`. Dla wszystkich poprawnych zamówień odpowiedź zawiera tylko te trzy pola z właściwym identyfikatorem i kwotą należną.
- **AC2. Kwota.** Dla każdej dopuszczalnej kwoty pierwotnej w centach (liczba całkowita od 1 do 2 147 483 647) zaokrąglamy jeden raz kwotę należną po rabacie do pełnego centa, z połową w górę. Wynik to `floor((amountCents × (100 − discountPct) + 50) / 100)`. Przy 25% z 2 centów pozostają 2, a przy 40% z 1 centa pozostaje 1. Kwota zamówienia po rabacie, kwota faktury i kwota odpowiedzi są równe.
- **AC3. Błędny rabat.** Każda wartość od 41 do 50 włącznie, jak również każda inna wartość poza zakresem 0–40, ułamek i zły typ (np. `"40"`, `null`, `true`) powodują HTTP 400 z dokładnie `{"error":"INVALID_ORDER"}`. Odrzucenie następuje przed dostępem do danych zamówień i wywołaniem fakturowania. Bezpośrednie wywołanie `Orders.place` z niedozwolonym rabatem liczbowym kończy się błędem RangeError przed zapisem i fakturowaniem.
- **AC4. Pierwszeństwo walidacji.** AC3 obowiązuje przy każdym ponowieniu, także po wcześniejszym 400 i dla zajętego `orderId`, niezależnie od zgodności pozostałych danych z zapisem. Powtórzenie dawnego zamówienia z rabatem np. 50% zwraca 400 zarówno przy istniejącej fakturze, jak i gdy po awarii zapisano tylko zamówienie. Dane pozostają bez zmian, a brakująca faktura nie powstaje.
- **AC5. Dozwolone ponowienia i konflikty.** Przy poprawnym rabacie identyczny identyfikator, kwota pierwotna i rabat (w tym brak pola równoważny 0) dają po sukcesie tę samą odpowiedź 200 oraz łącznie jedno zamówienie i jedną fakturę, także przy równoczesnych żądaniach. Zmiana kwoty pierwotnej lub rabatu na inną dozwoloną wartość dla istniejącego zamówienia daje 409 z `{"error":"ORDER_CONFLICT"}` bez fakturowania i bez zmian danych, nawet gdy należność się nie zmienia. Dotyczy to też próby zamiany historycznego 50% na 40%. Konflikt kwoty z istniejącą fakturą nadal daje ten sam błąd 409 bez nadpisywania faktury.
- **AC6. Awarie przy poprawnym rabacie.** Odmowa zapisu nowego zamówienia daje 500 z `{"error":"INTERNAL_ERROR"}` bez zapisania zamówienia ani wywołania fakturowania. Odmowa zapisu faktury po zapisaniu zamówienia daje ten sam błąd 500 i pozostawia zamówienie bez faktury. Po usunięciu przyczyny identyczne ponowienie w każdym przypadku daje wynik z AC1 bez duplikatów.

## Poza zakresem

Nie zmieniamy historycznych rekordów, schematów ani uprawnień bazy, zachowania modułu fakturowania, metody zaokrąglania, pozostałych reguł walidacji, błędów transportu ani formatu sukcesu. Odrzucone ponowienie nie uruchamia naprawy dawnych niepełnych zamówień.
