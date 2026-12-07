# Centrum Dowodzenia

Prywatne centrum domowych podaplikacji dla mnie i mojej dziewczyny. Główny
dashboard to `Centrum Dowodzenia`, a pierwszą dostępną podaplikacją jest
`Ruszaj się`; kolejne moduły będą mogły obsługiwać notatki, zakupy i rachunki.

Potrzebujesz zainstalowanego Pythona 3.11 lub nowszego. Jeśli komenda `py`
nie działa, zainstaluj Python z https://www.python.org/downloads/ i zaznacz
`Add python.exe to PATH`.

## Uruchomienie na Windows

W PowerShellu, w tym katalogu:

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
py -m pip install -r requirements.txt
py -m uvicorn main:app --host 0.0.0.0 --port 8000 --reload
```

Na komputerze otwórz `http://127.0.0.1:8000`.

Przy pierwszym uruchomieniu aplikacja utworzy plik `workouts.sqlite3` z tabelami
użytkowników, ćwiczeń, dni treningowych, serii ćwiczeń i powtórzeń. Dostępne są dwa
profile treningowe: `Antek` i `Julka`. `Mój profil` jest osobnym widokiem
zbiorczych statystyk i nie zapisuje treningów.

Ćwiczenia są tylko katalogiem — przy rozpoczęciu wpisu nic nie jest wybrane.
Combobox pozwala zaznaczyć kilka ćwiczeń i dodać je jednym przyciskiem, ale
każde ćwiczenie zapisuje własne serie. Obsługiwane są powtórzenia, czas,
dystans + czas oraz ciężar + powtórzenia. Trening zapisuje się tylko dla
dzisiejszej albo wcześniejszej daty.

Widok `Mój profil` dotyczy aktualnie wybranego profilu treningowego i zawiera
liczbę zaliczonych dni, czas aktywności, historię wagi oraz wzrost. Stoper całego
treningu ma osobny czas aktywności i czas przerw.

Kod jest podzielony na moduły:

- `app/api` — endpointy HTTP,
- `app/services` — logika profili i treningów,
- `app/db` — połączenie oraz inicjalizacja/migracja SQLite,
- `app/models` — modele wejściowe API,
- `app/web` — mały fallback FastAPI,
- `frontend/src` — aplikacja React + TypeScript, w tym dashboard Centrum Dowodzenia
  i podaplikacja `Ruszaj się`,
- `main.py` — entrypoint Uvicorna.

## Szybki start środowiska developerskiego

Z katalogu głównego repozytorium uruchom:

```powershell
.\scripts\start-dev.ps1
```

Skrypt otwiera Windows Terminal z zakładką backendu i frontendu oraz zostawia
logi obu serwerów widoczne. Jeśli `wt.exe` nie jest dostępne, otwiera dwa
osobne okna PowerShell. Nie uruchomi drugiej kopii, gdy port 8000 albo 5173
jest już zajęty.

## Frontend React

W trybie developerskim uruchom w drugim PowerShellu:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev
```

Frontend będzie dostępny na `http://127.0.0.1:5173`, a na telefonie pod
`http://ADRES_IP_KOMPUTERA:5173`. Vite przekazuje `/api` do FastAPI na porcie
8000. Do uruchomienia produkcyjnego wykonaj `npm.cmd run build`; wtedy FastAPI
automatycznie serwuje `frontend/dist` na porcie 8000.

Żeby otworzyć stronę na telefonie podłączonym do tego samego routera:

1. Wykonaj `ipconfig` i znajdź adres `IPv4 Address`, np. `192.168.1.25`.
2. Na telefonie otwórz `http://192.168.1.25:8000`.
3. Jeśli Windows zapyta o zaporę, zezwól na dostęp w sieci prywatnej.

`localhost` na telefonie oznacza telefon, dlatego używamy adresu IP komputera.

Późniejsze logowanie można podłączyć w `UserService` zamiast obecnego lokalnego
ciasteczka wyboru profilu.

## Przygotowanie autoryzacji

Domyślnie aplikacja działa w trybie `development-no-login`, żeby lokalny rozwój
nie wymagał kont. Backend ma już przygotowane sesje serwerowe, bezpieczne hashe
haseł oraz endpointy `GET /api/auth/session`, `POST /api/auth/login` i
`POST /api/auth/logout`.

Nie ma publicznej rejestracji. Konto tworzy wyłącznie administrator na maszynie
serwerowej:

```powershell
.\.venv\Scripts\python.exe .\scripts\create_account.py --username antek --profile Antek
```

Zalogowany użytkownik może zmienić hasło w aplikacji. Jeśli hasło zostanie
zapomniane, administrator resetuje je na serwerze:

```powershell
.\.venv\Scripts\python.exe .\scripts\reset_account_password.py --username antek
```

Zmiana i reset unieważniają pozostałe aktywne sesje danego konta.

Autoryzację włącza się dopiero przy wdrożeniu, przez zmienne środowiskowe. Przy
HTTPS należy ustawić `AUTH_ENABLED=1`, `AUTH_SESSION_COOKIE_SECURE=1` oraz długi,
losowy `AUTH_SESSION_HASH_PEPPER`. Przykładowe zmienne są w `.env.example`; ten
plik nie zawiera prawdziwych sekretów i nie ładuje się automatycznie w trybie
developerskim.

Aktualny frontend ma już ekran logowania React oraz przycisk wylogowania. Przy
`AUTH_ENABLED=0` pozostaje niewidoczny; po włączeniu autoryzacji pojawia się
automatycznie przed załadowaniem prywatnych danych.

Przy `AUTH_ENABLED=0` frontend nadal korzysta z lokalnego wyboru profilu. Po
włączeniu autoryzacji ekran logowania pojawia się automatycznie przed
załadowaniem prywatnych danych.

## Wdrożenie produkcyjne

Docelowy hosting został przeniesiony z Oracle na GitHub Pages + Firebase
Authentication/Firestore + Cloud Run. Instrukcja, migrator SQLite oraz opis
zmiennych środowiskowych znajdują się w [FIREBASE_DEPLOYMENT.md](FIREBASE_DEPLOYMENT.md).

W trybie produkcyjnym ustaw `STORAGE_BACKEND=firestore` i `AUTH_PROVIDER=firebase`.
Cloud Run nie korzysta z `workouts.sqlite3`; Firestore jest wtedy jedynym
źródłem prawdy.
