// Lecture déterministe des factures fournisseurs à partir de la couche texte
// d'un PDF (cahier §4 P2 « Lire la couche texte des PDF avant l'IA », tâche 13).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Entrée : les éléments de texte des pages, tels que pdf.js les donne
// (`[[{ str, x, y, w, h }]]`, une liste par page ; voir `pdfFileToTextItems`).
// Sortie : un résultat de la MÊME forme que celui de l'IA (edge function
// analyse-facture), pour que la suite du rapprochement ne change pas.
//
// Règle d'or : en cas de doute, on ne lit pas. Chaque lecteur refait les
// totaux imprimés à partir de ce qu'il a lu (contrôles propres au fournisseur),
// puis le contrôle commun exige Σ BL + frais = Total HT à la tolérance du
// fournisseur. Au moindre écart, aucun résultat : l'IA reprend la main.
//
// Lecteurs écrits à partir de factures réelles reçues à la boîte compta et
// vérifiés sur elles (session du 30/11/2026). Les tests du dépôt n'utilisent
// que des factures inventées de même format (données fictives) :
// tests/fixtures/factures-texte/facturesFictives.mjs.

// ─── Reconstitution des lignes ─────────────────────────────────────────────

// Regroupe les éléments de même hauteur (± toleranceY points) en lignes, de
// haut en bas, page après page. Chaque ligne garde ses cellules (un élément
// pdf.js = une cellule ; deux éléments collés forment une seule cellule) avec
// leur position, pour lire les tableaux de pied de facture colonne par colonne.
// Renvoie [{ page, y, texte, cellules: [{ t, x, w }] }].
export function lignesDepuisItems(pages, { toleranceY = 2 } = {}) {
  const sortie = [];
  (pages || []).forEach((items, iPage) => {
    const utiles = (items || []).filter(it => it && typeof it.str === "string" && it.str.trim() !== ""
      && isFinite(it.x) && isFinite(it.y));
    const tries = [...utiles].sort((a, b) => (b.y - a.y) || (a.x - b.x));
    const groupes = [];
    for (const it of tries) {
      const dernier = groupes[groupes.length - 1];
      if (dernier && Math.abs(dernier.y - it.y) <= toleranceY) dernier.items.push(it);
      else groupes.push({ y: it.y, items: [it] });
    }
    for (const g of groupes) {
      const cellules = [];
      for (const it of g.items.sort((a, b) => a.x - b.x)) {
        const t = it.str.replace(/\s+/g, " ").trim();
        const prec = cellules[cellules.length - 1];
        const hauteur = Math.max(1, Math.abs(it.h || 8));
        if (prec && it.x - (prec.x + prec.w) <= hauteur * 0.15 && it.x >= prec.x) {
          prec.t += t; prec.w = Math.max(prec.w, it.x + (it.w || 0) - prec.x);
        } else {
          cellules.push({ t, x: it.x, w: it.w || 0 });
        }
      }
      sortie.push({ page: iPage + 1, y: g.y, cellules, texte: cellules.map(c => c.t).join(" ") });
    }
  });
  return sortie;
}

export function texteDesLignes(lignes) {
  return (lignes || []).map(l => l.texte).join("\n");
}

// ─── Outils ────────────────────────────────────────────────────────────────

const arrondi = (n) => Math.round(n * 100) / 100;
const egal = (a, b, tol = 0.011) => typeof a === "number" && typeof b === "number" && Math.abs(a - b) <= tol;

// "6 619,44" / "1.234,56" / "200.29" / ".09" / "-4,20" → nombre (2 décimales), sinon null.
export function nombreFr(s) {
  if (s == null) return null;
  let t = String(s).replace(/[\s  €]/g, "");
  const neg = /^-|-$/.test(t);
  t = t.replace(/^-|-$/g, "");
  if (/^\d{1,3}(\.\d{3})+,\d+$/.test(t)) t = t.replace(/\./g, "").replace(",", ".");
  else t = t.replace(",", ".");
  if (/^\.\d+$/.test(t)) t = `0${t}`;
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const n = arrondi(Number(t));
  return neg ? -n : n;
}

// "31.10.2026" / "31/10/2026" / "31-10-2026" / "16.10.26" → "2026-10-31"
export function dateIso(s) {
  const m = String(s || "").match(/(\d{1,2})[./-](\d{1,2})[./-](\d{4}|\d{2})(?!\d)/);
  if (!m) return null;
  let [, j, mo, a] = m;
  if (a.length === 2) a = `20${a}`;
  const jj = Number(j), mm = Number(mo);
  if (jj < 1 || jj > 31 || mm < 1 || mm > 12) return null;
  return `${a}-${String(mm).padStart(2, "0")}-${String(jj).padStart(2, "0")}`;
}

// Montant imprimé à la française, milliers séparés par une espace : 6 619,44.
const MONTANT_VIRGULE = String.raw`\d{1,3}(?: \d{3})*,\d{2}`;
// Montant imprimé avec un point décimal (Partedis, Cromology) : 241.15, .09.
const MONTANT_POINT = String.raw`(?:\d{1,3}(?: \d{3})*|\d*)\.\d{2}`;

// N° de TVA intracommunautaires FR présents dans le texte, sans le nôtre.
export const TVA_PROFERO = "FR52921024584";
export function tvasDuTexte(texte) {
  const vus = new Set();
  const re = /\bFR ?([0-9A-Z]{2}) ?(\d{3}) ?(\d{3}) ?(\d{3})(?![\d])/g;
  let m;
  while ((m = re.exec(String(texte || ""))) !== null) {
    const tva = `FR${m[1]}${m[2]}${m[3]}${m[4]}`;
    if (tva !== TVA_PROFERO) vus.add(tva);
  }
  return [...vus];
}

// Cellule la plus proche (par le centre) parmi des en-têtes de colonnes.
function colonneProche(cellule, entetes) {
  const c = cellule.x + cellule.w / 2;
  let meilleure = null, dMin = Infinity;
  for (const e of entetes) {
    const d = Math.abs(c - (e.x + e.w / 2));
    if (d < dMin) { dMin = d; meilleure = e; }
  }
  return meilleure;
}

function modeReglement(texte) {
  const t = String(texte || "").toLowerCase();
  if (/lettre de change|lcr/.test(t)) return "LCR";
  if (/traite/.test(t)) return "traite";
  if (/virement/.test(t)) return "virement";
  if (/comptant/.test(t)) return "comptant";
  return null;
}

// ─── REXEL ─────────────────────────────────────────────────────────────────
// Blocs « Votre commande : … / Notre Réf: … du … / Notre BL n° … expédié le … /
// lignes / Sous total HT BL <n°> <montant> » ; pied : tableau Code T.V.A.,
// Total H.T. hors D.E.E.E, D.E.E.E, Total H.T., P.F.A, NET H.T., Taux, T.V.A.
function lireRexel(lignes) {
  const texte = texteDesLignes(lignes);
  const numero = texte.match(/FACTURE N° ?(\d{6,})/)?.[1];
  const date = dateIso(texte.match(/^Le (\d{2}\/\d{2}\/\d{4})/m)?.[1]);
  if (!numero || !date) return null;

  const bls = [];
  let ref = null, cmd = null, ouvert = null;
  const reNotreBl = /^Notre BL n° ?(\S+) expédié le (\d{2}\/\d{2}\/\d{4})$/;
  const reSousTotal = new RegExp(String.raw`^Sous total HT BL (\S+) (${MONTANT_VIRGULE})$`);
  for (const l of lignes) {
    const t = l.texte;
    let m;
    if ((m = t.match(/^Votre commande : ?(.*)$/))) { ref = m[1].trim() || null; continue; }
    if ((m = t.match(/^Chantier n° ?(.+)$/))) { if (ref) ref = `${ref} Chantier n° ${m[1].trim()}`; else ref = `Chantier n° ${m[1].trim()}`; if (ouvert) ouvert.reference_client = ref; continue; }
    if ((m = t.match(/^Notre Réf: ?(\d+) du \d{2}\/\d{2}\/\d{4}$/))) { cmd = m[1]; continue; }
    if (/^Sous total commande /.test(t)) { ref = null; cmd = null; continue; }
    if ((m = t.match(reNotreBl))) {
      if (ouvert) return null; // BL précédent jamais refermé : format inattendu
      ouvert = { bl_numero: m[1], numero_livraison: null, commande_numero: cmd, date_livraison: dateIso(m[2]), reference_client: ref, montant_ht: null };
      continue;
    }
    if ((m = t.match(reSousTotal))) {
      if (!ouvert || ouvert.bl_numero !== m[1]) return null;
      ouvert.montant_ht = nombreFr(m[2]);
      bls.push(ouvert); ouvert = null;
      continue;
    }
    if (/^Sous total HT BL/.test(t) || /^Notre BL n°/.test(t)) return null; // forme non reconnue
  }
  if (ouvert || !bls.length) return null;
  if (new Set(bls.map(b => b.bl_numero)).size !== bls.length) return null;

  // Pied de facture, lu colonne par colonne.
  const iEntete = lignes.findIndex(l => l.cellules[0]?.t === "Code" && l.cellules.some(c => c.t === "P.F.A") && l.cellules.some(c => c.t === "NET H.T."));
  if (iEntete < 0) return null;
  const entetes = lignes[iEntete].cellules.slice(0, 8);
  const noms = ["code", "hors_deee", "deee", "total_ht", "pfa", "net_ht", "taux", "tva"];
  const attendus = ["Code", "Total H.T. hors", "Total H.T.", "Total H.T.", "P.F.A", "NET H.T.", "Taux de T.V.A.", "Total"];
  if (entetes.length !== 8 || entetes.some((e, i) => e.t !== attendus[i])) return null;
  const limite = entetes[7].x + entetes[7].w + 40; // à droite : encadré « Total NET H.T. »
  const sommes = Object.fromEntries(noms.map(n => [n, 0]));
  let nbLignesTva = 0;
  for (const l of lignes.slice(iEntete + 1, iEntete + 8)) {
    const cellules = l.cellules.filter(c => c.x < limite);
    if (!cellules.length || !/^\d{1,2}$/.test(cellules[0].t)) continue;
    nbLignesTva++;
    for (const c of cellules.slice(1)) {
      const v = nombreFr(c.t);
      if (v == null) return null;
      const col = noms[entetes.indexOf(colonneProche(c, entetes))];
      if (col === "code" || col === "taux") continue;
      sommes[col] = arrondi(sommes[col] + v);
    }
  }
  if (!nbLignesTva) return null;
  const sommeBl = arrondi(bls.reduce((s, b) => s + b.montant_ht, 0));
  // Contrôles : Σ sous-totaux BL = Total H.T. ; hors DEEE + DEEE = Total H.T. ;
  // Total H.T. + P.F.A = NET H.T. ; NET H.T. imprimé aussi dans l'encadré.
  if (!egal(sommeBl, sommes.total_ht)) return null;
  if (!egal(arrondi(sommes.hors_deee + sommes.deee), sommes.total_ht)) return null;
  if (!egal(arrondi(sommes.total_ht + sommes.pfa), sommes.net_ht)) return null;
  const encadre = texte.match(new RegExp(String.raw`Total NET H\.T\. (${MONTANT_VIRGULE}) €`))?.[1];
  if (!egal(nombreFr(encadre), sommes.net_ht)) return null;
  const ttc = arrondi(sommes.net_ht + sommes.tva);
  const ttcImprime = nombreFr(texte.match(new RegExp(String.raw`(${MONTANT_VIRGULE}) €\s*\nNET T\.T\.C\.`))?.[1]);
  if (ttcImprime != null && !egal(ttcImprime, ttc)) return null;

  return {
    fournisseur: "REXEL France",
    numero,
    date_facture: date,
    periode: date.slice(0, 7),
    date_echeance: dateIso(texte.match(/Échéance : ?(\d{2}\/\d{2}\/\d{4})/)?.[1]),
    mode_reglement: /Paiement au comptant/.test(texte) ? "comptant" : modeReglement(texte.match(/Réglement : ?(.+)$/m)?.[1]),
    // Facture comptant à l'unité (série 4900681xx) : elle tient lieu de BL
    // (tâche 14, voir factureUnitaire.mjs).
    tient_lieu_de_bl: /Tient lieu de bon de livraison/i.test(texte),
    montant_ht: sommes.net_ht,
    montant_tva: sommes.tva,
    montant_ttc: ttc,
    bls,
    frais: sommes.pfa ? [{ libelle: "P.F.A.", montant_ht: sommes.pfa }] : [],
    incertitudes: [],
  };
}

// ─── PARTEDIS ──────────────────────────────────────────────────────────────
// Une facture = une livraison : « Cde No … Livraison No … du jj.mm.aa V/ref
// client : … » ; « SOUS-TOTAL ---- x » ; cases Part. frais port / Frais
// facturation / Energ. / Eco Taxe - Mobilier (pour information, déjà dans les
// lignes) / Escompte ; « TOTAL HORS TAXE x ». Contrôle : sous-total + port +
// frais facturation + énergie = total HT. Montant du BL = total HT − frais de
// facturation (tâche 0.8, cahier §4 P2).
function lirePartedis(lignes) {
  const texte = texteDesLignes(lignes);
  const tete = texte.match(/^Facture (\d{7}) (\d+)\/? du (\d{2}\.\d{2}\.\d{4})$/m);
  if (!tete) return null;
  const livraisons = new Map();
  const reCde = /^Cde No (\d+) Livraison No (\d+) du (\d{2}\.\d{2}\.\d{2,4})(?: V\/ref client : ?(.*))?$/;
  for (const l of lignes) {
    const m = l.texte.match(reCde);
    if (m) livraisons.set(m[2], { commande: m[1], date: dateIso(m[3]), ref: (m[4] || "").trim() || null });
    else if (/Livraison No/.test(l.texte)) return null;
  }
  if (livraisons.size !== 1) return null;
  const [[livraison, info]] = [...livraisons.entries()];

  const sousTotaux = [...texte.matchAll(new RegExp(String.raw`^SOUS-TOTAL -* ?(${MONTANT_POINT})$`, "gm"))].map(m => nombreFr(m[1]));
  const totaux = [...new Set([...texte.matchAll(new RegExp(String.raw`^TOTAL HORS TAXE (${MONTANT_POINT})$`, "gm"))].map(m => nombreFr(m[1])))];
  const ttcs = [...new Set([...texte.matchAll(new RegExp(String.raw`^TOTAL T\.T\.C EUR (${MONTANT_POINT})$`, "gm"))].map(m => nombreFr(m[1])))];
  const tvas = [...new Set([...texte.matchAll(new RegExp(String.raw`^T\.V\.A % (\d+\.\d{2}) (${MONTANT_POINT})$`, "gm"))].map(m => `${m[1]}|${m[2]}`))];
  if (sousTotaux.length !== 1 || totaux.length !== 1 || ttcs.length !== 1 || tvas.length !== 1) return null;
  const [sousTotal] = sousTotaux, [total] = totaux, [ttc] = ttcs;
  const [taux, tva] = tvas[0].split("|").map(nombreFr);

  // Cases du pied (répétées à chaque page : toutes doivent être identiques).
  const NOMS = { "Part. frais port": "port", "Frais facturation": "facturation", "Energ.": "energie", "Eco Taxe - Mobilier": "eco", "Escompte": "escompte" };
  const lectures = [];
  lignes.forEach((l, i) => {
    if (!l.cellules.some(c => c.t === "Frais facturation")) return;
    const entetes = l.cellules.filter(c => NOMS[c.t]);
    if (entetes.length !== 5) { lectures.push(null); return; }
    const cases = { port: 0, facturation: 0, energie: 0, eco: 0, escompte: 0 };
    const limite = Math.max(...entetes.map(e => e.x + e.w)) + 10;
    for (const suivante of lignes.slice(i + 1, i + 4).filter(s => s.page === l.page && l.y - s.y <= 20)) {
      for (const c of suivante.cellules.filter(c => c.x < limite)) {
        const v = nombreFr(c.t);
        if (v == null) continue;
        cases[NOMS[colonneProche(c, entetes).t]] += v;
      }
    }
    lectures.push(cases);
  });
  if (!lectures.length || lectures.some(x => !x)) return null;
  const cases = lectures[0];
  if (lectures.some(x => JSON.stringify(x) !== JSON.stringify(cases))) return null;
  if (cases.escompte) return null; // jamais vu sur une facture réelle : l'IA s'en charge
  if (!egal(arrondi(sousTotal + cases.port + cases.facturation + cases.energie), total)) return null;
  if (!egal(arrondi(total * taux / 100), tva, 0.02) || !egal(arrondi(total + tva), ttc)) return null;

  const facturation = arrondi(cases.facturation);
  const date = dateIso(tete[3]);
  return {
    fournisseur: "PARTEDIS",
    numero: `${tete[1]}/${tete[2]}`,
    date_facture: date,
    periode: date.slice(0, 7),
    date_echeance: dateIso(texte.match(/fin de mois au (\d{2}\/\d{2}\/\d{2})/)?.[1]),
    mode_reglement: modeReglement(texte.match(/^R[ée]glement : ?(.+)$/m)?.[1]),
    montant_ht: total,
    montant_tva: tva,
    montant_ttc: ttc,
    bls: [{
      bl_numero: livraison, numero_livraison: livraison, commande_numero: info.commande,
      date_livraison: info.date, reference_client: info.ref, montant_ht: arrondi(total - facturation),
    }],
    frais: facturation ? [{ libelle: "Frais facturation", montant_ht: facturation }] : [],
    incertitudes: [],
  };
}

// ─── WÜRTH ─────────────────────────────────────────────────────────────────
// Achat comptoir : « N° de facture … », « Date de la facture … », une seule
// « Livraison/Date » (n° 81…/ date), « Commande … », « Votre n° de cde … » ;
// pied : « Montant net », « ECO-Contribution (REP-PMCB) HT » éventuelle, lignes
// de base TVA « A8 <base> 20,00 % <TVA> », « Montant TTC en EUR » puis le TTC.
// Contrôles : net + éco-contribution = Σ bases ; TVA = base × taux ; TTC = base + TVA.
function lireWurth(lignes) {
  const texte = texteDesLignes(lignes);
  const numeros = [...new Set([...texte.matchAll(/^N° de facture (\d{10})$/gm)].map(m => m[1]))];
  const date = dateIso(texte.match(/^Date de la facture (\d{2}\.\d{2}\.\d{4})$/m)?.[1]);
  if (numeros.length !== 1 || !date) return null;
  const livraisons = new Map();
  lignes.forEach((l, i) => {
    if (!/^Livraison\/Date /.test(l.texte)) return;
    const m = lignes[i + 1]?.texte.match(/^(\d{10})\/ ?(\d{2}\.\d{2}\.\d{4})/);
    livraisons.set(m ? m[1] : `?${i}`, m ? dateIso(m[2]) : null);
  });
  if (livraisons.size !== 1) return null;
  const [[livraison, dateLiv]] = [...livraisons.entries()];
  if (!/^\d{10}$/.test(livraison)) return null;
  const commandes = [...new Set([...texte.matchAll(/ Commande (\d{10})$/gm)].map(m => m[1]))];
  if (commandes.length > 1) return null;
  const ref = texte.match(/^Votre n° de cde (.+?) Commande \d{10}$/m)?.[1]?.trim() || null;

  const nets = [...new Set([...texte.matchAll(new RegExp(String.raw`Montant net (${MONTANT_VIRGULE})$`, "gm"))].map(m => nombreFr(m[1])))];
  if (nets.length !== 1) return null;
  const eco = nombreFr(texte.match(new RegExp(String.raw`ECO-Contribution \(REP-PMCB\) HT (${MONTANT_VIRGULE})$`, "m"))?.[1]) || 0;
  const bases = [...texte.matchAll(new RegExp(String.raw`^[A-Z]\d (${MONTANT_VIRGULE}) (\d+,\d{2}) % (${MONTANT_VIRGULE})$`, "gm"))]
    .map(m => ({ base: nombreFr(m[1]), taux: nombreFr(m[2]), tva: nombreFr(m[3]) }));
  if (!bases.length) return null;
  const total = arrondi(bases.reduce((s, b) => s + b.base, 0));
  const tva = arrondi(bases.reduce((s, b) => s + b.tva, 0));
  if (!egal(arrondi(nets[0] + eco), total)) return null;
  if (bases.some(b => !egal(arrondi(b.base * b.taux / 100), b.tva, 0.02))) return null;
  // Le TTC est imprimé sous « Montant TTC en EUR », parfois à la même hauteur.
  const iTtc = lignes.findIndex(l => /Montant TTC en EUR/.test(l.texte));
  if (iTtc < 0) return null;
  const surLaLigne = lignes[iTtc].texte.match(new RegExp(String.raw`Montant TTC en EUR (${MONTANT_VIRGULE})$`))?.[1];
  const ttc = nombreFr(surLaLigne ?? lignes[iTtc + 1]?.texte.match(new RegExp(String.raw`^(${MONTANT_VIRGULE})$`))?.[1]);
  if (!egal(ttc, arrondi(total + tva))) return null;

  return {
    fournisseur: "Würth France",
    numero: numeros[0],
    date_facture: date,
    periode: date.slice(0, 7),
    date_echeance: dateIso(texte.match(/Sans déduction jusqu'au (\d{2}\.\d{2}\.\d{4})/)?.[1]),
    mode_reglement: modeReglement(texte.match(/^Mode de paiement: ?(.+)$/m)?.[1]),
    montant_ht: total,
    montant_tva: tva,
    montant_ttc: ttc,
    bls: [{
      bl_numero: livraison, numero_livraison: livraison, commande_numero: commandes[0] || null,
      date_livraison: dateLiv, reference_client: ref, montant_ht: total,
    }],
    frais: [],
    incertitudes: [],
  };
}

// ─── CROMOLOGY (ZOLPAN / TOLLENS) ──────────────────────────────────────────
// Ligne machine en tête : #Facture#n°#date#client#…#échéance#…#HT#TVA#TTC#EUR# ;
// blocs « N° BL : … - Expédié le … - N° Cde : … du … » puis « Réf. de cde
// client : … » puis lignes d'articles (montant de ligne HT en fin de ligne) ;
// ligne FFVDF = frais de facturation ; pied : F.F. (€), Taux TVA, Montant HT,
// Montant TVA, Montant TTC. Montant d'un BL = somme de ses lignes (fiche §3).
// Contrôles : Σ lignes = Montant HT du pied ; pied + F.F. = HT de la ligne
// machine ; TVA et TTC identiques ; TVA = HT × taux.
function lireCromology(lignes) {
  const texte = texteDesLignes(lignes);
  const mm = texte.match(/^#Facture#(\d+)#(\d{2}-\d{2}-\d{4})#\d+#[^#]*#(\d{2}-\d{2}-\d{4})#\d+#(\d+\.\d{2})#(\d+\.\d{2})#(\d+\.\d{2})#EUR#/m);
  if (!mm) return null;
  const [, numero, dateTxt, echeanceTxt] = mm;
  const [htMachine, tvaMachine, ttcMachine] = [mm[4], mm[5], mm[6]].map(nombreFr);

  const bls = [];
  const frais = [];
  let courant = null, fini = false;
  const reBl = /^N° BL : ?(\d+) - Expédié le (\d{2}\/\d{2}\/\d{4}).* - N° Cde : ?(\d+) du \d{2}\/\d{2}\/\d{4}$/;
  const reArticle = /^(\S+) (.+?) \d+\.\d{3} [A-Z]{2} .*?(\d+\.\d{2})$/;
  for (const l of lignes) {
    const t = l.texte;
    if (fini) break;
    let m;
    if ((m = t.match(reBl))) {
      courant = { bl_numero: m[1], numero_livraison: null, commande_numero: m[3], date_livraison: dateIso(m[2]), reference_client: null, montant_ht: 0, nbLignes: 0 };
      bls.push(courant);
      continue;
    }
    if (/^N° BL/.test(t)) return null;
    if ((m = t.match(/^Réf\. de cde client : ?(.*)$/))) { if (courant) courant.reference_client = m[1].trim() || null; continue; }
    if (/^F\.F\. \(/.test(t) || /^Nos coordonnées bancaires/.test(t)) { fini = true; continue; }
    if ((m = t.match(/^FFVDF (.+?) (\d+[.,]\d{2})$/))) { frais.push({ libelle: m[1].trim(), montant_ht: nombreFr(m[2]) }); continue; }
    if (courant && (m = t.match(reArticle))) { courant.montant_ht = arrondi(courant.montant_ht + nombreFr(m[3])); courant.nbLignes++; }
  }
  if (!bls.length || bls.some(b => !b.nbLignes)) return null;
  if (new Set(bls.map(b => b.bl_numero)).size !== bls.length) return null;

  const pieds = [...texte.matchAll(/(?:^| )(?:(\d+\.\d{2}) )?(\d+(?:\.\d+)?)% (\d+\.\d{2}) (\d+\.\d{2}) (\d+\.\d{2})$/gm)];
  if (pieds.length !== 1) return null;
  const [, ffTxt, tauxTxt, htTxt, tvaTxt, ttcTxt] = pieds[0];
  const ff = nombreFr(ffTxt) || 0;
  const [taux, htPied, tvaPied, ttcPied] = [tauxTxt, htTxt, tvaTxt, ttcTxt].map(nombreFr);
  const sommeBl = arrondi(bls.reduce((s, b) => s + b.montant_ht, 0));
  const sommeFraisLignes = arrondi(frais.reduce((s, f) => s + f.montant_ht, 0));
  if (!egal(arrondi(sommeBl + sommeFraisLignes), htPied)) return null;
  if (!egal(arrondi(htPied + ff), htMachine)) return null;
  if (!egal(tvaPied, tvaMachine) || !egal(ttcPied, ttcMachine)) return null;
  if (!egal(arrondi(htMachine * taux / 100), tvaMachine, 0.02) || !egal(arrondi(htMachine + tvaMachine), ttcMachine)) return null;
  if (ff) frais.push({ libelle: "F.F. FRAIS DE FACTURATION", montant_ht: ff });

  const date = dateIso(dateTxt);
  return {
    fournisseur: "CROMOLOGY DISTRIBUTION",
    numero,
    date_facture: date,
    periode: date.slice(0, 7),
    date_echeance: dateIso(echeanceTxt),
    mode_reglement: modeReglement(texte.match(/^\d{2}\/\d{2}\/\d{4} (Traite.*|Virement.*|LCR.*)$/m)?.[1]),
    montant_ht: htMachine,
    montant_tva: tvaMachine,
    montant_ttc: ttcMachine,
    bls: bls.map(({ nbLignes, ...b }) => b),
    frais,
    incertitudes: [],
  };
}

// ─── Aiguillage ────────────────────────────────────────────────────────────

export const LECTEURS = {
  REXEL: { tva: "FR26309304616", lire: lireRexel },
  PARTEDIS: { tva: "FR57467200515", lire: lirePartedis },
  WURTH: { tva: "FR57668502966", lire: lireWurth },
  CROMOLOGY: { tva: "FR28306289307", lire: lireCromology },
};

// Lecture sans IA activée par fournisseur. `false` = mode observation : le
// lecteur tourne, son résultat est comparé à celui de l'IA, mais c'est l'IA qui
// est utilisée. Les quatre lecteurs ont été vérifiés sur des factures réelles.
export const LECTURE_ACTIVE = { REXEL: true, PARTEDIS: true, WURTH: true, CROMOLOGY: true };

// ─── Contrôle de cohérence commun ──────────────────────────────────────────

// Σ BL + Σ frais = Total HT, à la tolérance (défaut 0,05 €). Tout BL doit avoir
// un n° et un montant ; il faut au moins un BL et un total.
export function controlerCoherence(resultat, { tolerance = 0.05 } = {}) {
  if (!resultat) return { ok: false, raison: "aucun résultat" };
  const total = resultat.montant_ht;
  if (typeof total !== "number" || !isFinite(total)) return { ok: false, raison: "total HT absent" };
  if (!resultat.numero) return { ok: false, raison: "n° de facture absent" };
  const bls = resultat.bls || [];
  if (!bls.length) return { ok: false, raison: "aucun BL" };
  for (const b of bls) {
    if (!b.bl_numero) return { ok: false, raison: "BL sans numéro" };
    if (typeof b.montant_ht !== "number" || !isFinite(b.montant_ht)) return { ok: false, raison: `BL ${b.bl_numero} sans montant` };
  }
  for (const f of resultat.frais || []) {
    if (typeof f.montant_ht !== "number" || !isFinite(f.montant_ht)) return { ok: false, raison: "frais sans montant" };
  }
  const somme = arrondi(bls.reduce((s, b) => s + b.montant_ht, 0) + (resultat.frais || []).reduce((s, f) => s + f.montant_ht, 0));
  const ecart = arrondi(somme - total);
  const tol = Math.max(0, Number(tolerance) || 0) + 0.001;
  return Math.abs(ecart) <= tol
    ? { ok: true, somme, total, ecart }
    : { ok: false, raison: `Σ BL + frais = ${somme.toFixed(2)} ≠ total HT ${total.toFixed(2)}`, somme, total, ecart };
}

// ─── Point d'entrée ────────────────────────────────────────────────────────

// Lit une facture à partir des éléments de texte de ses pages.
// Renvoie toujours { tva, cle, resultat, coherence, raison, active } :
//   - tva : n° de TVA du fournisseur trouvé dans le texte (sert à reconnaître le
//     fournisseur et à passer ses consignes à l'IA, même si la lecture échoue) ;
//   - cle : lecteur utilisé (REXEL, PARTEDIS, WURTH, CROMOLOGY) ou null ;
//   - resultat : forme identique à celle de l'IA, avec `lu_sans_ia: true` ; null
//     si pas de texte, fournisseur sans lecteur, format non reconnu ou contrôle
//     en échec (raison renseignée) ;
//   - active : la lecture sans IA est-elle activée pour ce fournisseur.
export function lireFacturePdf(pages, { tolerance = 0.05, actifs = LECTURE_ACTIVE } = {}) {
  const lignes = lignesDepuisItems(pages);
  const texte = texteDesLignes(lignes);
  if (texte.replace(/\s/g, "").length < 50) return { tva: null, cle: null, resultat: null, coherence: null, raison: "pas de couche texte (photo ou scan)", active: false };
  const tvas = tvasDuTexte(texte);
  const entree = Object.entries(LECTEURS).find(([, l]) => tvas.includes(l.tva));
  if (!entree) return { tva: tvas.length === 1 ? tvas[0] : null, cle: null, resultat: null, coherence: null, raison: "fournisseur sans lecteur", active: false };
  const [cle, lecteur] = entree;
  const active = !!actifs?.[cle];
  let resultat = null;
  try { resultat = lecteur.lire(lignes); } catch { resultat = null; }
  if (!resultat) return { tva: lecteur.tva, cle, resultat: null, coherence: null, raison: "format non reconnu ou totaux imprimés non retrouvés", active };
  resultat = { ...resultat, tva_fournisseur: lecteur.tva };
  const coherence = controlerCoherence(resultat, { tolerance });
  if (!coherence.ok) return { tva: lecteur.tva, cle, resultat: null, coherence, raison: coherence.raison, active };
  return { tva: lecteur.tva, cle, resultat: { ...resultat, lu_sans_ia: true }, coherence, raison: null, active };
}

// Mode observation : compare la lecture sans IA à celle de l'IA.
// Renvoie la liste des écarts lisibles (vide = identiques sur les points lus).
export function comparerLectures(lecteur, ia) {
  const ecarts = [];
  if (!lecteur || !ia) return ecarts;
  const nNum = (s) => String(s || "").replace(/[^0-9A-Za-z]/g, "").replace(/^0+/, "").toUpperCase();
  const num = (v) => typeof v === "number" ? v : nombreFr(v);
  if (nNum(lecteur.numero) !== nNum(ia.numero)) ecarts.push(`n° facture : ${lecteur.numero} / IA ${ia.numero}`);
  if (!egal(lecteur.montant_ht, num(ia.montant_ht))) ecarts.push(`total HT : ${lecteur.montant_ht} / IA ${ia.montant_ht}`);
  if ((lecteur.date_facture || null) !== (ia.date_facture || null)) ecarts.push(`date : ${lecteur.date_facture} / IA ${ia.date_facture}`);
  const blsIa = new Map((ia.bls || []).map(b => [nNum(b.bl_numero || b.numero_livraison), b]));
  for (const b of lecteur.bls || []) {
    const autre = blsIa.get(nNum(b.bl_numero));
    if (!autre) { ecarts.push(`BL ${b.bl_numero} absent de l'IA`); continue; }
    if (!egal(b.montant_ht, num(autre.montant_ht))) ecarts.push(`BL ${b.bl_numero} : ${b.montant_ht} / IA ${autre.montant_ht}`);
    blsIa.delete(nNum(b.bl_numero));
  }
  for (const b of blsIa.values()) ecarts.push(`BL ${b.bl_numero} lu par l'IA seulement`);
  const sFrais = (l) => arrondi((l || []).reduce((s, f) => s + (num(f.montant_ht) || 0), 0));
  if (!egal(sFrais(lecteur.frais), sFrais(ia.frais))) ecarts.push(`frais : ${sFrais(lecteur.frais)} / IA ${sFrais(ia.frais)}`);
  return ecarts;
}
