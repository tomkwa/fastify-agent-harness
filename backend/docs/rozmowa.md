# Jak rozmawiać z agentem

Piszesz zwykłymi zdaniami, po polsku. Komendy, nazwy i testy to sprawa agenta.

| Piszesz na przykład | Co się dzieje |
| --- | --- |
| „Jak działa naliczanie rabatu?”, „Co by było, gdyby…?” | Agent odpowiada i niczego nie zmienia |
| „Zrób mi…”, „Dodaj…”, „Napraw…” | Agent zaczyna pracę nad zmianą. Drobna zmiana przechodzi tę samą drogę |
| „Przygotuj tylko specyfikację” | Agent kończy po tym kroku |
| „Kontynuuj” | Agent sprawdza, co zostało do zrobienia, i pracuje dalej. Działa też po przerwie i w nowej rozmowie w tym samym projekcie |

Przykład dobrego zlecenia:

> Zrób mi taki feature, żeby nowe zamówienia akceptowały maksymalnie 40% rabatu. Zachowaj możliwość identycznego ponowienia starych zamówień do 50%, także po awarii wystawiania faktury.

## Jedna decyzja

Najpierw agent szuka wszystkich wątpliwości, bo po Twojej zgodzie nikt już nie odpowiada na pytania. Pyta o to, co wiesz lub rozstrzygasz tylko Ty: kwoty, dostęp, stare dane, klucze, kroki poza programem. Zdarza się jedno pytanie na samym początku. Gdy prosisz, żeby kasa nr 1 drukowała paragon po angielsku, zapyta, czy pozostałe kasy też mają mieć wybór języka. „Tylko kasa nr 1, reszty nie zmieniaj” zamyka sprawę.

Potem pokazuje specyfikację, czyli opis tego, co dostaniesz. Na górze są sprawy otwarte, każda z przykładem i propozycją. Dalej to, co się zmieni dla obecnych klientów i co musisz zrobić samodzielnie.

- **„Akceptuję”** oznacza zgodę na tę wersję i na propozycje agenta.
- Pytanie albo prośba o poprawkę zostawia decyzję otwartą. „Akceptuję, ale…” też: dostaniesz poprawioną wersję i pytanie jeszcze raz.

## Co obejmuje zgoda

Wszystko do końca, także przy zmianach ryzykownych, np. kwot lub danych: plan, testy, kod, sprawdzenie przez innych agentów, wysłanie na GitHub razem z zapisami tych sprawdzeń, odpowiedzi na uwagi i dołączenie do głównej wersji. Agent nie zadaje po drodze pytań. **Dołączenie do głównej wersji niczego nie uruchamia u klientów.**

Zasięg zgody zapisuje linijka `Delivery` na końcu specyfikacji. Możesz go zmienić, zanim się zgodzisz:

| Mówisz | Linijka | Gdzie agent kończy |
| --- | --- | --- |
| nic | `Delivery: merge …` | Po dołączeniu zmiany do głównej wersji |
| „bez scalania” | `Delivery: pull request …` | Zmiana czeka na GitHubie, dołączasz ją samodzielnie |
| „tylko lokalnie” | `Delivery: local` | Zmiana zostaje na Twoim komputerze, agent niczego nie publikuje |
| „chcę zatwierdzać też plan i scalenie” | bez linijki | Agent pyta także o plan i o scalenie |

Dopóki projekt nie jest połączony z repozytorium na GitHubie, praca zawsze kończy się na Twoim komputerze, także gdy agent się zatrzyma. Zgoda liczy się tylko w rozmowie z agentem, nie w komentarzu na GitHubie. Zmiana tej linijki później wymaga nowej zgody.

## Jedno zlecenie, kilka części

Gdy zlecenie zawiera rzeczy, które przydadzą się osobno albo muszą na coś poczekać, agent proponuje podział. Widzisz wszystkie części od razu i zgadzasz się raz na całość. Następną część agent zaczyna sam. Gdy którąś odwołasz albo zmienisz, może poprosić o nową zgodę na dalsze. Jeśli czeka ona na coś poza programem, pisze, na jaki sygnał czeka. Odpowiadasz wtedy np. „kasy wysyłają już złote, kontynuuj”.

## Kto pilnuje jakości

Każdy krok sprawdza inny agent, który nie pisał tej zmiany. Przy zmianach ryzykownych sprawdza też testy, zanim powstanie kod. Gdy odrzuci krok drugi raz, kolejny agent rozstrzyga, które uwagi trzeba naprawić teraz, a które mogą poczekać. Te drugie trafiają na GitHub z etykietą `edge-case`. Dodatkowi agenci korzystają z Twojego konta i jego limitów.

## Kiedy agent się zatrzyma

1. Nie da się spełnić tego, co obiecuje specyfikacja, albo zostawia ona otwartą ważną sprawę: kwotę, dostęp, dane.
2. Brakuje czegoś, co masz tylko Ty, a bez tego nie da się skończyć ani sprawdzić reszty.
3. Trzeba by ruszyć działający u klientów system albo usunąć dane.
4. Mimo kilku prób zostaje poważny błąd lub nieudany test.
5. Ktoś się sprzeciwia, np. pisze „nie scalajcie jeszcze”, a poprawka w ramach specyfikacji tego nie załatwia.

Kończy wtedy to, co bezpieczne, zostawia na GitHubie szkic z powodem na górze i raz pisze, co się stało i jakie są wyjścia. Szkic z gałęzi `blocked/…` ma celowo czerwony wynik. Dalej rusza po Twojej nowej zgodzie.

Na końcu dostajesz krótki raport: co działa, jakie są wyjątki, co agent rozstrzygnął sam i co musisz zrobić.
