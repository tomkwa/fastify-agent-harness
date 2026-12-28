# Fastify Dune v2 · starter backendu

Tu powstaje starter. Do własnego projektu weź sam folder [backend](backend/README.md) i umieść go w nowym miejscu, poza innymi repozytoriami Git.

Z klonu tego repozytorium, w jego katalogu głównym:

```sh
mkdir ../my-project && git archive HEAD:backend | tar -x -C ../my-project
cd ../my-project
```

Z pobranego ZIP-a: rozpakuj go poza repozytorium Git i wejdź do folderu `backend`. Zachowaj ukryte pliki i foldery.

Dalej prowadzi [Pierwsze uruchomienie](backend/docs/pierwsze-uruchomienie.md).

## Jak wygląda praca

> Dodaj do podglądu kwotę zaoszczędzoną na rabacie w polu `savedCents`. Dla 101 centów i 50% oczekuję `{"amountCents":51,"savedCents":50}`. Zostaw zakup bez zmian.

Agent najpierw wyjaśnia z Tobą wątpliwości i pokazuje [specyfikację](przyklad-v2/SPEC.md). **Zatwierdzasz tylko ją.** Ta jedna zgoda obejmuje plan, testy, kod, recenzje, PR i jego scalenie. Możesz ją ograniczyć, np. słowami „bez scalania”. Dopóki projekt nie jest połączony z GitHubem, zmiana zostaje na Twoim komputerze. [Plan](przyklad-v2/PLAN.md) i testy ocenia niezależny agent. Scalenie niczego nie wdraża. [Jak rozmawiać z agentem](backend/docs/rozmowa.md).

Pytanie kończy się odpowiedzią, bez zmian w plikach:

> Pokaż, gdzie podgląd i zakup wyliczają kwotę. Porównaj ścieżki dla 45 centów przy rabacie 30%. Co faktycznie zapisują?

To przykład dla zaufanego klienta serwerowego. Nie sprawdza, kto zamawia, i wierzy w przysłaną cenę. [Co ustalić przed udostępnieniem](backend/docs/pierwsze-uruchomienie.md#wypróbuj-przykład).

## Co jest w tym repozytorium

- [backend](backend/README.md): starter ze stronami dla Ciebie i dla agenta. [Mapa systemu](backend/ARCHITECTURE.md).
- [WYDANIE-V2](WYDANIE-V2.md): zmiany i wyniki sprawdzeń, logi w `weryfikacja-v2`.
- [przyklad-v2](przyklad-v2/PLAN.md): przykładowa specyfikacja, plan i test.
- [pilot](pilot/README.md), [research](research/README.md) i [archiwum](archiwum/README.md): dawne próby i badania. Opisują wcześniejsze wersje i zasady.
