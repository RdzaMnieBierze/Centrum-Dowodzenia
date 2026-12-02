# Centrum Dowodzenia

Prywatne centrum domowych podaplikacji dla mnie i mojej dziewczyny. Pierwszą
podaplikacją jest `Ruszaj się`; kolejne moduły będą mogły obsługiwać notatki,
zakupy i rachunki.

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
- `frontend/src` — aplikacja React + TypeScript,
- `main.py` — entrypoint Uvicorna.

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
