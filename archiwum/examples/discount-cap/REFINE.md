# Gdzie egzekwować limit 40%

> Archiwalny przykład. [Aktualny przebieg pracy](../../../backend/docs/rozmowa.md).

Przyjmujemy, że limit dotyczy składania zamówień przez istniejącą operację `Orders.place`, także gdy klient omija HTTP. Pole `discountPct` pozostaje opcjonalne. Brak rabatu oznacza 0%.

| Wariant | Konsekwencja |
| --- | --- |
| Zmienić wyłącznie schemat Fastify | API zwraca oczekiwane 400. Bezpośrednie wywołanie `Orders.place` nadal pozwala wystawić fakturę z rabatem 50%. |
| Zmienić wyłącznie walidację domenową | Reguła obowiązuje wszystkie wywołania, ale obecna obsługa wyjątku RangeError w API zwraca 500. |
| Dostosować schemat i istniejącą walidację zamówień | Wybieramy ten wariant. Egzekwuje regułę przed zapisem i zachowuje odpowiedź 400. Testy obu granic w obu miejscach ograniczą ryzyko rozbieżności. |

Właścicielem reguły jest moduł zamówień. Zachowujemy osobną walidację formatu żądania w Fastify i nie rozszerzamy publicznego interfejsu. Baza nadal mieści wpisy z rabatem do 50%. Zawężenie ograniczenia SQL kolidowałoby z danymi historycznymi. Nie zmieniamy sposobu naliczania kwoty ani fakturowania.

## Ponowienia i decyzje

Każde żądanie z rabatem 41–50% zostanie odrzucone przed sprawdzeniem identyfikatora. Dotyczy to również starego zamówienia zapisanego bez faktury po awarii. Ponowienie nie uzupełni takiej faktury. Próba zastąpienia starego rabatu dozwolonym pod tym samym identyfikatorem pozostaje konfliktem 409. Nie przewidujemy automatycznej korekty ani migracji.

W dostępnym wpisie historii `1449b15` brak uzasadnienia dawnego progu. Brak dalszych otwartych pytań o zachowanie API. Zakres stosowania reguły poza HTTP i konsekwencję dla niepełnych zamówień przedstawimy użytkownikowi wraz ze specyfikacją.
