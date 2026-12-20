const sb = supabase.createClient(URL_SUPABASE, CHIAVE_PUBBLICA, { auth: { storageKey: "analisi-auth" } });
const $ = (s) => document.querySelector(s);
const vista = $("#vista"), stato = (t = "") => ($("#stato").textContent = t);
// Crea elementi usando solo testo: nessun HTML dai dati
function el(tag, attr = {}, ...figli) {
  const e = document.createElement(tag);
  Object.assign(e, attr);
  e.append(...figli);
  return e;
}
const data = (d) => new Date(d).toLocaleDateString("it-IT", { day: "numeric", month: "long", year: "numeric" });
const num = (n) => Math.round(n).toLocaleString("it-IT");

async function api(body) {
  const { data: d, error } = await sb.functions.invoke("analisi", { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.errore || error.message);
  return d;
}
async function esegui(f, attesa = "Carico...") {
  stato(attesa);
  try { stato(); stato(attesa); await f(); stato(); } catch (e) { stato("Errore: " + e.message); }
}

// Sfera di particelle: quantità dalle sessioni, velocità dalla variazione
function sfera(seme, m) {
  const c = el("canvas", { width: 288, height: 288 }), x = c.getContext("2d");
  const colori = ["#AACF38", "#D5E3B7", "#737A7B"];
  const n = Math.min(140, 40 + Math.sqrt(m?.valore || 0) * 2);
  const vel = 0.0002 + Math.min(Math.abs(m?.delta || 0), 100) * 0.000004;
  const p = Array.from({ length: n }, (_, i) => ({
    a: i * 2.4, r: 130 * Math.sqrt((i + 1) / n), s: 3 + ((i * 7) % 9), col: colori[(i + seme) % (i % 5 ? 2 : 3)],
  }));
  const fermo = matchMedia("(prefers-reduced-motion: reduce)").matches;
  (function disegna(t = 0) {
    x.clearRect(0, 0, 288, 288);
    p.forEach((q, i) => {
      const a = q.a + t * vel * (i % 2 ? 1 : -0.6), r = q.r + Math.sin(t / 900 + i) * 8;
      x.fillStyle = q.col;
      x.beginPath(); x.arc(144 + Math.cos(a) * r, 144 + Math.sin(a) * r, q.s, 0, 7); x.fill();
    });
    if (!fermo && (!t || c.isConnected)) requestAnimationFrame(disegna);
  })();
  return c;
}

// Lettura dei CSV esportati da GA4 e Search Console
const celle = (riga) => riga.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map((c) => c.replace(/^"|"$/g, "").replace(/""/g, '"'));
const valore = (v = "") => parseFloat(v.replace("%", "").replace(",", ".").replace(/^"|"$/g, ""));
function grafici(files) {
  return files.flatMap((f) => f.testo.replace(/^\uFEFF/, "").replace(/\r/g, "").replace(/^#.*$/gm, "")
    .split(/\n{2,}/).flatMap((blocco) => {
      const [testa, ...corpo] = blocco.trim().split("\n").map(celle);
      const col = testa?.findIndex((_, i) => i > 0 && !isNaN(valore(corpo[0]?.[i])));
      if (!(col > 0)) return [];
      const date = /^(\d{8}|\d{4}-\d{2}-\d{2})$/.test(corpo[0][0]);
      const punti = corpo.map((r) => [r[0], valore(r[col]) || 0]);
      punti.sort(date ? (a, b) => a[0].localeCompare(b[0]) : (a, b) => b[1] - a[1]);
      return [{ titolo: `${f.nome}: ${testa[col]}`, date, punti }];
    }));
}
function disegno(g) {
  const max = Math.max(1, ...g.punti.map((p) => p[1]));
  let corpo;
  if (g.date) {
    const NS = "http://www.w3.org/2000/svg", l = document.createElementNS(NS, "polyline");
    corpo = document.createElementNS(NS, "svg");
    corpo.setAttribute("viewBox", "0 0 300 100"); corpo.setAttribute("class", "graf");
    l.setAttribute("points", g.punti.map((p, i) => `${(i * 300) / Math.max(1, g.punti.length - 1)},${96 - (p[1] / max) * 90}`).join(" "));
    l.setAttribute("fill", "none"); l.setAttribute("stroke", "#AACF38"); l.setAttribute("stroke-width", 2.5);
    corpo.append(l);
  } else {
    corpo = el("table", {}, ...g.punti.slice(0, 10).map(([nome, v]) => {
      const b = el("div", { className: "barra" }); b.style.width = (v / max) * 8 + "rem";
      return el("tr", {}, el("td", { textContent: nome }), el("td", {}, b), el("td", { textContent: num(v) }));
    }));
  }
  return el("div", { className: "box" }, el("h3", { textContent: g.titolo }), corpo);
}
const tabella = (titolo, r) => el("div", { className: "box" }, el("h3", { textContent: titolo }),
  el("table", {}, ...r.map((c) => el("tr", {}, ...c.map((x) => el("td", {}, x))))));

function caricamento(sito) {
  const input = el("input", { type: "file", multiple: true, accept: ".csv" });
  const vai = el("button", { textContent: "Analizza i file", onclick: () => esegui(async () => {
    const file = await Promise.all([...input.files].map(async (f) => ({ nome: f.name.replace(".csv", ""), testo: await f.text() })));
    if (!file.length) throw new Error("Scegli almeno un file CSV");
    dettaglio((await api({ azione: "genera", sito, file })).analisi);
  }, "Analizzo, circa un minuto...") });
  return el("div", { className: "box" }, el("h3", { textContent: "Carica i file della settimana" }), input, vai);
}
function dettaglio(a, sito = a.sito) {
  vista.replaceChildren(el("h2", { textContent: a ? `${sito}, ${data(a.creato)}` : sito }), caricamento(sito),
    ...(a ? [el("div", { className: "box testo", textContent: a.testo }), ...grafici(a.dati.file).map(disegno)] : []));
  scrollTo(0, 0);
}
const home = () => esegui(async () => {
  const { siti } = await api({ azione: "riepilogo", siti: SITI });
  $("#login").hidden = true; $("nav").hidden = false;
  vista.replaceChildren(el("div", { className: "griglia" }, ...siti.map((s, i) => {
    const g = s.analisi && grafici(s.analisi.dati.file)[0];
    const tot = g ? g.punti.reduce((t, p) => t + p[1], 0) : 0;
    return el("button", { className: "box", onclick: () => dettaglio(s.analisi, s.nome) },
      sfera(i, { valore: tot }), el("h2", { textContent: s.nome }),
      el("div", { textContent: s.analisi ? "Ultima analisi: " + data(s.analisi.creato) : "Carica i primi file" }));
  })));
});
const archivio = () => esegui(async () => {
  const { voci } = await api({ azione: "archivio" });
  vista.replaceChildren(tabella("Analisi precedenti", voci.map((v) => [v.sito, data(v.creato),
    el("button", { textContent: "Apri", onclick: () => esegui(async () => dettaglio((await api({ azione: "apri", id: v.id })).analisi)) })])));
});
const azioni = { home, archivio, esci: async () => { await sb.auth.signOut({ scope: "local" }); location.reload(); } };
document.querySelectorAll("nav button").forEach((b) => (b.onclick = azioni[b.dataset.v]));
$("#entra").onclick = async () => {
  const { error } = await sb.auth.signInWithPassword({ email: $("#email").value, password: $("#pw").value });
  if (error) stato("Email o password non corretti"); else home();
};
$("#pw").onkeydown = (e) => e.key === "Enter" && $("#entra").click();
sb.auth.getSession().then(({ data: d }) => d.session && home());
