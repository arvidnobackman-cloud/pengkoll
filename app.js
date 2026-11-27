// app.js – allt som Pengakoll gör: räknar pengarna, ritar upp sidan och sparar i mobilen.
'use strict';

// ---------- Det som sparas ----------
// poster: varje gång man fick eller använde pengar: {id, belopp (plus eller minus), text, kat, datum (åååå-mm-dd)}
// mal:    sparmål: {id, namn, ikon, pris}
const NYCKEL = 'pengakoll';
const KAT_IN = [['💰', 'Veckopeng'], ['🎁', 'Present'], ['🧹', 'Jobb'], ['🪙', 'Hittade'], ['✨', 'Annat']];
const KAT_UT = [['🍬', 'Godis'], ['🎮', 'Spel'], ['👕', 'Kläder'], ['🍔', 'Mat'], ['⚽', 'Sport'], ['🎟️', 'Nöje'], ['✨', 'Annat']];
const MAL_IKONER = ['🎮', '📱', '🚲', '⚽', '👟', '🎧', '🛹', '🎁', '⭐'];

// ---------- Sparning: i ditt Claude-konto när sidan ligger på claude.ai, annars i webbläsaren ----------
const lagring = {
  ref: null,
  kö: Promise.resolve(),
  async starta(nyckel) {
    let lokal = null;
    try { lokal = JSON.parse(localStorage.getItem(nyckel)); } catch (e) { /* ingen webbläsarsparning */ }
    this.nyckel = nyckel;
    try {
      if (!window.claude || !window.claude.use) return lokal;
      const klar = (async () => {
        const [db, user] = await Promise.all([window.claude.use('db'), window.claude.use('user')]);
        const id = user && await user.id();
        if (!db || !id) return lokal;
        this.ref = db.doc(`data/users/${id}/${nyckel}`);
        const snap = await this.ref.get();
        if (snap.exists && typeof snap.data().json === 'string') return JSON.parse(snap.data().json);
        return lokal;
      })();
      const tidslut = new Promise(r => setTimeout(() => r(lokal), 10000));
      return await Promise.race([klar, tidslut]);
    } catch (e) {
      return lokal;
    }
  },
  spara(data) {
    const json = JSON.stringify(data);
    try { localStorage.setItem(this.nyckel, json); } catch (e) { /* privat läge */ }
    if (!this.ref || json === this.senast) return;
    this.senast = json;
    // En sparning i taget. Kommer flera i rad sparas bara den sista.
    this.väntar = json;
    this.kö = this.kö.then(async () => {
      if (this.väntar === null) return;
      const nu = this.väntar;
      this.väntar = null;
      try { await this.ref.set({ json: nu }); } catch (e) { /* försök igen nästa gång */ this.senast = null; }
    });
  },
};

let data = tom();

function tom() {
  return { poster: [], mal: [], veckopeng: 0, veckodag: 5, senastVeckopeng: idag() };
}

function spara() {
  lagring.spara(data);
}

// En egen fråga-ruta med Ja och Avbryt (vanliga confirm() fungerar inte överallt)
function fråga(text, ja = 'Ta bort') {
  return new Promise(svar => {
    $('fråga-text').textContent = text;
    $('fråga-ja').textContent = ja;
    $('fråga').hidden = false;
    const klar = v => { $('fråga').hidden = true; $('fråga-ja').onclick = $('fråga-nej').onclick = null; svar(v); };
    $('fråga-ja').onclick = () => klar(true);
    $('fråga-nej').onclick = () => klar(false);
  });
}

// ---------- Små hjälpare ----------
function idag() {
  return datumText(new Date());
}

function datumText(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function kr(belopp, tecken = false) {
  const t = Math.abs(belopp).toLocaleString('sv-SE', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  return (belopp < 0 ? '−' : tecken && belopp > 0 ? '+' : '') + t + ' kr';
}

function tal(text) {
  // "12,50" eller "12.50" eller "12 kr" -> 12.5
  const v = parseFloat(String(text).replace(/\s|kr/gi, '').replace(',', '.'));
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : NaN;
}

function nyttId() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
}

function saldo() {
  return Math.round(data.poster.reduce((s, p) => s + p.belopp, 0) * 100) / 100;
}

function skydda(text) {
  // Så att text man skriver aldrig blir HTML-kod
  return String(text).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const $ = id => document.getElementById(id);
const MANADER = ['januari', 'februari', 'mars', 'april', 'maj', 'juni', 'juli', 'augusti', 'september', 'oktober', 'november', 'december'];

// ---------- Veckopeng ----------
function läggTillVeckopeng() {
  // Lägg till veckopeng för varje veckodag som har passerat sedan senast
  if (!(data.veckopeng > 0)) { data.senastVeckopeng = idag(); return 0; }
  const d = new Date(data.senastVeckopeng + 'T12:00:00');
  const nu = new Date(idag() + 'T12:00:00');
  let antal = 0;
  d.setDate(d.getDate() + 1);
  while (d <= nu && antal < 60) {
    if (d.getDay() === Number(data.veckodag)) {
      data.poster.push({ id: nyttId(), belopp: data.veckopeng, text: 'Veckopeng', kat: '💰', datum: datumText(d) });
      antal++;
    }
    d.setDate(d.getDate() + 1);
  }
  data.senastVeckopeng = idag();
  spara();
  return antal;
}

// ---------- Rita upp sidan ----------
function rita() {
  const s = saldo();
  $('saldo').textContent = kr(s);
  $('saldo').classList.toggle('minus', s < 0);
  const nu = new Date();
  const denna = idag().slice(0, 7);
  const månadens = data.poster.filter(p => p.datum.startsWith(denna));
  const fick = månadens.filter(p => p.belopp > 0).reduce((a, p) => a + p.belopp, 0);
  const använde = -månadens.filter(p => p.belopp < 0).reduce((a, p) => a + p.belopp, 0);
  $('manad').textContent = `I ${MANADER[nu.getMonth()]}: ${kr(fick - använde, true)}`;
  ritaMal(s);
  ritaStatistik(fick, använde, månadens);
  ritaHistorik();
}

function sparPerMånad() {
  // Hur mycket du har sparat i snitt per månad de senaste tre månaderna (räknat från första posten)
  if (!data.poster.length) return 0;
  const start = new Date(), slut = new Date();
  start.setMonth(start.getMonth() - 3);
  const först = new Date(data.poster.reduce((m, p) => p.datum < m ? p.datum : m, idag()) + 'T12:00:00');
  const från = först > start ? först : start;
  const dagar = Math.max(14, (slut - från) / 864e5);
  const summa = data.poster.filter(p => new Date(p.datum + 'T12:00:00') >= från).reduce((a, p) => a + p.belopp, 0);
  return summa / dagar * 30.4;
}

function ritaMal(s) {
  const ruta = $('mal');
  if (!data.mal.length) {
    ruta.innerHTML = '<div class="kort tom">Vad vill du spara till? Tryck på + Nytt.</div>';
    return;
  }
  const takt = sparPerMånad();
  ruta.innerHTML = data.mal.map(m => {
    const andel = Math.max(0, Math.min(1, s / m.pris));
    const kvar = m.pris - s;
    let info;
    if (kvar <= 0) info = '<span class="klart">Du har råd! 🎉</span>';
    else if (takt > 0.5) {
      const mån = Math.ceil(kvar / takt);
      info = `${kr(kvar)} kvar. Om du sparar som nu (${kr(Math.round(takt))} i månaden) har du råd om ${mån <= 1 ? 'ungefär en månad' : `ungefär ${mån} månader`}.`;
    } else info = `${kr(kvar)} kvar.`;
    return `<div class="kort">
      <div class="mal-topp"><span class="mal-ikon">${skydda(m.ikon)}</span><span class="mal-namn">${skydda(m.namn)}</span>
        <button class="mal-ta-bort" data-mal="${m.id}" aria-label="Ta bort målet">✕</button></div>
      <div class="stapel"><div style="width:${(andel * 100).toFixed(1)}%"></div></div>
      <div class="mal-info"><b>${kr(Math.max(0, Math.min(s, m.pris)))} av ${kr(m.pris)}</b> · ${Math.floor(andel * 100)} %<br>${info}</div>
    </div>`;
  }).join('');
}

function ritaStatistik(fick, använde, månadens) {
  const perKat = {};
  for (const p of månadens) if (p.belopp < 0) perKat[p.kat] = (perKat[p.kat] || 0) - p.belopp;
  const lista = Object.entries(perKat).sort((a, b) => b[1] - a[1]);
  const störst = lista.length ? lista[0][1] : 1;
  const namn = Object.fromEntries(KAT_UT);
  $('statistik').innerHTML = `<div class="kort">
    <div class="stat-rad"><span>Fick</span><span class="plus">${kr(fick, true)}</span></div>
    <div class="stat-rad"><span>Använde</span><span class="minus-text">${kr(-använde)}</span></div>
    ${lista.map(([k, v]) => `<div class="kat"><span>${skydda(k)}</span>
      <div><div style="font-size:13px">${skydda(namn[k] || '')}</div><div class="stapel"><div style="width:${(v / störst * 100).toFixed(1)}%"></div></div></div>
      <span>${kr(v)}</span></div>`).join('')}
  </div>`;
}

function ritaHistorik() {
  if (!data.poster.length) {
    $('historik').innerHTML = '<div class="kort tom">Här syns allt du har fått och använt.</div>';
    return;
  }
  const sorterade = [...data.poster].sort((a, b) => b.datum.localeCompare(a.datum) || b.id.localeCompare(a.id));
  let html = '', månad = '';
  for (const p of sorterade.slice(0, 300)) {
    const m = p.datum.slice(0, 7);
    if (m !== månad) {
      if (månad) html += '</div>';
      månad = m;
      html += `<div class="manad-rubrik">${MANADER[Number(m.slice(5)) - 1]} ${m.slice(0, 4)}</div><div class="kort">`;
    }
    const [å, mm, dd] = p.datum.split('-');
    html += `<div class="post" data-post="${p.id}">
      <span class="post-ikon">${skydda(p.kat)}</span>
      <div class="post-text"><div>${skydda(p.text || (p.belopp > 0 ? 'Fick pengar' : 'Använde pengar'))}</div>
        <div class="post-datum">${Number(dd)} ${MANADER[Number(mm) - 1]}</div></div>
      <span class="post-belopp ${p.belopp > 0 ? 'plus' : 'minus-text'}">${kr(p.belopp, true)}</span>
    </div>`;
  }
  $('historik').innerHTML = html + '</div>';
}

// ---------- Rutan för att skriva in ----------
let läge = null;          // 'in', 'ut' eller 'mal'
let valdKat = null;

function öppna(typ) {
  läge = typ;
  const lista = typ === 'in' ? KAT_IN : typ === 'ut' ? KAT_UT : MAL_IKONER.map(i => [i, '']);
  valdKat = lista[0][0];
  $('ruta-rubrik').textContent = { in: 'Fick pengar 💚', ut: 'Använde pengar', mal: 'Nytt sparmål' }[typ];
  $('belopp').value = '';
  $('belopp').placeholder = typ === 'mal' ? 'Vad kostar det?' : '0 kr';
  $('text').value = '';
  $('text').placeholder = typ === 'mal' ? 'Vad vill du ha? (till exempel Cykel)' : typ === 'in' ? 'Från vem eller vad?' : 'Vad köpte du?';
  $('text').required = typ === 'mal';
  $('kategorier').innerHTML = lista.map(([ikon, namn]) =>
    `<button type="button" data-kat="${ikon}" class="${ikon === valdKat ? 'vald' : ''}">${ikon}${namn ? ' ' + namn : ''}</button>`).join('');
  $('ruta').hidden = false;
  setTimeout(() => $('belopp').focus(), 50);
}

function stäng() {
  $('ruta').hidden = true;
  document.activeElement.blur();
}

$('kategorier').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  valdKat = b.dataset.kat;
  for (const k of $('kategorier').children) k.classList.toggle('vald', k === b);
  // Välj man en kategori utan att ha skrivit något, så blir kategorins namn texten
});

$('formular').addEventListener('submit', e => {
  e.preventDefault();
  const belopp = tal($('belopp').value);
  if (!(belopp > 0) || belopp > 10000000) {
    visa('Skriv hur mycket det var, till exempel 25');
    $('belopp').focus();
    return;
  }
  const text = $('text').value.trim();
  if (läge === 'mal') {
    if (!text) { visa('Skriv vad du sparar till'); return; }
    data.mal.push({ id: nyttId(), namn: text, ikon: valdKat, pris: belopp });
    spara(); stäng(); rita();
    visa(`Nytt mål: ${text}!`);
    return;
  }
  const namn = Object.fromEntries([...KAT_IN, ...KAT_UT])[valdKat];
  const post = { id: nyttId(), belopp: läge === 'in' ? belopp : -belopp, text: text || namn, kat: valdKat, datum: idag() };
  data.poster.push(post);
  spara(); stäng(); rita();
  visa(läge === 'in' ? `${kr(belopp, true)} – snyggt!` : `${kr(-belopp)} för ${post.text}`, () => taBortPost(post.id, false));
});

$('avbryt').addEventListener('click', stäng);
$('ruta').addEventListener('click', e => { if (e.target === $('ruta')) stäng(); });
document.querySelectorAll('.stor').forEach(b => b.addEventListener('click', () => öppna(b.dataset.typ)));
$('nytt-mal').addEventListener('click', () => öppna('mal'));

// ---------- Ta bort (med Ångra) ----------
async function taBortPost(id, frågaFörst = true) {
  const p = data.poster.find(q => q.id === id);
  if (!p) return;
  if (frågaFörst && !(await fråga(`Ta bort "${p.text}" (${kr(p.belopp, true)})?`))) return;
  data.poster = data.poster.filter(q => q.id !== id);
  spara(); rita();
  visa('Borttagen', () => { data.poster.push(p); spara(); rita(); });
}

$('historik').addEventListener('click', e => {
  const rad = e.target.closest('[data-post]');
  if (rad) taBortPost(rad.dataset.post);
});

$('mal').addEventListener('click', async e => {
  const b = e.target.closest('[data-mal]');
  if (!b) return;
  const m = data.mal.find(q => q.id === b.dataset.mal);
  if (!m || !(await fråga(`Ta bort målet "${m.namn}"? (Pengarna finns kvar.)`))) return;
  data.mal = data.mal.filter(q => q !== m);
  spara(); rita();
  visa('Målet är borttaget', () => { data.mal.push(m); spara(); rita(); });
});

// ---------- Meddelande längst ner, ibland med Ångra ----------
let meddTimer = null;
function visa(text, ångra) {
  const m = $('meddelande');
  m.innerHTML = '';
  const t = document.createElement('span');
  t.textContent = text;
  m.append(t);
  if (ångra) {
    const b = document.createElement('button');
    b.textContent = 'Ångra';
    b.onclick = () => { ångra(); m.hidden = true; };
    m.append(b);
  }
  m.hidden = false;
  clearTimeout(meddTimer);
  meddTimer = setTimeout(() => { m.hidden = true; }, 4000);
}

// ---------- Inställningar ----------
$('veckopeng').addEventListener('change', () => {
  const v = tal($('veckopeng').value || '0');
  data.veckopeng = v > 0 && v < 100000 ? v : 0;
  data.senastVeckopeng = idag();          // Räkna från i dag, inte bakåt
  $('veckopeng').value = data.veckopeng || '';
  spara();
  visa(data.veckopeng ? `Veckopeng: ${kr(data.veckopeng)} varje vecka` : 'Ingen veckopeng');
});
$('veckodag').addEventListener('change', () => { data.veckodag = Number($('veckodag').value); spara(); });

// ---------- Start ----------
rita();
(async () => {
  const d = await lagring.starta(NYCKEL);
  if (d && Array.isArray(d.poster) && Array.isArray(d.mal)) data = Object.assign(tom(), d);
  $('veckopeng').value = data.veckopeng || '';
  $('veckodag').value = String(data.veckodag);
  const nya = läggTillVeckopeng();
  rita();
  document.body.classList.remove('laddar');
  if (nya) visa(`Veckopeng! ${kr(nya * data.veckopeng, true)}`);
})();
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !document.body.classList.contains('laddar') && läggTillVeckopeng()) rita();      // Appen kan ligga öppen i flera dagar
});
