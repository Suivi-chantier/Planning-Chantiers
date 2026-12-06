// detectionDevise — une facture lue est-elle dans une AUTRE MONNAIE que l'euro ?
//
// Tâche 6 du projet docs/projets/import-factures-groupe.md. Une seule règle
// pour tous les circuits qui enregistrent une facture :
//  - import groupé (liste « À attribuer », attribution groupée) ;
//  - saisie unitaire « Nouvelle facture » (chantier et frais généraux) et
//    « Scanner un document ».
// Constat réel (06/12/2026) : la lecture (service analyse-facture) recopie le
// montant d'une facture en dollars SANS devise (SUPABASE 35 $ enregistrée à
// 35 €, débit réel 31,24 € + 1,02 € de frais) ; elle ne le dit que dans ses
// remarques (`incertitudes`), et le nom du fichier porte souvent « 35.00$ ».
//
// JAMAIS de conversion, JAMAIS de taux : le montant en euros est celui débité
// sur le relevé bancaire, saisi à la main. Ce module ne fait que repérer.
//
// Règles volontairement simples et explicites (prudence sur les faux
// positifs : un « $ » isolé dans un texte ne suffit pas) :
//  1. champ de devise de la lecture (`devise`, `currency`, `monnaie`) s'il
//     existe et n'est pas l'euro ;
//  2. nom du fichier : symbole ou code COLLÉ à un montant (« 35.00$ »,
//     « $35.00 », « 120 USD », « £18.50 », « CHF 40 ») ;
//  3. remarque de la lecture : « facture / montants / exprimés / prix … en
//     dollars | USD | livres sterling | GBP | francs suisses | CHF … »
//     (pas de négation ni d'euro entre les deux).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade front : detectionDevise.js.

import { toNum } from "./factureScannee.mjs";

/** Devises reconnues (code ISO → libellé au pluriel, symbole d'affichage). */
export const DEVISES = {
  USD: { libelle: "dollars", symbole: "$" },
  GBP: { libelle: "livres sterling", symbole: "£" },
  CHF: { libelle: "francs suisses", symbole: "CHF" },
  CAD: { libelle: "dollars canadiens", symbole: "CAD" },
  AUD: { libelle: "dollars australiens", symbole: "AUD" },
};

const AUCUNE = Object.freeze({ etrangere: false, devise: null, libelle: null, symbole: null, raison: null, indice: null, montantLu: null });

function resultat(code, raison, indice, montantLu) {
  const d = DEVISES[code] || { libelle: code, symbole: code };
  return { etrangere: true, devise: code, libelle: d.libelle, symbole: d.symbole, raison, indice, montantLu: montantLu ?? null };
}

// ── 1. Champ de devise de la lecture ─────────────────────────────────────────
const EUROS = /^(?:EUR|EUROS?|€)$/i;
function codeDepuisChamp(v) {
  const s = String(v ?? "").trim();
  if (!s || EUROS.test(s)) return null;
  if (s === "$" || /^US\s?\$$/i.test(s)) return "USD";
  if (s === "£") return "GBP";
  const c = s.toUpperCase();
  if (/^[A-Z]{3}$/.test(c)) return c;
  return null;
}

// ── 2. Nom du fichier ────────────────────────────────────────────────────────
const MONTANT = String.raw`(\d+(?:[.,]\d{1,2})?)`;
const AVANT = String.raw`(?:^|[\s_(-])`;
const APRES = String.raw`(?=$|[\s_),-]|\.)`;
const SYMBOLES = String.raw`(US\$|C\$|A\$|\$|£)`;
const CODES = String.raw`(USD|GBP|CHF|CAD|AUD)`;
const NOM_SUFFIXE = new RegExp(`${AVANT}${MONTANT}\\s?(US\\$|C\\$|A\\$|\\$|£|USD|GBP|CHF|CAD|AUD)${APRES}`, "i");
const NOM_PREFIXE = new RegExp(`${AVANT}(?:${SYMBOLES}|${CODES})\\s?${MONTANT}${APRES}`, "i");

function codeDepuisMarque(m) {
  const s = String(m || "").toUpperCase();
  if (s === "$" || s === "US$") return "USD";
  if (s === "£") return "GBP";
  if (s === "C$") return "CAD";
  if (s === "A$") return "AUD";
  return DEVISES[s] ? s : null;
}

/** Devise lue dans UN nom de fichier : { devise, montant, extrait } ou null. */
export function deviseNomFichier(nom) {
  const s = String(nom || "");
  if (!s || s.includes("€")) return null;
  let m = s.match(NOM_SUFFIXE);
  if (m) {
    const code = codeDepuisMarque(m[2]);
    if (code) return { devise: code, montant: toNum(m[1].replace(",", ".")), extrait: /^[a-z]{3}$/i.test(m[2]) ? `${m[1]} ${m[2]}` : `${m[1]}${m[2]}` };
  }
  m = s.match(NOM_PREFIXE);
  if (m) {
    const code = codeDepuisMarque(m[1] || m[2]);
    if (code) return { devise: code, montant: toNum(m[3].replace(",", ".")), extrait: m[1] ? `${m[1]}${m[3]}` : `${m[2]} ${m[3]}` };
  }
  return null;
}

// ── 3. Remarques de la lecture ───────────────────────────────────────────────
// Ordre : les dollars précisés (canadiens, australiens) avant « dollars ».
const MONNAIES_TEXTE = [
  ["CAD", String.raw`dollars?\s+canadiens?|CAD\b|C\$`],
  ["AUD", String.raw`dollars?\s+australiens?|AUD\b|A\$`],
  ["USD", String.raw`dollars?(?:\s+(?:US|am[ée]ricains?))?\b|USD\b|US\s?\$`],
  ["GBP", String.raw`livres?\s+sterling\b|GBP\b`],
  ["CHF", String.raw`francs?\s+suisses?\b|CHF\b`],
];
const CONTEXTE = String.raw`\b(?:factur\w*|montants?|exprim\w*|libell\w*|prix|totale?s?|totaux|tarifs?|payables?)`;
const REMARQUES = MONNAIES_TEXTE.map(([code, motif]) => [code, new RegExp(`${CONTEXTE}([^.]{0,40}?)\\ben\\s+(?:${motif})`, "i")]);
const CHAMP_TEXTE = new RegExp(String.raw`\b(?:devise|monnaie)\b[^.]{0,20}?\b(USD|GBP|CHF|CAD|AUD)\b`, "i");
// Entre le mot de contexte et « en dollars » : ni négation ni euro
// (« facture en euros, pas en dollars » n'est PAS une facture en dollars).
const ENTRE_INTERDIT = /\b(?:euros?|EUR|pas|non|ni|sans|aucune?|plut[ôo]t|lieu)\b|€/i;

/** Devise indiquée par UNE remarque de la lecture : code ou null. */
export function deviseRemarque(texte) {
  const t = String(texte || "");
  if (!t) return null;
  for (const [code, re] of REMARQUES) {
    const m = t.match(re);
    if (m && !ENTRE_INTERDIT.test(m[1] || "")) return code;
  }
  const c = t.match(CHAMP_TEXTE);
  return c ? c[1].toUpperCase() : null;
}

/**
 * La facture est-elle dans une autre monnaie que l'euro ?
 * Indices, du plus sûr au plus faible : champ de devise de la lecture, nom du
 * fichier, remarque de la lecture.
 * @param {{ extraction?: object|null, nomsFichiers?: string[], incertitudes?: string[], montantLu?: number|string|null }} p
 *   montantLu : montant lu dans la devise (TTC de préférence) ; à défaut, celui de la lecture ou du nom du fichier.
 * @returns {{ etrangere: boolean, devise: string|null, libelle: string|null, symbole: string|null,
 *             raison: string|null, indice: string|null, montantLu: number|null }}
 */
export function detecterDevise({ extraction = null, nomsFichiers = [], incertitudes = [], montantLu = null } = {}) {
  const ext = extraction && typeof extraction === "object" && !Array.isArray(extraction) ? extraction : null;
  const noms = (Array.isArray(nomsFichiers) ? nomsFichiers : [nomsFichiers]).map((n) => String(n || "")).filter(Boolean);
  const remarques = [
    ...(Array.isArray(incertitudes) ? incertitudes : []),
    ...(Array.isArray(ext?.incertitudes) ? ext.incertitudes : []),
  ].map((x) => String(x ?? ""));
  const montantLecture = toNum(montantLu) ?? toNum(ext?.montant_ttc) ?? toNum(ext?.montant_ht);

  for (const cle of ["devise", "currency", "monnaie"]) {
    const code = codeDepuisChamp(ext?.[cle]);
    if (code) return resultat(code, `la lecture indique la devise ${code}`, String(ext[cle]), montantLecture);
  }
  for (const nom of noms) {
    const d = deviseNomFichier(nom);
    if (d) return resultat(d.devise, `le nom du fichier porte un montant en ${DEVISES[d.devise].libelle} (« ${d.extrait} »)`, nom, montantLecture ?? d.montant);
  }
  for (const r of remarques) {
    const code = deviseRemarque(r);
    if (code) return resultat(code, `la lecture signale une facture en ${DEVISES[code]?.libelle || code}`, r, montantLecture);
  }
  return { ...AUCUNE };
}

/** Même détection pour une ligne « À attribuer » (colonnes lues + lecture brute si chargée). */
export function detecterDeviseLigne(ligne = {}, extraction = null) {
  const l = ligne || {};
  return detecterDevise({
    extraction,
    nomsFichiers: [l.nom_fichier],
    incertitudes: Array.isArray(l.incertitudes) ? l.incertitudes : [],
    montantLu: toNum(l.montant_ttc) ?? toNum(l.montant_ht),
  });
}

const nombreFr = (n) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** « 35,00 $ » / « 18,50 £ » / « 40,00 CHF » ; « montant non lu » sinon. */
export function montantDansDevise(montant, dev) {
  const n = toNum(montant);
  if (n == null) return "montant non lu";
  return `${nombreFr(n)} ${dev?.symbole || dev?.devise || ""}`.trim();
}

/** Montant d'une ligne en devise, jamais présenté en euros : « 35,00 (USD, à convertir) ». */
export function montantDeviseAffiche(montant, dev) {
  const n = toNum(montant);
  if (n == null) return `illisible (${dev?.devise || "devise étrangère"})`;
  return `${nombreFr(n)} (${dev?.devise || "devise étrangère"}, à convertir)`;
}

/** Badge de la liste : « $ USD », « £ GBP », « CHF ». */
export function badgeDevise(dev) {
  if (!dev?.etrangere) return "";
  return dev.symbole && dev.symbole !== dev.devise ? `${dev.symbole} ${dev.devise}` : dev.devise;
}

/** Texte de l'encadré orange de l'écran de vérification. */
export function texteEncadreDevise(dev) {
  if (!dev?.etrangere) return "";
  const lu = toNum(dev.montantLu) != null ? `${montantDansDevise(dev.montantLu, dev)} lus` : "montant lu non repris";
  return `Facture en ${dev.libelle} (${lu}) : les montants doivent être saisis en euros — reprenez le montant débité sur votre relevé bancaire (frais de carte compris ou non selon votre usage).`;
}

/** Pourquoi l'encadré s'affiche, en clair. */
export function texteIndiceDevise(dev) {
  if (!dev?.etrangere || !dev.raison) return "";
  return `Repéré parce que ${dev.raison}. Aucune conversion n'est faite par l'application.`;
}

/** Case à cocher obligatoire avant l'enregistrement. */
export const LIBELLE_CASE_EUROS = "J'ai saisi les montants en euros";

/**
 * Précision des écrans de facture de CHANTIER (Rapprochement, Scanner) : la TVA
 * et le TTC y viennent de la lecture et ne se saisissent pas.
 */
export const COMPLEMENT_DEVISE_CHANTIER = "La TVA et le TTC lus dans cette monnaie ne seront pas enregistrés (non modifiables sur cet écran) : saisissez le montant HT et les frais en euros.";

/** Raison d'exclusion de l'attribution groupée. */
export function raisonDeviseNonGroupable(dev) {
  return `Facture en ${dev?.libelle || "devise étrangère"} : à attribuer une par une pour saisir le montant en euros`;
}

/** Message de refus tant que la case n'est pas cochée. */
export function texteRefusDevise(dev) {
  return `Facture en ${dev?.libelle || "devise étrangère"} : saisissez les montants en euros (montant débité sur le relevé bancaire), puis cochez « ${LIBELLE_CASE_EUROS} » avant d'enregistrer.`;
}

/**
 * Garde d'ENREGISTREMENT (couche données) : message de refus si la facture est
 * en devise étrangère et que « J'ai saisi les montants en euros » n'est pas
 * coché, sinon null. Non bloquant une fois la case cochée.
 */
export function refusEnregistrementDevise({ extraction = null, nomsFichiers = [], montantsEnEuros = false } = {}) {
  const dev = detecterDevise({ extraction, nomsFichiers });
  if (!dev.etrangere || montantsEnEuros) return null;
  return texteRefusDevise(dev);
}
