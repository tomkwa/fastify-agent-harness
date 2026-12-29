# Jak rozmawiać z agentem

Piszesz zwykłymi zdaniami, po polsku. Komendy, nazwy i testy to sprawa agenta.

| Piszesz na przykład | Co się dzieje |
| --- | --- |
| „Jak działa naliczanie rabatu?”, „Co by było, gdyby…?” | Agent odpowiada i niczego nie zmienia |
| „Zrób mi…”, „Dodaj…”, „Napraw…”, „Usuń…” | Agent zaczyna pracę nad zmianą |
| „Kontynuuj” | Agent sprawdza, na czym stanęło, i pracuje dalej. Działa też po przerwie |

## Jedna wiadomość z pytaniami

Zanim powstanie kod, agent sprawdza na sucho, co się stanie po awarii w połowie, gdy dwie osoby robią to samo naraz, z dzisiejszymi danymi i ze starszą wersją programu. Potem pisze **jedną wiadomość**: co zbuduje i o czym decydujesz Ty. Każda sprawa ma przykład i zalecenie.

- **„Tak”** przyjmuje wszystkie zalecenia. Możesz też od razu coś poprawić: „tak, ale w punkcie 2…”.
- Pytanie albo niejasna odpowiedź niczego nie uruchamia.
- Gdy zlecenie rozstrzyga wszystko, agent pisze o tym i zaczyna bez pytania.

## Co dzieje się po „tak”

1. Agent zapisuje ustalenia na jednej stronie. To jedyny dokument zmiany.
2. Przy trudniejszej zmianie dwóch innych agentów proponuje rozwiązanie, każdy osobno: jeden z najmniejszą liczbą części, drugi najłatwiejsze do rozbudowy. Autor wybiera lepsze.
3. Powstają testy i kod, bez komentarzy: mówią za nie nazwy i testy.
4. Świeży recenzent szuka powtórzeń i zbędnych części, a autor zmniejsza kod.
5. Dwóch kolejnych recenzentów sprawdza zachowanie i czytelność, a obok idzie pełna weryfikacja.
6. Zmiana trafia na GitHub i po zielonych testach do głównej wersji. **To niczego nie uruchamia u klientów.**

Po „tak” nikt już nie pyta. Na końcu dostajesz krótki raport: co działa, co musisz zrobić i co agent rozstrzygnął sam.

Chcesz zatrzymać się wcześniej? Napisz w odpowiedzi „bez scalania” albo „tylko lokalnie”.

## Kiedy agent się zatrzyma

- Nie da się spełnić tego, co uzgodniono.
- Brakuje czegoś, co masz tylko Ty.
- Trzeba by ruszyć działający system albo usunąć dane.
- Test pozostaje czerwony po trzech prawdziwych naprawach.
- Ktoś się sprzeciwia.

Pisze wtedy, co jest bezpieczne, czego brakuje i co zaleca. Inni agenci korzystają z Twojego konta i jego limitów.
