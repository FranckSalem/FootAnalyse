/* Foot Analyse — moteur de prévision v2
 * Forces d'attaque et de défense tirées de la forme récente (domicile / extérieur),
 * confrontations directes ramenées vers la moyenne, part des buts par mi-temps,
 * correction Dixon-Coles des petits scores, mélange avec les cotes sans marge.
 * Les réglages par défaut (PARAMS) viennent d'un test sur des dizaines de milliers
 * de matchs réels : voir backtest/ dans le dépôt.
 */
(function (root) {
  "use strict";

  var PARAMS = {
    decay: 0.97,      // poids d'un match par rapport au suivant plus récent (forme)
    kAtt: 15,         // matchs « fictifs » à la moyenne ajoutés à l'attaque
    kDef: 20,         // … et à la défense
    h2hDecay: 1,  // poids des confrontations, du plus récent au plus ancien
    kH2H: 25,        // force du retour vers la moyenne pour les confrontations
    kHalf: 400,       // force du retour vers la moyenne pour la part de buts en 1re MT
    rho: 0.06,       // Dixon-Coles, match entier (moins de nuls 0-0 et 1-1)
    rhoHalf: 0.03,  // Dixon-Coles, par mi-temps
    gamma: 1.5,        // accentuation de l'écart de force entre les deux équipes
    tau: 0.4,          // part du niveau de buts des équipes gardée (le reste revient à la moyenne)
    wMarket: 0.65,   // poids des cotes quand elles sont connues
    nMarket: 4,      // nombre de matchs pour que le modèle pèse la moitié de son poids maximal
    maxGoals: 10
  };

  /* Profils de championnat : buts par match à domicile / à l'extérieur, part des buts en 1re MT */
  var LEAGUES = {
    general: { name: "Général (moyenne du football)", home: 1.50, away: 1.18, h1: 0.445 },
    low:     { name: "Championnat avec peu de buts", home: 1.30, away: 0.92, h1: 0.44 },
    high:    { name: "Championnat avec beaucoup de buts", home: 1.75, away: 1.40, h1: 0.45 }
  };

  var MARKET_KEYS = ["1", "N", "2", "1N", "12", "N2", "o15", "o25", "u25", "o35", "btts", "bt1", "bt2",
    "h1o05", "h2o05", "h1o15", "h2o15", "more1", "more2", "eq"];

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function isNum(x) { return typeof x === "number" && isFinite(x); }

  function poisVec(l, n) {
    var v = new Array(n + 1), p = Math.exp(-l);
    v[0] = p;
    for (var k = 1; k <= n; k++) { p *= l / k; v[k] = p; }
    return v;
  }

  /* Matrice des scores avec la correction de Dixon et Coles (0-0, 1-0, 0-1, 1-1) */
  function dcMatrix(la, lb, rho, n) {
    var pa = poisVec(la, n), pb = poisVec(lb, n), m = [], s = 0;
    for (var i = 0; i <= n; i++) {
      var row = new Array(n + 1);
      for (var j = 0; j <= n; j++) {
        var t = 1;
        if (i === 0 && j === 0) t = 1 - la * lb * rho;
        else if (i === 0 && j === 1) t = 1 + la * rho;
        else if (i === 1 && j === 0) t = 1 + lb * rho;
        else if (i === 1 && j === 1) t = 1 - rho;
        var p = pa[i] * pb[j] * Math.max(t, 0);
        row[j] = p; s += p;
      }
      m.push(row);
    }
    for (i = 0; i <= n; i++) for (j = 0; j <= n; j++) m[i][j] /= s;
    return m;
  }

  function totals(m) {
    var n = m.length - 1, t = new Array(2 * n + 1).fill(0);
    for (var i = 0; i <= n; i++) for (var j = 0; j <= n; j++) t[i + j] += m[i][j];
    return t;
  }

  /* Toutes les issues à partir des buts attendus de chaque équipe et de chaque mi-temps */
  function marketsFrom(lam, P) {
    P = P || PARAMS;
    var n = P.maxGoals;
    var ft = dcMatrix(lam.A, lam.B, P.rho, n);
    var h1 = dcMatrix(lam.A1, lam.B1, P.rhoHalf, n);
    var h2 = dcMatrix(lam.A2, lam.B2, P.rhoHalf, n);
    var p1 = 0, pN = 0, p2 = 0, btts = 0, i, j;
    for (i = 0; i <= n; i++) for (j = 0; j <= n; j++) {
      var p = ft[i][j];
      if (i > j) p1 += p; else if (i < j) p2 += p; else pN += p;
      if (i > 0 && j > 0) btts += p;
    }
    var tf = totals(ft), t1 = totals(h1), t2 = totals(h2);
    var over = function (t, k) { var s = 0; for (var x = k + 1; x < t.length; x++) s += t[x]; return s; };
    var bt = function (m) { var s = 0; for (var a = 1; a <= n; a++) for (var b = 1; b <= n; b++) s += m[a][b]; return s; };
    var more1 = 0, more2 = 0, eq = 0;
    for (i = 0; i < t1.length; i++) for (j = 0; j < t2.length; j++) {
      var q = t1[i] * t2[j];
      if (i > j) more1 += q; else if (j > i) more2 += q; else eq += q;
    }
    var pr = {
      "1": p1, "N": pN, "2": p2, "1N": p1 + pN, "12": p1 + p2, "N2": pN + p2,
      o15: over(tf, 1), o25: over(tf, 2), u25: 1 - over(tf, 2), o35: over(tf, 3),
      btts: btts, bt1: bt(h1), bt2: bt(h2),
      h1o05: over(t1, 0), h2o05: over(t2, 0), h1o15: over(t1, 1), h2o15: over(t2, 1),
      more1: more1, more2: more2, eq: eq
    };
    var grid = [];
    for (i = 0; i <= n; i++) for (j = 0; j <= n; j++) grid.push({ i: i, j: j, p: ft[i][j] });
    return { probs: pr, grid: grid };
  }

  /* ---------- Cotes : retirer la marge (méthode « puissance ») ---------- */
  function devig(odds) {
    var inv = odds.map(function (o) { return 1 / o; });
    var sum = inv.reduce(function (a, b) { return a + b; }, 0);
    if (!(sum > 0)) return null;
    var lo = 0.5, hi = 3;
    for (var it = 0; it < 60; it++) {
      var k = (lo + hi) / 2, s = 0;
      for (var i = 0; i < inv.length; i++) s += Math.pow(inv[i], k);
      if (s > 1) lo = k; else hi = k;
    }
    var kk = (lo + hi) / 2;
    return { p: inv.map(function (x) { return Math.pow(x, kk); }), margin: sum - 1 };
  }

  function quick(h, a, rho) {
    var m = dcMatrix(h, a, rho, 10), r = [0, 0, 0, 0];
    for (var i = 0; i <= 10; i++) for (var j = 0; j <= 10; j++) {
      var p = m[i][j];
      if (i > j) r[0] += p; else if (i < j) r[2] += p; else r[1] += p;
      if (i + j > 2) r[3] += p;
    }
    return r;
  }

  /* Buts attendus qui reproduisent les probabilités sans marge des cotes */
  function fitMarket(q1, qN, q2, qO, mu, P) {
    P = P || PARAMS;
    var err = function (h, a) {
      var r = quick(h, a, P.rho);
      var e = (r[0] - q1) * (r[0] - q1) + (r[2] - q2) * (r[2] - q2) + 0.5 * (r[1] - qN) * (r[1] - qN);
      if (isNum(qO)) e += (r[3] - qO) * (r[3] - qO); else e += 0.004 * (h + a - 2 * mu) * (h + a - 2 * mu);
      return e;
    };
    var best = { h: 1.3, a: 1.1, e: Infinity };
    for (var h = 0.2; h <= 4.01; h += 0.2) for (var a = 0.2; a <= 4.01; a += 0.2) {
      var e = err(h, a); if (e < best.e) best = { h: h, a: a, e: e };
    }
    var step = 0.1;
    for (var it = 0; it < 80 && step > 0.002; it++) {
      var moved = false, dirs = [[step, 0], [-step, 0], [0, step], [0, -step]];
      for (var d = 0; d < 4; d++) {
        var hh = best.h + dirs[d][0], aa = best.a + dirs[d][1];
        if (hh < 0.05 || aa < 0.05) continue;
        var ee = err(hh, aa); if (ee < best.e) { best = { h: hh, a: aa, e: ee }; moved = true; }
      }
      if (!moved) step /= 2;
    }
    return best;
  }

  /* odds = {"1":..,"N":..,"2":..,o25:..,u25:..} (cotes décimales, du point de vue de l'équipe A) */
  function marketInfo(odds, mu, P) {
    if (!odds) return null;
    var o1 = +odds["1"], oN = +odds["N"], o2 = +odds["2"];
    if (!(o1 > 1 && oN > 1 && o2 > 1)) return null;
    var d = devig([o1, oN, o2]);
    var qO = NaN, oo = +odds.o25, ou = +odds.u25;
    if (oo > 1 && ou > 1) qO = devig([oo, ou]).p[0];
    else if (oo > 1) qO = Math.min(0.95, 1 / oo / 1.06);
    var f = fitMarket(d.p[0], d.p[1], d.p[2], qO, mu, P);
    return { q: { "1": d.p[0], "N": d.p[1], "2": d.p[2], o25: qO }, margin: d.margin, lA: f.h, lB: f.a };
  }

  /* ---------- Forme récente : forces d'attaque et de défense ---------- */
  // m = {venue:"H"|"A"|"N", ft:[pour,contre], ht:[pour,contre]|null}, du plus récent au plus ancien
  function teamStats(list, L, P) {
    var mu = (L.home + L.away) / 2, vh = L.home / mu, va = L.away / mu;
    var gf = 0, ga = 0, ef = 0, ea = 0, wsum = 0, w = 1;
    var hf = 0, hfTot = 0, hc = 0, hcTot = 0;
    for (var i = 0; i < list.length; i++) {
      var m = list[i];
      if (!m || !m.ft) continue;
      var vFor = m.venue === "H" ? vh : m.venue === "A" ? va : 1;
      var vAg = m.venue === "H" ? va : m.venue === "A" ? vh : 1;
      gf += w * m.ft[0]; ga += w * m.ft[1];
      ef += w * mu * vFor; ea += w * mu * vAg; wsum += w;
      if (m.ht && m.ht[0] <= m.ft[0] && m.ht[1] <= m.ft[1]) {
        hf += w * m.ht[0]; hfTot += w * m.ft[0];
        hc += w * m.ht[1]; hcTot += w * m.ft[1];
      }
      w *= P.decay;
    }
    return {
      n: list.length, w: wsum,
      att: (gf + P.kAtt * mu) / (ef + P.kAtt * mu),
      def: (ga + P.kDef * mu) / (ea + P.kDef * mu),
      sF: (hf + P.kHalf * L.h1) / (hfTot + P.kHalf),   // part des buts marqués en 1re MT
      sC: (hc + P.kHalf * L.h1) / (hcTot + P.kHalf),   // part des buts encaissés en 1re MT
      gfAvg: wsum ? gf / wsum : NaN, gaAvg: wsum ? ga / wsum : NaN
    };
  }

  /*
   * Prévision complète.
   * input = {
   *   venue: "A" | "B" | "N"           (qui reçoit)
   *   league: clé de LEAGUES ou {home, away, h1}
   *   formA, formB: listes teamStats (plus récent d'abord)
   *   h2h: [{venue:"A"|"B"|"N", ft:[a,b], ht:[a,b]|null}] plus récent d'abord
   *   odds: {"1","N","2",o25,u25} facultatif
   * }
   */
  function predict(input, P) {
    P = Object.assign({}, PARAMS, P || {});
    var L = typeof input.league === "object" && input.league ? input.league : (LEAGUES[input.league] || LEAGUES.general);
    var mu = (L.home + L.away) / 2, vh = L.home / mu, va = L.away / mu;
    var vA = input.venue === "A" ? vh : input.venue === "B" ? va : 1;
    var vB = input.venue === "B" ? vh : input.venue === "A" ? va : 1;
    var sa = teamStats(input.formA || [], L, P), sb = teamStats(input.formB || [], L, P);

    var lA = mu * sa.att * sb.def * vA, lB = mu * sb.att * sa.def * vB;

    // confrontations directes : écart entre buts marqués et buts attendus, fortement ramené vers 1
    var h2h = input.h2h || [], gA = 0, gB = 0, eA = 0, eB = 0, w = 1, wH = 0;
    for (var i = 0; i < h2h.length; i++) {
      var m = h2h[i]; if (!m || !m.ft) continue;
      var a = m.venue === "A" ? vh : m.venue === "B" ? va : 1, b = m.venue === "B" ? vh : m.venue === "A" ? va : 1;
      gA += w * m.ft[0]; gB += w * m.ft[1];
      eA += w * mu * sa.att * sb.def * a; eB += w * mu * sb.att * sa.def * b;
      wH += w; w *= P.h2hDecay;
    }
    var fA = (gA + P.kH2H * mu) / (eA + P.kH2H * mu), fB = (gB + P.kH2H * mu) / (eB + P.kH2H * mu);
    // Séparation « niveau de buts » / « écart de force » : le niveau est ramené vers la moyenne (tau),
    // l'écart de force est accentué (gamma), deux réglages issus du test sur matchs réels.
    var sA = sa.att * sb.def * fA, sB = sb.att * sa.def * fB;
    var level = Math.pow(Math.sqrt(sA * sB), P.tau), q = Math.pow(sA / sB, P.gamma / 2);
    lA = clamp(mu * vA * level * q, 0.08, 5); lB = clamp(mu * vB * level / q, 0.08, 5);

    // ajustements de contexte (absences, motivation, fatigue) saisis par l'utilisateur
    var adj = input.adjust || {}, aA = adj.A || {}, aB = adj.B || {};
    var mul = function (x) { return isNum(x) && x > 0 ? x : 1; };
    lA = clamp(lA * mul(aA.att) * mul(aB.def), 0.08, 5); lB = clamp(lB * mul(aB.att) * mul(aA.def), 0.08, 5);

    var shA = clamp(sa.sF + sb.sC - L.h1, 0.25, 0.65), shB = clamp(sb.sF + sa.sC - L.h1, 0.25, 0.65);
    var lamModel = { A: lA, B: lB, A1: lA * shA, B1: lB * shB, A2: lA * (1 - shA), B2: lB * (1 - shB) };
    var model = marketsFrom(lamModel, P);

    var nEff = sa.w + sb.w + 0.5 * wH;
    var mk = marketInfo(input.odds, mu, P), market = null, final = model, lam = lamModel, wM = 0;
    if (mk) {
      var lamMk = { A: mk.lA, B: mk.lB, A1: mk.lA * shA, B1: mk.lB * shB, A2: mk.lA * (1 - shA), B2: mk.lB * (1 - shB) };
      market = marketsFrom(lamMk, P);
      // le modèle pèse plus quand il a beaucoup de matchs, sans jamais dépasser (1 - wMarket)
      var wModel = (1 - P.wMarket) * nEff / (nEff + P.nMarket);
      wM = 1 - wModel;
      var g = function (x, y) { return Math.exp(wM * Math.log(x) + (1 - wM) * Math.log(y)); };
      lam = { A: g(mk.lA, lA), B: g(mk.lB, lB) };
      lam.A1 = lam.A * shA; lam.B1 = lam.B * shB; lam.A2 = lam.A * (1 - shA); lam.B2 = lam.B * (1 - shB);
      final = marketsFrom(lam, P);
    }
    var level = mk ? (nEff >= 6 ? "high" : "medium") : nEff >= 12 ? "high" : nEff >= 6 ? "medium" : "low";
    return {
      lambda: lam, lambdaModel: lamModel,
      probs: final.probs, grid: final.grid,
      model: model.probs, market: market ? market.probs : null,
      marketRaw: mk ? mk.q : null, margin: mk ? mk.margin : NaN, wMarket: wM,
      ratings: { attA: sa.att, defA: sa.def, attB: sb.att, defB: sb.def, h2hA: fA, h2hB: fB, shareA: shA, shareB: shB },
      formA: sa, formB: sb, nH2H: h2h.length, nEff: nEff, confidence: level, league: L
    };
  }

  /* ---------- En direct : probabilités à partir de la minute et du score actuel ---------- */
  function live(lam, minute, score) {
    var m = clamp(+minute || 0, 0, 90), a0 = +score[0] || 0, b0 = +score[1] || 0;
    var rA = m < 45 ? lam.A1 * (45 - m) / 45 + lam.A2 : lam.A2 * (90 - m) / 45;
    var rB = m < 45 ? lam.B1 * (45 - m) / 45 + lam.B2 : lam.B2 * (90 - m) / 45;
    rA = Math.max(rA, 1e-6); rB = Math.max(rB, 1e-6);
    var n = 10, pa = poisVec(rA, n), pb = poisVec(rB, n);
    var r = { "1": 0, "N": 0, "2": 0, o15: 0, o25: 0, o35: 0, btts: 0 }, grid = [];
    for (var i = 0; i <= n; i++) for (var j = 0; j <= n; j++) {
      var p = pa[i] * pb[j], A = a0 + i, B = b0 + j;
      if (A > B) r["1"] += p; else if (A < B) r["2"] += p; else r.N += p;
      if (A + B > 1) r.o15 += p; if (A + B > 2) r.o25 += p; if (A + B > 3) r.o35 += p;
      if (A > 0 && B > 0) r.btts += p;
      if (i <= 4 && j <= 4) grid.push({ i: A, j: B, p: p });
    }
    var tot = rA + rB, anyGoal = 1 - Math.exp(-tot);
    r.goal = anyGoal; r.nextA = anyGoal * rA / tot; r.nextB = anyGoal * rB / tot; r.none = 1 - anyGoal;
    return { probs: r, remA: rA, remB: rB, grid: grid.sort(function (x, y) { return y.p - x.p; }) };
  }

  /* ---------- Lecture des lignes de forme : « D 2-1 (1-0) », « E 0-2 (0-1) », « N 1-1 » ---------- */
  function parseFormLine(s) {
    var t = String(s || "").trim(); if (!t) return null;
    var v = "N", mv = t.match(/^\s*(dom|d|h|ext|e|a|n|neutre)\b\.?/i) || t.match(/\b(dom|d|h|ext|e|a|n|neutre)\.?\s*$/i);
    if (mv) { var c = mv[1].toLowerCase(); v = (c === "d" || c === "dom" || c === "h") ? "H" : (c === "e" || c === "ext" || c === "a") ? "A" : "N"; }
    var sc = t.match(/(\d{1,2})\s*[-:–]\s*(\d{1,2})(?:\s*\(\s*(\d{1,2})\s*[-:–]\s*(\d{1,2})\s*\))?/);
    if (!sc) return null;
    var ft = [+sc[1], +sc[2]], ht = sc[3] != null ? [+sc[3], +sc[4]] : null;
    if (ht && (ht[0] > ft[0] || ht[1] > ft[1])) ht = null;
    return { venue: v, ft: ft, ht: ht };
  }
  function parseForm(text) {
    return String(text || "").split(/\r?\n/).map(parseFormLine).filter(Boolean);
  }

  var api = {
    PARAMS: PARAMS, LEAGUES: LEAGUES, MARKET_KEYS: MARKET_KEYS,
    predict: predict, live: live, marketsFrom: marketsFrom, dcMatrix: dcMatrix, devig: devig, marketInfo: marketInfo,
    teamStats: teamStats, parseForm: parseForm, parseFormLine: parseFormLine
  };
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.FootEngine = api;
})(typeof window !== "undefined" ? window : this);
