# Testy rozróżniające nowe zakupy i ponowienia

Próba RED na pierwotnym kodzie. Zmienione są tylko dwa pliki testowe. Vitest ma 30 zaliczonych i 13 niezaliczonych przypadków. Te 13 asercji dotyczy przekazania decyzji retryOnly do portu zapisu, dotychczas bez tego pola. Bezpośredni dowód wadliwego zachowania dają cztery czerwone przypadki integracyjne przy 25 zaliczonych. Zestaw HTTP zawiera też testy kontrolne. Liczniki dotyczą pojedynczych testów, nie testu nadrzędnego. Nazwy i skróty przebiegów przechowuje red.json. GREEN poniżej to oczekiwania.

| AC | Próba | RED lub kontrola | Oczekiwane GREEN |
| --- | --- | --- | --- |
| AC1 | rejects a new 41% discount without either write oraz wariant 50%, nowe 101 | RED, stary serwer tworzy zakup | 400 INVALID_ORDER i pusta sonda obu zapisów |
| AC1 | a denied order INSERT prevents both writes, nowe ID 41% | RED, próba INSERT skutkuje 500 | 400 mimo braku prawa INSERT, zero zapisów |
| AC1 AC2 AC3 AC4 | Orders.place only bills allowed orders and matching retries | RED, brak odrzucenia 41%. Dalsze asercje nie zostały jeszcze wykonane | RangeError z kodem, zero fakturowania. 40% z 101 daje 61. Bez SELECT błędny format 51% daje RangeError, poprawne 50% daje błąd bazy. Po przywróceniu praw 102 przy 50% daje konflikt, zgodne 101 fakturuje 51. Sprawdź dokładną listę wywołań |
| AC2 AC3 | rejects different inputs even when they round to the same total | Kontrola równoległych ponowień 101 przy 50%, cena 102 i rabat 49% na 1 cencie | 200 dla zgodnych, potem 409 dla różnic. Jedna faktura i niezmienione dane |
| AC2 AC3 | validates input before matching a historical order and repairs only its invoice | Kontrola zapisanego 100 przy 41% bez faktury | 400 poza formatem, 409 po zmianie na 40 lub 50%, nadal brak faktury. Dwa poprawne ponowienia dają jedną fakturę na 59 |
| AC3 | rejects a historical order with an inconsistent stored total | Kontrola 100 przy 50%, zapisano 49 | 409 i w bazie nadal 49, bez faktury |
| AC3 | rejects a changed amount for the same order without overwriting data | Kontrola zmiany ceny zamówienia z istniejącą fakturą | 409 i stara kwota |
| AC3 | preserves a conflicting historical invoice at both boundaries | Kontrola C1, zamówienie 101 przy 50%, błędna faktura na 1 | Orders.place propaguje INVOICE_AMOUNT_CONFLICT, HTTP 409, w bazie nadal 101, 50%, 51 oraz faktura na 1 |
| AC3 | rejects inconsistent billing data on retry | Kontrola faktury zmienionej z 99 na 1 | 409 i nadal 1 na fakturze |
| AC4 | a denied order lookup is not an unknown order | Kontrola bez SELECT, ułamek i 41% | 400 przed odczytem, 500 przy poprawnym wejściu, brak zapisów |
| AC4 AC2 | discount retries require the original inputs after a failed invoice | Kontrola 100 przy 10%, zakaz INSERT do Billing | 500, utrwalone 90, konflikt przy zmianie, po zgodnym ponowieniu faktura na 90 |

Uwaga z PLAN została uwzględniona. Dawne zakupy powyżej 40% w testach zaokrąglania mają przygotowany wiersz bez faktury, również przy maksymalnym integer. Zachowano kontrole 2 i 6 przy 25%, przypadki identycznego wyniku dla różnych wejść i odczyty obu tabel. Oczekiwania cen są stałymi.
