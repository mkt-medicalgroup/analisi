/* Sciame di punti: una nuvola fitta al centro che si dirada verso i bordi,
   con una rete di punti piu' grandi collegati tra loro.
   Tutto orbita in forma ellittica e si illumina (fascio che gira + lampi).
   Per cambiare i colori modifica l'elenco COLORI (colore e peso). */
(function () {
  var canvas = document.getElementById('rete');
  var ctx = canvas.getContext('2d');
  var TAU = Math.PI * 2;

  var COLORI = [
    { hex: '#aacf38', peso: 38 },  // lime
    { hex: '#d5e3b7', peso: 24 },  // verde chiaro
    { hex: '#2aa7ff', peso: 16 },  // azzurro
    { hex: '#3d5afe', peso: 10 },  // blu
    { hex: '#e0359b', peso: 12 }   // fucsia
  ];

  COLORI.forEach(function (c) {
    c.r = parseInt(c.hex.slice(1, 3), 16);
    c.g = parseInt(c.hex.slice(3, 5), 16);
    c.b = parseInt(c.hex.slice(5, 7), 16);
    // alone luminoso pre-disegnato, per non rallentare l'animazione
    var s = document.createElement('canvas');
    s.width = s.height = 64;
    var sc = s.getContext('2d');
    var g = sc.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',1)');
    g.addColorStop(0.25, 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',0.35)');
    g.addColorStop(1, 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',0)');
    sc.fillStyle = g;
    sc.fillRect(0, 0, 64, 64);
    c.alone = s;
  });

  function coloreCasuale() {
    var tot = COLORI.reduce(function (a, c) { return a + c.peso; }, 0);
    var x = Math.random() * tot;
    for (var i = 0; i < COLORI.length; i++) {
      x -= COLORI[i].peso;
      if (x <= 0) return i;
    }
    return 0;
  }

  // numero casuale con distribuzione a campana: tanti valori vicino a 0, pochi lontani
  function campana() {
    var u = 0, v = 0;
    while (!u) u = Math.random();
    while (!v) v = Math.random();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
  }

  var W = 0, H = 0, maxD = 60;
  var gruppi = [];   // i punti dello sciame, divisi per colore
  var hubs = [];     // i punti grandi collegati tra loro
  var ridotto = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  function nuovo(a, r, hub) {
    return {
      a: a,                                       // angolo sull'ellisse
      r: r,                                       // distanza dal centro (0-1)
      v: 0.05 + (1 - Math.min(r, 1)) * 0.12,      // il centro gira piu' veloce dei bordi
      fx: Math.random() * TAU, fy: Math.random() * TAU,
      dx: 3 + Math.random() * 7,                  // quanto "vibra" il punto
      base: hub ? 1.8 + Math.random() * 0.9 : 0.55 + Math.random() * 0.75,
      alpha: hub ? 0.9 : 0.4 + Math.random() * 0.45,
      tw: hub || Math.random() < 0.12,            // solo alcuni punti lampeggiano da soli
      lampi: 0.35 + Math.random() * 1.0,
      ph: Math.random() * TAU,
      ci: coloreCasuale(),
      hub: hub,
      x: 0, y: 0, lum: 0
    };
  }

  function prepara() {
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = canvas.clientWidth;
    H = canvas.clientHeight;
    if (!W || !H) return;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    var n = Math.max(650, Math.min(2400, Math.round(W * H / 190)));
    var nh = Math.max(36, Math.min(80, Math.round(W * H / 5200)));
    maxD = Math.max(50, Math.min(W, H) * 0.2);

    gruppi = COLORI.map(function () { return []; });
    hubs = [];
    var i, p;
    for (i = 0; i < n; i++) {
      var gx = campana(), gy = campana();
      var r = Math.sqrt(gx * gx + gy * gy) * 0.36;
      if (r > 1.05) { i--; continue; }
      p = nuovo(Math.atan2(gy, gx), r, false);
      gruppi[p.ci].push(p);
    }
    for (i = 0; i < nh; i++) {
      hubs.push(nuovo(Math.random() * TAU, Math.sqrt(Math.random()) * 0.95, true));
    }
  }

  function disegna(t) {
    if (!W || !H) return;   // tela nascosta (tema chiaro): non si disegna
    ctx.clearRect(0, 0, W, H);
    var respiro = 1 + 0.02 * Math.sin(t * 0.5);
    var cx = W / 2, cy = H / 2;
    var rx = W * 0.46 * respiro, ry = H * 0.44 * respiro;
    var raggio = t * 0.55; // angolo del fascio di luce che gira attorno all'ellisse
    var k, i, j, p, q;

    function aggiorna(p) {
      var ang = p.a + t * p.v;
      p.x = cx + rx * p.r * Math.cos(ang) + Math.sin(t * 0.7 + p.fx) * p.dx;
      p.y = cy + ry * p.r * Math.sin(ang) + Math.cos(t * 0.6 + p.fy) * p.dx * 0.8;
      var d = (((ang - raggio) % TAU) + TAU) % TAU;
      if (d > Math.PI) d -= TAU;
      var fascio = Math.exp(-(d * d) / (2 * 0.3 * 0.3));
      var lampo = p.tw ? Math.pow(Math.max(0, Math.sin(t * p.lampi + p.ph)), 40) : 0;
      p.lum = Math.min(1, fascio * 0.85 + lampo * 0.95);
    }

    for (k = 0; k < gruppi.length; k++) {
      for (i = 0; i < gruppi[k].length; i++) aggiorna(gruppi[k][i]);
    }
    for (i = 0; i < hubs.length; i++) aggiorna(hubs[i]);

    // collegamenti tra i punti grandi vicini: piu' luminosi quando i due estremi sono accesi
    ctx.globalCompositeOperation = 'lighter';
    for (i = 0; i < hubs.length; i++) {
      p = hubs[i];
      var cp = COLORI[p.ci];
      for (j = i + 1; j < hubs.length; j++) {
        q = hubs[j];
        var dx = p.x - q.x, dy = p.y - q.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < maxD) {
          var vic = 1 - dist / maxD;
          var luce = (p.lum + q.lum) / 2;
          var alpha = vic * (0.07 + 0.55 * luce);
          ctx.strokeStyle = 'rgba(' + cp.r + ',' + cp.g + ',' + cp.b + ',' + alpha.toFixed(3) + ')';
          ctx.lineWidth = 0.6 + luce * 0.9;
          ctx.beginPath();
          ctx.moveTo(p.x, p.y);
          ctx.lineTo(q.x, q.y);
          ctx.stroke();
        }
      }
    }

    // punti dello sciame (un colore alla volta) e punti grandi
    ctx.globalCompositeOperation = 'source-over';
    for (k = 0; k < gruppi.length; k++) {
      ctx.fillStyle = COLORI[k].hex;
      for (i = 0; i < gruppi[k].length; i++) {
        p = gruppi[k][i];
        ctx.globalAlpha = p.alpha + (1 - p.alpha) * p.lum;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.base * (1 + p.lum * 0.8), 0, TAU);
        ctx.fill();
      }
    }
    for (i = 0; i < hubs.length; i++) {
      p = hubs[i];
      ctx.fillStyle = COLORI[p.ci].hex;
      ctx.globalAlpha = p.alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.base * (1 + p.lum * 0.6), 0, TAU);
      ctx.fill();
    }

    // aloni luminosi sui punti accesi
    ctx.globalCompositeOperation = 'lighter';
    for (k = 0; k < gruppi.length; k++) {
      for (i = 0; i < gruppi[k].length; i++) {
        p = gruppi[k][i];
        if (p.lum > 0.35) {
          var h = p.base * 7;
          ctx.globalAlpha = Math.min(1, p.lum * 0.6);
          ctx.drawImage(COLORI[k].alone, p.x - h, p.y - h, h * 2, h * 2);
        }
      }
    }
    for (i = 0; i < hubs.length; i++) {
      p = hubs[i];
      var hh = p.base * (6 + p.lum * 6);
      ctx.globalAlpha = Math.min(1, 0.25 + p.lum * 0.75);
      ctx.drawImage(COLORI[p.ci].alone, p.x - hh, p.y - hh, hh * 2, hh * 2);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  var inizio = performance.now();
  function ciclo(ora) {
    disegna((ora - inizio) / 1000);
    requestAnimationFrame(ciclo);
  }

  function avvia() {
    prepara();
    if (!W || !H) return;
    if (ridotto) disegna(1.3);   // chi preferisce meno movimento vede un'immagine ferma
  }

  avvia();
  if (!ridotto) requestAnimationFrame(ciclo);

  if (window.ResizeObserver) {
    new ResizeObserver(avvia).observe(canvas);
  } else {
    window.addEventListener('resize', avvia);
  }
})();
