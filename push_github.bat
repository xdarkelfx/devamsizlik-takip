@echo off
set PATH=C:\Program Files\Git\cmd;%PATH%

echo === Git ayarlari yapiliyor ===
git config user.email "xdarkelfx@users.noreply.github.com"
git config user.name "xdarkelfx"

echo === Commit yapiliyor ===
git add -A
git commit -m "Devamsizlik Takip Sistemi - ilk yukleme"
git branch -M main
git remote remove origin 2>nul
git remote add origin https://github.com/xdarkelfx/devamsizlik-takip.git

echo === GitHub'a yukleniyor ===
git push -u origin main

echo === TAMAMLANDI ===
