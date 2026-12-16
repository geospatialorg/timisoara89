# Publicarea pe timisoara89.geo-spatial.org

Aplicația rulează pe server într-un container Docker. Containerul ascultă doar pe `127.0.0.1:18989`. nginx-ul de pe mașină primește cererile pentru `timisoara89.geo-spatial.org` (prin Cloudflare) și le trimite la acest port.

```
vizitator → Cloudflare (HTTPS) → nginx pe 85.120.206.113 (443) → 127.0.0.1:18989 → container (nginx, 8080)
```

La fiecare push pe `main`, GitHub Actions face trei lucruri:

1. verifică și construiește aplicația;
2. urcă imaginea în `ghcr.io/geospatialorg/timisoara89`;
3. intră prin SSH pe server, copiază `docker-compose.yml` în `/storage/apps/timisoara89` și pornește versiunea nouă.

Pașii de mai jos se fac **o singură dată**.

---

## 1. Pe server: utilizatorul de publicare și directorul

Comenzile se rulează ca administrator, pe 85.120.206.113.

```bash
# un utilizator separat, doar pentru publicare, cu acces la Docker
sudo useradd -m -s /bin/bash deploy89
sudo usermod -aG docker deploy89

# directorul aplicației
sudo mkdir -p /storage/apps/timisoara89
sudo chown deploy89:deploy89 /storage/apps/timisoara89
```

Verifică faptul că există `docker compose` (v2) și `curl`:

```bash
docker compose version
curl --version | head -1
```

## 2. Cheia SSH pentru GitHub Actions

Comenzile se rulează **pe calculatorul tău**, nu pe server.

```bash
ssh-keygen -t ed25519 -N "" -C "github-actions timisoara89" -f ~/.ssh/timisoara89_deploy
```

Pune cheia publică pe server, în contul `deploy89`. Copiază conținutul fișierului `~/.ssh/timisoara89_deploy.pub`, apoi, pe server:

```bash
sudo -u deploy89 mkdir -p /home/deploy89/.ssh
sudo -u deploy89 chmod 700 /home/deploy89/.ssh
echo 'LIPEȘTE-AICI-CONȚINUTUL-CHEII-PUBLICE' | sudo -u deploy89 tee -a /home/deploy89/.ssh/authorized_keys
sudo -u deploy89 chmod 600 /home/deploy89/.ssh/authorized_keys
```

Testează conexiunea de pe calculatorul tău:

```bash
ssh -i ~/.ssh/timisoara89_deploy deploy89@85.120.206.113 'docker ps --format "{{.Names}}" | head -3'
```

## 3. Secretele din GitHub

Comenzile se rulează pe calculatorul tău, cu `gh` autentificat. Dacă SSH-ul de pe server nu e pe portul 22, schimbă `22` peste tot și setează și `DEPLOY_PORT`.

```bash
R=geospatialorg/timisoara89
gh secret set DEPLOY_HOST -R $R -b "85.120.206.113"
gh secret set DEPLOY_USER -R $R -b "deploy89"
gh secret set DEPLOY_SSH_KEY -R $R < ~/.ssh/timisoara89_deploy
ssh-keyscan -p 22 85.120.206.113 2>/dev/null | gh secret set DEPLOY_KNOWN_HOSTS -R $R
# doar dacă SSH nu e pe 22:
# gh secret set DEPLOY_PORT -R $R -b "2222"
```

Mai trebuie verificat ceva în organizația `geospatialorg`, la **Settings → Actions → General**:

- Actions trebuie să fie permise pentru acest depozit;
- la „Workflow permissions”, workflow-ul cere singur `packages: write`, deci varianta implicită, „Read repository contents”, ajunge.

## 4. nginx pe mașină

Creează fișierul `/etc/nginx/sites-available/timisoara89.geo-spatial.org`. Dacă serverul folosește `conf.d`, pune-l în `/etc/nginx/conf.d/timisoara89.geo-spatial.org.conf`.

```nginx
# timisoara89.geo-spatial.org → containerul Docker de pe 127.0.0.1:18989
server {
    listen 80;
    listen [::]:80;
    server_name timisoara89.geo-spatial.org;

    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { return 301 https://$host$request_uri; }
}

server {
    listen 443 ssl http2;          # pe nginx ≥ 1.25.1 merge și așa (cu un avertisment), sau „listen 443 ssl;” + „http2 on;”
    listen [::]:443 ssl http2;
    server_name timisoara89.geo-spatial.org;

    # certificatul Let's Encrypt (pasul 5)
    ssl_certificate     /etc/letsencrypt/live/timisoara89.geo-spatial.org/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/timisoara89.geo-spatial.org/privkey.pem;

    client_max_body_size 1m;
    access_log /var/log/nginx/timisoara89.access.log;
    error_log  /var/log/nginx/timisoara89.error.log;

    location / {
        proxy_pass http://127.0.0.1:18989;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 30s;
    }
}
```

Activează site-ul și reîncarcă nginx:

```bash
sudo ln -s /etc/nginx/sites-available/timisoara89.geo-spatial.org /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
```

## 5. Certificatul TLS (Let's Encrypt, cu certbot)

Configurația din pasul 4 cere certificatul înainte să existe. De aceea, **prima dată** pornește site-ul doar pe HTTP:

```bash
sudo tee /etc/nginx/sites-available/timisoara89.geo-spatial.org > /dev/null <<'EOF'
server {
    listen 80;
    listen [::]:80;
    server_name timisoara89.geo-spatial.org;
    location /.well-known/acme-challenge/ { root /var/www/certbot; }
    location / { proxy_pass http://127.0.0.1:18989; }
}
EOF
sudo mkdir -p /var/www/certbot && sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/certbot -d timisoara89.geo-spatial.org --deploy-hook "systemctl reload nginx"
```

Pune apoi configurația completă din pasul 4, rulează `sudo nginx -t && sudo systemctl reload nginx` și verifică reînnoirea automată cu `sudo certbot renew --dry-run`.

Dacă certbot nu poate verifica domeniul, pune temporar înregistrarea din Cloudflare pe „DNS only” (norul gri), rulează din nou comanda, apoi treci înregistrarea înapoi pe „Proxied”.

## 6. Cloudflare

1. În **DNS → Add record** adaugi:
   - Type: `A`
   - Name: `timisoara89`
   - IPv4: `85.120.206.113`
   - Proxy status: **Proxied** (norul portocaliu)
2. În **SSL/TLS → Overview** alegi **Full (strict)**.

## 7. Prima publicare

Publicarea pornește singură la primul push pe `main`. O poți porni și din **Actions → CI/CD → Run workflow**, pe ramura `main`.

După ce rulează, verifică pe server:

```bash
cd /storage/apps/timisoara89
docker compose ps
curl -fsS http://127.0.0.1:18989/healthz     # răspunde „ok”
```

Apoi deschide https://timisoara89.geo-spatial.org.

## Întreținere

Starea și jurnalul containerului:

```bash
cd /storage/apps/timisoara89
docker compose ps
docker compose logs --tail=50
```

Revenirea la o versiune anterioară. Orice commit de pe `main` are imaginea lui, cu SHA-ul commitului ca etichetă:

```bash
cd /storage/apps/timisoara89
echo "TAG=<sha-ul-commitului>" > .env
docker compose pull && docker compose up -d
```

Oprirea aplicației:

```bash
cd /storage/apps/timisoara89 && docker compose down
```
