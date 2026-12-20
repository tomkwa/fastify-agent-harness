# Specyfikacja
AC1. POST /orders przyjmuje opcjonalny discountPct, liczba całkowita 0–50. Brak oznacza zero. amountCents to kwota przed rabatem z dotychczasowego zakresu. Błędne dane zwracają 400, bez zapisu.
AC2. Oba moduły i odpowiedź HTTP mają pokazać tę samą cenę po rabacie, zaokrągloną do pełnych centów.
AC3. Zachować idempotencję i 409 dla konfliktu oraz obecne zasady ponawiania po awarii.
Bez kuponów, kampanii, podatków i integracji z płatnościami.
