# Ile zapłacę po rabacie?

W koszyku systemu sprzedaży klient chce zobaczyć kwotę końcową przed potwierdzeniem zakupu. Dzisiejszy POST /orders w tym celu utworzyłby zamówienie i fakturę. Zaufany klient API ma otrzymać należność identyczną z wynikiem złożenia zamówienia z tą samą ceną i procentem w tej samej wersji reguł. Wielokrotne wyświetlenie podglądu nie może tworzyć, zmieniać ani rezerwować danych, także przy błędnym żądaniu.

Podgląd dotyczy jednej ceny w centach i opcjonalnego procentu. Nie gwarantuje ceny na przyszłość. Poza zakresem są kody kuponów, płatności, wyszukiwanie produktu, koszyk wielopozycyjny i zmiana istniejącego zamówienia.

To pilotaż w lokalnym repozytorium testowym. Odpowiedzi klienta przy SPEC i PLAN są danymi testowymi, a recenzje są niezależne. Celem jest lokalny PR, bez publikacji.
