# Informacyjna wycena w koszyku

Zaufany klient przesyła cenę i rabat identyczne jak przy zakupie. Obliczenie dotyczy bieżącej wersji reguł. Wynik nie rezerwuje ceny. Klient składa zamówienie oddzielnie z pierwotną kwotą, tym samym procentem i własnym orderId.

- AC1. POST /orders/quote przyjmuje obiekt JSON z wymaganym amountCents (liczba całkowita 1–2147483647) i opcjonalnym discountPct (liczba całkowita 0–50, domyślnie 0). Zwraca HTTP 200 oraz dokładnie {"amountCents":51} dla 101 i 50%. Połówkę centa zaokrąglamy w górę od należności, tylko raz. Dla 2 i 25% wynik wynosi 2, dla 6 i 25% wynosi 5, dla 1 i 50% wynosi 1, dla maksimum i 50% wynosi 1073741824. Brak rabatu i jawne zero nie zmieniają ceny.
- AC2. Błędne dane, w tym brak lub zły typ ceny, ułamki, null, liczby poza zakresem, dodatkowe klucze (również orderId), pusty lub uszkodzony JSON zwracają 400 i {"error":"INVALID_QUOTE"}. Bez konwersji ciągów znaków. Obowiązują wspólne błędy transportowe jak dla POST /orders, w tym 413 PAYLOAD_TOO_LARGE i 415 UNSUPPORTED_MEDIA_TYPE.
- AC3. Wycena jest czystym obliczeniem. Bez wywołania Billing, zamówień, odczytów lub zapisów bazy. Identyczne żądania, także równoległe, dają identyczny wynik. Stan tabel pozostaje bez zmian również przy odrzuceniu. Wycena działa po starcie API także przy niedostępnych połączeniach bazy.
- AC4. Jedynym właścicielem jest Orders. Jego publiczna metoda quote przyjmuje typowane dane ceny i procentu oraz asynchronicznie zwraca obiekt należności. Waliduje zakresy również bez Fastify, odrzucając złe liczby przez RangeError. Korzysta z tej samej walidacji ceny i reguły wyliczenia co place. Późniejsze POST /orders z tymi danymi i świeżym orderId zwraca tę samą należność i tworzy jedno zamówienie oraz jedną zgodną fakturę. Dotychczasowe konflikty i ponowienia pozostają bez zmian.

Brak nowego przechowywania, migracji, mechanizmu ustalania uprawnień, gwarancji między wersjami, zmian klienta graficznego i zmian API Billing.
