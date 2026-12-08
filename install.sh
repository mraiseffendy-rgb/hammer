#!/data/data/com.termux/files/usr/bin/bash
set -e
R='\033[91m'; G='\033[92m'; C='\033[96m'; Y='\033[93m'; N='\033[0m'

echo -e "${C}╔════════════════════════════════════════╗${N}"
echo -e "${C}║${G}   BAN TOOLS DDOS — INSTALLER v5.0   ${C}║${N}"
echo -e "${C}╚════════════════════════════════════════╝${N}"

if ! command -v wget >/dev/null 2>&1; then
  echo -e "${R}[✖] wget tidak ditemukan. installer berhenti.${N}"
  exit 1
fi
echo -e "${G}[✔] wget${N}"

command -v node >/dev/null 2>&1 || { echo -e "${Y}install nodejs...${N}"; pkg install nodejs -y; }
echo -e "${G}[✔] node $(node -v)${N}"

mkdir -p ~/ban-ddos && cd ~/ban-ddos

BASE="https://raw.githubusercontent.com/mraiseffendy-rgb/hammer/main"

echo -e "${C}[*] download ddos.js...${N}"
wget -q -O ddos.js "$BASE/ddos.js" || { echo -e "${R}gagal${N}"; exit 1; }
echo -e "${G}[✔] ddos.js${N}"

npm init -y >/dev/null 2>&1
echo -e "${G}[✔] package.json${N}"

echo ""
echo -e "${G}instalasi selesai.${N}"
echo ""
echo -e "${C}cara jalan:${N}"
echo -e "  1) set PAT: ${Y}export GH_PAT=ghp_xxxxxxxx${N}   (opsional, buat notif)"
echo -e "  2) ${Y}cd ~/ban-ddos && node ddos.js${N}"
echo -e "  3) masukkan target → pilih mode"
