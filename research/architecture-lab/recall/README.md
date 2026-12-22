# Próba odtworzenia reguł z dokumentacji

> Archiwum sprzed migracji. [Obecna architektura](../../../backend/ARCHITECTURE.md).

Cztery świeże sesje tego samego modelu, po dwie na wariant. Każda otrzymała [to samo zadanie](task.md) i jeden plik danych. Bez źródeł, historii innych rozmów, dodatkowych pytań i wykonywania testów przez autorów. Sesje wystartowały w kolejności V1, K1, K2, V2. Zachowano ich pierwsze odpowiedzi. Nazwy plików wejściowych w archiwum mają końcówkę txt, żeby historycznych odnośników nie traktować jak bieżącej dokumentacji.

| Materiały | Rozmiar w bajtach UTF-8 | Próba 1 | Próba 2 |
| --- | ---: | ---: | ---: |
| [V](input-v.txt) · dotychczasowe CONTEXT.md z pilota przed zmianą i docs/example.md | 10 272 | 48/48 | 48/48 |
| [K](input-k.txt) · karta operacji z lokalnym Graphify | 2 828 | 48/48 | 48/48 |

Przed wysłaniem zadań ustalono 16 wierszy danych, każdy w trzech wariantach faktury. Dwanaście kontroli dotyczy zmienionego wejścia, osiemnaście zgodnego zakupu, sześć pominięcia rabatu, dwanaście niespójnej kwoty zamówienia. Sprawdzamy kod HTTP i kwotę ewentualnej nowej faktury. [Ocena](score.mjs) i [wyniki](results.json) są jawne. Polecenie z katalogu projektu to `node docs/architecture-lab/recall/score.mjs`. Uruchamia kod czterech dołączonych, przejrzanych odpowiedzi. Nie zastępuj ich niezaufanymi plikami.

Karta była o 72,5% krótsza w bajtach. To pomiar dwóch konkretnych pakietów treści. Nie jest pomiarem tokenów, całej sesji ani kosztu. Warianty różniły się doborem przykładów i formą. Przykłady częściowo pokrywają się z próbami. Reguła była prosta, część wskazówek przekazano w zadaniu. Brak różnicy w poprawności nie dowodzi równoważności obu podejść ani wyższości nowej architektury. Wygenerowane odpowiedzi rekonstruują zachowanie w izolacji. W produkcji nie kopiuj z nich obliczeń ceny, użyj domeny Orders.
