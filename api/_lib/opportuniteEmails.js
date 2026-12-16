// api/_lib/opportuniteEmails.js — e-mails envoyés APRÈS l'enregistrement d'une
// demande « Je suis intéressé » (tâche 3k réseaux). Dossier _lib : non déployé
// en fonction.
//
// Ordre (décision de Matthieu du 10/12/2026) :
//   1. la demande est enregistrée (opportuniteInteret.traiterEnvoi) — rien ici
//      ne peut l'empêcher ni l'annuler ;
//   2. confirmation au prospect + demande interne au conseiller (copie
//      contact@groupe-profero.com), en parallèle, chacune une seule fois
//      (aucune boucle de renvoi, clé d'idempotence Resend par demande) ;
//   3. le résultat de chaque envoi est écrit sur la ligne de la demande
//      (confirmation_envoyee_le / confirmation_erreur, notification_envoyee_le /
//      notification_erreur), lu dans « Demandes reçues ». Colonnes absentes
//      (migration 20261210150000 pas encore appliquée) : écriture refusée,
//      journalisée en console, la demande reste enregistrée.
//
// Contenus : src/Invest/opportunites/emailsDemande.mjs (module pur).
//
// Variables d'environnement (Vercel, serveur uniquement) :
//   RESEND_KEY    — clé API Resend (la même que /api/send-email)
//   RESEND_FROM   — expéditeur ; la confirmation au prospect n'est envoyée QUE
//                   s'il est une adresse @groupe-profero.com (le repli
//                   onboarding@resend.dev n'écrit qu'au titulaire du compte)
//   APP_BASE_URL  — adresse de l'application (défaut : app.groupe-profero.com).
//                   Le lien de la confirmation au prospect doit être accepté par le
//                   modèle des e-mails clients (https, app.groupe-profero.com ou planning-chantiers.vercel.app) :
//                   sinon la confirmation n'est pas envoyée (raison « modele »).

const { envoyerResend } = require("./envoiResend");

const APP_URL_DEFAUT = "https://app.groupe-profero.com";
const EXPEDITEUR_INTERNE_DEFAUT = "Profero Invest <onboarding@resend.dev>";

function configurationParDefaut() {
  return {
    cle: process.env.RESEND_KEY || "",
    expediteur: process.env.RESEND_FROM || "",
    appUrl: process.env.APP_BASE_URL || APP_URL_DEFAUT,
    fetch: (...args) => fetch(...args),
  };
}

const raisonEchec = (E, r) => (r.code === "cle" ? E.cle : r.code === "refus" ? E.refus(r.statut || 0) : E.injoignable);

/**
 * @param {object} p
 * @param {object} p.mod        { emails: emailsDemande.mjs, pagePublique: pagePublique.mjs }
 * @param {object} p.lecture    lecture publique ({ reponse, opportuniteId })
 * @param {string} p.jeton      jeton de la page (déjà vérifié)
 * @param {string} p.demandeId  identifiant de la ligne enregistrée
 * @param {object} p.demande    champs validés (validerDemande)
 * @param {number} p.maintenantMs
 * @param {object} p.depot      { contexteEmail, confirmationsRecentes, ecrireSuivi }
 * @param {object} p.config     { cle, expediteur, appUrl, fetch }
 * @returns {Promise<{ confirmationEnvoyee:boolean, suivi:object }>}
 */
async function envoyerEmailsDemande({ mod, lecture, jeton, demandeId, demande, maintenantMs, depot, config }) {
  const E = mod.emails.RAISONS_ENVOI;
  const maintenant = new Date(maintenantMs).toISOString();
  const opportuniteId = lecture.opportuniteId;

  let referenceOpp = "";
  try { referenceOpp = (await depot.contexteEmail(opportuniteId)) || ""; } catch { /* sans référence : le titre suffit */ }
  const appUrl = String(config.appUrl || APP_URL_DEFAUT).replace(/\/+$/, "");
  const lienPage = mod.pagePublique.lienPublic(appUrl, jeton);

  // ── 1. Confirmation au prospect ─────────────────────────────────────────
  const confirmation = (async () => {
    if (!mod.emails.expediteurValable(config.expediteur)) return { ok: false, raison: E.expediteur };
    if (!config.cle) return { ok: false, raison: E.cle };
    const email = mod.emails.adresseValide(demande.email);
    if (!email) return { ok: false, raison: E.adresseProspect };
    let deja;
    try { deja = await depot.confirmationsRecentes({ opportuniteId, email, depuis: new Date(maintenantMs - mod.emails.FENETRE_CONFIRMATION_MS).toISOString(), sauf: demandeId }); }
    catch { return { ok: false, raison: E.limiteIllisible }; }
    if (deja > 0) return { ok: false, raison: E.limite24h };
    // Modèle unique des e-mails clients (tâche 14b du portail) : un e-mail qui ne peut pas être
    // construit (lien de page refusé, contenu invalide) ne part pas ; la raison est notée sur la demande.
    let m;
    try { m = mod.emails.construireConfirmation({ reponse: lecture.reponse, referenceOpp, prospect: { prenom: demande.prenom, nom: demande.nom }, lienPage }); }
    catch { return { ok: false, raison: E.modele }; }
    const r = await envoyerResend({ cle: config.cle, fetch: config.fetch, idempotence: `demande-${demandeId}-confirmation`,
      message: { from: config.expediteur, to: [email], subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo } });
    return r.ok ? { ok: true } : { ok: false, raison: raisonEchec(E, r) };
  })();

  // ── 2. Demande interne : conseiller (@groupe-profero.com) + copie contact@ ──
  const interne = (async () => {
    if (!config.cle) return { ok: false, raison: E.cle };
    // Destinataire : adresse du conseiller figée hors contenu public (tâche 3l réseaux), même si sa
    // carte n'est pas publiée ; sinon les coordonnées figées publiées (versions validées avant), puis contact@ seul.
    const m = mod.emails.construireDemandeInterne({ reponse: lecture.reponse, emailInterne: lecture.contactInterne && lecture.contactInterne.email, referenceOpp, demande, recueLe: maintenant, lienApp: `${appUrl}/`, lienPage });
    const r = await envoyerResend({ cle: config.cle, fetch: config.fetch, idempotence: `demande-${demandeId}-interne`,
      message: { from: config.expediteur || EXPEDITEUR_INTERNE_DEFAUT, to: m.to, cc: m.cc, subject: m.subject, html: m.html, text: m.text, reply_to: m.replyTo || undefined } });
    if (!r.ok) return { ok: false, raison: raisonEchec(E, r) };
    return { ok: true, note: m.conseillerAdresse ? null : E.conseillerHorsDomaine };
  })();

  const [rc, rn] = await Promise.allSettled([confirmation, interne]);
  const c = rc.status === "fulfilled" ? rc.value : { ok: false, raison: E.injoignable };
  const n = rn.status === "fulfilled" ? rn.value : { ok: false, raison: E.injoignable };

  const suivi = {
    confirmation_envoyee_le: c.ok ? maintenant : null,
    confirmation_erreur: c.ok ? null : c.raison,
    notification_envoyee_le: n.ok ? maintenant : null,
    notification_erreur: n.ok ? (n.note || null) : n.raison,
  };
  try {
    const ok = await depot.ecrireSuivi(demandeId, suivi);
    if (ok === false) console.warn("[opportunite-publique] suivi des e-mails non écrit (colonnes de suivi absentes ?) pour la demande", demandeId);
  } catch { console.warn("[opportunite-publique] suivi des e-mails non écrit pour la demande", demandeId); }
  return { confirmationEnvoyee: !!c.ok, suivi };
}

module.exports = { envoyerEmailsDemande, configurationParDefaut, APP_URL_DEFAUT, EXPEDITEUR_INTERNE_DEFAUT };
