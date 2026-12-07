# ARCHIVED — superseded by `FIREBASE_DEPLOYMENT.md`

Issue #9 zmieniło decyzję architektoniczną. Ten dokument opisuje poprzedni,
nieużywany wariant Oracle VM i nie jest instrukcją produkcyjnego wdrożenia.

# Hosting Centrum Dowodzenia na Oracle Cloud Free Tier

Instrukcja wdrożenia obecnej aplikacji `Centrum Dowodzenia` na Oracle Cloud:

- backend FastAPI,
- frontend React/Vite,
- SQLite,
- logowanie użytkowników,
- automatyczny HTTPS,
- uruchamianie aplikacji po restarcie serwera.

## Architektura

```text
telefon / komputer
        ↓ HTTPS
app.twojadomena.pl
        ↓
Caddy :443
        ↓
FastAPI :8000 tylko lokalnie
        ↓
React frontend + SQLite
```
## 0. Ważne informacje

Oracle Free Tier zawiera darmową warstwę Always Free bez terminu końcowego oraz tymczasowy trial z kredytami ważnymi przez 30 dni.

Dla tej aplikacji wystarczy jedna maszyna:

```text
VM.Standard.A1.Flex
1 OCPU
6 GB RAM
50 GB dysku
Ubuntu 24.04 ARM64
```

Oracle pozwala w ramach Always Free wykorzystać łącznie maksymalnie 2 OCPU i 12 GB RAM dla instancji Ampere A1. Zawsze wybieraj zasoby oznaczone w panelu jako `Always Free-eligible`.

Nie wybieraj:

- płatnych kształtów maszyn,
- Load Balancera,
- płatnej bazy Oracle,
- Kubernetes,
- niepotrzebnych bram NAT,
- instancji większej niż limit Always Free.

Oracle może poprosić o numer telefonu i kartę do weryfikacji. Przed utworzeniem zasobu sprawdzaj, czy jest oznaczony jako darmowy.

Oficjalne informacje:

- [Oracle Cloud Free Tier](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier.htm?Highlight=always+free)
- [Oracle Always Free Resources](https://docs.oracle.com/en-us/iaas/Content/FreeTier/freetier_topic-Always_Free_Resources.htm)

## 1. Przygotowanie repozytorium lokalnie

Najpierw upewnij się, że aktualny kod jest na GitHubie.

W lokalnym PowerShellu:

```powershell
Set-Location B:\Serwer

git status --short
```

Sprawdź, czy wśród zmian nie ma:

```text
.env
workouts.sqlite3
*.db
```

Te pliki nie powinny trafić na GitHuba.

Jeżeli wszystko wygląda dobrze:

```powershell
git add app frontend scripts main.py README.md requirements.txt .env.example .gitignore
git commit -m "Prepare application for Oracle deployment"
git push origin main
```

Jeżeli `git status` pokazuje inne pliki będące częścią aplikacji, dodaj je również przed commitem.

Repozytorium:

```text
https://github.com/RdzaMnieBierze/Centrum-Dowodzenia
```

## 2. Założenie konta Oracle

Wejdź na:

[https://signup.oraclecloud.com/](https://signup.oraclecloud.com/)

Następnie:

1. Wpisz adres e-mail.
2. Potwierdź adres e-mail.
3. Wybierz kraj.
4. Ustaw hasło do konta.
5. Uzupełnij dane kontaktowe.
6. Potwierdź numer telefonu.
7. Dodaj kartę płatniczą, jeżeli Oracle tego wymaga.
8. Zaakceptuj regulamin.
9. Wybierz nazwę `Cloud Account Name`.

Przy wyborze regionu wybierz możliwie bliski Polsce, np. Frankfurt lub Amsterdam, jeśli są dostępne.

Region główny (`Home Region`) jest ważny, ponieważ część zasobów Always Free musi znajdować się właśnie w nim. Tego regionu później nie można normalnie zmienić.

Oficjalna instrukcja: [Sign Up for Free Oracle Cloud Promotion](https://docs.oracle.com/en-us/iaas/Content/GSG/Tasks/signingup_topic-Sign_Up_for_Free_Oracle_Cloud_Promotion.htm)

## 3. Utworzenie compartmentu

Nie jest to absolutnie konieczne, ale warto oddzielić aplikację od domyślnych zasobów.

W panelu Oracle:

```text
Menu → Identity & Security → Compartments
```

Kliknij `Create Compartment` i ustaw:

```text
Name: centrum-dowodzenia
```

## 4. Utworzenie sieci VCN

Potrzebujemy sieci z publiczną podsiecią i dostępem do Internetu.

Przejdź do:

```text
Menu → Networking → Virtual Cloud Networks
```

Utwórz VCN:

```text
Name: centrum-vcn
CIDR block: 10.0.0.0/16
```

### Internet Gateway

1. Otwórz `centrum-vcn`.
2. Wejdź w `Internet Gateways`.
3. Kliknij `Create Internet Gateway`.
4. Ustaw nazwę:

```text
centrum-internet-gateway
```

5. Ustaw status `Enabled`.

### Route Table

1. Wejdź w `Route Tables`.
2. Kliknij `Create Route Table`.
3. Ustaw nazwę:

```text
centrum-public-route-table
```

4. Dodaj regułę:

```text
Destination CIDR: 0.0.0.0/0
Target Type: Internet Gateway
Target: centrum-internet-gateway
```

### Public Subnet

Utwórz publiczną podsieć:

```text
Name: centrum-public-subnet
CIDR: 10.0.0.0/24
Route Table: centrum-public-route-table
```

Instancja musi znajdować się w publicznej podsieci i mieć publiczny adres IP. Oracle wymaga również odpowiedniej trasy do Internet Gateway oraz reguł bezpieczeństwa.

Dokumentacja: [Creating a Compute Instance](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/launchinginstance.htm)

## 5. Reguły portów w Oracle

Otwórz:

```text
centrum-vcn → centrum-public-subnet → Security Lists
```

Edytuj domyślną listę bezpieczeństwa i dodaj reguły przychodzące.

### SSH

```text
Source CIDR: Twój publiczny adres IP/32
Protocol: TCP
Destination port: 22
```

Jeśli nie znasz swojego publicznego adresu IP, tymczasowo możesz użyć:

```text
0.0.0.0/0
```

Bezpieczniej później ograniczyć SSH tylko do swojego adresu.

### HTTP

```text
Source CIDR: 0.0.0.0/0
Protocol: TCP
Destination port: 80
```

### HTTPS

```text
Source CIDR: 0.0.0.0/0
Protocol: TCP
Destination port: 443
```

Nie otwieraj publicznie portów:

```text
8000
5173
```

FastAPI będzie dostępne tylko lokalnie na serwerze, a publicznie będzie widoczny wyłącznie Caddy na portach 80 i 443.

Dokumentacja: [OCI Security List Rules](https://docs.oracle.com/en-us/iaas/Content/Security/Reference/configuration_tasks.htm)

## 6. Wygenerowanie osobnego klucza SSH

W lokalnym PowerShellu wygeneruj osobny klucz do Oracle:

```powershell
ssh-keygen -t ed25519 -C "centrum-dowodzenia-oracle" -f "$env:USERPROFILE\.ssh\id_ed25519_oracle"
```

Powstaną dwa pliki:

```text
C:\Users\TWOJ_USER\.ssh\id_ed25519_oracle
C:\Users\TWOJ_USER\.ssh\id_ed25519_oracle.pub
```

Pliku bez `.pub` nie wysyłaj do Oracle ani na GitHuba.

Wyświetl klucz publiczny:

```powershell
Get-Content "$env:USERPROFILE\.ssh\id_ed25519_oracle.pub"
```

Skopiuj cały wynik zaczynający się od:

```text
ssh-ed25519 ...
```

## 7. Utworzenie maszyny Oracle

W Oracle przejdź do:

```text
Menu → Compute → Instances → Create instance
```

Ustaw:

```text
Name: centrum-dowodzenia
Compartment: centrum-dowodzenia
```

### Obraz systemu

Wybierz:

```text
Ubuntu 24.04
ARM64 / aarch64
```

### Shape

Wybierz:

```text
VM.Standard.A1.Flex
```

Ustaw:

```text
OCPU: 1
Memory: 6 GB
```

Jeżeli Oracle pokaże, że zasób nie jest darmowy albo nie ma oznaczenia `Always Free-eligible`, nie twórz instancji.

### Sieć

Wybierz:

```text
VCN: centrum-vcn
Subnet: centrum-public-subnet
Assign public IPv4 address: włączone
```

### Klucz SSH

W sekcji klucza SSH wybierz:

```text
Paste public keys
```

Wklej całą zawartość pliku:

```text
id_ed25519_oracle.pub
```

Nie wklejaj klucza prywatnego.

Utwórz instancję i skopiuj jej `Public IP address`, np.:

```text
123.123.123.123
```

Oracle czasami pokazuje błąd `Out of host capacity`. Oznacza to chwilowy brak wolnych maszyn ARM. Wtedy spróbuj innej Availability Domain albo ponownie za kilka minut.

## 8. Połączenie z serwerem

W PowerShellu na Windows:

```powershell
$oracleIp = "123.123.123.123"

ssh -i "$env:USERPROFILE\.ssh\id_ed25519_oracle" ubuntu@$oracleIp
```

Użytkownik dla Ubuntu to:

```text
ubuntu
```

Jeśli wybrany został Oracle Linux, użytkownik będzie zazwyczaj nazywał się `opc`.

Dokumentacja: [Connecting to a Linux Instance](https://docs.oracle.com/en-us/iaas/Content/Compute/Tasks/connect-to-linux-instance.htm)

## 9. Instalacja wymaganych programów

W terminalu połączonym z Oracle:

```bash
sudo apt update
sudo apt upgrade -y
```

Zainstaluj podstawowe narzędzia:

```bash
sudo apt install -y \
  git \
  python3 \
  python3-venv \
  python3-pip \
  build-essential \
  curl \
  sqlite3 \
  ufw
```

Zainstaluj Node.js 22:

```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs
```

Sprawdź wersje:

```bash
python3 --version
node --version
npm --version
sqlite3 --version
```

## 10. Pobranie aplikacji z GitHuba

Na serwerze:

```bash
sudo mkdir -p /srv/centrum-dowodzenia
sudo chown -R ubuntu:ubuntu /srv/centrum-dowodzenia
```

Sklonuj publiczne repozytorium:

```bash
git clone \
  https://github.com/RdzaMnieBierze/Centrum-Dowodzenia.git \
  /srv/centrum-dowodzenia/app
```

Przejdź do aplikacji:

```bash
cd /srv/centrum-dowodzenia/app
```

## 11. Utworzenie środowiska Python

```bash
python3 -m venv .venv
```

Zainstaluj biblioteki:

```bash
.venv/bin/python -m pip install --upgrade pip
.venv/bin/pip install -r requirements.txt
```

## 12. Zbudowanie frontendu React

```bash
cd /srv/centrum-dowodzenia/app/frontend

npm ci
npm run build
```

Po zakończeniu powinien istnieć katalog:

```text
/srv/centrum-dowodzenia/app/frontend/dist
```

Wróć do katalogu głównego:

```bash
cd /srv/centrum-dowodzenia/app
```

FastAPI będzie serwowało gotowy frontend z tego katalogu.

## 13. Przeniesienie obecnej bazy danych

Obecna aplikacja używa pliku:

```text
B:\Serwer\workouts.sqlite3
```

Najpierw zatrzymaj lokalny backend na Windowsie przez `Ctrl + C`. Backend nie powinien w tym momencie zapisywać do SQLite.

W lokalnym PowerShellu:

```powershell
$oracleIp = "123.123.123.123"

scp `
  -i "$env:USERPROFILE\.ssh\id_ed25519_oracle" `
  "B:/Serwer/workouts.sqlite3" `
  "ubuntu@${oracleIp}:/tmp/workouts.sqlite3"
```

Następnie połącz się z Oracle i wykonaj:

```bash
sudo mv \
  /tmp/workouts.sqlite3 \
  /srv/centrum-dowodzenia/app/workouts.sqlite3
```

Ustaw właściciela i prawa:

```bash
sudo chown ubuntu:ubuntu /srv/centrum-dowodzenia/app/workouts.sqlite3
sudo chmod 600 /srv/centrum-dowodzenia/app/workouts.sqlite3
```

Sprawdź bazę:

```bash
sqlite3 /srv/centrum-dowodzenia/app/workouts.sqlite3 \
  "PRAGMA integrity_check;"
```

Powinieneś zobaczyć:

```text
ok
```

Ta metoda przeniesie również:

- konta Antek i Julka,
- treningi,
- masę ciała,
- wzrost,
- tablice Karteczek,
- notatki,
- ustawienia aplikacji.

Sesje logowania zostaną unieważnione przez nowy pepper na serwerze.

Jeśli nie chcesz przenosić obecnej bazy, pomiń kopiowanie i utwórz konta:

```bash
.venv/bin/python scripts/create_account.py --username antek --profile Antek
.venv/bin/python scripts/create_account.py --username julka --profile Julka
```

## 14. Utworzenie konfiguracji produkcyjnej

Utwórz plik:

```bash
nano /srv/centrum-dowodzenia/app/.env
```

Wklej:

```env
AUTH_ENABLED=1
AUTH_SESSION_TTL_SECONDS=1209600
AUTH_SESSION_COOKIE_NAME=centrum_session
AUTH_SESSION_COOKIE_SECURE=1
AUTH_SESSION_COOKIE_SAMESITE=lax
AUTH_SESSION_HASH_PEPPER=WSTAW_TUTAJ_NOWY_LOSOWY_PEPPER
```

Wygeneruj pepper:

```bash
openssl rand -hex 32
```

Skopiuj wynik i wstaw jako wartość `AUTH_SESSION_HASH_PEPPER`.

Nie używaj peppera z lokalnego Windowsa. Nie zapisuj pliku `.env` na GitHubie.

Ustaw prawa:

```bash
sudo chown ubuntu:ubuntu /srv/centrum-dowodzenia/app/.env
sudo chmod 600 /srv/centrum-dowodzenia/app/.env
```

## 15. Utworzenie usługi systemowej FastAPI

Utwórz plik:

```bash
sudo nano /etc/systemd/system/centrum-dowodzenia.service
```

Wklej:

```ini
[Unit]
Description=Centrum Dowodzenia FastAPI
After=network.target

[Service]
User=ubuntu
Group=ubuntu
WorkingDirectory=/srv/centrum-dowodzenia/app
EnvironmentFile=/srv/centrum-dowodzenia/app/.env
ExecStart=/srv/centrum-dowodzenia/app/.venv/bin/python -m uvicorn main:app --host 127.0.0.1 --port 8000 --workers 1
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
```

Uruchom usługę:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now centrum-dowodzenia
```

Sprawdź status:

```bash
sudo systemctl status centrum-dowodzenia
```

Sprawdź odpowiedź aplikacji:

```bash
curl -i http://127.0.0.1:8000/
```

Sprawdź stan autoryzacji:

```bash
curl http://127.0.0.1:8000/api/auth/session
```

Powinieneś zobaczyć odpowiedź z:

```json
"auth_enabled": true
```

Logi backendu:

```bash
sudo journalctl -u centrum-dowodzenia -f
```

Aby wyjść z podglądu logów, naciśnij `Ctrl + C`.

Backend nasłuchuje teraz wyłącznie na `127.0.0.1:8000`.

## 16. Firewall systemowy Ubuntu

Najpierw pozwól na SSH, żeby nie odciąć sobie dostępu:

```bash
sudo ufw allow 22/tcp
```

Dodaj HTTP i HTTPS:

```bash
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
```

Włącz firewall:

```bash
sudo ufw --force enable
```

Sprawdź:

```bash
sudo ufw status
```

Nie dodawaj:

```bash
sudo ufw allow 8000
sudo ufw allow 5173
```

## 17. Domena i HTTPS

Do normalnego używania aplikacji warto mieć domenę lub subdomenę, np.:

```text
app.twojadomena.pl
```

W panelu operatora domeny dodaj rekord DNS:

```text
Type: A
Name: app
Value: PUBLICZNY_ADRES_IP_ORACLE
TTL: 300
```

Sprawdź na Windows:

```powershell
nslookup app.twojadomena.pl
```

Wynik powinien pokazywać publiczny adres IP Oracle.

Caddy może automatycznie pobrać i odnawiać certyfikat HTTPS, ale domena musi wskazywać na serwer, a porty 80 i 443 muszą być dostępne z Internetu.

Dokumentacja: [Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https)

## 18. Instalacja Caddy

Na Oracle:

```bash
sudo apt install --yes \
  debian-keyring \
  debian-archive-keyring \
  apt-transport-https \
  curl \
  gnupg
```

Dodaj oficjalne repozytorium:

```bash
curl -1sLf \
  'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | sudo gpg --dearmor \
  -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
```

```bash
curl -1sLf \
  'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | sudo tee /etc/apt/sources.list.d/caddy-stable.list
```

```bash
sudo chmod o+r /usr/share/keyrings/caddy-stable-archive-keyring.gpg
sudo chmod o+r /etc/apt/sources.list.d/caddy-stable.list
sudo apt update
sudo apt install -y caddy
```

Dokumentacja: [Caddy Installation](https://caddyserver.com/docs/install)

## 19. Konfiguracja reverse proxy

Edytuj plik:

```bash
sudo nano /etc/caddy/Caddyfile
```

Wklej:

```caddyfile
app.twojadomena.pl {
    reverse_proxy 127.0.0.1:8000
}
```

Zastąp `app.twojadomena.pl` swoją domeną.

Sformatuj i sprawdź konfigurację:

```bash
sudo caddy fmt --overwrite /etc/caddy/Caddyfile
sudo caddy validate --config /etc/caddy/Caddyfile
```

Przeładuj Caddy:

```bash
sudo systemctl reload caddy
```

Sprawdź status:

```bash
sudo systemctl status caddy
```

Logi Caddy:

```bash
sudo journalctl -u caddy -f
```

Caddy powinien:

- nasłuchiwać na porcie 80,
- przekierować HTTP na HTTPS,
- pobrać certyfikat,
- obsługiwać HTTPS,
- przekazywać zapytania do FastAPI na `127.0.0.1:8000`.

## 20. Pierwszy test w przeglądarce

Na Windows:

```powershell
curl.exe -I http://app.twojadomena.pl
```

Powinieneś zobaczyć przekierowanie do HTTPS, np.:

```text
HTTP/1.1 308 Permanent Redirect
```

Następnie:

```powershell
curl.exe -I https://app.twojadomena.pl
```

Otwórz w przeglądarce:

```text
https://app.twojadomena.pl
```

Sprawdź:

1. Czy pojawia się ekran logowania.
2. Czy można zalogować się kontem Antek.
3. Czy widać obecne dane.
4. Czy można wejść do `Mój profil`.
5. Czy można dodać trening.
6. Czy po odświeżeniu trening nadal istnieje.
7. Czy można się wylogować.
8. Czy Julka widzi tylko swoje dane.
9. Czy bez zalogowania prywatne endpointy są niedostępne.

Po zalogowaniu możesz otworzyć narzędzia deweloperskie:

```text
F12 → Network → auth/login
```

Cookie powinno mieć ustawienia:

```text
HttpOnly
Secure
SameSite=Lax
```

Jeżeli po zalogowaniu aplikacja od razu znowu pokazuje ekran logowania, najczęściej oznacza to:

- wejście przez HTTP zamiast HTTPS,
- niepoprawną domenę,
- `AUTH_SESSION_COOKIE_SECURE=1` przy połączeniu HTTP,
- problem z Caddy.

## 21. Sprawdzenie po restarcie serwera

Wykonaj:

```bash
sudo reboot
```

Po około minucie połącz się ponownie:

```powershell
ssh -i "$env:USERPROFILE\.ssh\id_ed25519_oracle" ubuntu@$oracleIp
```

Sprawdź:

```bash
sudo systemctl is-active centrum-dowodzenia
sudo systemctl is-active caddy
```

Obie komendy powinny zwrócić:

```text
active
```

Następnie ponownie otwórz:

```text
https://app.twojadomena.pl
```

## 22. Aktualizacja aplikacji w przyszłości

Po wypchnięciu zmian na GitHuba:

```bash
cd /srv/centrum-dowodzenia/app

sudo systemctl stop centrum-dowodzenia

git pull --ff-only

.venv/bin/pip install -r requirements.txt

cd frontend
npm ci
npm run build

cd ..
sudo systemctl start centrum-dowodzenia
```

Nie wykonuj:

```bash
git clean -fdx
```

Taka komenda mogłaby usunąć ignorowaną bazę SQLite albo plik `.env`.

## 23. Backup bazy danych

Na serwerze:

```bash
sudo mkdir -p /srv/backups
sudo chown ubuntu:ubuntu /srv/backups
```

Wykonaj backup SQLite:

```bash
backup="/srv/backups/workouts-$(date +%F-%H%M).sqlite3"

sqlite3 /srv/centrum-dowodzenia/app/workouts.sqlite3 \
  ".backup '$backup'"

chmod 600 "$backup"
```

Sprawdź pliki:

```bash
ls -lh /srv/backups
```

Pobierz backup na komputer:

```powershell
scp `
  -i "$env:USERPROFILE\.ssh\id_ed25519_oracle" `
  "ubuntu@${oracleIp}:/srv/backups/workouts-NAZWA.sqlite3" `
  "B:\Serwer\backup-oracle.sqlite3"
```

## 24. Najczęstsze problemy

### Nie można połączyć się przez SSH

Sprawdź:

- czy używasz właściwego adresu IP,
- czy użytkownik to `ubuntu`,
- czy używasz klucza prywatnego bez `.pub`,
- czy port 22 jest otwarty w OCI,
- czy port 22 jest otwarty w UFW.

Tryb diagnostyczny:

```powershell
ssh -v -i "$env:USERPROFILE\.ssh\id_ed25519_oracle" ubuntu@PUBLIC_IP
```

### Caddy pokazuje `502 Bad Gateway`

Sprawdź backend:

```bash
sudo systemctl status centrum-dowodzenia
sudo journalctl -u centrum-dowodzenia -n 100 --no-pager
curl http://127.0.0.1:8000/
```

Jeśli lokalny `curl` nie działa, problem jest w FastAPI, nie w Caddy.

### Certyfikat HTTPS się nie generuje

Sprawdź:

```bash
sudo journalctl -u caddy -n 100 --no-pager
```

Najczęstsze powody:

- DNS jeszcze nie wskazuje na Oracle,
- port 80 jest zamknięty w OCI,
- port 80 jest zamknięty w UFW,
- domena jest błędnie wpisana w `Caddyfile`.

### Aplikacja działa, ale logowanie nie zapamiętuje sesji

Upewnij się, że wchodzisz przez:

```text
https://
```

a nie:

```text
http://
```

Przy poprawnym HTTPS pozostaw:

```env
AUTH_SESSION_COOKIE_SECURE=1
```

### Oracle pokazuje brak miejsca dla A1

To nie oznacza błędu konfiguracji. Oracle może chwilowo nie mieć wolnej pojemności. Spróbuj innej Availability Domain albo ponownie później.

## 25. Kontrola kosztów

W Oracle wejdź w:

```text
Billing & Cost Management → Budgets
```

Utwórz budżet i alert z niskim progiem.

Raz na jakiś czas sprawdzaj:

```text
Billing & Cost Management → Cost Analysis
```

Jeśli widzisz zasób, który nie ma oznaczenia `Always Free`, zatrzymaj go i sprawdź jego koszt.

Oracle zaznacza również, że bezpłatne instancje mogą zostać odzyskane, jeśli przez 7 dni są uznane za bezczynne według określonych progów CPU, sieci i pamięci.

## Kolejność całego wdrożenia

```text
konto Oracle
→ VCN i publiczna podsieć
→ VM.Standard.A1.Flex
→ SSH
→ Python + Node
→ repozytorium
→ baza SQLite
→ systemd
→ Caddy
→ domena HTTPS
→ test logowania i zapisu danych
```
