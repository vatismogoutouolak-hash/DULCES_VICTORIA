#!/usr/bin/env bash
set -euo pipefail
umask 077
p=dulces-victoria-validation
c=$p-academy-1
f=/opt/dulces-victoria/ops/hostinger/compose.vps.yaml
old=7af7584b52d878d68dc0da3ae1ce8d7196eef38c
rev=2c749d7b1cd202d03cda10eccdbccf1372fbb35e
image=dulces-victoria-academy
dc(){ docker compose -p "$p" -f "$f" "$@"; }
exec 9>/run/dulces-deploy.lock
flock -n 9
current(){ docker inspect -f '{{.Config.Image}}' "$c"; }
if [[ $(current) == "$image:${rev:0:8}" ]]; then echo "Version déjà installée"; exit 0; fi
[[ $(current) == "$image:${old:0:8}" && $(dc config --images) == "$(current)" ]]
grep -q "$old" "$f"
docker image inspect "$(current)" >/dev/null
docker build -t "$image:${rev:0:8}" -f ops/hostinger/Dockerfile "https://github.com/vatismogoutouolak-hash/DULCES_VICTORIA.git#$rev"
[[ $(current) == "$image:${old:0:8}" ]]
backup=$(mktemp /etc/dulces-victoria/compose-before-alerts.XXXXXXXX)
cp "$f" "$backup"
start(){ dc up -d --pull never --no-build --wait --wait-timeout 100 academy; }
rollback(){
  trap - EXIT
  echo "Échec, restauration de la version précédente"
  cp "$backup" "$f"
  start && echo "Version précédente restaurée" || echo "Vérifier le service academy"
  exit 1
}
trap rollback EXIT
sed -i "s/$old/$rev/g;s/academy:${old:0:8}/academy:${rev:0:8}/g" "$f"
[[ $(dc config --images) == "$image:${rev:0:8}" ]]
start
curl -fsS --max-time 10 http://127.0.0.1:3000/health | grep -F '"status":"ok"'
curl -fsS --max-time 10 http://127.0.0.1:3000/app.js | grep -F 'function receiptAlerts()'
curl -fsS --max-time 15 https://dulesvictoria.tech/health | grep -F '"status":"ok"'
trap - EXIT
echo "Déploiement vérifié : 2c749d7b"
