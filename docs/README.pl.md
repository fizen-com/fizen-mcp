<div align="center">

# Fizen MCP

**Open Banking dla Twojego asystenta AI.** Serwer [MCP](https://modelcontextprotocol.io) dla [Fizen API](https://docs.fizen.com): dostęp do informacji o rachunkach bankowych (AIS, PSD2) w Polsce i Europie Środkowej, bezpośrednio w Claude Code, Claude Desktop, Cursorze, VS Code i każdym innym kliencie MCP.

[![npm](https://img.shields.io/npm/v/fizen-mcp.svg)](https://www.npmjs.com/package/fizen-mcp)
[![CI](https://github.com/fizen-com/fizen-mcp/actions/workflows/ci.yml/badge.svg)](https://github.com/fizen-com/fizen-mcp/actions/workflows/ci.yml)
[![Licencja: Apache 2.0](https://img.shields.io/badge/licencja-Apache%202.0-blue.svg)](../LICENSE)

[English](../README.md) · [Dokumentacja Fizen API](https://docs.fizen.com) · [Klucze do sandboxa](https://company.fizen.com/signup?as=developer)

</div>

---

Napisz do asystenta programisty *"dodaj do mojej aplikacji łączenie rachunku bankowego przez Fizen"*, a on sam przeczyta dokumentację API, wyświetli banki w sandboxie, rozpocznie zgodę i pobierze dane rachunku testowego, pisząc i sprawdzając integrację.

```text
Ty:     Połącz rachunek testowy w fizenbank i pokaż transakcje z ostatniego miesiąca.
Claude: fizen_list_banks → fizen_start_linking → (zatwierdzasz w banku) → fizen_get_transactions
        Oto 23 transakcje z okresu od 1 do 31 października...
```

## Po co

- **Dokumentacja, którą asystent umie przeczytać.** Pełny opis Fizen API jest w pakiecie i da się go przeszukiwać, więc asystent nie zgaduje nazw nagłówków ani kodów błędów.
- **Prawdziwy sandbox w pętli.** Asystent woła `api.sandbox.fizen.com` Twoimi kluczami i widzi prawdziwe odpowiedzi, błędy i przypadki brzegowe.
- **Klucze zostają u Ciebie.** Serwer działa lokalnie (stdio) i łączy się z Fizen API bezpośrednio. Nic nie przechodzi przez nasze serwery.
- **Otwarty kod.** Widać dokładnie, co serwer robi z kluczami. Licencja Apache 2.0, bez gwarancji (zobacz [Zastrzeżenia](#zastrzeżenia)).

## Narzędzia

| Narzędzie | Co robi | Wymaga kluczy |
|---|---|:-:|
| `fizen_docs_list` | Wszystkie sekcje i endpointy dokumentacji Fizen API | |
| `fizen_docs_search` | Wyszukiwanie w dokumentacji po słowach | |
| `fizen_docs_read` | Jedna sekcja lub endpoint w całości: parametry, odpowiedzi, przykład cURL | |
| `fizen_environment` | Które środowisko, czy klucze są ustawione, godziny sandboxa | |
| `fizen_list_banks` | Banki dostępne dla AIS, z ich `bankId` | ✓ |
| `fizen_start_linking` | Rozpoczyna zgodę w banku: zwraca `state` i stronę banku dla użytkownika | ✓ |
| `fizen_get_account` | Właściciel, numer rachunku, waluta, salda, ważność zgody | ✓ |
| `fizen_get_transactions` | Historia transakcji od wybranego dnia, opcjonalnie we wszystkich statusach | ✓ |
| `fizen_get_account_owner` | Imię, nazwisko i adres właściciela do identyfikacji (KYC) | ✓ |
| `fizen_get_consent_definitions` | Rodzaje i wersje zgód skonfigurowane dla Twojego klienta API | ✓ |
| `fizen_get_user_consents` | Zgody zapisane dla jednego użytkownika końcowego | ✓ |
| `fizen_grant_consents` | Zapisuje zgody udzielone przez użytkownika (na produkcji domyślnie wyłączone) | ✓ |
| `fizen_revoke_consents` | Wycofuje zgody użytkownika (na produkcji domyślnie wyłączone) | ✓ |

Obsługiwane są rachunki osobiste i firmowe (`accountType: "company"`, razem z dodatkowymi polami `nip` i `psuContextIdentifierValue`, których wymagają niektóre banki). Płatności nie są częścią tego serwera: Fizen świadczy wyłącznie usługę dostępu do informacji o rachunku.

## Szybki start

Potrzebny jest Node.js 20 lub nowszy. Narzędzia dokumentacji działają od razu, narzędzia rachunków wymagają kluczy do sandboxa ([poniżej](#klucze)).

### Claude Code

```bash
claude mcp add fizen -e FIZEN_API_KEY=twoj-klucz -e FIZEN_TOKEN=twoj-token -- npx -y fizen-mcp
```

### Claude Desktop

**Jednym kliknięciem:** pobierz `fizen-mcp-<wersja>.mcpb` z [najnowszego wydania](https://github.com/fizen-com/fizen-mcp/releases/latest) i otwórz plik. Claude Desktop zainstaluje rozszerzenie i zapyta o klucze (opcjonalnie, narzędzia dokumentacji działają bez nich).

Albo dodaj ręcznie do `claude_desktop_config.json` (Ustawienia → Developer → Edit Config):

```json
{
  "mcpServers": {
    "fizen": {
      "command": "npx",
      "args": ["-y", "fizen-mcp"],
      "env": {
        "FIZEN_API_KEY": "twoj-klucz",
        "FIZEN_TOKEN": "twoj-token"
      }
    }
  }
}
```

### Cursor i VS Code

Gotowe pliki konfiguracyjne są w katalogu [`examples/`](../examples) (`cursor-mcp.json`, `vscode-mcp.json`). VS Code poprosi o klucze raz i zapisze je bezpiecznie.

Serwer jest też w [oficjalnym rejestrze MCP](https://registry.modelcontextprotocol.io) jako `io.github.fizen-com/fizen-mcp`.

Każdy inny klient MCP działa tak samo: uruchamia `npx -y fizen-mcp` przez stdio ze zmiennymi środowiskowymi opisanymi niżej.

## Klucze

1. Załóż konto developera na **[company.fizen.com/signup?as=developer](https://company.fizen.com/signup?as=developer)**. Firmę sprawdzamy w publicznych rejestrach po numerze NIP.
2. W zakładce **Developer** poproś o sandbox. Dostaniesz `apiKey` i `token` do `api.sandbox.fizen.com`.
3. Podaj Fizen **adres zwrotny AIS** swojego backendu: po zgodzie użytkownika Fizen wysyła tam identyfikatory rachunków (zobacz [Jak działa łączenie](#jak-działa-łączenie)).

Dostęp produkcyjny daje umowa z Fizen. Do produkcji potrzebny jest też publiczny adres IP, z którego będą wychodzić zapytania.

## Jak działa łączenie

```mermaid
sequenceDiagram
    autonumber
    participant A as Twój asystent (MCP)
    participant F as Fizen API
    participant U as Użytkownik
    participant B as Bank
    participant S as Twój backend

    A->>F: fizen_start_linking(bankId, redirectUri, userId)
    F-->>A: state + redirectUri (strona banku)
    A->>U: otwórz redirectUri
    U->>B: logowanie, zgoda (SCA)
    B-->>U: powrót na Twój redirectUri
    F->>S: POST: state, userId, bankId, accounts, consentExpirationDateTime
    S-->>A: accountId (przekazujesz dalej)
    A->>F: fizen_get_account / fizen_get_transactions(bankId, accountId, state)
    F-->>A: dane rachunku
```

Powiadomienie (callback) trafia na adres skonfigurowany dla Twojego klienta API, a nie do serwera MCP. W sandboxie wystarczy dowolny adres, z którego odczytasz zapytanie: lokalny serwer, tunel albo narzędzie do podglądu zapytań. Potem podaj asystentowi `accountId`.

Warto wiedzieć:

- `state` zgody żyje **200 dni**, a sama zgoda w banku wygasa w chwili `consentExpirationDateTime`.
- Dla tej samej osoby podawaj ten sam `userId`: zgody z tym samym `userId` w tym samym banku są grupowane, co wydłuża czas odczytu historii w bankach z ostrymi limitami.
- Banki ograniczają, jak często i jak daleko wstecz można czytać historię. Pobierz ją raz, przechowuj u siebie, a potem dociągaj tylko nowe operacje.
- `tradeDateFrom` musi być dniem przed dzisiejszym.

## Przykładowe polecenia

- *"Na podstawie dokumentacji Fizen napisz w TypeScript funkcję, która pobiera transakcje rachunku i ponawia zapytanie przy HTTP 430."*
- *"Pokaż banki w sandboxie i rozpocznij łączenie rachunku firmowego w mbank z powrotem na http://localhost:3000/bank/return."*
- *"Oto accountId z callbacku: …. Pokaż saldo i transakcje z ostatnich 30 dni."*
- *"Co zawiera callback AIS i jak długo ważny jest state?"*
- *"Zrób endpoint w Expressie, który odbiera callback AIS z Fizen i zapisuje rachunki."*

## Konfiguracja

| Zmienna | Domyślnie | Opis |
|---|---|---|
| `FIZEN_ENV` | `sandbox` | `sandbox` (`api.sandbox.fizen.com`) albo `production` (`api.app.fizen.com`) |
| `FIZEN_API_KEY` | | Klucz API. Bez niego działają tylko narzędzia dokumentacji. |
| `FIZEN_TOKEN` | | Token API |
| `FIZEN_BASE_URL` | zależnie od środowiska | Inny adres API (np. proxy) |
| `FIZEN_TIMEOUT_MS` | `30000` | Limit czasu zapytania. Historia transakcji dostaje zawsze co najmniej 60 s. |
| `FIZEN_ALLOW_CONSENT_CHANGES` | `false` | Pozwala na produkcji używać `fizen_grant_consents` i `fizen_revoke_consents` |

Sandbox działa od 8:00 do 18:00 UTC. Poza tymi godzinami pierwsze zapytanie go budzi, co trwa od 2 do 5 minut; serwer podpowiada wtedy asystentowi, żeby odczekał i spróbował ponownie. Banki w sandboxie: `fizenbank` (testowy bank Fizen), `ing`, `alior`, `mbank`.

## Produkcja

Ten sam serwer działa z produkcją po ustawieniu `FIZEN_ENV=production` i kluczy produkcyjnych. Pamiętaj:

- **To są prawdziwe dane bankowe ludzi.** Przetwarzasz je zgodnie z umową z Fizen i RODO. Jeśli czyta je asystent AI, to Ty decydujesz, który dostawca modelu je otrzyma, a Twoi użytkownicy powinni o tym wiedzieć.
- **Lista dozwolonych adresów IP.** Zapytania produkcyjne muszą wychodzić z adresu IP zgłoszonego w Fizen, więc serwer uruchamiaj tam, gdzie ten adres obowiązuje.
- **Zapisywanie zgód jest domyślnie wyłączone.** Udzielenie albo wycofanie zgody musi odpowiadać temu, co użytkownik naprawdę zrobił w Twoim produkcie, dlatego na produkcji te narzędzia wymagają `FIZEN_ALLOW_CONSENT_CHANGES=true`.

## Bezpieczeństwo

- Klucze są czytane ze zmiennych środowiskowych i wysyłane tylko jako nagłówki zapytań do Fizen API. Nie pojawiają się w wynikach narzędzi ani w logach.
- Serwer działa lokalnie (stdio) i nie łączy się z niczym poza skonfigurowanym adresem Fizen API.
- Podatności zgłaszaj poufnie: zobacz [SECURITY.md](../SECURITY.md).

## Rozwój

```bash
git clone https://github.com/fizen-com/fizen-mcp.git
cd fizen-mcp
npm install          # buduje też dist/
npm test             # testy jednostkowe, bez sieci
npm run inspect      # narzędzia w MCP Inspectorze
npm run update-spec  # odświeża spec/fizen-api.json z docs.fizen.com
npm run build:mcpb   # paczka dla Claude Desktop w build/
```

Wydanie: podbij wersję w `package.json`, `server.json` i `manifest.json` (test pilnuje, żeby się zgadzały), uzupełnij `CHANGELOG.md`, zrób `npm publish` i wypchnij tag `vX.Y.Z`. Workflow wydania dołączy paczkę dla Claude Desktop do wydania na GitHubie i opublikuje serwer w rejestrze MCP.

Narzędzia dokumentacji czytają `spec/fizen-api.json`, kopię definicji OpenAPI publikowanej na [docs.fizen.com](https://docs.fizen.com), ograniczoną do AIS i sekcji ogólnych. Zmiany i zgłoszenia są mile widziane: zobacz [CONTRIBUTING.md](../CONTRIBUTING.md).

## Zastrzeżenia

Fizen MCP to otwarte oprogramowanie udostępnione przez FIZEN Sp. z o.o. na [licencji Apache 2.0](../LICENSE). Jest udostępniane **w stanie, w jakim jest ("as is"), bez żadnych gwarancji**, a odpowiedzialność FIZEN jest ograniczona zgodnie z art. 7 i 8 licencji. W szczególności:

- **Nie jest częścią usługi Fizen API.** Umowa z Fizen obejmuje Fizen API. Ten serwer to bezpłatne narzędzie, bez SLA, bez obowiązku wsparcia i bez gwarancji, że nadąży za każdą zmianą API. Pomoc w zgłoszeniach na GitHubie udzielamy w miarę możliwości.
- **Uruchamiasz go Ty, więc Ty odpowiadasz za sposób użycia:** jakie dane czyta, który asystent AI i dostawca modelu je dostaje, oraz zgodność z umową z Fizen, RODO i innymi przepisami.
- **Nasze są tylko oficjalne źródła:** to repozytorium i publikowany z niego pakiet npm `fizen-mcp`. FIZEN nie odpowiada za wersje zmienione przez inne osoby, forki ani kopie rozpowszechniane gdzie indziej.
- **Nazwa i logo Fizen** są znakami FIZEN Sp. z o.o. Licencja nie daje prawa do ich używania (art. 6). Zmieniona wersja nie może przedstawiać się jako oficjalny serwer Fizen.
- **Dokumentacja w pakiecie** to kopia [docs.fizen.com](https://docs.fizen.com). Jeśli się różnią, rozstrzyga docs.fizen.com.

## O Fizen

[Fizen](https://fizen.com) (FIZEN Sp. z o.o., Łódź) jest dostawcą usługi dostępu do informacji o rachunku nadzorowanym przez KNF (rejestr AISP13/2022). Fizen API daje firmom, za zgodą właściciela rachunku, ujednolicony dostęp do rachunków osobistych, firmowych i korporacyjnych w głównych bankach w Polsce, Czechach, na Słowacji, Węgrzech i w Rumunii.

## Licencja

[Apache License 2.0](../LICENSE). Copyright 2026 FIZEN Sp. z o.o.
