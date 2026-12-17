// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — PDF iMapper d'un niveau : envoi et relecture (projet
// plan-decoupe-premiers-retours, tâche 2).
//
// STOCKAGE PRIVÉ seulement, mêmes règles que la page Plans de Rénovation : bucket
// chantier-documents, dossier de l'étude (division/etudes/<étude>/niveaux/
// <niveau>/pdf-imapper/), par les helpers uniques de src/Renovation/storageChantier.js
// (chargés à la demande, comme planDonnees.js). Photos affichées par URL signée
// temporaire ; AUCUNE URL n'est enregistrée : la « fiche du PDF » (JSON, dans le
// même dossier) ne contient que des chemins.
// Aucune table ni colonne nouvelle, aucune policy touchée : le bucket accepte
// déjà les dépôts et lectures des collaborateurs (policies inchangées). La fiche
// la plus récente du dossier fait foi (rien n'est effacé ni remplacé).
// PDF repris de la visite terrain : il reste dans le stockage du bien
// (invest-documents), seul son chemin est noté ; ses photos, qui n'existent
// qu'à l'intérieur du PDF, sont extraites une fois dans le dossier de l'étude.
// Convention de la couche de données : { …, erreur }, jamais d'exception.
// ─────────────────────────────────────────────────────────────────────────────
import { message } from "./commun.js";
import {
  dossierPdfNiveau, piecesDuPdf, nomFichierPhotoPdf, construireFichePdf, lireFichePdf, SUFFIXE_FICHE,
} from "../ecrans/plan/pdfImapperPlan.mjs";

const PARALLELE = 4;

// Helpers du stockage privé (injectables pour les vérifications).
async function stockageParDefaut() {
  const s = await import("../../Renovation/storageChantier.js");
  return {
    deposer: s.uploadDocumentChantier, raison: s.derniereErreurDocument,
    lister: s.listerDocumentsChantier, telecharger: s.telechargerDocumentChantier, url: s.urlDocumentChantier,
  };
}

/**
 * Enregistre le PDF iMapper d'un niveau → { fiche, echecs: [nom], erreur }.
 * entrees : lirePdfImapperFichier (Rénovation) ; fichierPdf : File déposé (envoyé
 * dans le dossier de l'étude), OU pdfExistant : { nom, bucket, chemin, taille }
 * (PDF de la visite terrain, non recopié). date : texte ISO (horloge de l'écran).
 */
export async function enregistrerPdfImapper({ etudeId, niveauId, entrees, fichierPdf = null, pdfExistant = null, source = "depot", date = null,
  stockage = null, onProgres = null }) {
  try {
    if (!etudeId || !niveauId) return { fiche: null, echecs: [], erreur: "Étude ou niveau inconnu : dépôt impossible." };
    const pieces = piecesDuPdf(entrees);
    if (!pieces.length) return { fiche: null, echecs: [], erreur: "Aucune page « Pièce #N » avec son aire n'a été lue dans ce PDF : est-ce bien le PDF « pour les devis » d'iMapper ?" };
    const st = stockage || await stockageParDefaut();
    const dossier = dossierPdfNiveau(etudeId, niveauId);
    let pdf = pdfExistant;
    if (fichierPdf) {
      const r = await st.deposer(fichierPdf, dossier);
      if (!r?.path) return { fiche: null, echecs: [], erreur: `PDF non enregistré : ${st.raison?.() || "le dépôt a échoué"}` };
      pdf = { nom: fichierPdf.name || "imapper.pdf", bucket: "chantier-documents", chemin: r.path, taille: fichierPdf.size ?? null };
    }
    // Photos : une tâche par photo, 4 envois à la fois.
    const taches = [];
    pieces.forEach((p) => (entrees[p.index].images || []).forEach((im, k) => taches.push({ cle: `${p.num}#${k + 1}`, nom: nomFichierPhotoPdf(p.num, k + 1), octets: im.octets })));
    const chemins = {}, echecs = [];
    let fait = 0;
    const suivante = async () => {
      while (taches.length) {
        const t = taches.shift();
        const f = typeof File === "function" ? new File([t.octets], t.nom, { type: "image/jpeg" }) : { name: t.nom, size: t.octets?.length ?? 0, octets: t.octets };
        const r = await st.deposer(f, `${dossier}/photos`);
        if (r?.path) chemins[t.cle] = r.path; else echecs.push(t.nom);
        fait += 1;
        onProgres?.(fait);
      }
    };
    await Promise.all([...Array(PARALLELE).keys()].map(() => suivante()));
    const { fiche, erreurs } = construireFichePdf({ niveauId, pdf, pieces, chemins, source, date });
    if (erreurs.length) return { fiche: null, echecs, erreur: `Fiche du PDF refusée : ${erreurs.join(" ; ")}` };
    const json = JSON.stringify(fiche);
    const fic = typeof File === "function" ? new File([json], SUFFIXE_FICHE, { type: "application/json" }) : { name: SUFFIXE_FICHE, size: json.length, texte: json };
    const r = await st.deposer(fic, dossier);
    if (!r?.path) return { fiche: null, echecs, erreur: `Fiche du PDF non enregistrée : ${st.raison?.() || "le dépôt a échoué"}` };
    return { fiche, echecs, erreur: null };
  } catch (e) {
    return { fiche: null, echecs: [], erreur: message(e) };
  }
}

/** Fiche du PDF iMapper d'un niveau (la plus récente) → { fiche (null = aucun PDF), erreur }. */
export async function lirePdfNiveau({ etudeId, niveauId, stockage = null }) {
  try {
    if (!etudeId || !niveauId) return { fiche: null, erreur: null };
    const st = stockage || await stockageParDefaut();
    const l = await st.lister(dossierPdfNiveau(etudeId, niveauId));
    if (l.erreur) return { fiche: null, erreur: l.erreur };
    const derniere = l.fichiers.filter((f) => f.nom.endsWith(SUFFIXE_FICHE)).sort((a, b) => b.nom.localeCompare(a.nom))[0];
    if (!derniere) return { fiche: null, erreur: null };
    const t = await st.telecharger(derniere.chemin);
    if (t.erreur || !t.blob) return { fiche: null, erreur: t.erreur || "fiche du PDF vide" };
    const fiche = lireFichePdf(await t.blob.text());
    return fiche ? { fiche, erreur: null } : { fiche: null, erreur: "fiche du PDF illisible" };
  } catch (e) {
    return { fiche: null, erreur: message(e) };
  }
}

/** URL signée temporaire d'une photo (bucket privé) → { url, erreur }. Jamais enregistrée. */
export async function urlPhotoPdf(chemin, { stockage = null } = {}) {
  try {
    const st = stockage || await stockageParDefaut();
    const url = await st.url(chemin, 600);
    return url ? { url, erreur: null } : { url: null, erreur: st.raison?.() || "photo illisible" };
  } catch (e) {
    return { url: null, erreur: message(e) };
  }
}
