// src/Invest/releveLaserVisite.mjs — relevé laser (iMapper) joint à la visite
// terrain d'un bien (projet docs/projets/visite-terrain-plan-decoupe.md,
// tâche 2).
//
// Module PUR : aucun accès Supabase, aucun React, aucune horloge (horodatage,
// date d'import et auteur arrivent en paramètre), aucun effet de bord. La
// lecture des fichiers et l'envoi dans le stockage vivent dans Biens.jsx.
// Couvert par scripts/verif-invest-releve-laser-visite.mjs.
//
// Le conseiller exporte de iMapper, pour chaque niveau (un DXF iMapper = un
// niveau ou un logement), le plan « pour AutoCAD (plan éditable) » (DXF) et
// le PDF « pour les devis ». Les fichiers d'ORIGINE sont gardés tels quels
// (Profero Plan pourra les réimporter, tâche 5) dans le bucket privé
// `invest-documents`, dossier `biens/{bienId}/releve/`, sous le nom
// `{niveauId}_{horodatage}.dxf|pdf`.
//
// Où est la liste : `visite_data.mode_visite_terrain.releve_laser` =
//   { version: 1, niveaux: [{
//       id,                     // "n" + horodatage (ms) de création, ex. "n1797416571000"
//       libelle,                // « RDC », « R+1 », « Logement 2 »…
//       ordre,                  // entier, tri d'affichage
//       hsp_m,                  // hauteur sous plafond MESURÉE (m) ou null
//       hsp_statut,             // "mesuree" | "inconnue" — jamais une valeur par défaut présentée comme mesurée
//       fichiers: { dxf: { chemin, nom } | null, pdf: { chemin, nom } | null },
//       synthese: null | {      // calculée UNE fois à l'import, depuis la géométrie du DXF
//         pieces: [{ nom, type, surface_m2 }],
//         surface_totale_m2, nb_pieces,
//         alertes: [{ code, texte }],   // alertes de l'import iMapper (releveImapper.mjs)
//         version_plan,          // n° de la version du plan importée si le DXF en contenait plusieurs, sinon null
//       },
//       importe_le,             // ISO, date de l'import du DXF (fournie par l'écran)
//       importe_par,            // nom du conseiller
//   }] }
//
// RÈGLES :
//  • Les surfaces viennent TOUJOURS de la géométrie du DXF, par les fonctions
//    du relevé iMapper de Rénovation (releveDepuisDXF, calculerMetres) : même
//    calcul que la page Plans, jamais une saisie à la main.
//  • La hauteur sous plafond non mesurée reste « non mesurée » : la valeur par
//    défaut de iMapper (HSP_DEFAUT) n'est affichée qu'avec la mention « par
//    défaut, non mesurée ».
//  • Les 37 visites existantes n'ont pas cette clé : elle se lit comme un
//    relevé vide, rien d'autre n'est touché.

import { releveDepuisDXF, calculerMetres, HSP_DEFAUT, MSG_DXF_SANS_PIECES, TYPES_PIECE } from "../Renovation/releveImapper.mjs";

export { HSP_DEFAUT, MSG_DXF_SANS_PIECES, TYPES_PIECE };

export const VERSION_RELEVE_LASER = 1;
export const HSP_MESUREE = "mesuree";
export const HSP_INCONNUE = "inconnue";
export const DOSSIER_RELEVE = "releve";
export const MAX_NIVEAUX = 30;
export const HSP_MIN_M = 1.5;
export const HSP_MAX_M = 8;
export const EXTENSIONS_RELEVE = ["dxf", "pdf"];
export const LIBELLES_SUGGERES = ["RDC", "R+1", "R+2", "R+3", "R+4", "R+5", "Sous-sol", "Combles"];

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RE_ID_NIVEAU = /^n\d{13}(?:_\d{1,3})?$/;
const RE_NOM_FICHIER = /^n\d{13}(?:_\d{1,3})?_\d{13}\.(?:dxf|pdf)$/;

const arrondi2 = (v) => Math.round(Number(v) * 100) / 100;
const fr = (n, d = 2) => Number(n).toFixed(d).replace(".", ",");
const texte = (v, max = 200) => (typeof v === "string" ? v.trim().slice(0, max) : "");

/** Identifiant de niveau valide ? */
export const idNiveauValide = (id) => RE_ID_NIVEAU.test(String(id ?? ""));

/** Relevé laser vide (visite sans relevé). */
export const releveLaserVide = () => ({ version: VERSION_RELEVE_LASER, niveaux: [] });

function normaliserFichier(f) {
  const chemin = typeof f?.chemin === "string" ? f.chemin.trim() : "";
  if (!chemin) return null;
  return { chemin, nom: texte(f.nom, 255) || chemin.split("/").pop() };
}

function normaliserSynthese(s) {
  if (!s || typeof s !== "object" || !Array.isArray(s.pieces)) return null;
  const pieces = s.pieces.map((p) => ({
    nom: texte(p?.nom, 120) || "Pièce",
    type: typeof p?.type === "string" ? p.type : "autre",
    surface_m2: Number.isFinite(Number(p?.surface_m2)) ? arrondi2(p.surface_m2) : null,
  }));
  const somme = pieces.every((p) => p.surface_m2 != null)
    ? arrondi2(pieces.reduce((t, p) => t + p.surface_m2, 0)) : null;
  return {
    pieces,
    surface_totale_m2: Number.isFinite(Number(s.surface_totale_m2)) && s.surface_totale_m2 !== null ? arrondi2(s.surface_totale_m2) : somme,
    nb_pieces: pieces.length,
    alertes: (Array.isArray(s.alertes) ? s.alertes : [])
      .map((a) => (typeof a === "string" ? { code: "alerte", texte: a } : { code: texte(a?.code, 60) || "alerte", texte: texte(a?.texte, 600) }))
      .filter((a) => a.texte),
    version_plan: Number.isInteger(s.version_plan) ? s.version_plan : null,
  };
}

/** Niveau propre (tolérant). null si l'identifiant est invalide. */
export function normaliserNiveau(n, i = 0) {
  if (!n || typeof n !== "object" || !idNiveauValide(n.id)) return null;
  const hsp = Number(n.hsp_m);
  const mesuree = n.hsp_statut === HSP_MESUREE && n.hsp_m !== null && n.hsp_m !== "" && Number.isFinite(hsp) && hsp >= HSP_MIN_M && hsp <= HSP_MAX_M;
  return {
    id: n.id,
    libelle: typeof n.libelle === "string" ? n.libelle.slice(0, 60) : "",
    ordre: Number.isFinite(Number(n.ordre)) ? Math.trunc(Number(n.ordre)) : i,
    hsp_m: mesuree ? arrondi2(hsp) : null,
    hsp_statut: mesuree ? HSP_MESUREE : HSP_INCONNUE,
    fichiers: { dxf: normaliserFichier(n.fichiers?.dxf), pdf: normaliserFichier(n.fichiers?.pdf) },
    synthese: normaliserSynthese(n.synthese),
    importe_le: typeof n.importe_le === "string" ? n.importe_le : null,
    importe_par: typeof n.importe_par === "string" ? n.importe_par : "",
  };
}

const trier = (niveaux) => [...niveaux].sort((a, b) => a.ordre - b.ordre || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

/** Relevé laser propre : absent ou illisible → vide ; doublons d'id retirés ; tri par ordre. */
export function normaliserReleveLaser(raw) {
  const liste = Array.isArray(raw?.niveaux) ? raw.niveaux : [];
  const vus = new Set();
  const niveaux = [];
  liste.forEach((n, i) => {
    const p = normaliserNiveau(n, i);
    if (!p || vus.has(p.id)) return;
    vus.add(p.id);
    niveaux.push(p);
  });
  return { version: VERSION_RELEVE_LASER, niveaux: trier(niveaux).slice(0, MAX_NIVEAUX) };
}

/** Premier libellé de la liste suggérée pas encore pris (« RDC », puis « R+1 »…). */
export function libelleNiveauSuggere(niveaux) {
  const pris = new Set((Array.isArray(niveaux) ? niveaux : []).map((n) => String(n?.libelle || "").trim().toLowerCase()));
  return LIBELLES_SUGGERES.find((l) => !pris.has(l.toLowerCase())) || `Niveau ${(niveaux?.length || 0) + 1}`;
}

/**
 * Nouveau niveau vide. `horodatage` (ms) vient de l'écran ; l'identifiant est
 * rendu unique dans le relevé. null si l'horodatage est invalide ou le
 * nombre maximal de niveaux atteint.
 */
export function nouveauNiveau(releve, horodatage) {
  const r = normaliserReleveLaser(releve);
  const h = Math.trunc(Number(horodatage));
  if (!Number.isFinite(h) || h < 1e12 || h >= 1e13 || r.niveaux.length >= MAX_NIVEAUX) return null;
  const ids = new Set(r.niveaux.map((n) => n.id));
  let id = `n${h}`;
  for (let k = 2; ids.has(id) && k < 1000; k++) id = `n${h}_${k}`;
  return {
    id,
    libelle: libelleNiveauSuggere(r.niveaux),
    ordre: r.niveaux.reduce((m, n) => Math.max(m, n.ordre + 1), 0),
    hsp_m: null, hsp_statut: HSP_INCONNUE,
    fichiers: { dxf: null, pdf: null },
    synthese: null, importe_le: null, importe_par: "",
  };
}

export function ajouterNiveau(releve, niveau) {
  const r = normaliserReleveLaser(releve);
  const n = normaliserNiveau(niveau, r.niveaux.length);
  if (!n || r.niveaux.some((x) => x.id === n.id)) return r;
  return normaliserReleveLaser({ niveaux: [...r.niveaux, n] });
}

/** Modifie un niveau : `patch` objet ou fonction (niveau → patch). */
export function majNiveau(releve, id, patch) {
  const r = normaliserReleveLaser(releve);
  return normaliserReleveLaser({
    niveaux: r.niveaux.map((n) => {
      if (n.id !== id) return n;
      const p = typeof patch === "function" ? patch(n) : patch;
      return { ...n, ...(p || {}), id: n.id };
    }),
  });
}

export function retirerNiveau(releve, id) {
  const r = normaliserReleveLaser(releve);
  return { ...r, niveaux: r.niveaux.filter((n) => n.id !== id) };
}

/**
 * Hauteur sous plafond saisie (virgule acceptée). Vide → non mesurée.
 * → { ok:true, hsp_m, hsp_statut } ou { ok:false, erreur }.
 */
export function lireHsp(saisie) {
  const s = String(saisie ?? "").trim().replace(/\s/g, "").replace(",", ".").replace(/m$/i, "");
  if (!s) return { ok: true, hsp_m: null, hsp_statut: HSP_INCONNUE };
  if (!/^\d+(\.\d+)?$/.test(s)) return { ok: false, erreur: "Hauteur illisible : saisissez par exemple 2,55." };
  const v = Number(s);
  if (!(v >= HSP_MIN_M && v <= HSP_MAX_M)) return { ok: false, erreur: `Hauteur hors limites (entre ${fr(HSP_MIN_M)} et ${fr(HSP_MAX_M)} m).` };
  return { ok: true, hsp_m: arrondi2(v), hsp_statut: HSP_MESUREE };
}

/** Texte de la hauteur sous plafond d'un niveau : mesurée, ou « par défaut, non mesurée ». */
export function texteHsp(niveau) {
  if (niveau?.hsp_statut === HSP_MESUREE && Number(niveau?.hsp_m) > 0) return `${fr(niveau.hsp_m)} m (mesurée)`;
  return `non mesurée — ${fr(HSP_DEFAUT)} m par défaut, pas une mesure`;
}

/** Saisie affichée dans le champ HSP (« 2,55 » ou vide). */
export const saisieHsp = (niveau) => (niveau?.hsp_statut === HSP_MESUREE && niveau?.hsp_m != null ? fr(niveau.hsp_m) : "");

// ── Stockage ────────────────────────────────────────────────────────────────

/**
 * Chemin Storage d'un fichier de relevé :
 * `biens/{bienId}/releve/{niveauId}_{horodatage}.{dxf|pdf}`.
 * null si un paramètre est invalide (bien, niveau, horodatage ms, extension).
 */
export function cheminReleveVisite(bienId, niveauId, horodatage, extension) {
  const h = Math.trunc(Number(horodatage));
  const ext = String(extension ?? "").toLowerCase().replace(/^\./, "");
  if (!RE_UUID.test(String(bienId ?? "")) || !idNiveauValide(niveauId)) return null;
  if (!Number.isFinite(h) || h < 1e12 || h >= 1e13 || !EXTENSIONS_RELEVE.includes(ext)) return null;
  return `biens/${String(bienId)}/${DOSSIER_RELEVE}/${niveauId}_${h}.${ext}`;
}

/** Le chemin est-il bien un fichier de relevé de CE bien ? (défense avant suppression) */
export function cheminReleveDuBien(bienId, chemin) {
  const prefixe = `biens/${String(bienId ?? "")}/${DOSSIER_RELEVE}/`;
  return RE_UUID.test(String(bienId ?? "")) && typeof chemin === "string"
    && chemin.startsWith(prefixe) && RE_NOM_FICHIER.test(chemin.slice(prefixe.length));
}

/** Chemins des fichiers d'un niveau (à supprimer avec lui), filtrés par la défense ci-dessus. */
export function cheminsFichiersNiveau(bienId, niveau) {
  return [niveau?.fichiers?.dxf?.chemin, niveau?.fichiers?.pdf?.chemin].filter((c) => cheminReleveDuBien(bienId, c));
}

/** Extension d'un nom de fichier déposé (« plan.DXF » → "dxf"). */
export const extensionFichier = (nom) => String(nom || "").toLowerCase().split(".").pop();

// ── Synthèse (depuis la géométrie du DXF) ──────────────────────────────────

/**
 * Synthèse stockée d'un relevé iMapper (sortie de releveDepuisDXF ou
 * assemblerReleve) : pièces (nom, type, surface au sol), total, alertes.
 * Surfaces par calculerMetres (même calcul que la page Plans).
 */
export function syntheseNiveau(releve, { version_plan = null } = {}) {
  if (!releve || !Array.isArray(releve.pieces)) return null;
  const m = calculerMetres(releve);
  const pieces = releve.pieces.map((p) => ({
    nom: p.nom, type: p.type || "autre",
    surface_m2: arrondi2(m.pieces.find((l) => l.id === p.id)?.sol ?? 0),
  }));
  return normaliserSynthese({
    pieces,
    surface_totale_m2: arrondi2(m.total.sol ?? 0),
    alertes: (releve.alertes || []).map((a) => ({ code: a.code, texte: a.texte })),
    version_plan: Number.isInteger(version_plan) ? version_plan : null,
  });
}

/**
 * Texte d'un DXF iMapper → { ok:true, synthese } ou { ok:false, erreur }
 * (ex. MSG_DXF_SANS_PIECES) ou, si le DXF contient plusieurs versions du plan
 * et qu'aucune n'est choisie, { ok:false, choix:"version", versions }.
 */
export function analyserDxfNiveau(dxfTexte, { version = null } = {}) {
  if (typeof dxfTexte !== "string" || !dxfTexte.trim()) return { ok: false, erreur: "Fichier DXF vide ou illisible." };
  let res;
  try {
    res = releveDepuisDXF(dxfTexte, { maintenant: null, version });
  } catch {
    return { ok: false, erreur: "Fichier DXF illisible : réexportez « pour AutoCAD (plan éditable) » depuis iMapper." };
  }
  if (!res.ok) return res.choix ? { ok: false, choix: res.choix, versions: res.versions } : { ok: false, erreur: res.erreur };
  const v = res.releve.alertes.some((a) => a.code === "plusieurs_versions") ? Number(version) : null;
  return { ok: true, synthese: syntheseNiveau(res.releve, { version_plan: v }) };
}

/** Alertes à afficher pour un niveau : celles de l'import, plus la hauteur non mesurée et le PDF manquant. */
export function alertesNiveau(niveau) {
  const liste = [...(niveau?.synthese?.alertes || [])];
  if (niveau?.fichiers?.dxf) {
    if (niveau.hsp_statut !== HSP_MESUREE) liste.unshift({ code: "hsp_non_mesuree", texte: `Hauteur sous plafond non mesurée : ${fr(HSP_DEFAUT)} m seront appliqués par défaut. À mesurer au laser.` });
    if (!niveau.fichiers.pdf) liste.push({ code: "pdf_manquant", texte: "PDF « pour les devis » pas encore déposé." });
  }
  return liste;
}

/**
 * Totaux du relevé : niveaux, niveaux importés, pièces, surface totale des
 * niveaux importés. `complet` = faux si un niveau n'a pas encore son DXF
 * (le total est alors partiel et doit le dire).
 */
export function totauxReleveLaser(releve) {
  const r = normaliserReleveLaser(releve);
  const importes = r.niveaux.filter((n) => n.synthese);
  return {
    nb_niveaux: r.niveaux.length,
    nb_niveaux_importes: importes.length,
    nb_pieces: importes.reduce((t, n) => t + n.synthese.nb_pieces, 0),
    surface_totale_m2: importes.length ? arrondi2(importes.reduce((t, n) => t + (n.synthese.surface_totale_m2 || 0), 0)) : null,
    complet: r.niveaux.length > 0 && importes.length === r.niveaux.length,
    hsp_non_mesurees: r.niveaux.filter((n) => n.hsp_statut !== HSP_MESUREE).length,
  };
}

export const texteSurface = (v) => (v == null ? "—" : `${fr(v)} m²`);

// ── Fusion à l'enregistrement ──────────────────────────────────────────────

const horodatageChemin = (f) => Number((/_(\d{13})\.(?:dxf|pdf)$/.exec(f?.chemin || "") || [])[1] || 0);

/**
 * Un même niveau vu par l'écran et par la base : libellé, ordre et hauteur
 * de l'écran ; pour chaque fichier, le plus récent des deux (horodatage du
 * nom), la synthèse et la date d'import suivant le DXF retenu. Ainsi un écran
 * resté ouvert sans le dernier import ne l'efface pas.
 */
function fusionnerNiveau(l, e) {
  const dxfBase = horodatageChemin(e.fichiers.dxf) > horodatageChemin(l.fichiers.dxf);
  const pdfBase = horodatageChemin(e.fichiers.pdf) > horodatageChemin(l.fichiers.pdf);
  const src = dxfBase ? e : l;
  return {
    ...l,
    fichiers: { dxf: src.fichiers.dxf, pdf: (pdfBase ? e : l).fichiers.pdf },
    synthese: src.synthese, importe_le: src.importe_le, importe_par: src.importe_par,
  };
}

/**
 * Relevé à écrire : niveaux de l'écran (fusionnés avec leur version en base,
 * voir fusionnerNiveau), puis niveaux déjà enregistrés que l'écran ne connaît
 * pas, moins les niveaux supprimés depuis l'écran (jamais réintroduits).
 */
export function fusionnerReleveLaser(local, enregistre, supprimes = []) {
  const retires = new Set(Array.isArray(supprimes) ? supprimes : []);
  const base = new Map(normaliserReleveLaser(enregistre).niveaux.map((n) => [n.id, n]));
  const l = normaliserReleveLaser(local).niveaux.map((n) => (base.has(n.id) ? fusionnerNiveau(n, base.get(n.id)) : n));
  const ids = new Set(l.map((n) => n.id));
  const e = [...base.values()].filter((n) => !ids.has(n.id));
  return normaliserReleveLaser({ niveaux: [...l, ...e].filter((n) => !retires.has(n.id)) });
}
