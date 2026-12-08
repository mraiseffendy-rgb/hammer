#!/data/data/com.termux/files/usr/bin/bash
set -e
R='\033[91m'; G='\033[92m'; C='\033[96m'; Y='\033[93m'; N='\033[0m'

echo -e "${C}╔════════════════════════════════════════╗${N}"
echo -e "${C}║${G}   BAN TOOLS DDOS — INSTALLER v2.0   ${C}║${N}"
echo -e "${C}╚════════════════════════════════════════╝${N}"

if ! command -v wget >/dev/null 2>&1; then
  echo -e "${R}[✖] wget tidak ditemukan. installer berhenti.${N}"
  exit 1
fi
echo -e "${G}[✔] wget${N}"

command -v node >/dev/null 2>&1 || { echo -e "${Y}install nodejs...${N}"; pkg install nodejs -y; }
echo -e "${G}[✔] node $(node -v)${N}"

mkdir -p ~/ban-ddos && cd ~/ban-ddos

BASE="${BAN_DDOS_BASE:-https://raw.githubusercontent.com/YOURREPO/ban-ddos/main}"
wget -q -O auth.js "$BASE/auth.js" || { echo -e "${R}gagal auth.js${N}"; exit 1; }
echo -e "${G}[✔] auth.js${N}"
wget -q -O ddos.js "$BASE/ddos.js" || { echo -e "${R}gagal ddos.js${N}"; exit 1; }
echo -e "${G}[✔] ddos.js${N}"

npm init -y >/dev/null 2>&1
echo -e "${G}[✔] package.json${N}"

echo ""
echo -e "${G}instalasi selesai${N}"
echo ""
echo -e "${C}cara jalan:${N}"
echo -e "  1) ${Y}cd ~/ban-ddos && node auth.js${N}   (terminal 1)"
echo -e "  2) buka ${Y}http://localhost:8081${N} di browser"
echo -e "  3) klik IP → copy token 16 digit"
echo -e "  4) ${Y}cd ~/ban-ddos && node ddos.js${N}   (terminal 2)"
echo -e "  5) paste token → target → mode 2 (http)"
