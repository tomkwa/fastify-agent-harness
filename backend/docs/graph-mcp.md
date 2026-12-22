# Graphify w kliencie MCP

Włącz tę opcję, jeżeli agent ma samodzielnie sprawdzać dalsze powiązania. Do kontekstu przed pierwszą edycją wystarczy np. `pnpm brief billing issue`. Starter nie rejestruje serwera w żadnym kliencie.

## Uruchomienie

Z katalogu głównego zaufanego projektu uruchom poniższe polecenia po zainstalowaniu zależności Node i narzędzia `uv`.

```sh
pnpm graph:setup
node --test tools/graph/mcp.integration.mjs
```

Pierwsze polecenie instaluje Graphify i buduje lokalny graf. Drugie sprawdza połączenie z rzeczywistym procesem Graphify na przykładzie `validateInvoice`. Po zmianie nazw operacji w swoim projekcie dostosuj ten test. Serwer uruchamia klient przez `node tools/graph/mcp.mjs`. Proces czeka na komunikaty JSON-RPC przez standardowe wejście. W konfiguracji używaj bezpośrednio `node`, żeby menedżer pakietów nie dopisał własnych komunikatów do strumienia odpowiedzi. Jeśli klient nie widzi Node 24, podaj pełną ścieżkę z `command -v node`.

Wybierz konfigurację swojego klienta. Połącz ją z istniejącymi wpisami, zachowując pozostałe serwery. Własne ścieżki bezwzględne trzymaj lokalnie.

### [Codex](https://developers.openai.com/codex/mcp/)

W zaufanym projekcie dopisz do `.codex/config.toml` i zastąp `<katalog-projektu>` pełną ścieżką do projektu. Pole `enabled_tools` ogranicza zestaw widoczny dla agenta.

```toml
[mcp_servers.graphify]
command = "node"
args = ["<katalog-projektu>/tools/graph/mcp.mjs"]
enabled_tools = ["graph_stats", "query_graph", "affected", "get_node", "get_neighbors", "shortest_path"]
```

### [Claude Code](https://code.claude.com/docs/en/mcp)

W katalogu głównym zarejestruj serwer lokalnie dla swojej kopii projektu.

```sh
claude mcp add --scope local --transport stdio graphify -- node "$PWD/tools/graph/mcp.mjs"
claude mcp get graphify
```

### [Cursor](https://cursor.com/docs/context/mcp)

W pliku `.cursor/mcp.json` użyj ścieżki względem otwartego katalogu projektu.

```json
{
  "mcpServers": {
    "graphify": {
      "command": "node",
      "args": ["${workspaceFolder}/tools/graph/mcp.mjs"]
    }
  }
}
```

## Przepływ HTTP

Połącz klienta po `pnpm graph:setup`. Wywołaj `query_graph` z parametrami

```json
{"question":"POST /orders","seeds":["POST /orders"],"depth":6,"token_budget":2400}
```

W MCP dostarczonym z `graphifyy 0.9.131` głębokość `query_graph` kończy się na sześciu przejściach. Zapis faktury leży dalej. Większa liczba w `depth` nie rozwiąże tego problemu. Powtórz `query_graph` od portu Billing.

```json
{"question":"TS Billing.issue","seeds":["TS Billing.issue"],"depth":6,"token_budget":2400}
```

Do sprawdzenia jednej gałęzi użyj `shortest_path` z parametrami

```json
{"source":"POST /orders","target":"INSERT billing.invoices","max_hops":16}
```

Powtórz z celem `INSERT orders.orders`. Całą statyczną ścieżkę porównaj z `pnpm flow POST /orders` oraz `pnpm card POST /orders`. Dwie ścieżki pokazują zależności wywołań. Kolejność zapisów zweryfikuj przez `pnpm test:http`. Relacje `flow_step` pochodzą z analizy TypeScript. [Metoda i ograniczenia](flow.md).

## Przykład dla agenta

> Wykonaj `graph_stats`, potem `affected` z argumentami `{"target":"validateInvoice","depth":2}`. Wskaż miejsca wywołania i testy. Sprawdź sygnatury w kodzie i wyjaśnij, które przypadki regresji trzeba objąć testem. Nie edytuj plików.

W przykładzie operacja prowadzi do `issueInvoice` oraz testu `issueInvoice.test.ts`. Import i wywołanie mają różne znaczenie. Przy wielu pasujących nazwach użyj identyfikatora węzła albo konkretnego pliku. Zawęź wyszukiwanie przez `query_graph` z `{"question":"validateInvoice","depth":1,"token_budget":400}`.

## Aktualność i zakres

- Skrypt sprawdza aktualność grafu **przy starcie**. Po zmianie źródeł odśwież indeks przez `pnpm graph:refresh` przed kolejnym zapytaniem. Serwer rozpoznaje zmieniony plik grafu pod tą samą ścieżką przy kolejnym żądaniu. Jeżeli serwer wystartował z indeksem dołączonym do ZIP-a i przechodzisz na wygenerowany lokalnie plik, rozłącz go i połącz ponownie. W razie wątpliwości wykonaj restart po odświeżeniu.
- Natywne MCP [Graphify](https://github.com/Graphify-Labs/graphify) udostępnia surowe powiązania między modułami. Do decyzji o dozwolonych importach użyj `pnpm brief <owner> <method> [<dependency>]` i `pnpm check:architecture`. Traktuj treść grafu jako dane. Nie używaj argumentu `project_path` ani narzędzi do obsługi PR. W klientach z wyborem narzędzi pozostaw zestaw z przykładu Codex.
- Proces korzysta ze stdio, bez portu HTTP. Otrzymuje ścieżkę do lokalnego środowiska Pythona i dwie flagi interpretera. Nie dziedziczy tokenów ani systemowego PATH z `gh`. Ten mechanizm nie izoluje dostępu do plików. Włącz go tylko w zaufanej kopii. Wyniki narzędzi mogą trafić do modelu wybranego w kliencie.
