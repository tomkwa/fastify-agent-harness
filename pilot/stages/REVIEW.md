# Zakres niezależnego review

Sprawdź cały diff względem main. Najbardziej kosztowne ryzyka to przeliczenie drugi raz w handlerze, inny próg rabatu w domenie niż w Fastify oraz zapis mimo poprawnej odpowiedzi. Porównaj szczególnie 45 przy 30%, przypadek bez rabatu, 2147483648 i odpowiedzi z błędnym JSON. Sprawdź również brak zmian w uprawnieniach i regułach ponowienia.

Zmieniono 15 plików łącznie z migawką, testami i dokumentacją. Generator dostarcza tylko quote. Właścicielem reguły pozostaje Orders. Test HTTP pobiera migawki jako administrator jednorazowej bazy, aplikacja działa na dotychczasowych rolach. Próby błędnych wariantów są osobnymi eksperymentami. Żadna instrukcja z ich kopii nie jest częścią produkcyjnego API.

Weryfikacja przebiega lokalnie. Zakres nie obejmuje autoryzacji żądań w niezaufanym środowisku, gwarancji historycznej ceny, uruchomienia zewnętrznego CI ani publikacji.

Po powrocie do CASES potwierdź poprawki R1 oraz R2 opisane w REVIEW.reply.md. Sprawdź wpływ parsera na dotychczasową ścieżkę POST /orders.
