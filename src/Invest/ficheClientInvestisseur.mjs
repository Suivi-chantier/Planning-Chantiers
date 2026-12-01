// src/Invest/ficheClientInvestisseur.mjs — construction du HTML de la « Fiche
// client » investisseur (bouton « Fiche client » du Simulateur).
//
// Tâche 4 : extrait de `openFicheClientInvestisseurPDF` (`_shared.jsx`) pour
// pouvoir être vérifié sans navigateur. Tâche 4c : nouvelle présentation à la
// charte Profero Invest (aperçu validé par Matthieu le 30/11/2026) et encart
// « Localisation » montrant la VILLE (jamais l'adresse exacte sur la carte).
// La fenêtre, l'impression, la date du jour et l'URL absolue du logo restent
// dans `_shared.jsx`.
//
// Document destiné au client : il ne montre NI le prix négocié / prix d'achat,
// NI le budget travaux (montant), même si l'appelant les fournit. Le coût total
// de l'opération (investissement global) reste affiché.
//
// Une donnée absente s'affiche « non renseigné », jamais comme un chiffre.
//
// Module pur : aucune base, aucune horloge, aucun effet de bord.

import { htmlLogoGroupe, LOGO_SYMBOLE_DEFAUT } from "./logoGroupe.mjs";
import { GESTION_PRICES } from "./calcul/constantesSimulation.mjs";

/** Champs qui ne doivent jamais apparaître sur la fiche client. */
export const CHAMPS_MASQUES_FICHE_CLIENT = Object.freeze(["prixAchat", "prixNegocie", "budgetTravaux"]);

/** Symbole du logo Groupe par défaut (même chemin que `LOGO_GROUPE_SYMBOLE` de `src/constants.js`). */
export const LOGO_FICHE_DEFAUT = LOGO_SYMBOLE_DEFAUT;

/**
 * Couleurs de la charte : mêmes valeurs que `MARQUE` (`src/constants.js`),
 * recopiées parce que `constants.js` charge Supabase et ne peut pas être lu
 * par un module pur. `verif-invest-fiche-client` vérifie qu'elles sont égales.
 */
export const CHARTE_FICHE = Object.freeze({
  marine900: "#071426", bleu700: "#133477", or500: "#d6a84c", or600: "#b8872c",
  creme: "#f7f1e5", encre: "#111827", discret: "#667085",
});

/** Zoom de la carte : échelle de la commune. */
export const ZOOM_CARTE_VILLE = 12;

/** Au-delà de ce nombre de logements, tableau et barres passent en format compact. */
export const SEUIL_LOTS_COMPACT = 8;

export const MENTION_PREVISIONNELLE =
  "Les rentabilités, loyers et cash-flows présentés sont des estimations prévisionnelles établies sur des hypothèses, non garanties ; ils ne constituent pas une garantie de résultat.";

const NR = "non renseigné";

// ─── Ville depuis l'adresse ─────────────────────────────────────────────────

const MOTS_VOIE = /\b(rue|avenue|av|bd|boulevard|chemin|ch|all[ée]e|place|pl|impasse|imp|route|rte|quai|cours|lieu[- ]dit|lotissement|lot|r[ée]sidence|square|passage|voie|sentier|hameau|cit[ée]|faubourg|fbg|esplanade|parvis|rond[- ]point|zone|za|zi|zac|bp|cs|cedex)\b/i;
const PAYS = /^(france|fr)$/i;

function nettoyerVille(s) {
  const v = String(s || "")
    .replace(/\bcedex\b.*$/i, "")
    .replace(/\d{5}/g, " ")
    .replace(/\s+/g, " ")
    .replace(/^[\s,.\-–]+|[\s,.\-–]+$/g, "")
    .trim();
  if (!/\p{L}{2,}/u.test(v)) return null;
  if (MOTS_VOIE.test(v) && /\d/.test(v)) return null;
  return v;
}

const ressembleAVoie = (s) => /^\s*\d/.test(s) || MOTS_VOIE.test(s);

/**
 * Extrait la ville et le code postal d'une adresse libre du Simulateur
 * (« 3 rue X, 49000, Angers », « 3 rue X, 49000 Angers », « Rue Y, Angers »,
 * « 49000 Angers », « Angers »…). Ne devine jamais : si la ville n'est pas
 * identifiable, `ville` vaut null (la fiche affiche « Localisation non
 * renseignée »).
 *
 * @param {string} adresse
 * @returns {{ ville: string|null, codePostal: string|null }}
 */
export function villeDepuisAdresse(adresse) {
  const brut = String(adresse ?? "").replace(/\s+/g, " ").trim();
  if (!brut) return { ville: null, codePostal: null };

  const segments = brut.split(/[,;\n]/).map((s) => s.trim()).filter((s) => s && !PAYS.test(s));
  if (!segments.length) return { ville: null, codePostal: null };

  // 1. Code postal (5 chiffres), cherché du dernier segment au premier.
  for (let i = segments.length - 1; i >= 0; i--) {
    const seg = segments[i];
    const m = seg.match(/(^|\D)(\d{5})(?!\d)/);
    if (!m) continue;
    const codePostal = m[2];
    const avant = seg.slice(0, m.index + m[1].length).trim();
    const apres = seg.slice(m.index + m[0].length).trim();
    // « 49000 Angers » ou « 3 rue X 49000 Angers » : la ville suit le code.
    let ville = apres ? nettoyerVille(apres) : null;
    // « 49000, Angers » : la ville est le segment suivant.
    if (!ville && segments[i + 1] && !ressembleAVoie(segments[i + 1])) ville = nettoyerVille(segments[i + 1]);
    // « Angers 49000 » : la ville précède le code, dans le même segment.
    if (!ville && avant && !ressembleAVoie(avant)) ville = nettoyerVille(avant);
    // « Angers, 49000 » : la ville est le segment précédent.
    if (!ville && i > 0 && !ressembleAVoie(segments[i - 1])) ville = nettoyerVille(segments[i - 1]);
    return { ville: ville || null, codePostal };
  }

  // 2. Sans code postal : le dernier segment, s'il ne ressemble pas à une voie.
  const dernier = segments[segments.length - 1];
  if (ressembleAVoie(dernier)) return { ville: null, codePostal: null };
  return { ville: nettoyerVille(dernier), codePostal: null };
}

/**
 * URL de la carte Google Maps intégrée (même méthode que le Simulateur et la
 * fiche bien : iframe sans clé d'API), centrée sur la COMMUNE, zoom ville.
 * Ne reçoit que la ville et le code postal : aucune rue ne peut y figurer.
 */
export function urlCarteVille({ ville, codePostal } = {}) {
  if (!ville) return null;
  const requete = `${codePostal ? `${codePostal} ` : ""}${ville}, France`;
  return `https://maps.google.com/maps?q=${encodeURIComponent(requete)}&z=${ZOOM_CARTE_VILLE}&output=embed`;
}

// ─── Fiche ──────────────────────────────────────────────────────────────────

/**
 * @param {object} data  données de la fiche ; `dateEdition` (texte) et
 *                       `logoUrl` (URL absolue du logo) sont fournis par
 *                       l'appelant. `prixAchat`, `prixNegocie` et
 *                       `budgetTravaux` sont ignorés s'ils sont transmis.
 * @returns {string} document HTML complet
 */
export function construireHtmlFicheClientInvestisseur(data = {}) {
  const C = CHARTE_FICHE;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const fini = (v) => v !== null && v !== undefined && v !== "" && Number.isFinite(Number(v));
  const num = (v) => fini(v) ? Number(v) : 0;
  const fmtN = (v) => num(v).toLocaleString("fr-FR", { maximumFractionDigits: 0 });
  const nr = `<span class="nr">${NR}</span>`;
  /** Montant connu (0 compris). */
  const fmtE = (v) => fini(v) ? `${fmtN(v)} €` : nr;
  /** Montant qui n'a de sens que positif (coût, loyer, surface…). */
  const fmtEP = (v) => fini(v) && Number(v) > 0 ? `${fmtN(v)} €` : nr;
  const fmtSigne = (v) => fini(v) ? `${Number(v) >= 0 ? "+" : "−"}${Math.abs(Math.round(Number(v))).toLocaleString("fr-FR")} €` : nr;
  const fmtPct = (v, d = 2) => fini(v) ? `${Number(v).toFixed(d).replace(".", ",")} %` : nr;

  const title = String(data.title || "").trim() || "Projet d'investissement";
  const address = String(data.address || "").trim();
  const dateEdition = data.dateEdition || "";
  const subtitle = data.subtitle || "Analyse de rentabilité";
  const client = String(data.client || "").trim();
  const logoUrl = data.logoUrl || LOGO_FICHE_DEFAUT;
  const lots = Array.isArray(data.lots) ? data.lots.filter(l => l && (l.type || "") !== "Sélectionner") : [];
  const compact = lots.length > SEUIL_LOTS_COMPACT;
  // Beaucoup de logements ou de longs textes : espacements resserrés pour tenir sur une page A4.
  const longueurTextes = [data.description, data.travaux, data.atouts].reduce((s, t) => s + String(t ?? "").length, 0);
  const dense = compact || longueurTextes > 650;

  const loc = villeDepuisAdresse(address);
  const carteUrl = urlCarteVille(loc);
  const villeLibelle = loc.ville ? `${loc.ville}${loc.codePostal ? ` (${loc.codePostal})` : ""}` : "";

  // Loyers : un logement sans loyer (0 ou vide) est « non renseigné ».
  const loyerConnu = (l) => fini(l?.loyer) && Number(l.loyer) > 0;
  const lotsSansLoyer = lots.filter(l => !loyerConnu(l)).length;
  const loyersConnus = lots.length > 0 && lotsSansLoyer < lots.length;

  const surface = num(data.surface);
  const logements = lots.length;
  const coutTotal = num(data.coutTotal);
  const totLoyer = data.totLoyer !== undefined ? num(data.totLoyer) : lots.reduce((s,l)=>s+num(l.loyer),0);
  const totLoyerAn = data.totLoyerAn !== undefined ? num(data.totLoyerAn) : totLoyer * 12;
  const chargesAnnuelles = data.chargesAnnuelles;
  const annuiteS1 = data.annuiteS1;
  const mensualiteS1 = data.mensualiteS1;
  const cashflowS1 = fini(data.cashflowS1) ? Number(data.cashflowS1) : null;
  const sur = (v, defaut) => fini(v) ? Number(v) : defaut;
  const rendementBrutPct = sur(data.rendementBrutPct, coutTotal > 0 ? (totLoyerAn / coutTotal) * 100 : null);
  const rendementNetPct = sur(data.rendementNetPct, coutTotal > 0 ? ((totLoyerAn - num(chargesAnnuelles)) / coutTotal) * 100 : null);
  const pointEquilibreMois = sur(data.pointEquilibreMois, totLoyerAn > 0 ? ((num(chargesAnnuelles) + num(annuiteS1)) / totLoyerAn) * 12 : null);
  const margeSecuritePct = sur(data.margeSecuritePct, totLoyerAn > 0 ? (1 - ((num(chargesAnnuelles) + num(annuiteS1)) / totLoyerAn)) * 100 : null);
  const gestionLot = (l) => l.gestion !== undefined ? num(l.gestion) : (l.type && GESTION_PRICES?.[l.type] ? GESTION_PRICES[l.type] : 0);
  const totalGestionMois = data.totalGestionMois !== undefined ? num(data.totalGestionMois) : lots.reduce((s,l)=>s+gestionLot(l),0);

  // Sans aucun loyer, tout ce qui en dépend est « non renseigné » (jamais 0 %).
  const siLoyers = (v) => loyersConnus ? v : null;
  const kRb = siLoyers(rendementBrutPct), kRn = siLoyers(rendementNetPct);
  const kCf = siLoyers(cashflowS1);
  const kPe = siLoyers(pointEquilibreMois), kMs = siLoyers(margeSecuritePct);

  const kpi = (val, lbl, or) => `<div><b class="${or ? "g" : ""}">${val}</b><i>${esc(lbl)}</i></div>`;
  const kpisHtml = [
    kpi(fmtPct(kRb), "Rendement brut", true),
    kpi(fmtPct(kRn), "Rendement net", true),
    kpi(kCf !== null ? `${fmtSigne(kCf)}<small>/mois</small>` : nr, "Cash-flow S1", true),
    kpi(fmtEP(coutTotal), "Coût total de l'opération"),
    kpi(loyersConnus ? `${fmtEP(totLoyer)}<small>/mois</small>` : nr, "Loyers mensuels"),
  ].join("");

  const figs = [
    ["Surface", surface > 0 ? `${fmtN(surface)} m²` : nr],
    ["Logements", logements > 0 ? String(logements) : nr],
    ["Coût total de l'opération", fmtEP(coutTotal)],
    ["Coût au m²", surface > 0 && coutTotal > 0 ? `${fmtN(coutTotal / surface)} €` : nr],
  ].map(([l,v]) => `<div><i>${esc(l)}</i><b>${v}</b></div>`).join("");

  const tauxTxt = fini(data.tauxS1) && Number(data.tauxS1) >= 0 && data.tauxS1 !== "" ? `${String(data.tauxS1).replace(".", ",")} %` : nr;
  const dureeTxt = fini(data.dureeS1) && Number(data.dureeS1) > 0 ? `${data.dureeS1} ans` : nr;
  const financement = `<b>Financement · scénario 1</b><br>Apport ${fmtE(data.apportS1)} · taux ${tauxTxt} · durée ${dureeTxt}<br>Mensualité ${fmtE(mensualiteS1)} · annuité ${fmtE(annuiteS1)}`;

  // Barres horizontales des loyers par logement.
  const maxLoyer = Math.max(1, ...lots.map(l => loyerConnu(l) ? Number(l.loyer) : 0));
  const barres = lots.length
    ? lots.map((l, i) => {
        const lbl = `Logt ${i+1}${l.type ? ` · ${esc(l.type)}` : ""}`;
        return loyerConnu(l)
          ? `<div><span>${lbl}</span><em style="width:${(Number(l.loyer) / maxLoyer * 100).toFixed(1)}%"></em><span>${fmtN(l.loyer)} €</span></div>`
          : `<div><span>${lbl}</span><span class="nr vide">loyer ${NR}</span><span></span></div>`;
      }).join("")
    : `<p class="vide-bloc">Aucun logement renseigné</p>`;

  // Tableau des logements.
  const lotRows = lots.map((l,i) => {
    const g = gestionLot(l);
    return `<tr><td>Logement ${i+1}${l.comment ? ` <span class="muted">— ${esc(l.comment)}</span>` : ""}</td><td>${l.type ? esc(l.type) : nr}</td><td>${l.niveau ? esc(l.niveau) : nr}</td><td class="r">${num(l.m2) > 0 ? `${fmtN(l.m2)} m²` : nr}</td><td class="r">${loyerConnu(l) ? `${fmtN(l.loyer)} €` : nr}</td><td class="r">${g > 0 ? `${fmtN(g)} €` : "aucune"}</td></tr>`;
  }).join("");
  const noteLoyers = lots.length && lotsSansLoyer > 0 && loyersConnus
    ? `<p class="note">Loyer non renseigné pour ${lotsSansLoyer} logement${lotsSansLoyer > 1 ? "s" : ""} : les totaux et rentabilités ne le${lotsSansLoyer > 1 ? "s" : ""} comptent pas.</p>`
    : "";
  const tableLots = `<table class="f-tbl${compact ? " compact" : ""}"><thead><tr><th>Logement</th><th>Type</th><th>Niveau</th><th class="r">Surface</th><th class="r">Loyer / mois</th><th class="r">Gestion / mois</th></tr></thead><tbody>${
    lotRows || `<tr><td colspan="6" class="vide-bloc">Aucun logement renseigné</td></tr>`
  }<tr class="t"><td>Total</td><td colspan="2">${logements > 0 ? `${logements} logement${logements > 1 ? "s" : ""}` : nr}</td><td class="r">${surface > 0 ? `${fmtN(surface)} m²` : nr}</td><td class="r">${loyersConnus ? `${fmtN(totLoyer)} €` : nr}</td><td class="r">${logements === 0 ? nr : totalGestionMois > 0 ? `${fmtN(totalGestionMois)} €` : "aucune"}</td></tr></tbody></table>${noteLoyers}`;

  // Projection cumulée sur 8 ans : revenus en bleu, cash-flow en or.
  let projection;
  if (loyersConnus) {
    const ans = [1,2,3,4,5,6,7,8];
    const rev = ans.map(y => totLoyerAn * y);
    const cfc = ans.map(y => num(cashflowS1) * 12 * y);
    const W = 340, H = 150, L = 16, R = 16, T = 10, B = 20;
    const max = Math.max(1, ...rev, ...cfc), min = Math.min(0, ...cfc);
    const X = (i) => L + i * (W - L - R) / 7;
    const Y = (v) => T + (max - v) / ((max - min) || 1) * (H - T - B);
    const pts = (a) => a.map((v,i) => `${X(i).toFixed(1)},${Y(v).toFixed(1)}`).join(" ");
    const points = (a, coul) => a.map((v,i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(v).toFixed(1)}" r="2.2" fill="${coul}"/>`).join("");
    projection = `<div class="f-leg"><span class="a">Revenus locatifs cumulés · ${fmtN(rev[7])} € à 8 ans</span><span class="b">Cash-flow cumulé · ${fmtSigne(cfc[7])} à 8 ans</span></div>`
      + `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Projection cumulée sur 8 ans">`
      + `<line x1="${L}" x2="${W-R}" y1="${Y(0).toFixed(1)}" y2="${Y(0).toFixed(1)}" stroke="#d0d5dd" stroke-width="1"/>`
      + `<polyline points="${pts(rev)}" fill="none" stroke="${C.bleu700}" stroke-width="2.5"/>${points(rev, C.bleu700)}`
      + `<polyline points="${pts(cfc)}" fill="none" stroke="${C.or500}" stroke-width="2.5"/>${points(cfc, C.or500)}`
      + ans.map((y,i) => `<text x="${X(i).toFixed(1)}" y="${H-5}" text-anchor="middle" font-size="9" fill="${C.discret}">An ${y}</text>`).join("")
      + `</svg>`;
  } else {
    projection = `<p class="vide-bloc">Projection impossible : aucun loyer renseigné</p>`;
  }

  // Indicateurs clés (mêmes lignes que la fiche précédente).
  const indic = [
    ["Loyers bruts annuels", loyersConnus ? fmtEP(totLoyerAn) : nr],
    ["Charges d'exploitation", fmtE(chargesAnnuelles)],
    ["Annuité S1", fmtE(annuiteS1)],
    ["Rentabilité brute", fmtPct(kRb)],
    ["Rentabilité nette", fmtPct(kRn)],
    ["Cash-flow mensuel S1", kCf !== null ? fmtSigne(kCf) : nr],
    ["Cash-flow annuel S1", kCf !== null ? fmtSigne(kCf * 12) : nr],
    ["Point d'équilibre", kPe !== null && kPe > 0 ? `${kPe.toFixed(1).replace(".", ",")} mois/an` : nr],
    ["Marge de sécurité", fmtPct(kMs, 1)],
  ].map(([l,v]) => `<tr><td>${esc(l)}</td><td>${v}</td></tr>`).join("");

  // Localisation : la ville seulement.
  const localisation = carteUrl
    ? `<div class="f-ville"><b>${esc(loc.ville)}</b>${loc.codePostal ? ` <span>${esc(loc.codePostal)}</span>` : ""}</div>`
      + `<iframe class="f-carte" title="Carte de la commune de ${esc(loc.ville)}" src="${esc(carteUrl)}" loading="eager" referrerpolicy="no-referrer-when-downgrade"></iframe>`
      + `<p class="note">Carte à l'échelle de la commune.</p>`
    : `<p class="vide-bloc">Localisation non renseignée</p>`;

  const texte = (v) => String(v ?? "").trim() ? `<p>${esc(String(v).trim())}</p>` : `<p class="nr">Non renseigné</p>`;
  const recommandation = String(data.recommandation || "").trim() || "Analyse à valider";

  const meta1 = [esc(subtitle), villeLibelle ? esc(villeLibelle) : "", dateEdition ? `générée le ${esc(dateEdition)}` : ""].filter(Boolean).join(" · ");

  return `<!DOCTYPE html><html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fiche investisseur — ${esc(title)}</title>
<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Barlow+Condensed:wght@500;600;700&family=Inter:wght@400;500;600;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box;min-width:0}
html,body{margin:0}
body{background:#e9ebef;color:${C.encre};font:11px/1.4 Inter,Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.no-print{position:fixed;top:14px;right:14px;z-index:10;display:flex;gap:8px}
.btn{border:0;border-radius:8px;padding:10px 15px;font:600 12px Inter,Arial,sans-serif;cursor:pointer}
.btn.primary{background:${C.marine900};color:#fff}.btn.primary:disabled{opacity:.6;cursor:wait}
.btn.light{background:#fff;color:${C.marine900};border:1px solid #d0d5dd}
.page{width:794px;min-height:1123px;margin:24px auto;background:#fff;padding:30px 34px 18px;display:flex;flex-direction:column;box-shadow:0 2px 14px rgba(7,20,38,.18)}
.nr{color:${C.discret};font-style:italic;font-weight:400}
.f-top{display:flex;justify-content:space-between;align-items:flex-end;gap:20px;padding-bottom:14px;border-bottom:2px solid ${C.marine900};position:relative}
.f-top::after{content:"";position:absolute;left:0;bottom:-5px;width:120px;height:2px;background:${C.or500}}
.f-logo{display:flex;align-items:center}
.f-title{text-align:right}
.f-kicker{font:600 10px Inter,Arial,sans-serif;color:${C.or600};letter-spacing:.06em;text-transform:uppercase}
.f-title h1{font:700 27px/1.02 "Barlow Condensed",Arial,sans-serif;color:${C.marine900};margin:3px 0 2px}
.f-meta{color:${C.discret};font-size:10.5px}
.f-meta b{color:${C.bleu700};font-weight:600}
.f-kpis{display:grid;grid-template-columns:repeat(5,1fr);background:${C.marine900};border-radius:8px;margin-top:20px;overflow:hidden;break-inside:avoid}
.f-kpis div{padding:13px 12px 11px;border-left:1px solid rgba(214,168,76,.25)}
.f-kpis div:first-child{border-left:0}
.f-kpis b{display:block;font:700 23px/1 "Barlow Condensed",Arial,sans-serif;color:#fff;white-space:nowrap}
.f-kpis b.g{color:${C.or500}}
.f-kpis b small{font-size:13px;font-weight:600;margin-left:1px}
.f-kpis b .nr{font:italic 400 13px Inter,Arial,sans-serif;color:#b9c2d3}
.f-kpis i{font-style:normal;font-size:9.5px;color:#b9c2d3;display:block;margin-top:5px}
.f-row{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:18px}
.f-row.trois{grid-template-columns:1.05fr 1fr .95fr}
.f-sec{break-inside:avoid}
.f-sec h3{font:600 14px "Barlow Condensed",Arial,sans-serif;color:${C.marine900};margin:0 0 8px;padding-bottom:4px;border-bottom:1px solid #e4dccb;letter-spacing:.01em}
.f-figs{display:grid;grid-template-columns:1fr 1fr;gap:10px 14px}
.f-figs i{font-style:normal;color:${C.discret};font-size:9.5px;display:block}
.f-figs b{font:700 18px "Barlow Condensed",Arial,sans-serif;color:${C.bleu700}}
.f-figs b .nr{font:italic 400 11px Inter,Arial,sans-serif}
.f-fin{margin-top:12px;background:${C.creme};border-left:3px solid ${C.or500};border-radius:0 6px 6px 0;padding:9px 11px;font-size:10.5px;color:#344054}
.f-fin b{color:${C.marine900}}
.f-bars div{display:grid;grid-template-columns:68px 1fr 50px;align-items:center;gap:7px;margin:6px 0;font-size:10.5px}
.f-bars em{display:block;height:13px;background:${C.bleu700};border-radius:2px}
.f-bars span:last-child{text-align:right;font-weight:600;color:${C.marine900};font-variant-numeric:tabular-nums;white-space:nowrap}
.f-bars span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.f-bars.compact div{margin:2px 0;font-size:9.5px}.f-bars.compact em{height:9px}
.f-ville{font-size:10.5px;color:#344054;margin-bottom:6px}
.f-ville b{font:700 16px "Barlow Condensed",Arial,sans-serif;color:${C.bleu700}}
.f-carte{display:block;width:100%;height:150px;border:0;border-radius:6px;background:${C.creme}}
.f-tbl{width:100%;border-collapse:collapse;margin-top:18px;font-size:10.5px;break-inside:avoid}
.f-tbl th{text-align:left;font:600 9.5px Inter,Arial,sans-serif;color:${C.discret};padding:6px 8px;border-bottom:1.5px solid ${C.marine900}}
.f-tbl td{padding:6px 8px;border-bottom:1px solid #eceff4}
.f-tbl .r{text-align:right;font-variant-numeric:tabular-nums;white-space:nowrap}
.f-tbl tr.t td{border-top:1.5px solid ${C.marine900};border-bottom:0;font-weight:700;color:${C.marine900}}
.f-tbl.compact{font-size:9.5px;line-height:1.2}.f-tbl.compact td{padding:2.5px 8px}.f-tbl.compact th{padding:3px 8px}
.muted{color:${C.discret};font-size:9.5px}
.note{margin:5px 0 0;font-size:9px;color:${C.discret}}
.vide-bloc{margin:0;padding:14px 8px;text-align:center;color:${C.discret};font-style:italic;background:#fafafa;border-radius:6px}
.f-chart svg{width:100%;height:150px;display:block}
.dense .f-chart svg{height:110px}.dense .f-carte{height:130px}.dense .f-kpis{margin-top:16px}.dense .f-kpis div{padding:10px 12px 9px}.dense .f-sec h3{margin-bottom:6px}.dense .f-row{margin-top:14px}.dense .f-tbl{margin-top:14px}.dense .f-app{margin-top:14px}.dense .f-cols p{font-size:9.5px;line-height:1.35}.dense .f-ind td{padding:2.5px 0}
.f-leg{display:flex;flex-wrap:wrap;gap:4px 14px;font-size:9.5px;color:${C.discret};margin-bottom:4px}
.f-leg span::before{content:"";display:inline-block;width:12px;height:3px;margin-right:5px;vertical-align:2px}
.f-leg .a::before{background:${C.bleu700}}.f-leg .b::before{background:${C.or500}}
.f-ind{width:100%;border-collapse:collapse;font-size:10.5px}
.f-ind td{padding:4.5px 0;border-bottom:1px solid #eceff4}
.f-ind td:last-child{text-align:right;font-weight:600;color:${C.marine900};white-space:nowrap;font-variant-numeric:tabular-nums}
.f-app{margin-top:18px}
.f-app h3{display:flex;justify-content:space-between;align-items:center;gap:10px}
.pill{font:600 9.5px Inter,Arial,sans-serif;background:${C.marine900};color:${C.or500};border-radius:99px;padding:3px 10px;white-space:nowrap}
.f-cols{display:grid;grid-template-columns:repeat(3,1fr);gap:16px}
.f-cols h4{font:600 12px "Barlow Condensed",Arial,sans-serif;color:${C.bleu700};margin:0 0 4px;padding-top:6px;border-top:2px solid ${C.or500}}
.f-cols p{margin:0;color:#344054;font-size:10.5px;white-space:pre-wrap}
.f-bas{margin-top:auto;padding-top:14px;break-inside:avoid}
.f-disc{font-size:8.5px;color:${C.discret};line-height:1.35;margin-bottom:8px}
.f-foot{border-top:1px solid ${C.marine900};padding-top:7px;display:flex;justify-content:space-between;gap:12px;font-size:9px;color:${C.discret}}
.f-foot b{color:${C.marine900}}
@page{size:A4 portrait;margin:0}
@media print{
  body{background:#fff}
  .no-print{display:none}
  .page{width:210mm;min-height:296mm;margin:0;box-shadow:none;padding:9mm 10mm 6mm}
}
</style></head><body>
<div class="no-print"><button class="btn light" onclick="window.close()">Fermer</button><button class="btn primary" id="btn-imprimer" onclick="window.print()" disabled>Préparation…</button></div>
<div class="page${dense ? " dense" : ""}">
 <div class="f-top">
  <div class="f-logo">${htmlLogoGroupe({ symboleUrl: logoUrl, variante: "clair", hauteur: 38, compact: true })}</div>
  <div class="f-title">
   <div class="f-kicker">Fiche projet investissement</div>
   <h1>${esc(title)}</h1>
   <div class="f-meta">${meta1}</div>
   ${client ? `<div class="f-meta">Présentée à <b>${esc(client)}</b></div>` : ""}
   ${address ? `<div class="f-meta">${esc(address)}</div>` : ""}
  </div>
 </div>
 <div class="f-kpis">${kpisHtml}</div>
 <div class="f-row trois">
  <div class="f-sec"><h3>Le projet</h3><div class="f-figs">${figs}</div><div class="f-fin">${financement}</div></div>
  <div class="f-sec"><h3>Loyers mensuels par logement</h3><div class="f-bars${compact ? " compact" : ""}">${barres}</div></div>
  <div class="f-sec f-loc" data-section="localisation"><h3>Localisation</h3>${localisation}</div>
 </div>
 ${tableLots}
 <div class="f-row">
  <div class="f-sec f-chart"><h3>Projection cumulée sur 8 ans</h3>${projection}</div>
  <div class="f-sec"><h3>Indicateurs clés</h3><table class="f-ind"><tbody>${indic}</tbody></table></div>
 </div>
 <div class="f-sec f-app">
  <h3>Notre appréciation <span class="pill">${esc(recommandation)}</span></h3>
  <div class="f-cols">
   <div><h4>Le projet</h4>${texte(data.description)}</div>
   <div><h4>Travaux prévus</h4>${texte(data.travaux)}</div>
   <div><h4>Atouts et stratégie</h4>${texte(data.atouts)}</div>
  </div>
 </div>
 <div class="f-bas">
  <div class="f-disc">${esc(MENTION_PREVISIONNELLE)}</div>
  <div class="f-foot"><span><b>Profero Invest</b> · Transformer vos ambitions en investissements réussis</span><span>Document généré le ${esc(dateEdition)}</span></div>
 </div>
</div>
<script>
(function(){
  var b=document.getElementById("btn-imprimer"),fait=false;
  function pret(){if(fait)return;fait=true;b.disabled=false;b.textContent="Télécharger en PDF";}
  setTimeout(pret,5000);
  window.addEventListener("load",function(){
    if(document.fonts&&document.fonts.ready){document.fonts.ready.then(pret,pret);}else{pret();}
  });
})();
</script>
</body></html>`;
}
