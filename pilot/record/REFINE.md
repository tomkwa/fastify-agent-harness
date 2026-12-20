# Zachowujemy obsługę przyjętych zamówień

Zakładamy obecny model zaufanego wywołującego i trwały klucz orderId. Problem ma klient sklepu, któremu przerwało połączenie między zapisem a fakturą. Nie wprowadzamy daty granicznej ani osobnej listy uprzywilejowanych zamówień.

- Samo zmniejszenie maximum w Fastify odcięłoby poprawne ponowienia przy 50% i pozostawiłoby inny kontrakt w Orders.place.
- Migracja starych kwot albo przeliczenie z nowym limitem narusza uzgodnioną cenę.
- Wybieramy sprawdzenie istniejącego zapisu w Orders dla 41–50%. Zwykła ścieżka pozostaje bez dodatkowego odczytu. Ryzykiem jest dodanie odczytu dla wysokiego rabatu oraz równoległa praca starszej wersji w trakcie wdrożenia. Podczas przełączenia wstrzymujemy ruch na starej wersji.

Do akceptacji w specyfikacji proponujemy zachować konflikt 409 także powyżej 40%, jeśli dane nie zgadzają się z zapisanym zamówieniem. Nowy klucz ponad limit zwróci 400. Błąd bazy pozostaje 500. Przy braku faktury prawidłowe ponowienie ją uzupełni. Obecne zasady zaokrąglania, uprawnień, niezależnych transakcji i obsługi niedostępności Billing zostają bez zmian.
