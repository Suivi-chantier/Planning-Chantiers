// src/SousTraitant/contratSousTraitantVue.mjs — espace sous-traitant : CONTRAT DE SOUS-TRAITANCE
// (règles pures ; projet « Espace sous-traitant, suite », tâche 4).
//
// Le sous-traitant voit sur la fiche de son chantier la carte « Votre contrat de sous-traitance » :
//   - contrat déposé par Profero → « Ouvrir le contrat » (adresse signée de 5 minutes fabriquée par
//     la fonction serveur sous-traitant-depot, action « contrat_url ») ;
//   - pas encore déposé → « Le contrat n'a pas encore été déposé par Profero » ;
//   - base ou fonction serveur pas encore à jour → « Bientôt disponible », jamais « pas de contrat »
//     (un état inconnu ne se présente pas comme un état vide).
// Liste blanche : seuls le nom du fichier et la date de dépôt sont gardés ; le chemin n'est jamais
// affiché ni réutilisé par l'écran. Module PUR : aucun accès Supabase, aucune horloge.
import { fonctionAbsente } from "./envoisSousTraitantVue.mjs";

export const MESSAGE_CONTRAT_ABSENT = "Le contrat n'a pas encore été déposé par Profero.";
export const MESSAGE_CONTRAT_A_VERIFIER = "Le contrat déposé ne peut pas être ouvert : Profero doit le déposer à nouveau. Contactez Profero.";
export const MESSAGE_CONTRAT_BIENTOT = "Bientôt disponible : Profero termine la mise en place de la consultation du contrat.";
export const MESSAGE_CONTRAT_ERREUR = "Le contrat n'a pas pu être vérifié. Vérifiez votre connexion et réessayez.";
export const MESSAGE_OUVERTURE_IMPOSSIBLE = "Le contrat n'a pas pu être ouvert. Vérifiez votre connexion et réessayez.";

const txt = (v) => (v == null ? "" : String(v));
const texte = (v) => { const s = txt(v).trim(); return s || null; };

/** « 2026-12-17T… » → « 17/12/2026 », sinon null. */
function dateCourte(v) {
  const d = txt(v).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return null;
  const [a, m, j] = d.split("-");
  return `${j}/${m}/${a}`;
}

/**
 * Réponse de la fonction de la base sous_traitant_contrat_chantier → état de la carte.
 * @returns {{ etat: "ok", nom: string, date: string|null }
 *         | { etat: "absent" | "a_verifier" | "introuvable" | "indisponible" | "erreur" }}
 */
export function lectureContrat(reponse) {
  if (!reponse || typeof reponse !== "object") return { etat: "erreur" };
  if (reponse.error) return { etat: fonctionAbsente(reponse.error) ? "indisponible" : "erreur" };
  const d = reponse.data;
  if (d == null) return { etat: "introuvable" };
  if (typeof d !== "object") return { etat: "erreur" };
  if (d.disponible === true && txt(d.etat) === "ok") {
    return { etat: "ok", nom: (texte(d.nom) || "contrat.pdf").slice(0, 200), date: dateCourte(d.depose_le) };
  }
  if (txt(d.etat) === "a_verifier_par_profero") return { etat: "a_verifier" };
  if (d.disponible === false) return { etat: "absent" };
  return { etat: "erreur" };
}

/** Message affiché pour un état de la carte autre que « ok ». */
export function messageContrat(etat) {
  if (etat === "absent") return MESSAGE_CONTRAT_ABSENT;
  if (etat === "a_verifier") return MESSAGE_CONTRAT_A_VERIFIER;
  if (etat === "indisponible") return MESSAGE_CONTRAT_BIENTOT;
  if (etat === "introuvable") return "Ce chantier ne vous est plus confié.";
  return MESSAGE_CONTRAT_ERREUR;
}

const MESSAGES_OUVERTURE = Object.freeze({
  absent: MESSAGE_CONTRAT_ABSENT,
  a_verifier_par_profero: MESSAGE_CONTRAT_A_VERIFIER,
  chantier_introuvable: "Ce chantier ne vous est plus confié.",
  acces_refuse: "Votre accès n'est plus ouvert. Contactez Profero.",
  fichier_absent: "Le fichier du contrat est introuvable. Contactez Profero.",
  indisponible: MESSAGE_CONTRAT_BIENTOT,
});

/**
 * Réponse de la fonction serveur (action « contrat_url ») → { ok: true, url } ou
 * { ok: false, indisponible, message }. Une fonction serveur pas encore déployée, ou
 * déployée sans cette action (« Action inconnue. »), donne « bientôt disponible ».
 */
export function resultatOuvertureContrat(reponse, corpsErreur = null) {
  if (!reponse || typeof reponse !== "object") return { ok: false, indisponible: false, message: MESSAGE_OUVERTURE_IMPOSSIBLE };
  const corps = reponse.error ? (corpsErreur && typeof corpsErreur === "object" ? corpsErreur : {}) : (reponse.data && typeof reponse.data === "object" ? reponse.data : {});
  if (!reponse.error && corps.ok === true) {
    const url = txt(corps.url);
    return /^https:\/\//.test(url) ? { ok: true, url } : { ok: false, indisponible: false, message: MESSAGE_OUVERTURE_IMPOSSIBLE };
  }
  const nonDeployee = reponse.error && (corpsErreur
    ? txt(corpsErreur.code) === "NOT_FOUND" || /Requested function was not found/i.test(txt(corpsErreur.message))
    : fonctionAbsente(reponse.error));
  const actionInconnue = txt(corps.error) === "Action inconnue.";
  const code = txt(corps.code);
  if (nonDeployee || actionInconnue || code === "indisponible") return { ok: false, indisponible: true, message: MESSAGE_CONTRAT_BIENTOT };
  return { ok: false, indisponible: false, message: MESSAGES_OUVERTURE[code] || MESSAGE_OUVERTURE_IMPOSSIBLE };
}
