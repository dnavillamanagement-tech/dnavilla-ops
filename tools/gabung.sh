#!/bin/sh
# Menggabungkan semua file .gs menjadi satu file untuk ditempel di editor Apps Script.
cd "$(dirname "$0")/../apps-script" || exit 1
{
  echo "/* DNA Villa Operasional — Apps Script API (gabungan otomatis dari folder apps-script/)."
  echo "   Tempel SELURUH isi file ini ke satu file .gs di editor Apps Script. */"
  for f in Config.gs DataService.gs PhotoService.gs Laundry.gs Api.gs Setup.gs; do
    echo; echo "/* ===== $f ===== */"; cat "$f"
  done
} > ../SALIN-INI.gs
