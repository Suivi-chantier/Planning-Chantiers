// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — PDF iMapper « pour les devis » importé avec le DXF (projet
// plan-decoupe-premiers-retours, tâche 2 ; « Oui, ajoute l'import du PDF avec
// les photos », François, 17/12/2026).
// Module PUR (aucune base, aucune horloge, aucun réseau) ; façade pdfImapperPlan.js.
//
// La LECTURE du PDF (texte des pages par pdf.js, découpage par pièce, photos de
// chaque page) est celle de la page Plans de Rénovation : une seule source,
// src/Renovation/releveImapperImport.js (lirePdfImapperFichier) et
// src/Renovation/releveImapper.mjs (decouperPdfImapper). Ce module ne fait que :
//   1. ranger ce qui a été lu en une « fiche du PDF » d'un niveau (pièces du
//      PDF, aire, périmètre, murs, CHEMINS des photos dans le stockage privé ;
//      jamais d'URL) ;
//   2. retrouver chaque pièce du PDF dans le plan PAR SA SURFACE : la surface du
//      moteur (area_m2, jamais recalculée) à 0,01 m² près (le PDF arrondit au
//      centième). Une seule pièce possible → elle s'appelle « Pièce N » (N du
//      PDF) et reçoit ses photos. Deux possibles, ou aucune → pas de nom deviné :
//      la pièce reste « Pièce à définir N » et l'écran le dit ;
//   3. signaler les écarts : pièce du PDF proche d'une seule pièce du plan
//      sans être égale (« Pièce 2 : 73,94 m² dans le PDF, 73,90 m² dans le
//      plan »), pièce du PDF non retrouvée, pièce du plan absente du PDF.
// Tâche 4 : une pièce dont le contour a été corrigé dans l'application (deux
// pièces qui se recouvraient) n'a plus la surface du PDF. Elle est retrouvée par
// sa surface À L'IMPORT (properties.correction_contour.surface_origine_m2) et
// garde son nom et ses photos ; le bloc dit « modifiée dans l'application »,
// pas « écart » ni « non retrouvée ». Une pièce réunie à une autre est dite
// réunie ; une pièce créée par une correction n'est pas une alerte d'import.
// Positions des pastilles photo sur le dessin : NON reportées sur le plan. Le
// PDF donne leurs coordonnées sur la page, mais aucun repère commun entre la
// page et le plan (ni origine, ni rotation) : il faudrait les deviner.
// ─────────────────────────────────────────────────────────────────────────────
import { nomsPieces } from "../nomsPieces.mjs";

export const VERSION_FICHE_PDF = 1;
/** Écart de surface accepté pour reconnaître une pièce du PDF dans le plan (le PDF arrondit au centième). */
export const TOLERANCE_SURFACE_M2 = 0.01;
/** Au-delà de la tolérance, une pièce seule à moins de cet écart est signalée comme « écart » (jamais nommée). */
export const ECART_SIGNALE_M2 = 0.5;
export const ECART_SIGNALE_PART = 0.03;
export const TITRE_PDF = "PDF iMapper (photos des pièces)";
export const MSG_PIECE_NON_RETROUVEE = "pièce du PDF non retrouvée";
export const MSG_POSITIONS_PHOTOS = "Les numéros des photos sont dessinés sur le plan du PDF, sans repère commun avec le plan importé : ils ne sont pas reportés sur le plan. Les photos sont rangées par pièce, dans l'ordre 1 à 10 du PDF.";

const fr2 = (v) => Number(v).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** « 73,94 m² » ; inconnue → null. */
export const texteM2 = (v) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : `${fr2(v)} m²`);
const metres = (mm) => (Number.isFinite(Number(mm)) ? `${fr2(Number(mm) / 1000)} m` : null);
/** Nom d'une pièce du PDF (« Pièce 2 »). */
export const nomPiecePdf = (num) => `Pièce ${num}`;
const estChemin = (c) => typeof c === "string" && c.length > 0 && !/^[a-z]+:|[?#]|token=/i.test(c);

// ── Dossier de stockage (bucket privé chantier-documents, dossier de l'étude) ──
/** Dossier du PDF d'un niveau : division/etudes/<étude>/niveaux/<niveau>/pdf-imapper. */
export const dossierPdfNiveau = (etudeId, niveauId) => `division/etudes/${etudeId}/niveaux/${niveauId}/pdf-imapper`;
/** Fichier de la fiche du PDF (le plus récent fait foi). */
export const SUFFIXE_FICHE = "fiche-pdf-imapper.json";

// ── Lecture (entrées de lirePdfImapperFichier) → pièces du PDF ───────────────
/**
 * entrees : [{ nom, lecture: { piece_num, aire_m2, perimetre_mm, murs }, images: [...] }]
 * → [{ num, aire_m2, perimetre_mm, murs: [{ photo, longueur_mm }], nbPhotos, index }]
 * (pages illisibles, sans numéro ni aire, écartées).
 */
export function piecesDuPdf(entrees = []) {
  return (entrees || []).map((e, index) => ({ e, index }))
    .filter(({ e }) => Number.isFinite(e?.lecture?.piece_num) && Number.isFinite(e?.lecture?.aire_m2))
    .map(({ e, index }) => ({
      num: e.lecture.piece_num,
      aire_m2: e.lecture.aire_m2,
      perimetre_mm: Number.isFinite(e.lecture.perimetre_mm) ? e.lecture.perimetre_mm : null,
      murs: (e.lecture.murs || []).map((m) => ({ photo: m.photo ?? null, longueur_mm: m.longueur_mm ?? null })),
      nbPhotos: (e.images || []).length,
      index,
    }));
}

/** Nom du fichier d'une photo dans le stockage : piece-02_photo-07.jpg. */
export const nomFichierPhotoPdf = (num, k) => `piece-${String(num).padStart(2, "0")}_photo-${String(k).padStart(2, "0")}.jpg`;

/**
 * Fiche du PDF d'un niveau, enregistrée dans le stockage privé.
 * pdf : { nom, bucket, chemin, taille } ; pieces : piecesDuPdf ; chemins : { "num#k": chemin } ;
 * source : "depot" | "visite" ; date : texte ISO fourni par l'appelant.
 * CHEMINS seulement : un chemin qui ressemble à une URL est refusé (erreur).
 */
export function construireFichePdf({ niveauId, pdf, pieces = [], chemins = {}, source = "depot", date = null }) {
  const erreurs = [];
  if (!pdf || !estChemin(pdf.chemin)) erreurs.push("chemin du PDF absent ou invalide");
  const fiche = {
    version: VERSION_FICHE_PDF, niveau_id: niveauId ?? null, source, date,
    pdf: pdf ? { nom: pdf.nom ?? null, bucket: pdf.bucket ?? "chantier-documents", chemin: pdf.chemin ?? null, taille: pdf.taille ?? null } : null,
    pieces: pieces.map((p) => ({
      num: p.num, aire_m2: p.aire_m2, perimetre_mm: p.perimetre_mm ?? null, murs: p.murs || [],
      photos: [...Array(p.nbPhotos || 0).keys()].map((k) => ({ num: k + 1, chemin: chemins[`${p.num}#${k + 1}`] ?? null })),
    })),
  };
  for (const p of fiche.pieces) for (const ph of p.photos) if (ph.chemin !== null && !estChemin(ph.chemin)) erreurs.push(`photo ${ph.num} de la pièce ${p.num} : chemin invalide`);
  return { fiche, erreurs };
}

/** Fiche relue (JSON) → fiche normalisée, ou null si elle n'en est pas une. */
export function lireFichePdf(brut) {
  const f = typeof brut === "string" ? (() => { try { return JSON.parse(brut); } catch { return null; } })() : brut;
  if (!f || f.version !== VERSION_FICHE_PDF || !Array.isArray(f.pieces) || !f.pdf) return null;
  return {
    ...f,
    pieces: f.pieces.filter((p) => Number.isFinite(p?.num) && Number.isFinite(p?.aire_m2))
      .map((p) => ({ ...p, photos: (p.photos || []).filter((ph) => estChemin(ph?.chemin)) })),
  };
}

/** Photos d'une pièce du PDF, avec le mur qu'elles montrent quand le tableau du PDF le dit. */
export function photosPiecePdf(piecePdf) {
  if (!piecePdf) return [];
  return (piecePdf.photos || []).map((ph) => {
    const mur = (piecePdf.murs || []).find((m) => m.photo === ph.num);
    return { num: ph.num, chemin: ph.chemin, legende: `Photo ${ph.num}${mur && metres(mur.longueur_mm) ? ` · mur de ${metres(mur.longueur_mm)}` : ""}` };
  });
}

// ── Rapprochement pièce du PDF ↔ pièce du plan, par la surface ───────────────
const piecesPlan = (etat) => Object.entries(etat?.objects || {})
  .filter(([, o]) => o?.kind === "POLYGON" && (o?.element_type === "ROOM" || o?.properties?.correction_contour?.reunie_dans))
  .map(([id, o]) => {
    const c = o.properties?.correction_contour || null;
    const origine = c && !c.creee && Number.isFinite(c.surface_origine_m2) ? c.surface_origine_m2 : null;
    return { id, surface: origine ?? (Number.isFinite(o.area_m2) ? o.area_m2 : null), surfaceActuelle: Number.isFinite(o.area_m2) ? o.area_m2 : null,
      modifiee: origine !== null, creee: !!c?.creee, reunieDans: c?.reunie_dans ?? null };
  });

/**
 * etat : état du plan ; fiche : lireFichePdf (null = pas de PDF : rien ne change).
 * → { avecPdf, noms: { [id]: "Pièce N" }, parPiece: { [id]: piecePdf },
 *     lignes: [{ num, nom, airePdf, statut: "retrouvee" | "modifiee" | "ecart" | "ambigue" | "non_retrouvee", pieceId, surfacePlan, texte, photos }],
 *     sansPdf: [{ id, nom, surface, texte }], alertes: [texte] }
 * Un nom déjà donné à une pièce (nom ou usage enregistré) n'est jamais remplacé.
 */
export function rapprocherPdfPlan(etat, fiche, { tolerance = TOLERANCE_SURFACE_M2 } = {}) {
  const vide = { avecPdf: false, noms: {}, parPiece: {}, lignes: [], sansPdf: [], alertes: [] };
  if (!fiche || !etat) return vide;
  const plan = piecesPlan(etat);
  const pdf = fiche.pieces;
  const egal = (a, b) => a !== null && Math.abs(a - b) <= tolerance + 1e-9;
  const candidats = pdf.map((p) => plan.filter((q) => egal(q.surface, p.aire_m2)).map((q) => q.id));
  const nbPdfPourPiece = (id) => candidats.filter((c) => c.includes(id)).length;
  const avant = nomsPieces(etat);
  const noms = {}, parPiece = {}, lignes = [], pris = new Set();

  pdf.forEach((p, i) => {
    const c = candidats[i];
    const nom = nomPiecePdf(p.num);
    const base = { num: p.num, nom, airePdf: p.aire_m2, pieceId: null, surfacePlan: null, photos: photosPiecePdf(p) };
    if (c.length === 1 && nbPdfPourPiece(c[0]) === 1) {
      const q = plan.find((x) => x.id === c[0]);
      pris.add(q.id);
      if (q.reunieDans) {
        lignes.push({ ...base, statut: "modifiee", pieceId: q.id, surfacePlan: null, reunieDans: q.reunieDans, texte: null }); // texte : après les noms
        return;
      }
      parPiece[q.id] = p;
      if (q.modifiee) {
        if (avant[q.id]?.aDefinir) noms[q.id] = nom;
        lignes.push({ ...base, statut: "modifiee", pieceId: q.id, surfacePlan: q.surfaceActuelle,
          texte: `${nom} : ${texteM2(p.aire_m2)} dans le PDF, retrouvée dans le plan — contour modifié dans l'application (maintenant ${texteM2(q.surfaceActuelle)}), nom et photos conservés.` });
        return;
      }
      if (avant[q.id]?.aDefinir) noms[q.id] = nom;
      lignes.push({ ...base, statut: "retrouvee", pieceId: q.id, surfacePlan: q.surface,
        texte: `${nom} : ${texteM2(p.aire_m2)} dans le PDF, retrouvée dans le plan${avant[q.id]?.aDefinir ? "" : ` (« ${avant[q.id]?.nom} », nom conservé)`}.` });
      return;
    }
    if (c.length > 1 || (c.length === 1 && nbPdfPourPiece(c[0]) > 1)) {
      lignes.push({ ...base, statut: "ambigue",
        texte: `${nom} (${texteM2(p.aire_m2)}) : ${MSG_PIECE_NON_RETROUVEE} — plusieurs pièces du plan ont cette surface, aucun nom n'est deviné.` });
      return;
    }
    lignes.push({ ...base, statut: "non_retrouvee", texte: `${nom} (${texteM2(p.aire_m2)}) : ${MSG_PIECE_NON_RETROUVEE}.` });
  });

  // Écarts : une pièce du PDF non retrouvée, proche d'UNE seule pièce du plan restée libre (et réciproquement).
  const libres = plan.filter((q) => !pris.has(q.id) && q.surface !== null && !q.reunieDans && !q.creee);
  const seuil = (a) => Math.max(ECART_SIGNALE_M2, a * ECART_SIGNALE_PART);
  const proches = (l) => libres.filter((q) => Math.abs(q.surface - l.airePdf) <= seuil(l.airePdf));
  const ouvertes = lignes.filter((l) => l.statut === "non_retrouvee");
  for (const l of ouvertes) {
    const pp = proches(l);
    if (pp.length !== 1 || ouvertes.filter((m) => proches(m).some((q) => q.id === pp[0].id)).length !== 1) continue;
    const q = pp[0];
    l.statut = "ecart"; l.pieceId = q.id; l.surfacePlan = q.surface;
    l.texte = `${l.nom} : ${texteM2(l.airePdf)} dans le PDF, ${texteM2(q.surface)} dans le plan (${avant[q.id]?.nom}) — surfaces différentes : nom et photos non repris, vérifiez le relevé.`;
  }

  const nomFinal = (id) => noms[id] || avant[id]?.nom;
  for (const l of lignes.filter((x) => x.reunieDans)) {
    l.texte = `${l.nom} : ${texteM2(l.airePdf)} dans le PDF — réunie à « ${nomFinal(l.reunieDans) ?? "une autre pièce"} » dans l'application (photos ci-dessous).`;
  }
  const ecartees = new Set(lignes.filter((l) => l.statut === "ecart").map((l) => l.pieceId));
  const sansPdf = plan.filter((q) => !pris.has(q.id) && !ecartees.has(q.id) && !q.reunieDans)
    .sort((a, b) => (avant[a.id]?.numero ?? 0) - (avant[b.id]?.numero ?? 0))
    .map((q) => ({ id: q.id, nom: nomFinal(q.id), surface: q.surfaceActuelle, creee: q.creee,
      texte: q.creee ? `${nomFinal(q.id)} (${texteM2(q.surfaceActuelle) ?? "surface inconnue"}) : créée dans l'application (zone commune de deux pièces), pas dans le PDF, pas de photos.`
        : `${nomFinal(q.id)} (${texteM2(q.surface) ?? "surface inconnue"}) : absente du PDF, pas de photos.` }));
  const alertes = [...lignes.filter((l) => l.statut !== "retrouvee" && l.statut !== "modifiee").map((l) => l.texte), ...sansPdf.filter((x) => !x.creee).map((x) => x.texte)];
  return { avecPdf: true, noms, parPiece, lignes, sansPdf, alertes };
}

/** Résumé en une ligne : « 3 pièces du PDF · 3 retrouvées · 1 écart ». */
export function resumeRapprochement(r) {
  if (!r?.avecPdf) return "Aucun PDF iMapper pour ce niveau : pièces sans photos.";
  const n = (s) => r.lignes.filter((l) => l.statut === s).length;
  const parts = [`${r.lignes.length} pièce${r.lignes.length > 1 ? "s" : ""} dans le PDF`, `${n("retrouvee")} retrouvée${n("retrouvee") > 1 ? "s" : ""} dans le plan`];
  if (n("modifiee")) parts.push(`${n("modifiee")} modifiée${n("modifiee") > 1 ? "s" : ""} dans l'application`);
  if (n("ecart")) parts.push(`${n("ecart")} écart${n("ecart") > 1 ? "s" : ""} de surface`);
  if (n("ambigue") + n("non_retrouvee")) parts.push(`${n("ambigue") + n("non_retrouvee")} non retrouvée${n("ambigue") + n("non_retrouvee") > 1 ? "s" : ""}`);
  const absentes = r.sansPdf.filter((x) => !x.creee).length, creees = r.sansPdf.length - absentes;
  if (absentes) parts.push(`${absentes} pièce${absentes > 1 ? "s" : ""} du plan absente${absentes > 1 ? "s" : ""} du PDF`);
  if (creees) parts.push(`${creees} pièce${creees > 1 ? "s" : ""} créée${creees > 1 ? "s" : ""} dans l'application`);
  return parts.join(" · ");
}

/** Photos à afficher pour une pièce du plan (pièce retrouvée seulement ; sinon []). */
export const photosPiecePlan = (rapprochement, pieceId) => photosPiecePdf(rapprochement?.parPiece?.[pieceId]);
