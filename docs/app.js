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
// Colori delle fasce delle sedi, in ordine (poi ricominciano)
const COLORI_SITI = ["#aacf38", "#2aa7ff", "#e0359b", "#3d5afe", "#d5e3b7"];
// Tema: scuro nella pagina iniziale, chiaro quando si legge una sede o l'archivio
const tema = (chiaro) => document.documentElement.classList.toggle("chiaro", chiaro);

async function api(body) {
  const { data: d, error } = await sb.functions.invoke("analisi", { body });
  if (error) throw new Error((await error.context?.json?.().catch(() => null))?.errore || error.message);
  return d;
}
async function esegui(f, attesa = "Carico...") {
  stato(attesa);
  try { await f(); stato(); } catch (e) { stato("Errore: " + e.message); }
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

// Il testo dell'analisi viene diviso in riquadri: ogni riga tutta in maiuscolo e' un titolo.
// Le azioni ("AZIONE 1: ...") diventano schede, con Dove / Perche' / Come evidenziati
// e un pulsante che chiede a Gemini un esempio pratico per realizzarle.
const E_TITOLO = /^[A-ZÀ-Ý][A-ZÀ-Ý0-9 ,.'’()\/-]{3,}$/;
function analisiBoxes(testo, idReport) {
  const box = [], schede = [];
  let corpo = null, cont = null, n = 0;
  const apri = (titolo) => {
    corpo = el("div", { className: "box" + (/^AZIONI/.test(titolo) ? " principale" : "") });
    if (titolo) corpo.append(el("h3", { textContent: titolo }));
    cont = corpo;
    box.push(corpo);
  };
  apri("");
  testo.replace(/\r/g, "").split("\n").forEach((riga) => {
    const t = riga.trim();
    if (!t) return;
    if (E_TITOLO.test(t)) { apri(t); return; }
    const m = t.match(/^(AZIONE \d+|Dove|Perché|Come|Priorità|Tempo)\s*:\s*(.*)$/);
    if (m && m[1].startsWith("AZIONE")) {
      n++;
      cont = el("div", { className: "azione" });
      schede.push({ scheda: cont, numero: n, righe: [t] });
      corpo.append(cont);
      cont.append(el("p", { className: "titolo", textContent: m[1] + ": " + m[2] }));
    } else {
      if (schede.length && schede[schede.length - 1].scheda === cont) schede[schede.length - 1].righe.push(t);
      cont.append(m ? el("p", { className: "voce" }, el("strong", { textContent: m[1] + ": " }), m[2]) : el("p", { textContent: t }));
    }
  });
  if (idReport) schede.forEach((s) => s.scheda.append(pulsanteEsempio(idReport, s.numero, s.righe)));
  return box.filter((b) => b.childNodes.length);
}

function pulsanteEsempio(id, numero, righe) {
  const uscita = el("div", { className: "esempio", hidden: true });
  let pronto = false;
  const b = el("button", { className: "mostra", type: "button", textContent: "Mostra esempio" });
  b.onclick = () => {
    if (pronto) {
      uscita.hidden = !uscita.hidden;
      b.textContent = uscita.hidden ? "Mostra esempio" : "Nascondi esempio";
      return;
    }
    esegui(async () => {
      const { esempio } = await api({ azione: "esempio", id, numero, testoAzione: righe.join("\n") });
      uscita.replaceChildren(...esempioBoxes(esempio));
      uscita.hidden = false; pronto = true;
      b.textContent = "Nascondi esempio";
    }, "Preparo l'esempio, circa un minuto...");
  };
  return el("div", { className: "mostra-box" }, b, uscita);
}

// L'esempio: sezioni con titolo in maiuscolo; le righe "Etichetta: testo" hanno il pulsante Copia,
// titolo SEO e meta description mostrano anche quanti caratteri sono; il codice sta in un riquadro a parte.
const E_VOCE = /^([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ0-9' ()\/-]{1,40}):\s+(.+)$/;
const LIMITI = { "titolo seo": 60, "meta description": 155 };
const SENZA_COPIA = /^(DOVE MODIFICARLO|COME VERIFICARE|COM.È ORA)/;
function copiaBottone(fonte) {
  const b = el("button", { className: "copia", type: "button", textContent: "Copia" });
  b.onclick = async () => {
    try { await navigator.clipboard.writeText(fonte()); b.textContent = "Copiato"; } catch (e) { b.textContent = "Non riuscito"; }
    setTimeout(() => (b.textContent = "Copia"), 1500);
  };
  return b;
}
function esempioBoxes(testo) {
  const out = [];
  let sez = null, titolo = "", codice = null;
  const apri = (t) => {
    titolo = t; codice = null;
    sez = el("div", { className: "sezione" });
    if (t) sez.append(el("h4", { textContent: t }));
    out.push(sez);
  };
  apri("");
  testo.replace(/\r/g, "").split("\n").forEach((riga) => {
    const t = riga.trim();
    if (!t || /^```/.test(t)) return;
    if (E_TITOLO.test(t)) { apri(t); return; }
    if (/^DATI STRUTTURATI/.test(titolo) && (codice || /^[{[<]/.test(t))) {
      if (!codice) {
        const c = codice = el("pre", { className: "codice" });
        sez.append(c, copiaBottone(() => c.textContent));
      }
      codice.textContent += riga.replace(/\s+$/, "") + "\n";
      return;
    }
    const m = t.match(E_VOCE);
    if (!m) { sez.append(el("p", { textContent: t })); return; }
    const p = el("p", { className: "voce" }, el("strong", { textContent: m[1] + ": " }), m[2]);
    const limite = LIMITI[m[1].trim().toLowerCase()];
    if (limite) {
      p.append(el("span", { className: "conta" + (m[2].length > limite ? " troppo" : ""),
        textContent: `(${m[2].length} caratteri, massimo ${limite})` }));
    }
    if (!SENZA_COPIA.test(titolo)) p.append(copiaBottone(() => m[2]));
    sez.append(p);
  });
  return out.filter((b) => b.childNodes.length);
}

function caricamento(sito) {
  const input = el("input", { type: "file", multiple: true, accept: ".csv" });
  const vai = el("button", { textContent: "Analizza i file", onclick: () => esegui(async () => {
    const file = await Promise.all([...input.files].map(async (f) => ({ nome: f.name.replace(".csv", ""), testo: await f.text() })));
    if (!file.length) throw new Error("Scegli almeno un file CSV");
    dettaglio((await api({ azione: "genera", sito, file })).analisi);
  }, "Analizzo, circa un minuto...") });
  return el("div", { className: "box" }, el("h3", { textContent: "Carica i file della settimana" }),
    el("p", { className: "nota", textContent: "Seleziona insieme tutti i CSV di Analytics e di Search Console dello stesso periodo." }), input, vai);
}
function dettaglio(a, sito = a.sito) {
  tema(true);
  vista.replaceChildren(el("h2", { textContent: a ? `${sito}, ${data(a.creato)}` : sito }), caricamento(sito),
    ...(a ? [...analisiBoxes(a.testo, a.id), ...grafici(a.dati.file).map(disegno)] : []));
  scrollTo(0, 0);
}
const home = () => esegui(async () => {
  tema(false);
  const { siti } = await api({ azione: "riepilogo", siti: SITI });
  $("#login").hidden = true; $("nav").hidden = false;
  vista.replaceChildren(el("div", { className: "sedi" }, ...siti.map((s, i) => {
    const b = el("button", { className: "sede", onclick: () => dettaglio(s.analisi, s.nome) },
      el("div", {}, el("h2", { textContent: s.nome }),
        el("p", { textContent: s.analisi ? "Ultima analisi: " + data(s.analisi.creato) : "Nessuna analisi: carica i primi file" })),
      el("span", { className: "apri", textContent: s.analisi ? "Apri" : "Inizia" }));
    b.style.setProperty("--colore", COLORI_SITI[i % COLORI_SITI.length]);
    return b;
  })));
});
const archivio = () => esegui(async () => {
  tema(true);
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
