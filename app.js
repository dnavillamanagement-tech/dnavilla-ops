/* DNA Villa — Operasional. Aplikasi untuk HP staf; data dari Apps Script (lihat config.js). */
(function () {
"use strict";

var API = window.API_URL || "";
var MON = ["Jan","Feb","Mar","Apr","Mei","Jun","Jul","Agu","Sep","Okt","Nov","Des"];
var DAYS = ["Minggu","Senin","Selasa","Rabu","Kamis","Jumat","Sabtu"];
var MAX_SIDE = 1600, THUMB_SIDE = 360;
var BLANK = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
var WHY = ["Tamu menolak","Tamu tidak di villa","DND / tamu istirahat","Lainnya"];

var DAY = null, tab = "v-today", busy = 0;
var cur = null, inv = null, skipOpen = "", hDay = "", HIST = null;
var THUMBS = {}, TRIED = {};

function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function dnum(k){ var p = k.split("-").map(Number); return Date.UTC(p[0], p[1]-1, p[2]); }
function addD(k, n){ return new Date(dnum(k) + n*864e5).toISOString().slice(0,10); }
function short(k){ if(!k) return "–"; var d = new Date(dnum(k)); return d.getUTCDate() + " " + MON[d.getUTCMonth()]; }
function long(k){ var d = new Date(dnum(k)); return DAYS[d.getUTCDay()] + ", " + short(k) + " " + d.getUTCFullYear(); }
function nights(s){ return s.co ? Math.round((dnum(s.co) - dnum(s.ci)) / 864e5) : 0; }
function stayLine(s){
  var nb = function(t){ return t.replace(/ /g, "\u00a0"); };
  return s.co ? nb(short(s.ci) + " → " + short(s.co)) + " · " + nb(nights(s) + " malam") : nb(short(s.ci)) + " → check-out belum diisi";
}
function items(){ return DAY ? DAY.items.reduce(function(a, c){ return a.concat(c[1]); }, []) : []; }
function badge(st){ return st === "Siap" ? "b-ok" : st === "Ada masalah" ? "b-bad" : "b-warn"; }
function byKey(list, key){ for(var i = 0; i < list.length; i++) if(list[i].key === key) return list[i]; return null; }

/* ===== Server ===== */
function parse(res){
  return res.text().then(function(t){
    var out;
    try { out = JSON.parse(t); } catch(e){
      throw new Error(/izin|permission|akses|access/i.test(t)
        ? "Server Google menolak akses. Beri tahu admin (Surya)."
        : "Server tidak memberi jawaban yang benar. Coba lagi sebentar.");
    }
    if(!out.ok) throw new Error(out.error || "Terjadi kesalahan di server");
    return out.data;
  });
}
function netErr(e){
  if(e && e.message && !/Failed to fetch|NetworkError|Load failed|network/i.test(e.message)) throw e;
  throw new Error(navigator.onLine === false ? "HP tidak terhubung ke internet. Coba lagi." : "Gagal menghubungi server. Periksa internet lalu coba lagi.");
}
function get(a, params){
  var q = "?a=" + encodeURIComponent(a);
  Object.keys(params || {}).forEach(function(k){ q += "&" + k + "=" + encodeURIComponent(params[k]); });
  return fetch(API + q, {redirect: "follow"}).then(parse, netErr);
}
function post(body){
  return fetch(API, {method: "POST", redirect: "follow", headers: {"Content-Type": "text/plain;charset=utf-8"}, body: JSON.stringify(body)}).then(parse, netErr);
}

/* ===== Nama staf ===== */
function staff(){
  var v = $("staff").value.trim();
  if(!v){ toast("Tulis nama Anda dulu di bagian atas"); window.scrollTo(0,0); $("staff").focus(); return ""; }
  try { localStorage.setItem("dna-staff", v); } catch(e){}
  return v;
}
try { $("staff").value = localStorage.getItem("dna-staff") || ""; } catch(e){}
$("staff").addEventListener("change", function(){ try { localStorage.setItem("dna-staff", $("staff").value.trim()); } catch(e){} });

/* ===== Muat data ===== */
function load(silent){
  if(!API){ $("globalErr").innerHTML = '<div class="err">Alamat server belum diisi di config.js.</div>'; return Promise.resolve(); }
  return get("day").then(function(d){
    $("globalErr").innerHTML = "";
    if(silent && document.body.classList.contains("form")) return;
    DAY = d; renderAll(); return loadLaundry();
  }).catch(function(e){
    if(silent && DAY) return;
    $("globalErr").innerHTML = '<div class="err">⚠️ ' + esc(e.message) + '<button class="full" style="margin-top:10px" id="retry">Coba lagi</button></div>';
    $("retry").onclick = function(){ load(); };
    $("alerts").innerHTML = "";
  });
}

/* ===== Linen ===== */
function linen(s){
  var logs = s.logs || [], today = DAY.today;
  var changes = logs.filter(function(l){ return l.type === "Sudah diganti"; }).map(function(l){ return l.d; });
  var skips = logs.filter(function(l){ return l.type === "Tidak diganti"; });
  var lastCh = changes.length ? changes[changes.length-1] : "";
  var lastLog = logs[logs.length-1];
  var pending = lastLog && lastLog.type === "Diminta tamu" ? lastLog : null;
  var past = s.due.filter(function(d){ return d <= today; }), lastDue = past[past.length-1];
  var next = s.due.filter(function(d){ return d > today; })[0];
  var skip = null;
  if(lastDue) skips.forEach(function(k){ if(k.d >= lastDue && k.d > lastCh) skip = k; });
  var cls = "b-grey", txt = next ? "Berikutnya " + short(next) : "Tidak ada jadwal lagi";
  if(skip){ cls = "b-grey"; txt = "Tidak diganti"; }
  else if(lastDue && lastCh < lastDue){ cls = "b-bad"; txt = lastDue === today ? "Ganti hari ini" : "Terlambat"; }
  else if(pending){ cls = "b-warn"; txt = "Diminta tamu"; }
  else if(lastCh === today){ cls = "b-ok"; txt = "Diganti hari ini"; }
  return {changes: changes, skips: skips, skip: skip, pending: pending, cls: cls, txt: txt, last: lastLog};
}

function outState(s){
  if(!s.inv) return ["b-warn", "Belum dicek"];
  return s.inv.result === "Ada selisih" ? ["b-bad", "Ada selisih"] : ["b-ok", s.inv.result === "Lengkap" ? "Lengkap" : "Sudah dicek"];
}

/* ===== Hari Ini ===== */
function renderToday(){
  var I = DAY.checkins, H = DAY.inhouse, O = DAY.checkouts;
  $("hDate").textContent = DAY.todayLabel;
  $("nIn").textContent = I.length; $("nHouse").textContent = H.length; $("nOut").textContent = O.length;
  var al = [];
  var n1 = I.filter(function(s){ return s.state.status !== "Siap"; }).length;
  var n2 = H.filter(function(s){ return linen(s).cls === "b-bad"; }).length;
  var n3 = H.filter(function(s){ return linen(s).cls === "b-warn"; }).length;
  var n4 = O.filter(function(s){ return !s.inv; }).length;
  var n5 = O.filter(function(s){ return s.inv && s.inv.result === "Ada selisih"; }).length;
  if(n1) al.push(["al-bad", n1 + " kamar check-in belum siap", "v-in"]);
  if(n2) al.push(["al-bad", n2 + " tamu in-house harus ganti linen & towel", "v-house"]);
  if(n3) al.push(["al-warn", n3 + " permintaan ganti linen dari tamu", "v-house"]);
  if(n4) al.push(["al-warn", n4 + " unit check-out belum dicek inventori", "v-out"]);
  if(n5) al.push(["al-bad", n5 + " unit check-out ada selisih inventori", "v-out"]);
  if(LAU){
    var L = LAU.list, m1 = L.filter(function(b){ return lBad(b) && !b.recs.length; }).length, m2 = L.filter(function(b){ return lBad(b) && b.recs.length; }).length;
    var m3 = L.filter(function(b){ return !b.recs.length && lLate(b) === 0; }).length, m4 = lWaiting();
    if(m1) al.push(["al-bad", m1 + " laundry terlambat kembali", "v-lau"]);
    if(m2) al.push(["al-bad", m2 + " laundry kembali tapi kurang", "v-lau"]);
    if(m3) al.push(["al-warn", m3 + " laundry seharusnya kembali hari ini", "v-lau"]);
    if(m4) al.push(["al-warn", m4 + " unit check-out belum kirim laundry", "v-out"]);
  }
  $("alerts").innerHTML = al.length ? al.map(function(a){ return '<button class="alert ' + a[0] + '" data-go="' + a[2] + '">' + esc(a[1]) + ' →</button>'; }).join("")
    : '<div class="alert al-ok">Semua pekerjaan hari ini beres</div>';
  function block(title, arr, go, tag){
    return '<div class="card"><h3>' + title + ' (' + arr.length + ')</h3>' + (arr.length ? arr.map(function(s){
      var t = tag(s);
      return '<div class="mini" data-go="' + go + '"><span><b>' + esc(s.unit) + '</b><br><span class="muted">' + esc(s.guest) + '</span><br><span class="muted" style="font-size:15px"><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(s)) + '</span></span><span class="badge ' + t[0] + '" style="align-self:center">' + esc(t[1]) + '</span></div>';
    }).join("") : '<div class="muted">Tidak ada</div>') + '</div>';
  }
  $("lists").innerHTML =
    block("Check-in", I, "v-in", function(s){ return [badge(s.state.status), s.state.status]; }) +
    block("In-house", H, "v-house", function(s){ var l = linen(s); return [l.cls, l.txt]; }) +
    block("Check-out", O, "v-out", outState);
}

/* ===== Check-in ===== */
function doneCount(a){
  return a.areas.filter(function(ar){ return a.photos.some(function(p){ return p.slot === ar.id; }); }).length;
}
function renderIn(){
  $("inList").innerHTML = DAY.checkins.map(function(s){
    var st = s.state, ps = s.photos;
    var info = [esc(s.guest), s.pax ? esc(s.pax) + " tamu" : "", s.time ? "Jam " + esc(s.time) : ""].filter(Boolean).join(" · ");
    return '<div class="card tap" data-room="' + esc(s.key) + '">' +
      '<div class="row"><div><div class="unit">' + esc(s.unit) + '</div><div class="muted">' + info + '</div><div class="muted"><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(s)) + '</div></div>' +
      '<span class="badge ' + badge(st.status) + '">' + esc(st.status) + '</span></div>' +
      (s.note ? '<div class="note"><b>Catatan booking:</b> ' + esc(s.note) + '</div>' : "") +
      (st.note ? '<div class="note"><b>Kondisi:</b> ' + esc(st.note) + '</div>' : "") +
      '<div class="chips">' + (s.channel ? '<span class="chip">' + esc(s.channel) + '</span>' : "") +
        (s.pay ? '<span class="chip ' + (s.paid ? "" : "warn") + '">' + esc(s.pay) + '</span>' : "") +
        (s.req ? '<span class="chip warn">Req: ' + esc(s.req) + '</span>' : "") +
        (s.turnover ? '<span class="chip bad">Prioritas: ada tamu check-out hari ini</span>' : "") +
        (s.selfCI ? '<span class="chip warn">Self check-in</span>' : "") +
        (s.hasStd ? "" : '<span class="chip warn">Inventori belum pernah dihitung</span>') +
        (s.unitKnown ? "" : '<span class="chip bad">Unit tidak ada di sheet Units</span>') + '</div>' +
      '<div class="muted" style="margin-top:8px">Foto ' + doneCount(s) + '/' + s.areas.length + ' area · Inventori ' +
        (s.inv ? "dihitung " + esc(s.inv.staff) + " " + esc(s.inv.time) : "belum dihitung") +
        (st.staff ? " · " + esc(st.staff) + " " + esc(st.time) : "") + '</div>' +
      (ps.length ? '<div class="strip">' + ps.slice(0,4).map(function(p){ return thumbImg(p, p.area); }).join("") +
        (ps.length > 4 ? '<div class="more">+' + (ps.length-4) + '</div>' : "") + '</div>' : "") +
      '<div class="tapnote">Ketuk untuk isi kondisi, foto & inventori →</div></div>';
  }).join("") || '<div class="card center muted">Belum ada tamu check-in hari ini di sheet Arrivals.</div>';
  var ids = [];
  DAY.checkins.forEach(function(s){ s.photos.slice(0,4).forEach(function(p){ ids.push(p.id); }); });
  fillThumbs(ids);
}

/* Foto mini dikirim server sebagai data gambar (link Drive tidak tampil di HP tanpa login). */
function thumbImg(p, alt){ return '<img data-id="' + esc(p.id) + '" src="' + (THUMBS[p.id] || BLANK) + '" alt="' + esc(alt) + '">'; }
function applyThumbs(){
  document.querySelectorAll("img[data-id]").forEach(function(img){
    var t = THUMBS[img.getAttribute("data-id")];
    if(t && img.getAttribute("src") !== t) img.setAttribute("src", t);
  });
}
function fillThumbs(ids){
  var need = ids.filter(function(id){ return !THUMBS[id] && !TRIED[id]; });
  for(var i = 0; i < need.length; i += 12){
    (function(part){
      part.forEach(function(id){ TRIED[id] = true; });
      get("thumbs", {ids: part.join(",")}).then(function(map){
        Object.keys(map || {}).forEach(function(k){ THUMBS[k] = map[k]; });
        applyThumbs();
      }).catch(function(){}).then(function(){ part.forEach(function(id){ delete TRIED[id]; }); });
    })(need.slice(i, i + 12));
  }
}

function openRoom(key){
  cur = byKey(DAY.checkins, key); if(!cur) return;
  var st = cur.state;
  $("rHead").innerHTML = '<div class="unit">' + esc(cur.unit) + '</div><div class="hero">' + esc(cur.guest) + '</div>' +
    '<div class="muted">' + ["Check-in " + (cur.time || "–"), cur.pax ? cur.pax + " tamu" : "", cur.channel].filter(Boolean).map(esc).join(" · ") + '</div>' +
    '<div class="muted"><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(cur)) + '</div>' +
    (cur.note ? '<div class="note"><b>Catatan booking:</b> ' + esc(cur.note) + '</div>' : "") +
    (cur.req ? '<div class="note"><b>Permintaan khusus:</b> ' + esc(cur.req) + '</div>' : "");
  document.querySelectorAll('input[name="st"]').forEach(function(el){ el.checked = el.value === st.status; });
  $("rnote").value = st.note || "";
  tab = "v-in"; renderTabs();
  renderAreas(); renderRoomInv(); show("v-room");
}
function renderAreas(){
  var a = cur, done = 0;
  $("areas").innerHTML = a.areas.map(function(ar){
    var ps = a.photos.filter(function(p){ return p.slot === ar.id; });
    var ok = ps.length >= 1; if(ok) done++;
    return '<div class="area ' + (ok ? "ok" : "") + '"><div class="row"><b>' + esc(ar.label) + '</b><span class="cnt">' + ps.length + '/1' + (ok ? " ✓" : "") + '</span></div>' +
      (ps.length ? '<div class="photos">' + ps.map(function(p){
        return '<div class="ph" style="padding:0">' + thumbImg(p, ar.label) + '<button class="del" data-del="' + esc(p.id) + '" aria-label="Hapus foto">✕</button></div>';
      }).join("") + '</div>' : "") +
      '<label class="upload" id="up-' + ar.id + '">' + (ps.length ? "Tambah foto " : "Ambil foto ") + esc(ar.label) +
      '<input type="file" accept="image/*" capture="environment" data-slot="' + ar.id + '"></label></div>';
  }).join("");
  $("progress").textContent = "Area lengkap: " + done + " dari " + a.areas.length;
  fillThumbs(a.photos.map(function(p){ return p.id; }));
  return {done: done, total: a.areas.length};
}
function renderRoomInv(){
  var iv = cur.inv, body;
  if(iv){
    var d = [iv.short, iv.broken].filter(Boolean).join("; ");
    body = '<span class="chip ok" style="display:inline-block">' + esc(iv.kind) + ' oleh ' + esc(iv.staff) + ' ' + esc(iv.time) + '</span>' +
      (d ? '<div class="note"><b>Berbeda dari standar unit:</b> ' + esc(d) + '</div>' : "");
  } else {
    body = '<div class="muted">' + (cur.hasStd ? "Hitung item di villa sebelum tamu datang. Kalau semua sama, cukup satu tombol."
      : "Unit ini belum punya standar. Hitung semua item satu kali; hasilnya menjadi standar unit.") + '</div>';
  }
  $("rInv").innerHTML = '<span class="lbl" style="margin-top:0">4. Inventori unit</span>' + body +
    '<button class="ghost full" style="margin-top:10px" id="goInv">' + (iv ? "Hitung ulang" : cur.hasStd ? "Hitung inventori" : "Hitung inventori pertama") + '</button>';
  $("goInv").onclick = function(){ openInv(cur.key, "in"); };
}

/** Kecilkan foto di HP → {full, thumb} base64 JPEG. */
function compress(file){
  function draw(img, side, q){
    var w = img.naturalWidth, h = img.naturalHeight, k = Math.min(1, side / Math.max(w, h));
    var c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/jpeg", q).split(",")[1];
  }
  return new Promise(function(res, rej){
    var url = URL.createObjectURL(file), img = new Image();
    img.onload = function(){ var out = {full: draw(img, MAX_SIDE, 0.8), thumb: draw(img, THUMB_SIDE, 0.7)}; URL.revokeObjectURL(url); res(out); };
    img.onerror = function(){ URL.revokeObjectURL(url); rej(new Error("File bukan foto yang bisa dibaca")); };
    img.src = url;
  });
}

$("areas").addEventListener("change", function(e){
  var inp = e.target; if(!inp.dataset || !inp.dataset.slot) return;
  var slot = inp.dataset.slot, file = inp.files && inp.files[0];
  inp.value = "";
  var by = staff(); if(!by || !file) return;
  var a = cur, box = $("up-" + slot);
  if(box) box.classList.add("busy");
  busy++; toast("Mengunggah foto…", true);
  compress(file).then(function(c){
    return post({a: "uploadPhoto", key: a.key, slot: slot, staff: by, mime: "image/jpeg", data: c.full, thumb: c.thumb}).then(function(p){
      THUMBS[p.id] = "data:image/jpeg;base64," + c.thumb;
      a.photos.push(p); toast("Foto tersimpan");
    });
  }).catch(function(ex){ toast("Foto gagal disimpan: " + ex.message); }).then(function(){
    busy--; if(cur === a && $("v-room").classList.contains("active")) renderAreas();
  });
});
$("areas").addEventListener("click", function(e){
  var b = e.target.closest("button[data-del]"); if(!b) return;
  e.preventDefault();
  var id = b.dataset.del, a = cur;
  b.disabled = true; busy++;
  post({a: "deletePhoto", id: id}).then(function(){
    a.photos = a.photos.filter(function(p){ return p.id !== id; }); toast("Foto dihapus");
  }).catch(function(ex){ toast(ex.message); }).then(function(){ busy--; renderAreas(); });
});

$("saveRoom").onclick = function(){
  var by = staff(); if(!by) return;
  var sel = document.querySelector('input[name="st"]:checked');
  if(!sel){ toast("Pilih kondisi kamar dulu"); return; }
  var r = renderAreas();
  if(sel.value === "Siap" && r.done < r.total){ toast("Belum bisa Siap: area baru " + r.done + "/" + r.total + " berfoto"); return; }
  if(sel.value === "Siap" && !cur.inv){ toast("Belum bisa Siap: inventori belum dihitung"); return; }
  var btn = $("saveRoom"), unit = cur.unit;
  btn.disabled = true; btn.textContent = "Menyimpan…"; busy++;
  post({a: "saveStatus", key: cur.key, status: sel.value, note: $("rnote").value, staff: by}).then(function(d){
    DAY = d; toast("Tersimpan: " + unit + " → " + sel.value); go("v-in");
  }).catch(function(ex){ toast(ex.message); }).then(function(){
    busy--; btn.disabled = false; btn.textContent = "Simpan & kembali";
  });
};

/* ===== Inventori (check-in & check-out) ===== */
function openInv(key, mode){
  var s = byKey(mode === "in" ? DAY.checkins : DAY.checkouts, key); if(!s) return;
  var std = DAY.std[s.unit.toLowerCase()];
  var ref = mode === "in" ? std : (s.ref ? s.ref.counts : null);
  var first = mode === "in" && !s.hasStd;
  var prev = s.inv && s.inv.counts;
  var cnt = {}, rus = {};
  items().forEach(function(n){
    var v = prev && prev[n] != null ? prev[n] : ref && ref[n] != null ? ref[n] : 0;
    cnt[n] = v; rus[n] = 0;
  });
  inv = {s: s, mode: mode, first: first, ref: ref, cnt: cnt, rus: rus, open: {}, pics: {}, uploading: 0};
  if(mode === "out"){ tab = "v-out"; renderTabs(); }
  $("iHead").innerHTML = '<div class="unit">' + esc(s.unit) + '</div><div class="hero">' + (mode === "in" ? "Inventori sebelum check-in" : "Cek inventori setelah check-out") + '</div>' +
    '<div class="muted">' + esc(s.guest) + '<br><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(s)) + '</div>' +
    '<div class="note">' + (first ? "<b>Hitungan pertama.</b> Isi jumlah aktual setiap item, termasuk 0 kalau tidak ada. Hasilnya menjadi standar unit ini."
      : ref ? "Hitung item di villa. Kalau jumlahnya berbeda, ubah dengan tombol − dan +." : "Belum ada hitungan pembanding untuk unit ini. Isi jumlah aktual setiap item.") + '</div>' +
    (ref ? '<button class="full" style="margin-top:12px" id="allSame">Semua jumlah sama, simpan</button>' : "");
  if(ref) $("allSame").onclick = function(){ items().forEach(function(n){ inv.cnt[n] = ref[n] != null ? ref[n] : inv.cnt[n]; }); saveInv(); };
  $("inote").value = "";
  $("invBack").textContent = mode === "in" ? "← Kembali ke kamar" : "← Kembali ke Check-out";
  renderItems(); show("v-inv");
}
function renderItems(){
  var ref = inv.ref, cnt = inv.cnt, rus = inv.rus, out = inv.mode === "out";
  $("iItems").innerHTML = DAY.items.map(function(c){
    return '<div class="inv-cat">' + esc(c[0]) + '</div>' + c[1].map(function(n){
      var r = ref ? ref[n] : null, d = r == null ? 0 : cnt[n] - r, showR = inv.open[n] || rus[n], pic = inv.pics[n];
      var e = esc(n);
      return '<div class="it ' + (d || rus[n] ? "diff" : "") + '"><div class="nm">' + e + '</div>' +
        '<div class="step"><button data-n="' + e + '" data-f="cnt" data-v="-1" aria-label="Kurangi ' + e + '">−</button><output>' + cnt[n] + '</output><button data-n="' + e + '" data-f="cnt" data-v="1" aria-label="Tambah ' + e + '">+</button></div>' +
        (out ? '<div class="rus">' + (showR ? 'Rusak: <div class="step"><button data-n="' + e + '" data-f="rus" data-v="-1" aria-label="Kurangi rusak">−</button><output>' + rus[n] + '</output><button data-n="' + e + '" data-f="rus" data-v="1" aria-label="Tambah rusak">+</button></div>'
            : '<button class="linkbtn" data-open="' + e + '">+ Ada yang rusak</button>') +
          (d !== 0 || rus[n] ? '<label class="linkbtn" style="color:var(--brand);cursor:pointer">' +
            (pic ? (pic.thumb ? '<img class="thumb" src="' + pic.thumb + '" alt="">' : "Mengunggah…") : "+ Foto (opsional)") +
            '<input type="file" accept="image/*" capture="environment" hidden data-pic="' + e + '"></label>' : "") + '</div>' : "") +
      '</div>';
    }).join("");
  }).join("");
}
$("iItems").addEventListener("click", function(e){
  var b = e.target.closest("button"); if(!b) return;
  if(b.dataset.open){ inv.open[b.dataset.open] = 1; renderItems(); return; }
  var n = b.dataset.n, f = b.dataset.f; if(!n || !f) return;
  inv[f][n] = Math.max(0, Math.min(999, inv[f][n] + Number(b.dataset.v)));
  renderItems();
});
$("iItems").addEventListener("change", function(e){
  var n = e.target.dataset && e.target.dataset.pic, file = e.target.files && e.target.files[0];
  e.target.value = "";
  if(!n || !file) return;
  var by = staff(); if(!by) return;
  var mine = inv;
  mine.pics[n] = {thumb: ""}; mine.uploading++; renderItems(); toast("Mengunggah foto…", true);
  compress(file).then(function(c){
    return post({a: "uploadInvPhoto", key: mine.s.key, item: n, staff: by, mime: "image/jpeg", data: c.full}).then(function(r){
      mine.pics[n] = {thumb: "data:image/jpeg;base64," + c.thumb, url: r.url}; toast("Foto tersimpan");
    });
  }).catch(function(ex){ delete mine.pics[n]; toast("Foto gagal: " + ex.message); }).then(function(){
    mine.uploading--; if(inv === mine) renderItems();
  });
});
function saveInv(){
  var by = staff(); if(!by) return;
  if(inv.uploading){ toast("Tunggu foto selesai diunggah"); return; }
  var me = inv, btn = $("saveInv");
  var photos = Object.keys(me.pics).map(function(k){ return me.pics[k].url; }).filter(Boolean);
  btn.disabled = true; btn.textContent = "Menyimpan…"; busy++;
  post({a: "saveInv", key: me.s.key, mode: me.mode, counts: me.cnt, broken: me.mode === "out" ? me.rus : {}, note: $("inote").value, photos: photos, staff: by}).then(function(d){
    DAY = d;
    if(me.mode === "in"){
      cur = byKey(DAY.checkins, me.s.key) || cur;
      var iv = cur.inv;
      toast(me.first ? "Standar inventori " + cur.unit + " tersimpan" : iv && iv.result === "Ada selisih" ? "Tersimpan, ada selisih dari standar" : "Tersimpan: semua sesuai");
      renderRoomInv(); renderAreas(); show("v-room");
    } else {
      var o = byKey(DAY.checkouts, me.s.key);
      toast(o && o.inv && o.inv.result === "Ada selisih" ? "Tersimpan dengan selisih" : "Tersimpan: semua lengkap");
      go("v-out");
    }
  }).catch(function(ex){ toast(ex.message); }).then(function(){
    busy--; btn.disabled = false; btn.textContent = "Simpan hitungan";
  });
}
$("saveInv").onclick = saveInv;
$("invBack").onclick = function(){ if(inv && inv.mode === "in") show("v-room"); else go("v-out"); };

/* ===== In-house: linen ===== */
function renderHouse(){
  $("houseList").innerHTML = DAY.inhouse.map(function(s){
    var l = linen(s), k = esc(s.key);
    var sched = s.due.map(function(d, i){
      var nx = s.due[i+1] || "9999";
      var inW = function(x){ return x >= d && x < nx; };
      var ok = l.changes.some(inW), sk = !ok && l.skips.some(function(x){ return inW(x.d); });
      return '<span class="chip ' + (ok ? "ok" : sk ? "warn" : d <= DAY.today ? "bad" : "") + '">' + short(d) + " " + (ok ? "✓" : sk ? "–" : d <= DAY.today ? "✗" : "") + '</span>';
    }).join("") || '<span class="muted">Tidak ada jadwal ganti sebelum check-out</span>';
    return '<div class="card"><div class="row"><div><div class="unit">' + esc(s.unit) + '</div><div class="muted">' + esc(s.guest) + '<br><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(s)) + '</div></div>' +
      '<span class="badge ' + l.cls + '">' + esc(l.txt) + '</span></div>' +
      '<div class="sched">' + sched + '</div>' +
      (l.pending ? '<div class="note"><b>Diminta tamu</b> · dicatat ' + esc(l.pending.staff) + ' ' + short(l.pending.d) + ' ' + esc(l.pending.time) + (l.pending.why ? '<br>' + esc(l.pending.why) : "") + '</div>' : "") +
      (l.skip ? '<div class="note"><b>Tidak diganti:</b> ' + esc(l.skip.why) + ' · ' + esc(l.skip.staff) + ' ' + esc(l.skip.time) + '</div>' : "") +
      (l.last ? '<div class="muted" style="margin-top:8px">Terakhir: ' + esc(l.last.type) + ' · ' + esc(l.last.staff) + ' ' + short(l.last.d) + ' ' + esc(l.last.time) + '</div>' : "") +
      '<button class="full" style="margin-top:12px" data-lin="' + k + '" data-t="Sudah diganti">Sudah diganti</button>' +
      (LAU && lChangedToday(s) ? lButton(s.unit, LAU.src[1]) : "") +
      '<div class="btn3"><button class="ghost" data-lin="' + k + '" data-t="Diminta tamu">Diminta tamu</button><button class="ghost" data-skip="' + k + '">Tidak diganti</button></div>' +
      (skipOpen === s.key ? '<div class="reasons"><b>Kenapa tidak diganti?</b>' +
        '<input type="text" id="skipNote" maxlength="200" placeholder="Keterangan tambahan (opsional)" style="margin-top:8px">' +
        '<div class="opts">' + WHY.map(function(w){ return '<button class="ghost sm" data-why="' + esc(w) + '" data-s="' + k + '">' + esc(w) + '</button>'; }).join("") + '</div>' +
        '<button class="linkbtn" style="color:var(--muted)" data-skip="">Batal</button></div>' : "") +
    '</div>';
  }).join("") || '<div class="card center muted">Tidak ada tamu in-house.</div>';
}
$("houseList").addEventListener("click", function(e){
  var k = e.target.closest("button[data-skip]");
  if(k){ skipOpen = k.dataset.skip; renderHouse(); return; }
  var w = e.target.closest("button[data-why]"), b = e.target.closest("button[data-lin]");
  if(!w && !b) return;
  var by = staff(); if(!by) return;
  var key, type, why = "";
  if(w){
    var extra = $("skipNote").value.trim();
    if(w.dataset.why === "Lainnya" && !extra){ toast("Tulis keterangannya dulu"); $("skipNote").focus(); return; }
    key = w.dataset.s; type = "Tidak diganti"; why = w.dataset.why + (extra ? ": " + extra : "");
  } else { key = b.dataset.lin; type = b.dataset.t; }
  var s = byKey(DAY.inhouse, key), btn = w || b;
  btn.disabled = true; busy++;
  post({a: "saveLinen", key: key, type: type, why: why, staff: by}).then(function(d){
    DAY = d; skipOpen = ""; toast(s.unit + ": " + type); renderAll();
  }).catch(function(ex){ toast(ex.message); btn.disabled = false; }).then(function(){ busy--; });
});

/* ===== Check-out ===== */
function renderOut(){
  $("outList").innerHTML = DAY.checkouts.map(function(s){
    var t = outState(s), iv = s.inv;
    var d = iv ? [iv.short ? "Kurang: " + iv.short : "", iv.broken ? "Rusak: " + iv.broken : ""].filter(Boolean) : [];
    return '<div class="card tap" data-out="' + esc(s.key) + '"><div class="row"><div><div class="unit">' + esc(s.unit) + '</div><div class="muted">' + esc(s.guest) + '<br><i class="cal" aria-hidden="true"></i> ' + esc(stayLine(s)) + '</div></div>' +
      '<span class="badge ' + t[0] + '">' + esc(t[1]) + '</span></div>' +
      (d.length ? '<div class="note">' + esc(d.join(" · ")) + (iv.note ? "<br>" + esc(iv.note) : "") + '</div>' : "") +
      (s.checkinToday ? '<div class="chips"><span class="chip bad">Ada tamu check-in hari ini</span></div>' : "") +
      (iv ? '<div class="muted" style="margin-top:8px">Dicek ' + esc(iv.staff) + ' ' + esc(iv.time) + '</div>' : "") +
      '<div class="tapnote">' + (iv ? "Ketuk untuk cek ulang →" : "Ketuk untuk cek inventori →") + '</div>' + (LAU ? lButton(s.unit, LAU.src[0]) : "") + '</div>';
  }).join("") || '<div class="card center muted">Tidak ada check-out hari ini.</div>';
}

/* ===== Laundry linen & towel =====
   Satu batch = unit (atau kompleks kolektif) + tanggal diserahkan ke vendor. Harga tidak ada di aplikasi ini. */
var LAU = null, lErr = "", lFilter = "open", lPlace = "", lOpen = {}, lf = null;

function loadLaundry(){
  if(!DAY || !DAY.laundryOn) return Promise.resolve();
  return get("laundry").then(function(d){ LAU = d; lErr = ""; }).catch(function(e){ lErr = e.message; }).then(function(){
    if(!document.body.classList.contains("form")) renderAll();
  });
}
function lKeys(o){ return LAU.items.filter(function(n){ return o[n]; }); }
function lSum(o){ return LAU.items.reduce(function(a, n){ return a + (o[n] || 0); }, 0); }
function lTxt(o){ return lKeys(o).filter(function(n){ return o[n] > 0; }).map(function(n){ return n + " " + o[n]; }).join(", "); }
function lPlaceOf(unit){
  var u = String(unit).toLowerCase();
  return LAU ? LAU.places.filter(function(p){ return p.units.some(function(x){ return x.toLowerCase() === u; }); })[0] : null;
}
function lPlaceBy(name){ return LAU.places.filter(function(p){ return p.name === name; })[0]; }
function lNota(place, n){ var v = place && LAU.vendors[place.vendor]; return v && v[n] ? "di nota: " + v[n] : ""; }
function lShort(u){ return u.replace(/^villa /i, ""); }
function lLeft(b){
  var o = {};
  LAU.items.forEach(function(n){ o[n] = b.sent[n] - b.recs.reduce(function(a, r){ return a + r.got[n]; }, 0); });
  return o;
}
function lKurang(b){ var l = lLeft(b); return LAU.items.reduce(function(a, n){ return a + Math.max(0, l[n]); }, 0); }
function lLate(b){ return Math.round((dnum(DAY.today) - dnum(b.day)) / 864e5) - LAU.lateDays; }
function lStatus(b){
  var k = lKurang(b);
  if(k && b.recs.length) return ["b-bad", "Kurang " + k];
  if(k && lLate(b) > 0) return ["b-bad", "Terlambat " + lLate(b) + " hari"];
  if(k) return ["b-warn", lLate(b) === 0 ? "Kembali hari ini" : "Di vendor"];
  var l = lLeft(b), x = LAU.items.reduce(function(a, n){ return a + Math.max(0, -l[n]); }, 0);
  return x ? ["b-warn", "Lebih " + x] : ["b-ok", "Lengkap"];
}
function lBad(b){ return lKurang(b) > 0 && (b.recs.length > 0 || lLate(b) > 0); }
/* Linen unit ini sudah dikirim hari ini? */
function lSent(unit){
  var p = lPlaceOf(unit), u = String(unit).toLowerCase();
  return !!p && LAU.list.some(function(b){
    return b.place === p.name && b.day === DAY.today && (!p.kol || b.asal.some(function(x){ return x.toLowerCase() === u; }));
  });
}
function lChangedToday(s){ return (s.logs || []).some(function(l){ return l.type === "Sudah diganti" && l.d === DAY.today; }); }
/* Unit yang hari ini punya linen kotor dan belum dikirim. */
function lReady(){
  return DAY.checkouts.concat(DAY.inhouse.filter(lChangedToday)).map(function(s){ return s.unit; }).filter(function(u){ return lPlaceOf(u) && !lSent(u); });
}
function lWaiting(){ return LAU ? DAY.checkouts.filter(function(s){ return lPlaceOf(s.unit) && !lSent(s.unit); }).length : 0; }
function lButton(unit, src){
  var p = lPlaceOf(unit); if(!p) return "";
  var name = p.kol ? p.name : "";
  if(lSent(unit)) return '<div class="chips"><span class="chip ok">Laundry sudah dikirim' + (name ? " (" + esc(name) + ")" : "") + ' ✓</span></div>';
  return '<button class="ghost full" style="margin-top:12px" data-kirim="' + esc(p.name) + '" data-src="' + esc(src) + '">Kirim laundry' + (name ? " " + esc(name) : "") + '</button>';
}

function lDetail(b){
  var g = {}, l = lLeft(b), any = b.recs.length > 0;
  LAU.items.forEach(function(n){ g[n] = b.sent[n] - l[n]; });
  return '<details data-det="' + esc(b.id) + '"' + (lOpen[b.id] ? " open" : "") + '><summary>Lihat rincian</summary>' +
    '<table class="t3"><thead><tr><th>Item</th><th>Kirim</th><th>Kembali</th><th>Kurang</th></tr></thead><tbody>' +
    LAU.items.filter(function(n){ return b.sent[n] || g[n]; }).map(function(n){
      return '<tr><td>' + esc(n) + '</td><td>' + b.sent[n] + '</td><td>' + g[n] + '</td><td class="' + (any && l[n] > 0 ? "neg" : "") + '">' + (l[n] < 0 ? "lebih " + -l[n] : l[n]) + '</td></tr>';
    }).join("") + '</tbody></table>' +
    '<div class="ev"><b>Dikirim</b> ' + short(b.day) + ' ' + esc(b.time) + ' oleh ' + esc(b.staff) + '<div class="muted">Diambil ' + esc(b.orang) + (b.photo ? " · ada foto" : "") + (b.note ? " · " + esc(b.note) : "") + '</div></div>' +
    b.recs.map(function(r){
      return '<div class="ev"><b>Diterima</b> ' + short(r.day) + ' ' + esc(r.time) + ' oleh ' + esc(r.staff) + '<div class="muted">' + lSum(r.got) + ' pcs · foto nota tersimpan' +
        (r.rus ? " · Rusak/noda: " + esc(r.rus) : "") + (r.note ? " · " + esc(r.note) : "") + '</div></div>';
    }).join("") +
    (any ? "" : '<button class="ghost full" data-ledit="' + esc(b.id) + '">Perbaiki hitungan kirim</button>') + '</details>';
}
function renderLaundry(){
  if(!DAY.laundryOn) return;
  if(!LAU){
    $("lauList").innerHTML = lErr ? '<div class="err" style="margin-top:12px">' + esc(lErr) + '</div>' : '<div class="card center muted" style="margin-top:12px"><div class="spin"></div>Memuat laundry…</div>';
    return;
  }
  var kom = LAU.places.map(function(p){ return p.komplek; }).filter(function(k, i, a){ return a.indexOf(k) === i; });
  var L = LAU.list.filter(function(b){ var p = lPlaceBy(b.place); return !lPlace || (p && p.komplek === lPlace); });
  var sets = {open: L.filter(lKurang), bad: L.filter(lBad), done: L.filter(function(b){ return !lKurang(b); })};
  var rows = sets[lFilter].slice().sort(function(a, b){ return lFilter === "done" ? dnum(b.day) - dnum(a.day) : dnum(a.day) - dnum(b.day); });
  var w = lWaiting();
  $("lauList").innerHTML = (lErr ? '<div class="err" style="margin-top:12px">Data laundry belum terbaru: ' + esc(lErr) + '</div>' : "") +
    (w ? '<button class="alert al-warn" style="margin-top:10px" data-go="v-out">' + w + ' unit check-out belum kirim laundry →</button>' : "") +
    '<div class="ringkas">' + [["open","Di vendor"],["bad","Bermasalah"],["done","Lengkap"]].map(function(f){
      return '<button data-lf="' + f[0] + '" aria-pressed="' + (lFilter === f[0]) + '" class="' + (lFilter === f[0] ? "on" : "") + (f[0] === "bad" && sets.bad.length ? " red" : "") + '"><b>' + sets[f[0]].length + '</b>' + f[1] + '</button>';
    }).join("") + '</div>' +
    '<select id="lKom" aria-label="Pilih kompleks" style="margin-bottom:12px"><option value="">Semua kompleks</option>' + kom.map(function(k){ return '<option' + (k === lPlace ? " selected" : "") + '>' + esc(k) + '</option>'; }).join("") + '</select>' +
    (rows.map(function(b){
      var t = lStatus(b), k = lKurang(b);
      return '<div class="card"><div class="row"><div><div class="unit">' + esc(b.place) + '</div><div class="muted">Diserahkan ' + short(b.day) + (/\((\d+)\)$/.test(b.id) ? " (kiriman " + /\((\d+)\)$/.exec(b.id)[1] + ")" : "") + ' · ' + lSum(b.sent) + ' pcs<br>' +
        esc(b.vendor || "Vendor belum diisi") + ' · ' + esc(b.src) + (b.asal.length ? '<br>Dari: ' + esc(b.asal.map(lShort).join(", ")) : "") + '</div></div><span class="badge ' + t[0] + '">' + esc(t[1]) + '</span></div>' +
        (k && b.recs.length ? '<div class="note"><b>Belum kembali:</b> ' + esc(lTxt(lLeft(b))) + '</div>' : "") +
        (k ? '<button class="full" style="margin-top:12px" data-lrecv="' + esc(b.id) + '">' + (b.recs.length ? "Terima sisanya" : "Terima kembali") + '</button>' : "") + lDetail(b) + '</div>';
    }).join("") || '<div class="card center muted">' + (lFilter === "done" ? "Belum ada laundry yang selesai dalam 14 hari terakhir." : lFilter === "bad" ? "Tidak ada laundry bermasalah." : "Tidak ada laundry di vendor.") + '</div>');
}
$("lauList").addEventListener("change", function(e){ if(e.target.id === "lKom"){ lPlace = e.target.value; renderLaundry(); } });
$("lauList").addEventListener("toggle", function(e){ var id = e.target.dataset && e.target.dataset.det; if(id) lOpen[id] = e.target.open; }, true);

function lNewForm(o){ o.photo = null; o.up = false; o.rid = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12); lf = o; }
function lPhotoBox(box, label){
  $(box).innerHTML = '<div class="fotorow"><label class="upload' + (lf.up ? " busy" : "") + '">' + (lf.up ? "Mengunggah…" : lf.photo ? "Ganti foto" : label) +
    '<input type="file" accept="image/*" capture="environment"></label>' + (lf.photo ? '<img src="' + lf.photo.thumb + '" alt="Foto yang dipilih">' : "") + '</div>';
}
function lPhotoPick(e, box, label, kind){
  var file = e.target.files && e.target.files[0]; e.target.value = "";
  if(!file) return;
  var by = staff(); if(!by) return;
  var f = lf, place = f.t === "send" ? f.place : f.b.place;
  if(!place){ toast("Pilih unit dulu"); return; }
  f.up = true; busy++; lPhotoBox(box, label); toast("Mengunggah foto…", true);
  compress(file).then(function(c){
    return post({a: "laundryPhoto", place: place, kind: kind, staff: by, mime: "image/jpeg", data: c.full}).then(function(r){
      f.photo = {url: r.url, thumb: "data:image/jpeg;base64," + c.thumb}; toast("Foto tersimpan");
    });
  }).catch(function(ex){ toast("Foto gagal: " + ex.message); }).then(function(){ busy--; f.up = false; if(lf === f) lPhotoBox(box, label); });
}
$("lsPhoto").addEventListener("change", function(e){ lPhotoPick(e, "lsPhoto", "Ambil foto", "kirim"); });
$("lrPhoto").addEventListener("change", function(e){ lPhotoPick(e, "lrPhoto", "Ambil foto nota", "nota"); });

function openSend(name, src, id){
  if(!LAU){ toast(lErr || "Data laundry masih dimuat, coba lagi sebentar"); return; }
  var old = id ? byId(LAU.list, id) : null, qty = {};
  LAU.items.forEach(function(n){ qty[n] = old ? old.sent[n] : 0; });
  lNewForm({t: "send", place: old ? old.place : name, src: old ? old.src : src || LAU.src[0], edit: old ? old.id : "", qty: qty, asal: old ? old.asal.slice() : []});
  if(!old) lPretick();
  $("lsTitle").textContent = old ? "Perbaiki kiriman" : "Kirim laundry";
  $("lsName").textContent = lf.place;
  $("lsPick").style.display = lf.place ? "none" : "";
  $("lsUnit").innerHTML = '<option value="">Pilih…</option>' + LAU.places.map(function(p){ return '<option value="' + esc(p.name) + '">' + esc(p.name) + (p.kol ? " (kolektif)" : "") + '</option>'; }).join("");
  $("lsOrang").value = old ? old.orang : "";
  $("lsNote").value = old ? old.note : "";
  tab = "v-lau"; renderTabs(); lSendHead(); lSendItems(); lPhotoBox("lsPhoto", "Ambil foto"); show("v-lsend");
}
function byId(list, id){ return list.filter(function(b){ return b.id === id; })[0]; }
function lPretick(){
  var p = lPlaceBy(lf.place), r = lReady();
  lf.asal = p && p.kol ? p.units.filter(function(u){ return r.some(function(x){ return x.toLowerCase() === u.toLowerCase(); }); }) : [];
}
function lSendHead(){
  var p = lPlaceBy(lf.place), again = p && !lf.edit && LAU.list.some(function(b){ return b.place === p.name && b.day === DAY.today; });
  $("lsVendor").innerHTML = p ? esc(p.vendor || "Vendor belum diisi") + (p.vendor ? " (otomatis)" : "") + '<br>Diserahkan ' + short(lf.edit ? byId(LAU.list, lf.edit).day : DAY.today) : "Vendor terisi otomatis dari unit.";
  $("lsAsal").innerHTML = (again ? '<div class="note"><b>Sudah ada kiriman hari ini.</b> Ini akan dicatat sebagai kiriman tambahan.</div>' : "") + (p && p.kol ?
    '<div class="note">Kompleks ini kolektif (satu pemilik): hitung semua unit jadi satu, lalu tandai unit asalnya. Minta vendor menulis unit asal itu di nota.</div>' +
    '<span class="lbl">Linen dari unit mana?</span><div class="chips" style="margin:0">' + p.units.map(function(u){
      var on = lf.asal.indexOf(u) >= 0;
      return '<button class="ghost sm' + (on ? " pick" : "") + '" aria-pressed="' + on + '" data-asal="' + esc(u) + '">' + (on ? "✓ " : "") + esc(lShort(u)) + '</button>';
    }).join("") + '</div>' :
    '<span class="lbl">Asal linen</span><div class="btn3" style="margin:0">' + LAU.src.map(function(s){
      return '<button class="ghost sm' + (lf.src === s ? " pick" : "") + '" aria-pressed="' + (lf.src === s) + '" data-lsrc="' + esc(s) + '">' + esc(s) + '</button>';
    }).join("") + '</div>');
}
function lSendItems(){
  var p = lPlaceBy(lf.place);
  $("lsItems").innerHTML = LAU.items.map(function(n, i){
    return '<div class="it"><label class="nm" for="lq' + i + '">' + esc(n) + '<br><span class="ref">' + esc(lNota(p, n)) + '</span></label><div class="step">' +
      '<button data-lq="' + i + '" data-v="-1" aria-label="Kurangi ' + esc(n) + '">−</button><input type="number" inputmode="numeric" min="0" max="999" id="lq' + i + '" data-i="' + i + '" value="' + lf.qty[n] + '">' +
      '<button data-lq="' + i + '" data-v="1" aria-label="Tambah ' + esc(n) + '">+</button></div></div>';
  }).join("");
  lTotal();
}
function lTotal(){ $("lsTotal").textContent = "Total " + lSum(lf.qty) + " pcs"; }
function lClamp(v){ return Math.max(0, Math.min(999, Math.floor(Number(v) || 0))); }
$("lsUnit").onchange = function(){ lf.place = this.value; lPretick(); lSendHead(); lSendItems(); };
$("lsAsal").addEventListener("click", function(e){
  var a = e.target.closest("[data-asal]"), s = e.target.closest("[data-lsrc]");
  if(a){ var u = a.dataset.asal, i = lf.asal.indexOf(u); if(i >= 0) lf.asal.splice(i, 1); else lf.asal.push(u); lSendHead(); }
  if(s){ lf.src = s.dataset.lsrc; lSendHead(); }
});
$("lsItems").addEventListener("click", function(e){
  var b = e.target.closest("[data-lq]"); if(!b) return;
  var n = LAU.items[b.dataset.lq];
  lf.qty[n] = lClamp(lf.qty[n] + Number(b.dataset.v)); $("lq" + b.dataset.lq).value = lf.qty[n]; lTotal();
});
$("lsItems").addEventListener("input", function(e){ if(e.target.dataset.i){ lf.qty[LAU.items[e.target.dataset.i]] = lClamp(e.target.value); lTotal(); } });
$("lsItems").addEventListener("change", function(e){ if(e.target.dataset.i) e.target.value = lf.qty[LAU.items[e.target.dataset.i]]; });
$("lsItems").addEventListener("focusin", function(e){ if(e.target.select) e.target.select(); });

function lPost(btn, body, done){
  var f = lf, label = btn.textContent;
  btn.disabled = true; btn.textContent = "Menyimpan…"; busy++;
  post(body).then(function(d){
    LAU = d; lErr = ""; lOpen = {}; lPlace = "";
    toast(d.dup ? "Sudah tersimpan sebelumnya. Cek jumlahnya di daftar." : done());
    if(lf === f) go("v-lau"); else renderAll();
  }).catch(function(ex){ toast(ex.message); }).then(function(){ busy--; btn.disabled = false; btn.textContent = label; });
}
$("lsSave").onclick = function(){
  var by = staff(); if(!by) return;
  var f = lf, p = lPlaceBy(f.place), orang = $("lsOrang").value.trim();
  if(!p){ toast("Pilih unit dulu"); return; }
  if(p.kol && !f.asal.length){ toast("Tandai linen dari unit mana"); return; }
  if(!lSum(f.qty)){ toast("Isi jumlah linen dan towel dulu"); return; }
  if(!orang){ toast("Tulis nama petugas vendor"); $("lsOrang").focus(); return; }
  if(f.up){ toast("Tunggu foto selesai diunggah"); return; }
  lPost(this, {a: "laundrySend", rid: f.rid, edit: f.edit, place: f.place, src: f.src, asal: f.asal, qty: f.qty, orang: orang, note: $("lsNote").value, photo: f.photo ? f.photo.url : "", staff: by},
    function(){ lFilter = "open"; return "Tersimpan: " + f.place + " · " + lSum(f.qty) + " pcs"; });
};

function openRecv(id){
  var b = byId(LAU.list, id); if(!b) return;
  lNewForm({t: "recv", b: b, left: lLeft(b), cek: {}});
  $("lrHead").innerHTML = '<div class="hero">Terima laundry</div><div class="unit">' + esc(b.place) + '</div><div class="muted">Diserahkan ' + short(b.day) + ' oleh ' + esc(b.staff) + '<br>' + esc(b.vendor) +
    (b.asal.length ? '<br>Dari: ' + esc(b.asal.map(lShort).join(", ")) : "") + '</div><div class="note">Hitung barangnya, lalu cocokkan dengan catatan saat dikirim.</div>';
  $("lrNote").value = "";
  tab = "v-lau"; renderTabs(); lRecvItems(); lPhotoBox("lrPhoto", "Ambil foto nota"); show("v-lrecv");
}
function lRecvRows(){ return LAU.items.filter(function(n){ return lf.left[n] > 0; }); }
function lRecvItems(){
  var p = lPlaceBy(lf.b.place);
  $("lrItems").innerHTML = lRecvRows().map(function(n){
    var c = lf.cek[n], s = lf.left[n], e = esc(n);
    return '<div class="cek"><div class="row"><span class="nm">' + e + '<br><span class="muted" style="font-size:14px;font-weight:400">' + esc(lNota(p, n)) + '</span></span><span class="cnt">' + (lf.b.recs.length ? "Sisa " : "Dikirim ") + s + '</span></div>' +
      '<div class="btn3"><button class="ghost sm' + (c && c.ok ? " good" : "") + '" aria-pressed="' + !!(c && c.ok) + '" data-ok="' + e + '">✓ Ada ' + s + '</button><button class="ghost sm' + (c && !c.ok ? " warnb" : "") + '" aria-pressed="' + !!(c && !c.ok) + '" data-beda="' + e + '">Beda / rusak</button></div>' +
      (c && !c.ok ? '<div class="beda">' + [["got","Diterima"],["rus","Rusak / noda"]].map(function(k){
        return '<span>' + k[1] + '</span><div class="step"><button data-c="' + k[0] + '" data-n="' + e + '" data-v="-1" aria-label="Kurangi ' + k[1] + '">−</button><output>' + c[k[0]] + '</output><button data-c="' + k[0] + '" data-n="' + e + '" data-v="1" aria-label="Tambah ' + k[1] + '">+</button></div>';
      }).join("") + (c.got !== s ? '<b class="neg">' + (c.got < s ? "Kurang " + (s - c.got) : "Lebih " + (c.got - s)) + '</b>' : "") + '</div>' : "") + '</div>';
  }).join("");
}
$("lrItems").addEventListener("click", function(e){
  var b = e.target.closest("button"); if(!b) return;
  var d = b.dataset, c;
  if(d.ok) lf.cek[d.ok] = {ok: true, got: lf.left[d.ok], rus: 0};
  else if(d.beda){ c = lf.cek[d.beda]; if(!c || c.ok) lf.cek[d.beda] = {got: lf.left[d.beda], rus: 0}; }
  else if(d.c){ c = lf.cek[d.n]; c[d.c] = lClamp(c[d.c] + Number(d.v)); c.rus = Math.min(c.rus, c.got); }
  lRecvItems();
});
$("lrSave").onclick = function(){
  var by = staff(); if(!by) return;
  var f = lf, miss = lRecvRows().filter(function(n){ return !f.cek[n]; }), got = {}, rus = {};
  if(miss.length){ toast("Belum dicek: " + miss.join(", ")); return; }
  LAU.items.forEach(function(n){ got[n] = f.cek[n] ? f.cek[n].got : 0; rus[n] = f.cek[n] ? f.cek[n].rus : 0; });
  if(!lSum(got)){ toast("Belum ada yang diterima. Ketuk Batal kalau laundry belum datang."); return; }
  if(f.up){ toast("Tunggu foto selesai diunggah"); return; }
  if(!f.photo){ toast("Foto notanya dulu"); return; }
  lPost(this, {a: "laundryReceive", rid: f.rid, id: f.b.id, n: f.b.recs.length, got: got, rus: rus, note: $("lrNote").value, photo: f.photo.url, staff: by}, function(){
    var b = byId(LAU.list, f.b.id), k = b ? lKurang(b) : 0;
    lFilter = k ? "open" : "done";
    return f.b.place + (k ? ": kurang " + k + " pcs, tetap terbuka" : ": sudah kembali semua");
  });
};

/* ===== Riwayat ===== */
function isBad(e){
  if(e.k === "laundry") return e.kurang > 0;
  return e.k === "room" ? e.status !== "Siap" : e.k === "linen" ? e.type === "Tidak diganti" : e.result === "Ada selisih";
}
function evTitle(e){
  if(e.k === "room") return "Kamar: " + e.status;
  if(e.k === "linen") return "Linen & towel: " + e.type;
  if(e.k === "laundry") return "Laundry: " + e.act.toLowerCase() + " " + e.total + " pcs" + (e.act === "Diterima" ? (e.kurang ? ", kurang " + e.kurang : ", lengkap") : "");
  return "Inventori " + e.kind + ": " + e.result;
}
function evDetail(e){
  if(e.k === "room") return [e.guest, e.photos ? "foto " + e.photos : "", e.inv ? "inventori: " + e.inv : "", e.note].filter(Boolean).join(" · ");
  if(e.k === "linen") return [e.guest, e.slot, e.why].filter(Boolean).join(" · ");
  if(e.k === "laundry") return e.detail;
  return [e.guest, e.short ? "Kurang: " + e.short : "", e.broken ? "Rusak: " + e.broken : "", e.note, e.photos.length ? e.photos.length + " foto" : ""].filter(Boolean).join(" · ");
}
function histRows(){
  if(!HIST) return [];
  var bad = $("hBad").checked;
  return HIST.events.filter(function(e){ return !bad || isBad(e); });
}
function loadHist(){
  if(!DAY) return;
  ensurePdf().catch(function(){});
  if(!hDay) hDay = DAY.today;
  $("dLabel").textContent = long(hDay);
  $("dPick").value = hDay; $("dPick").max = DAY.today;
  $("dNext").disabled = hDay >= DAY.today;
  $("hist").innerHTML = '<div class="card center muted"><div class="spin"></div>Memuat riwayat…</div>';
  var want = hDay + "|" + $("hUnit").value;
  get("hist", {d: hDay, u: $("hUnit").value}).then(function(h){
    if(want !== hDay + "|" + $("hUnit").value) return;
    HIST = h; HIST.unit = $("hUnit").value; renderHist();
  }).catch(function(ex){ $("hist").innerHTML = '<div class="err">' + esc(ex.message) + '</div>'; });
}
function renderHist(){
  var rows = histRows();
  $("hist").innerHTML = '<div class="card">' + (rows.length ? rows.map(function(e){
    var links = e.k === "inv" && e.photos.length ? '<div>' + e.photos.map(function(u, i){ return '<a href="' + esc(u) + '" target="_blank" rel="noopener">Foto ' + (i+1) + '</a>'; }).join(" · ") + '</div>' : "";
    return '<div class="ev"><div class="row"><b>' + esc(e.unit) + '</b><span class="t">' + esc(e.time) + ' · ' + esc(e.staff) + '</span></div>' +
      '<div style="font-weight:600;color:' + (isBad(e) ? "var(--bad)" : "inherit") + '">' + esc(evTitle(e)) + '</div>' +
      (evDetail(e) ? '<div class="muted">' + esc(evDetail(e)) + '</div>' : "") + links + '</div>';
  }).join("") : '<div class="muted center">Tidak ada catatan.</div>') + '</div>';
}
$("hUnit").onchange = loadHist;
$("hBad").onchange = renderHist;
$("dPrev").onclick = function(){ hDay = addD(hDay, -1); loadHist(); };
$("dNext").onclick = function(){ if(hDay < DAY.today){ hDay = addD(hDay, 1); loadHist(); } };
$("dPick").onchange = function(){ if(/^\d{4}-\d{2}-\d{2}$/.test(this.value)){ hDay = this.value > DAY.today ? DAY.today : this.value; loadHist(); } };

function fileName(ext){ return "Laporan DNA Villa " + hDay + (HIST && HIST.unit ? " " + HIST.unit : "") + "." + ext; }
function download(blob, name){
  var a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.appendChild(a); a.click();
  setTimeout(function(){ URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
$("csv").onclick = function(){
  if(!HIST) return;
  var its = HIST.items || [];
  var head = ["Tanggal","Jam","Unit","Nama tamu","Jenis","Status / kegiatan / hasil","Keterangan","Nama staf"].concat(its);
  var lines = [head].concat(histRows().map(function(e){
    var base = [HIST.day, e.time, e.unit, e.guest, e.k === "room" ? "Kamar" : e.k === "linen" ? "Linen & towel" : e.k === "laundry" ? "Laundry" : "Inventori " + e.kind,
      e.k === "laundry" ? e.act + " " + e.total + " pcs" + (e.kurang ? ", kurang " + e.kurang : "") : e.status || e.type || e.result, evDetail(e).replace(e.guest ? e.guest + " · " : "", ""), e.staff];
    return base.concat(its.map(function(n){ return e.counts && e.counts[n] != null ? e.counts[n] : ""; }));
  }));
  var csv = lines.map(function(r){ return r.map(function(v){ v = String(v == null ? "" : v); return /[",\n;]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(","); }).join("\r\n");
  download(new Blob(["﻿" + csv], {type: "text/csv;charset=utf-8"}), fileName("csv"));
};

var pdfLib = null;
function loadScript(src){
  return new Promise(function(res, rej){ var s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = function(){ rej(new Error("Gagal memuat pembuat PDF. Periksa internet.")); }; document.head.appendChild(s); });
}
function ensurePdf(){
  if(pdfLib) return pdfLib;
  pdfLib = loadScript("https://cdn.jsdelivr.net/npm/jspdf@2.5.1/dist/jspdf.umd.min.js")
    .then(function(){ return loadScript("https://cdn.jsdelivr.net/npm/jspdf-autotable@3.8.2/dist/jspdf.plugin.autotable.min.js"); })
    .catch(function(e){ pdfLib = null; throw e; });
  return pdfLib;
}
/** Buat PDF (sinkron, perlu pustaka PDF sudah dimuat) → Blob. */
function buildPdf(){
  var doc = new window.jspdf.jsPDF({unit: "mm", format: "a4"});
  var rows = histRows(), forest = [38, 59, 50];
  var room = rows.filter(function(e){ return e.k === "room"; });
  var lin = rows.filter(function(e){ return e.k === "linen"; });
  var iv = rows.filter(function(e){ return e.k === "inv"; });
  var lastRoom = {}; room.forEach(function(e){ lastRoom[e.unit] = e; });
  var R = Object.keys(lastRoom).map(function(k){ return lastRoom[k]; });
  doc.setFontSize(15); doc.text("Laporan Operasional Harian - DNA Villa", 14, 16);
  doc.setFontSize(10);
  doc.text(long(hDay) + (HIST.unit ? " - " + HIST.unit : " - Semua unit") + ($("hBad").checked ? " - hanya yang bermasalah" : ""), 14, 22);
  doc.text("Kamar siap: " + R.filter(function(e){ return e.status === "Siap"; }).length + "/" + R.length +
    "    Linen diganti: " + lin.filter(function(e){ return e.type === "Sudah diganti"; }).length +
    "    Tidak diganti: " + lin.filter(function(e){ return e.type === "Tidak diganti"; }).length +
    "    Inventori selisih: " + iv.filter(function(e){ return e.result === "Ada selisih"; }).length, 14, 28);
  var y = 34;
  function section(title, head, body){
    doc.setFontSize(12); doc.text(title, 14, y + 4);
    doc.autoTable({startY: y + 6, head: [head], body: body.length ? body : [["Tidak ada catatan"].concat(head.slice(1).map(function(){ return ""; }))],
      styles: {fontSize: 8, cellPadding: 1.5, overflow: "linebreak"}, headStyles: {fillColor: forest}, margin: {left: 14, right: 14}});
    y = doc.lastAutoTable.finalY + 6;
  }
  section("Kesiapan kamar check-in (status terakhir)", ["Unit","Tamu","Status","Foto","Inventori","Staf","Jam","Catatan"],
    R.map(function(e){ return [e.unit, e.guest, e.status, e.photos, e.inv, e.staff, e.time, e.note]; }));
  section("Linen & towel", ["Unit","Tamu","Jadwal","Kegiatan","Keterangan","Staf","Jam"],
    lin.map(function(e){ return [e.unit, e.guest, e.slot, e.type, e.why, e.staff, e.time]; }));
  section("Inventori", ["Unit","Tamu","Cek","Hasil","Kurang","Rusak","Catatan","Staf","Jam"],
    iv.map(function(e){ return [e.unit, e.guest, e.kind, e.result, e.short, e.broken, e.note + (e.photos.length ? " (" + e.photos.length + " foto)" : ""), e.staff, e.time]; }));
  var lau = rows.filter(function(e){ return e.k === "laundry"; });
  if(DAY.laundryOn) section("Laundry", ["Unit","Kegiatan","Jumlah","Kurang","Rincian","Staf","Jam"],
    lau.map(function(e){ return [e.unit, e.act, e.total, e.kurang || "", e.detail, e.staff, e.time]; }));
  doc.setFontSize(8); doc.setTextColor(120);
  doc.text("Dibuat dari aplikasi DNA Villa Operasional", 14, 290);
  return doc.output("blob");
}
function pdfReady(){ return !!(window.jspdf && window.jspdf.jsPDF && window.jspdf.jsPDF.API.autoTable); }
function waText(){
  return "Laporan Operasional DNA Villa - " + long(hDay) + (HIST && HIST.unit ? " - " + HIST.unit : "");
}
/* Bagikan ke WhatsApp: di HP, PDF langsung terlampir (menu Bagikan → WhatsApp).
   PDF dibuat langsung di dalam ketukan tombol, karena iPhone menolak "Bagikan" kalau ada jeda. */
$("pdfShare").onclick = function(){
  if(!HIST) return;
  if(!pdfReady()){ toast("Menyiapkan PDF, ketuk lagi sebentar…"); ensurePdf().catch(function(ex){ toast(ex.message); }); return; }
  var blob, file;
  try { blob = buildPdf(); } catch(ex){ toast("PDF gagal dibuat: " + ex.message); return; }
  try { file = new File([blob], fileName("pdf"), {type: "application/pdf"}); } catch(ex){ file = null; }
  if(file && navigator.canShare && navigator.canShare({files: [file]})){
    navigator.share({files: [file], title: waText(), text: waText()}).catch(function(ex){
      if(ex && ex.name !== "AbortError") toast("Gagal membagikan: " + ex.message);
    });
    return;
  }
  /* Browser tidak bisa melampirkan file (misalnya laptop): unduh PDF, lalu buka WhatsApp. */
  window.open("https://wa.me/?text=" + encodeURIComponent(waText() + " (PDF terlampir)"), "_blank");
  download(blob, fileName("pdf"));
  toast("PDF diunduh. Di WhatsApp, lampirkan file PDF tersebut.");
};
$("pdf").onclick = function(){
  if(!HIST) return;
  var btn = $("pdf"); btn.disabled = true; btn.textContent = "Membuat PDF…";
  ensurePdf().then(function(){
    download(buildPdf(), fileName("pdf"));
  }).catch(function(ex){ toast(ex.message); }).then(function(){ btn.disabled = false; btn.textContent = "Unduh PDF"; });
};

/* ===== Navigasi ===== */
var TABS = [["v-today","Hari Ini",'<path d="M3 10.5 12 3l9 7.5V21h-6v-6H9v6H3z"/>'],["v-in","Check-in",'<path d="M10 17l5-5-5-5M15 12H3M14 3h7v18h-7"/>'],
  ["v-house","In-house",'<path d="M3 18v-6a3 3 0 0 1 3-3h12a3 3 0 0 1 3 3v6M3 14h18M6 9V6h5v3"/>'],["v-out","Check-out",'<path d="M14 17l5-5-5-5M19 12H7M10 3H3v18h7"/>'],["v-lau","Laundry",'<rect x="4" y="3" width="16" height="18" rx="2"/><circle cx="12" cy="13" r="4.5"/><path d="M7.5 6.5h3"/>'],["v-hist","Riwayat",'<path d="M12 7v5l3 2M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5"/>']];
function renderTabs(){
  var cnt = DAY ? {"v-in": DAY.checkins.filter(function(s){ return s.state.status !== "Siap"; }).length,
    "v-house": DAY.inhouse.filter(function(s){ var c = linen(s).cls; return c === "b-bad" || c === "b-warn"; }).length,
    "v-out": DAY.checkouts.filter(function(s){ return !s.inv; }).length,
    "v-lau": LAU ? LAU.list.filter(lBad).length : 0} : {};
  /* Menu Laundry hanya tampil kalau server sudah mengaktifkannya. */
  var tabs = TABS.filter(function(t){ return t[0] !== "v-lau" || (DAY && DAY.laundryOn); });
  $("tabs").classList.toggle("six", tabs.length === 6);
  $("tabs").innerHTML = tabs.map(function(t){
    return '<button data-go="' + t[0] + '" class="' + (tab === t[0] ? "on" : "") + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + t[2] + '</svg>' + t[1] + (cnt[t[0]] ? '<i>' + cnt[t[0]] + '</i>' : "") + '</button>';
  }).join("");
}
function renderUnits(){
  var sel = $("hUnit"), v = sel.value;
  if(sel.options.length > 1 || !DAY.units) return;
  sel.innerHTML = '<option value="">Semua unit</option>' + DAY.units.map(function(u){ return '<option>' + esc(u) + '</option>'; }).join("");
  sel.value = v;
}
function renderAll(){
  if(!DAY) return;
  renderToday(); renderIn(); renderHouse(); renderOut(); renderLaundry(); renderTabs(); renderUnits();
}
function show(id){
  document.body.classList.toggle("form", ["v-room", "v-inv", "v-lsend", "v-lrecv"].indexOf(id) >= 0);
  document.querySelectorAll(".view").forEach(function(v){ v.classList.toggle("active", v.id === id); });
  window.scrollTo(0, 0);
}
function go(id){
  tab = id; renderAll(); show(id);
  if(id === "v-hist") loadHist();
}
document.addEventListener("click", function(e){
  var b = e.target.closest("[data-kirim],[data-ledit],[data-lrecv],[data-lf]");
  if(b){
    if(b.dataset.lf){ lFilter = b.dataset.lf; renderLaundry(); }
    else if(b.dataset.lrecv) openRecv(b.dataset.lrecv);
    else if(b.dataset.ledit) openSend("", "", b.dataset.ledit);
    else openSend(b.dataset.kirim, b.dataset.src);
    return;
  }
  var g = e.target.closest("[data-go]"); if(g){ go(g.dataset.go); return; }
  var r = e.target.closest("[data-room]"); if(r){ openRoom(r.dataset.room); return; }
  var o = e.target.closest("[data-out]"); if(o){ openInv(o.dataset.out, "out"); }
});
$("btnRefresh").onclick = function(){ toast("Memuat ulang…"); load().then(function(){ if(tab === "v-hist" && !document.body.classList.contains("form")) loadHist(); }); };

var tt;
function toast(m, stay){
  var t = $("toast"); t.textContent = m; t.classList.add("show");
  clearTimeout(tt); if(!stay) tt = setTimeout(function(){ t.classList.remove("show"); }, 3000);
}

/* Data diperbarui otomatis setiap 1 menit (tidak saat staf sedang mengisi). */
setInterval(function(){
  if(!busy && !document.hidden && !document.body.classList.contains("form") && tab !== "v-hist") load(true);
}, 60000);
document.addEventListener("visibilitychange", function(){
  if(!document.hidden && !busy && !document.body.classList.contains("form") && tab !== "v-hist") load(true);
});

renderTabs();
load();
})();
