// ─────────────────────────────────────────────────────────────────────────────
// envoisSousTraitantVue — logique PURE des envois du sous-traitant : photos,
// compte rendu (de la semaine depuis le 17/12/2026), factures et documents (projet « Chantiers
// sous-traités », tâche 13 ; docs/projets/chantiers-sous-traites.md, étape 9).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// réponses de la base (sous_traitant_mes_envois, sous_traitant_envoyer_compte_rendu)
// et de la fonction serveur sous-traitant-depot arrivent en paramètre.
// Façade front : envoisSousTraitantVue.js.
//
// Une impossibilité reste visible : tant que la base ou la fonction serveur ne
// sont pas en place, l'écran dit « bientôt disponible » (jamais « aucun envoi ») ;
// une erreur de lecture n'est jamais présentée comme une liste vide.
// ─────────────────────────────────────────────────────────────────────────────

import { dateCourte } from "./espaceSousTraitantVue.mjs";
import { libelleCompteRendu, estCompteRenduHebdo } from "./semaineCompteRendu.mjs";

export const NATURE_PHOTO = "photo";
export const NATURE_FACTURE = "facture";
export const NATURE_DOCUMENT = "document";

/** Mêmes valeurs que la base (sous_traitant_preparer_depot). */
export const TAILLE_MAX = Object.freeze({ photo: 10 * 1024 * 1024, facture: 20 * 1024 * 1024, document: 20 * 1024 * 1024 });
export const PHOTOS_MAX = 20;
export const TEXTE_MAX = 4000;
/** Un compte rendu peut porter sur une journée des 31 derniers jours. */
export const JOURS_PASSES_MAX = 31;

export const TYPES_DOCUMENT = Object.freeze({
  decennale: "Assurance décennale",
  urssaf: "Attestation URSSAF (vigilance)",
  kbis: "Extrait Kbis",
  attestation: "Autre attestation",
  autre: "Autre document",
});

const FORMATS = Object.freeze({
  photo: { jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" },
  facture: { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" },
  document: { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png" },
});

export const MESSAGE_BIENTOT = "Bientôt disponible : Profero termine la mise en place de cette fonction.";

const txt = (v) => (v == null ? "" : String(v));
const texte = (v) => { const s = txt(v).trim(); return s || null; };
export const extension = (nom) => {
  const m = txt(nom).toLowerCase().match(/\.([a-z0-9]{1,5})$/);
  return m ? m[1] : "";
};

/** Type MIME attendu pour ce fichier (d'après son extension), ou null si refusé. */
export function mimeAttendu(nature, nomFichier) {
  return FORMATS[nature]?.[extension(nomFichier)] ?? null;
}

/**
 * Contrôle avant envoi (le serveur et la base refont tout). null si le fichier
 * peut partir, sinon le message à afficher.
 */
export function verifierFichier(nature, fichier) {
  const f = fichier && typeof fichier === "object" ? fichier : {};
  if (!FORMATS[nature]) return "Type d'envoi inconnu.";
  if (!mimeAttendu(nature, f.name)) {
    return nature === NATURE_PHOTO ? "Seules les photos JPG ou PNG sont acceptées." : "Formats acceptés : PDF, JPG ou PNG.";
  }
  const taille = Number(f.size);
  if (!Number.isFinite(taille) || taille <= 0) return "Ce fichier est vide.";
  if (taille > TAILLE_MAX[nature]) return `Fichier trop volumineux (${Math.round(TAILLE_MAX[nature] / 1048576)} Mo au maximum).`;
  return null;
}

/**
 * La fonction de la base n'existe pas encore (migration pas appliquée) ou la
 * fonction serveur n'est pas déployée : « bientôt disponible ».
 */
export function fonctionAbsente(error) {
  if (!error) return false;
  const code = txt(error.code);
  if (code === "PGRST202" || code === "42883") return true;
  const msg = txt(error.message);
  return /Could not find the function|function .* does not exist|Requested function was not found|Failed to send a request to the Edge Function|status code 404/i.test(msg)
    || error.status === 404 || error.context?.status === 404;
}

// ─── Lecture de ce qu'il a envoyé ───────────────────────────────────────────

const ETATS_FACTURE = Object.freeze({
  recue: "Reçue par Profero, en cours de vérification",
  prise_en_compte: "Prise en compte par Profero",
  retiree: "Retirée par Profero — contactez votre conducteur de travaux",
});
/** État d'une facture déposée, en clair ; inconnu → dit tel quel (jamais masqué). */
export const libelleEtatFacture = (etat) => ETATS_FACTURE[txt(etat)] ?? `État : ${txt(etat).replace(/_/g, " ") || "inconnu"}`;

/**
 * Réponse de sous_traitant_mes_envois(chantier) → ce que l'écran affiche
 * (liste blanche, aucun montant).
 * { etat: "indisponible" } | { etat: "erreur" } | { etat: "introuvable" }
 * | { etat: "ok", comptesRendus: [...], factures: [...], documents: [...] }
 */
export function lectureEnvois(reponse) {
  if (!reponse || typeof reponse !== "object") return { etat: "erreur" };
  if (reponse.error) return { etat: fonctionAbsente(reponse.error) ? "indisponible" : "erreur" };
  const d = reponse.data;
  if (d == null) return { etat: "introuvable" };
  if (typeof d !== "object") return { etat: "erreur" };
  const liste = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object" && x.id != null) : []);
  return {
    etat: "ok",
    comptesRendus: liste(d.comptes_rendus).map((r) => ({
      // libelle : « Semaine du … au … » (compte rendu de la semaine) ou « Journée du … » (ancien
      // compte rendu journalier) — critère dans semaineCompteRendu.mjs.
      id: txt(r.id), date: dateCourte(r.date_jour) || "date inconnue", dateJour: txt(r.date_jour).slice(0, 10) || null,
      libelle: libelleCompteRendu(r.date_jour), hebdo: estCompteRenduHebdo(r.date_jour), texte: texte(r.texte),
      auteur: texte(r.auteur), nbPhotos: Number.isInteger(r.nb_photos) ? r.nb_photos : 0,
    })),
    factures: liste(d.factures).map((f) => ({
      id: txt(f.id), nom: texte(f.nom_fichier) || "facture", date: dateCourte(f.depose_le), etat: libelleEtatFacture(f.etat),
    })),
    documents: liste(d.documents).map((x) => ({
      id: txt(x.id), type: TYPES_DOCUMENT[txt(x.type_document)] || "Document", nom: texte(x.nom_fichier) || "document", date: dateCourte(x.depose_le),
    })),
  };
}

// ─── Envoi d'un fichier ─────────────────────────────────────────────────────

const MESSAGES_DEPOT = Object.freeze({
  acces_refuse: "Votre accès n'est plus ouvert. Contactez Profero.",
  nature_invalide: "Type d'envoi inconnu.",
  type_document_invalide: "Précisez de quel document il s'agit.",
  nom_fichier_invalide: "Le nom de ce fichier n'est pas lisible : renommez-le et réessayez.",
  format_refuse: "Format refusé : PDF, JPG ou PNG (photos : JPG ou PNG).",
  fichier_vide: "Ce fichier est vide.",
  fichier_trop_gros: "Fichier trop volumineux (photos : 10 Mo, factures et documents : 20 Mo).",
  chantier_introuvable: "Ce chantier ne vous est plus confié. Rechargez la page ou contactez Profero.",
  chantier_archive: "Ce chantier est archivé : les envois y sont fermés.",
  trop_de_depots: "Trop d'envois aujourd'hui. Réessayez demain ou contactez Profero.",
  depot_introuvable: "Cet envoi n'est plus en attente. Recommencez.",
  fichier_absent: "Le fichier n'est pas arrivé. Vérifiez votre connexion et réessayez.",
  acces_ferme: "Votre accès n'est plus ouvert. Contactez Profero.",
  fichier_non_conforme: "Ce fichier n'est pas valide (abîmé, ou pas du type annoncé).",
  facture_deja_recue: "Cette facture a déjà été reçue par Profero (même fichier).",
  indisponible: "Envoi impossible pour le moment. Réessayez dans quelques minutes.",
});

/**
 * Réponse de la fonction serveur (préparer ou confirmer) → résultat.
 * `reponse` = { data, error } de supabase.functions.invoke ; `corpsErreur` =
 * corps JSON lu sur la réponse en erreur (le cas échéant).
 * @returns {{ ok: boolean, code: string, message: string|null, indisponible: boolean, donnees?: object }}
 */
export function resultatFonctionDepot(reponse, corpsErreur = null) {
  if (!reponse || typeof reponse !== "object") {
    return { ok: false, code: "reseau", indisponible: false, message: "L'envoi n'a pas pu partir. Vérifiez votre connexion et réessayez." };
  }
  if (reponse.error) {
    // Fonction serveur pas encore déployée (Supabase répond 404 « NOT_FOUND »).
    const nonDeployee = corpsErreur
      ? txt(corpsErreur.code) === "NOT_FOUND" || /Requested function was not found/i.test(txt(corpsErreur.message))
      : fonctionAbsente(reponse.error);
    if (nonDeployee) return { ok: false, code: "indisponible", indisponible: true, message: MESSAGE_BIENTOT };
    const code = txt(corpsErreur?.code) || "refuse";
    return {
      ok: false, code, indisponible: false,
      message: MESSAGES_DEPOT[code] || texte(corpsErreur?.error) || "L'envoi n'a pas pu partir. Vérifiez votre connexion et réessayez.",
    };
  }
  const d = reponse.data && typeof reponse.data === "object" ? reponse.data : {};
  if (d.ok === true) return { ok: true, code: txt(d.code) || "ok", indisponible: false, message: null, donnees: d };
  const code = txt(d.code) || "refuse";
  return { ok: false, code, indisponible: false, message: MESSAGES_DEPOT[code] || texte(d.error) || "Envoi refusé." };
}

/** Message de réussite d'un dépôt (facture ou document). */
export function messageDepotReussi(nature) {
  if (nature === NATURE_FACTURE) return "Facture envoyée. Profero la vérifie avant de la rapprocher.";
  if (nature === NATURE_DOCUMENT) return "Document envoyé à Profero.";
  return "Photo envoyée.";
}

// ─── Compte rendu (de la semaine depuis le 17/12/2026 : date = lundi de la semaine) ──

/** "2026-12-12" + n jours → "2026-12-xx" (calcul de calendrier, sans horloge). */
export function decalerDate(iso, jours) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(txt(iso));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + jours));
  return d.toISOString().slice(0, 10);
}

/**
 * Contrôle du compte rendu avant envoi. `aujourdhui` (AAAA-MM-JJ, heure de
 * Paris) est fourni par l'écran. null si tout va bien, sinon le message.
 */
export function verifierCompteRendu({ date, texte: t, nbPhotos = 0, aujourdhui }) {
  const contenu = txt(t).trim();
  if (!contenu && !nbPhotos) return "Écrivez quelques mots ou ajoutez au moins une photo.";
  if (contenu.length > TEXTE_MAX) return `Compte rendu trop long (${TEXTE_MAX} caractères au maximum).`;
  if (nbPhotos > PHOTOS_MAX) return `${PHOTOS_MAX} photos au maximum par compte rendu.`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(txt(date))) return "Choisissez la semaine.";
  if (aujourdhui && date > aujourdhui) return "La date ne peut pas être dans le futur.";
  const min = aujourdhui ? decalerDate(aujourdhui, -JOURS_PASSES_MAX) : null;
  if (min && date < min) return `La date doit être dans les ${JOURS_PASSES_MAX} derniers jours.`;
  return null;
}

const MESSAGES_CR = Object.freeze({
  enregistre: "Compte rendu envoyé. Profero le voit tout de suite.",
  chantier_introuvable: "Ce chantier ne vous est plus confié. Rechargez la page ou contactez Profero.",
  chantier_archive: "Ce chantier est archivé : les envois y sont fermés.",
  date_future: "La date ne peut pas être dans le futur.",
  date_trop_ancienne: `La date doit être dans les ${JOURS_PASSES_MAX} derniers jours.`,
  texte_trop_long: `Compte rendu trop long (${TEXTE_MAX} caractères au maximum).`,
  trop_de_photos: `${PHOTOS_MAX} photos au maximum par compte rendu.`,
  compte_rendu_vide: "Écrivez quelques mots ou ajoutez au moins une photo.",
  photo_introuvable: "Une photo n'a pas été reçue par Profero : renvoyez le compte rendu.",
});

/** Réponse de sous_traitant_envoyer_compte_rendu → { ok, message, indisponible }. */
export function resultatCompteRendu(reponse) {
  if (!reponse || typeof reponse !== "object") {
    return { ok: false, indisponible: false, message: "L'envoi n'a pas pu partir. Vérifiez votre connexion et réessayez." };
  }
  if (reponse.error) {
    if (fonctionAbsente(reponse.error)) return { ok: false, indisponible: true, message: MESSAGE_BIENTOT };
    if (txt(reponse.error.code) === "42501") return { ok: false, indisponible: false, message: "Votre accès n'est plus ouvert. Contactez Profero." };
    return { ok: false, indisponible: false, message: "L'envoi n'a pas pu partir. Vérifiez votre connexion et réessayez." };
  }
  const d = reponse.data && typeof reponse.data === "object" ? reponse.data : {};
  const code = txt(d.code);
  if (d.ok === true) return { ok: true, indisponible: false, message: MESSAGES_CR.enregistre };
  return { ok: false, indisponible: false, message: MESSAGES_CR[code] || `Compte rendu non enregistré (${code.replace(/_/g, " ") || "raison inconnue"}).` };
}
