// src/Portail/reponsePropositionVue.mjs — logique PURE de la réponse du client à une proposition d'investissement
// (tâche 10 du projet portail-client-invest), partagée par l'espace client, l'aperçu admin et le bureau
// (fiche opportunité, fiche client).
//
// Aucun accès Supabase, aucune horloge, aucun effet de bord. L'ÉTAT de la réponse n'est JAMAIS recalculé ici :
// il arrive de la base (colonne etat_reponse des vues portail_propositions et invest_opportunite_envois_suivi,
// calculée à la lecture par la seule fonction invest_etat_reponse_envoi). Ce module ne fait que le traduire en
// phrases — les mêmes pour la fiche opportunité et la fiche client.
//
// Règles (projet, section « Réponse à une proposition ») :
//   - trois choix : « Intéressé », « J'ai une question », « Pas pour moi » (avec un motif) ;
//   - délai de 3 jours ; ensuite « Sans réponse » et plus de réponse possible dans le portail ;
//   - une seule réponse, non modifiable ;
//   - un état inconnu ou une base pas encore à jour restent visibles comme tels, jamais « en attente ».
//   - après « Intéressé » (tâche 11) : le client choisit lui-même un créneau sur la page de réservation Google Agenda
//     de son conseiller (rendez-vous téléphonique par défaut). Le lien est celui de la carte « Votre conseiller »
//     (vue portail_conseiller), déjà mis en forme par carteConseiller() (conseillerVue.mjs) : aucun recalcul ici.

/** Les trois réponses possibles, dans l'ordre des boutons. */
export const CHOIX_REPONSE = Object.freeze([
  Object.freeze({ cle: "interesse", libelle: "Intéressé", bureau: "Intéressé" }),
  Object.freeze({ cle: "question", libelle: "J'ai une question", bureau: "Question du client" }),
  Object.freeze({ cle: "pas_pour_moi", libelle: "Pas pour moi", bureau: "Pas pour le client" }),
]);

/** Motifs de « Pas pour moi » (liste fermée, identique à la contrainte de la base). */
export const MOTIFS_PAS_POUR_MOI = Object.freeze([
  Object.freeze({ cle: "budget", libelle: "Au-dessus de mon budget" }),
  Object.freeze({ cle: "rentabilite", libelle: "Rentabilité insuffisante pour moi" }),
  Object.freeze({ cle: "emplacement", libelle: "L'emplacement ne me convient pas" }),
  Object.freeze({ cle: "travaux", libelle: "Trop de travaux à prévoir" }),
  Object.freeze({ cle: "type_bien", libelle: "Ce type de bien ne me correspond pas" }),
  Object.freeze({ cle: "calendrier", libelle: "Ce n'est pas le bon moment pour moi" }),
  Object.freeze({ cle: "autre", libelle: "Autre raison" }),
]);

/** Longueur maximale du message libre (même borne que la base). */
export const TEXTE_MAX = 500;

/** Colonnes de réponse ajoutées par la tâche 10 à la vue portail_propositions (à la suite des colonnes de la tâche 9). */
export const COLONNES_REPONSE = Object.freeze(["repondre_avant", "etat_reponse", "reponse", "reponse_motif", "reponse_texte", "repondu_le"]);

export const TEXTES_REPONSE = Object.freeze({
  titre: "Votre réponse",
  question: "Cette proposition vous intéresse-t-elle ?",
  confirmer: "Confirmer ma réponse",
  annuler: "Annuler",
  envoi: "Envoi de votre réponse…",
  motif: "Pourquoi n'est-ce pas pour vous ?",
  texteQuestion: "Votre question (facultatif)",
  textePrecision: "Une précision ? (facultatif)",
  texteAutre: "Précisez la raison",
  aide: "500 caractères au plus. Sans adresse e-mail, lien ni numéro de téléphone : votre conseiller a déjà vos coordonnées.",
  unique: "Vous ne pourrez plus modifier votre réponse ensuite.",
  merci: "Merci, votre réponse est transmise à votre conseiller.",
  apercu: "Aperçu : le client voit ici les boutons « Intéressé », « J'ai une question » et « Pas pour moi ».",
  indisponible: "La réponse en ligne arrive très bientôt. En attendant, votre conseiller est à votre disposition pour en parler.",
  inconnu: "L'état de votre réponse ne peut pas être affiché pour le moment. Votre conseiller peut vous renseigner.",
  sansReponse: "Le délai de réponse de 3 jours est passé : cette proposition ne peut plus recevoir de réponse ici. Votre conseiller reviendra vers vous.",
});

const texte = (v) => (typeof v === "string" ? v.trim() : "");
const choix = (cle) => CHOIX_REPONSE.find((c) => c.cle === cle) || null;
export const libelleMotif = (cle) => (MOTIFS_PAS_POUR_MOI.find((m) => m.cle === cle) || {}).libelle || null;

/** Date et heure lisibles, en heure de Paris : « 13/12/2026 à 14 h 05 ». Entrée invalide → "". */
export function dateHeureFr(iso) {
  const t = texte(iso);
  if (!t) return "";
  const d = new Date(t);
  if (Number.isNaN(d.getTime())) return "";
  const p = Object.fromEntries(new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false })
    .formatToParts(d).map((x) => [x.type, x.value]));
  return `${p.day}/${p.month}/${p.year} à ${p.hour} h ${p.minute}`;
}

/**
 * Problème du message libre (même règle que invest_reponse_texte_probleme en base) ; null si acceptable.
 * Le contrôle affiché ne fait que prévenir : la base décide.
 */
export function problemeTexte(valeur) {
  const t = texte(valeur);
  if (!t) return null;
  if (t.length > TEXTE_MAX) return `Le message dépasse ${TEXTE_MAX} caractères.`;
  if (/[<>]/.test(t) || /[\u0001-\u0009\u000b-\u001f\u007f]/.test(t)) return "Le message contient des caractères non autorisés.";
  if (/@/.test(t)) return "Pour votre sécurité, n'indiquez pas d'adresse e-mail dans le message.";
  if (/(https?:\/\/|www\.|\b[a-z0-9-]+\.(fr|com|net|org|io|eu|info|biz|be|ch)\b)/i.test(t)) return "Pour votre sécurité, n'indiquez pas de lien dans le message.";
  if (/([0-9][ .()-]{0,2}){8,}/.test(t)) return "Pour votre sécurité, n'indiquez pas de numéro de téléphone dans le message : votre conseiller a déjà vos coordonnées.";
  return null;
}

/** Réponse prête à partir ? Mêmes règles que la base. @returns { ok: true, envoi } | { ok: false, raison } */
export function controlerReponse({ reponse, motif, texte: message } = {}) {
  if (!choix(reponse)) return { ok: false, raison: "Choisissez « Intéressé », « J'ai une question » ou « Pas pour moi »." };
  const m = texte(motif) || null;
  const t = texte(message) || null;
  if (reponse === "pas_pour_moi" && !m) return { ok: false, raison: "Merci d'indiquer pourquoi cette proposition n'est pas pour vous." };
  if (reponse !== "pas_pour_moi" && m) return { ok: false, raison: "Un motif ne s'indique que pour « Pas pour moi »." };
  if (m && !libelleMotif(m)) return { ok: false, raison: "Motif inconnu." };
  if (m === "autre" && !t) return { ok: false, raison: "Merci de préciser en quelques mots la raison." };
  const p = problemeTexte(t);
  if (p) return { ok: false, raison: p };
  return { ok: true, envoi: { reponse, motif: m, texte: t } };
}

/** Message affiché au client quand la base refuse (ses messages sont déjà rédigés pour le client). */
export function messageErreurReponse(erreur) {
  if (!erreur) return "";
  const code = String(erreur.code || "");
  if (code === "42501") return "Votre session ne permet pas de répondre. Reconnectez-vous, puis réessayez.";
  if (["PGRST202", "42883"].includes(code) || /portail_repondre_proposition/.test(`${erreur.message || ""}`) && /could not find|does not exist|schema cache/i.test(`${erreur.message || ""}`))
    return TEXTES_REPONSE.indisponible;
  const m = texte(erreur.message);
  if (["22023", "23514", "23505", "P0002"].includes(code) && m) return m;
  return "Votre réponse n'a pas pu être enregistrée. Réessayez dans quelques instants ou contactez votre conseiller.";
}

/** Texte de la réponse donnée : « Pas pour moi — L'emplacement ne me convient pas ». */
function resumeChoix(ligne, cote) {
  const c = choix(ligne.reponse);
  if (!c) return null;
  const lib = cote === "bureau" ? c.bureau : c.libelle;
  const motif = ligne.reponse === "pas_pour_moi" ? libelleMotif(ligne.reponse_motif) : null;
  return motif ? `${lib} — ${motif}` : lib;
}

/**
 * État de la réponse vu par le CLIENT (carte de proposition). L'état vient de la base (etat_reponse).
 * @param ligne  ligne de la vue portail_propositions ; sans colonne etat_reponse = base pas encore à jour.
 * @returns { etat: "indisponible" | "inconnu" | "en_attente" | "repondue" | "sans_reponse", peutRepondre, titre, texte, message }
 */
export function etatReponseClient(ligne = {}) {
  if (!ligne || !("etat_reponse" in ligne)) return { etat: "indisponible", peutRepondre: false, titre: TEXTES_REPONSE.titre, texte: TEXTES_REPONSE.indisponible, message: null };
  const avant = dateHeureFr(ligne.repondre_avant);
  switch (ligne.etat_reponse) {
    case "en_attente":
      return { etat: "en_attente", peutRepondre: true, titre: TEXTES_REPONSE.question,
        texte: avant ? `Merci de répondre avant le ${avant}.` : "Merci de répondre sous 3 jours.", message: null };
    case "repondue": {
      const r = resumeChoix(ligne, "client");
      if (!r) break;
      const le = dateHeureFr(ligne.repondu_le);
      return { etat: "repondue", peutRepondre: false, titre: `Votre réponse : ${r}`,
        texte: `${le ? `Envoyée le ${le}. ` : ""}${ligne.reponse === "interesse" ? "Votre conseiller est prévenu." : ligne.reponse === "question" ? "Votre conseiller vous répond rapidement." : "Merci, votre conseiller en tient compte pour la suite de votre recherche."}`,
        message: texte(ligne.reponse_texte) || null };
    }
    case "sans_reponse":
      return { etat: "sans_reponse", peutRepondre: false, titre: "Sans réponse", texte: TEXTES_REPONSE.sansReponse, message: null };
    default:
      break;
  }
  return { etat: "inconnu", peutRepondre: false, titre: TEXTES_REPONSE.titre, texte: TEXTES_REPONSE.inconnu, message: null };
}

/**
 * Même état, vu par le BUREAU (fiche opportunité ET fiche client : une seule fonction, une seule explication).
 * @param ligne  ligne de la vue invest_opportunite_envois_suivi ; sans colonne etat_reponse = base pas encore à jour.
 * @returns { etat, libelle, detail, message, ton: "ok" | "attente" | "alerte" | "neutre" }
 */
export function resumeReponseBureau(ligne = {}) {
  if (!ligne || !("etat_reponse" in ligne)) {
    const avant = dateHeureFr(ligne?.repondre_avant);
    return { etat: "indisponible", libelle: "pas encore disponible", detail: avant ? `Réponse attendue avant le ${avant} (base pas encore à jour pour les réponses)` : "Base pas encore à jour pour les réponses", message: null, ton: "neutre" };
  }
  const avant = dateHeureFr(ligne.repondre_avant);
  switch (ligne.etat_reponse) {
    case "repondue": {
      const r = resumeChoix(ligne, "bureau");
      if (!r) break;
      const le = dateHeureFr(ligne.repondu_le);
      return { etat: "repondue", libelle: r, detail: `Réponse du client${le ? ` le ${le}` : ""} · tâche créée pour le conseiller`, message: texte(ligne.reponse_texte) || null,
        ton: ligne.reponse === "pas_pour_moi" ? "neutre" : "ok" };
    }
    case "en_attente":
      return { etat: "en_attente", libelle: avant ? `En attente (répondre avant le ${avant})` : "En attente", detail: "Le client peut répondre depuis son espace (3 jours).", message: null, ton: "attente" };
    case "sans_reponse":
      return { etat: "sans_reponse", libelle: "Sans réponse", detail: avant ? `Délai de 3 jours dépassé le ${avant} : le client ne peut plus répondre dans son espace.` : "Délai de 3 jours dépassé.", message: null, ton: "alerte" };
    case "retiree":
      return { etat: "retiree", libelle: "Retirée avant réponse", detail: "Le client ne la voit plus.", message: null, ton: "neutre" };
    default:
      break;
  }
  return { etat: "inconnu", libelle: "état inconnu", detail: "La base a renvoyé un état non reconnu : à vérifier.", message: null, ton: "alerte" };
}

// ── Tâche 11 : rendez-vous après « Intéressé » ──────────────────────────────────────────────────────────

export const TEXTES_RDV = Object.freeze({
  titre: "Prenez rendez-vous avec votre conseiller",
  lien: (nom) => `Choisissez vous-même un créneau sur la page de réservation de ${nom} : rendez-vous par téléphone.`,
  bouton: "Choisir un créneau",
  nouvelOnglet: "La page de réservation Google Agenda s'ouvre dans un nouvel onglet.",
  recontacte: "Votre conseiller vous recontacte rapidement pour convenir d'un rendez-vous par téléphone.",
  joindre: "Vous pouvez aussi le joindre directement :",
  chargement: "Chargement de la prise de rendez-vous…",
  erreur: "La prise de rendez-vous ne peut pas être affichée pour le moment. Réessayez dans quelques instants : votre conseiller est de toute façon prévenu et vous recontacte rapidement.",
  apercu: "Aperçu : le client ouvre ici la page de réservation Google Agenda de son conseiller.",
  apercuContact: "Aperçu : le client peut ici appeler son conseiller ou lui écrire sur WhatsApp.",
  appeler: "Appeler",
  whatsapp: "WhatsApp",
});

/** Le bloc « Prenez rendez-vous » s'affiche-t-il ? Juste après l'envoi de « Intéressé », puis tant que la base dit « Intéressé ». */
export function proposerRendezVous(ligne = {}, envoiLocal = null) {
  if (envoiLocal === "interesse") return true;
  return !!ligne && ligne.etat_reponse === "repondue" && ligne.reponse === "interesse";
}

/**
 * Bloc « Prenez rendez-vous » après « Intéressé ».
 * @param carte  résultat de carteConseiller() (conseillerVue.mjs) sur la section portail_conseiller : MÊME lien, même
 *               règle (Google Agenda uniquement) que la carte « Votre conseiller ».
 * @returns { etat: "chargement" | "erreur" | "aucun" | "sans_lien" | "lien", titre, texte, rdv: href|null,
 *            telephone: {texte, href}|null, whatsapp: href|null, notes: [texte…] }
 *   - "lien"      : un bouton vers la page de réservation ;
 *   - "sans_lien" : conseiller sans page de réservation → « vous recontacte », avec ses coordonnées s'il en a ;
 *   - "aucun"     : aucun conseiller affiché → « vous recontacte », aucun bouton ;
 *   - "erreur"    : lecture du conseiller en échec, annoncée comme telle (jamais « pas de lien ») ;
 *   - jamais un bouton sans lien valable.
 */
export function blocRendezVous(carte) {
  const vide = { titre: TEXTES_RDV.titre, rdv: null, telephone: null, whatsapp: null, notes: [] };
  if (!carte || carte.etat === "chargement") return { ...vide, etat: "chargement", texte: TEXTES_RDV.chargement };
  if (carte.etat === "erreur") return { ...vide, etat: "erreur", texte: TEXTES_RDV.erreur };
  if (carte.etat !== "pret") return { ...vide, etat: "aucun", texte: TEXTES_RDV.recontacte };
  const telephone = carte.telephone || null, whatsapp = carte.whatsapp || null;
  if (carte.rdv) return { ...vide, etat: "lien", texte: TEXTES_RDV.lien(carte.nom), rdv: carte.rdv, notes: [TEXTES_RDV.nouvelOnglet] };
  return { ...vide, etat: "sans_lien", texte: TEXTES_RDV.recontacte, telephone, whatsapp, notes: telephone || whatsapp ? [TEXTES_RDV.joindre] : [] };
}

/**
 * Un seul envoi à la fois : tant que le premier appel n'est pas terminé, un second clic reçoit LE MÊME résultat
 * sans rappeler la base (double clic, double toucher sur téléphone). Une fois terminé (réussi ou refusé), un nouvel
 * essai redevient possible. La base garantit de toute façon une seule réponse et une seule tâche (tâche 10).
 */
export function unSeulEnvoi() {
  let enCours = null;
  return (action) => {
    if (enCours) return enCours;
    enCours = Promise.resolve().then(action).finally(() => { enCours = null; });
    return enCours;
  };
}
