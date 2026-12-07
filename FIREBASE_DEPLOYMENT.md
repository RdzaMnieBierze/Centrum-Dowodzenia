# Wdrożenie: GitHub Pages + Firebase + Cloud Run

Issue #9 zmieniło docelową architekturę. Lokalny tryb nadal używa SQLite i
serwerowych sesji, ale produkcja używa:

- GitHub Pages dla React + TypeScript + Vite,
- Firebase Authentication dla dwóch kont,
- Firestore jako jedynego źródła danych,
- Cloud Run dla obecnego FastAPI.

Cloud Run nie powinien używać `workouts.sqlite3`. Kontener może zostać
uruchomiony ponownie na innej instancji, więc lokalny system plików kontenera
nie jest trwałą bazą.

## 1. Projekt Google/Firebase

1. Otwórz [Google Cloud Console](https://console.cloud.google.com/).
2. Utwórz projekt, np. `centrum-dowodzenia`.
3. Otwórz [Firebase Console](https://console.firebase.google.com/) i dodaj do
   Firebase ten sam projekt.
4. Włącz Authentication → Sign-in method → Email/Password.
5. Utwórz ręcznie dwa konta użytkowników. Nie włączaj publicznej rejestracji w
   aplikacji.
6. Utwórz bazę Firestore w trybie production.
7. Włącz rozliczenia Blaze i ustaw alert budżetowy. Cloud Run wymaga konta
   rozliczeniowego nawet wtedy, gdy rzeczywiste użycie pozostanie w darmowym
   limicie.

Zapisz:

- Project ID,
- adresy e-mail kont,
- UID każdego użytkownika z Firebase Authentication.

Web config Firebase (`apiKey`, `authDomain`, `projectId`, `appId`) nie jest
sekretem i może trafić do publicznego builda GitHub Pages. Klucza service
account nie wolno umieszczać w frontendzie ani w repozytorium.

## 2. Firestore rules

Zainstaluj Firebase CLI, zaloguj się i wdroż reguły:

```powershell
firebase login
firebase deploy --project TWOJ_PROJECT_ID --only firestore:rules
```

Pierwsza wersja frontendu czyta dane aplikacji przez FastAPI. Bezpośredni
listener Firebase służy do odbierania markera zmiany w:

```text
households/{householdId}/sync/{profileId}
```

FastAPI zapisuje właściwe dane przez Firebase Admin SDK i dodatkowo aktualizuje
ten marker. Reguły w `firestore.rules` pozwalają marker odczytać wyłącznie
zalogowanemu członkowi gospodarstwa.

## 3. Konto serwisowe Cloud Run

Cloud Run powinien korzystać z własnego service account i Application Default
Credentials. Nadaj temu kontu dostęp do Firestore, a następnie skonfiguruj
GitHub Actions przez Workload Identity Federation.

W repozytorium ustaw sekrety:

```text
GCP_WORKLOAD_IDENTITY_PROVIDER
GCP_SERVICE_ACCOUNT
```

Nie dodawaj do repozytorium pliku JSON service account.

## 4. Migracja lokalnej bazy

Najpierw utwórz Firebase Authentication users, a potem pobierz ich UID.
Migrator kopiuje treningi, serie, czas, profile, wagę, wzrost, ćwiczenia,
Karteczki i kolejność dashboardu. Hasła nie są kopiowane.

Na komputerze ustaw ścieżkę do pobranego service-account JSON tylko w bieżącej
sesji PowerShell:

```powershell
$env:GOOGLE_APPLICATION_CREDENTIALS = 'C:\sekrety\firebase-service-account.json'
```

Uruchom migrację:

```powershell
.\.venv\Scripts\python.exe .\scripts\migrate_sqlite_to_firestore.py `
  --household-id main-household `
  --project-id TWOJ_PROJECT_ID `
  --member UID_ANTKA=Antek `
  --member UID_JULKI=Julka
```

Możesz użyć innej nazwy `householdId`, ale musi być taka sama w backendzie,
frontendzie i migratorze. Migracja jest idempotentna dla istniejących lokalnych
identyfikatorów — ponowne uruchomienie aktualizuje te same dokumenty.

## 5. Zmienne Cloud Run

Backend powinien dostać co najmniej:

```text
STORAGE_BACKEND=firestore
AUTH_PROVIDER=firebase
AUTH_ENABLED=1
FIREBASE_PROJECT_ID=TWOJ_PROJECT_ID
FIREBASE_HOUSEHOLD_ID=main-household
CORS_ORIGINS=https://rdzamniebierze.github.io
```

Workflow `.github/workflows/cloud-run.yml` ustawia `min=0`, `max=1` i 512 MiB.
Dockerfile buduje tylko backend — frontend jest budowany osobno przez workflow
GitHub Pages.
Po pierwszym wdrożeniu skopiuj adres Cloud Run do zmiennej `VITE_API_URL` w
ustawieniach repozytorium.

Service account uruchamiający Cloud Run musi mieć dostęp do Firestore. Dzięki
Application Default Credentials nie ustawiamy w Cloud Run
`GOOGLE_APPLICATION_CREDENTIALS` ani JSON-a w zmiennej środowiskowej.

## 6. Zmienne GitHub Pages

W GitHub: Settings → Secrets and variables → Actions → Variables dodaj:

```text
VITE_API_URL=https://TWOJ_CLOUD_RUN_URL
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=TWOJ_PROJECT_ID.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=TWOJ_PROJECT_ID
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_HOUSEHOLD_ID=main-household
```

Workflow `pages.yml` buduje frontend z:

```text
VITE_BASE_PATH=/Centrum-Dowodzenia/
```

Włącz GitHub Pages przez Settings → Pages → Source: GitHub Actions. Docelowy
adres będzie:

```text
https://rdzamniebierze.github.io/Centrum-Dowodzenia/
```

Po zmianie `VITE_API_URL` uruchom workflow Pages ponownie, żeby nowy adres
backendu trafił do bundla.

## 7. Test po wdrożeniu

1. Otwórz adres GitHub Pages.
2. Zaloguj się e-mailem przez Firebase Authentication.
3. Dodaj serię treningową i sprawdź, czy pojawiła się w Firestore.
4. Otwórz aplikację na drugim urządzeniu z drugim kontem.
5. Zapisz notatkę, serię albo zmianę wagi i sprawdź, czy pierwszy ekran
   odświeżył się przez listener bez ręcznego odświeżenia.
6. Sprawdź Cloud Run Logs po restarcie i po pierwszym requestcie po bezczynności.
7. Wyłącz dostęp do nieużywanych usług i sprawdź alert budżetowy.

## Tryb lokalny

Lokalny development nie wymaga Firebase:

```powershell
STORAGE_BACKEND=sqlite
AUTH_PROVIDER=session
AUTH_ENABLED=0
```

Na Windows użyj istniejącego skryptu:

```powershell
.\scripts\start-dev.ps1
```

Firebase jest aktywowane dopiero wtedy, gdy build frontendu dostanie komplet
`VITE_FIREBASE_*`, a backend zostanie uruchomiony z `STORAGE_BACKEND=firestore`.
