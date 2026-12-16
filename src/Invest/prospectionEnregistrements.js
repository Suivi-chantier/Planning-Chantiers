// src/Invest/prospectionEnregistrements.js — Prospection : les écritures.
//
// Création d'un prospect, fiche sauvegardée (dont la planification d'une
// relance), compte rendu d'appel (« Appelé »), « Fait, prochaine étape »,
// changement d'étape, classement « perdu », historique et mail de
// notification. Ces fonctions vivaient à l'intérieur de Prospection.jsx ; elles
// en ont été sorties À L'IDENTIQUE (projet invest-mobile, tâche 5a) : mêmes
// tables (invest_prospects, invest_prospect_actions), mêmes colonnes, même
// ordre des écritures, mêmes messages. La page les appelle ; la saisie rapide
// du bouton « + » les appellera aussi, pour ne jamais avoir deux chemins.
//
// Les règles (contrôles, charges utiles, textes) sont dans le module pur
// prospectionSaisie.mjs et dans prospectionSuivi.mjs. Ici : uniquement les
// appels Supabase et leur ordre. Aucune table, aucune policy nouvelle.
//
// ctx = { supabase, profil, jour?, maintenant?, trouverProspect? }
//   • supabase : le client (passé par l'appelant, jamais importé ici) ;
//   • profil : la personne connectée (auteur des écritures) ;
//   • jour : « AAAA-MM-JJ » (défaut : aujourd'hui, lu à l'horloge) ;
//   • maintenant : () => instant ISO (défaut : l'horloge) ;
//   • trouverProspect : (id) => la ligne à jour connue de l'écran (défaut : la
//     ligne passée par l'appelant).
// ui = fonctions facultatives appelées aux mêmes moments que dans la page
// (mise à jour de l'écran). Sans elles, seules les écritures ont lieu.
import { statutCible } from "./prospectionRelances.mjs";
import { chercherDoublon, messageDoublon } from "./prospectsUnifies.mjs";
import { donneesAvecSuivi, validerFait, validerSuiteEtLongTerme } from "./prospectionSuivi.mjs";
import {
  auteur, champsDeSuite, chargeHistorique, chargeNotificationProspect, classementPerdu, controlerFiche,
  donneesCreation, donneesModification, formToPayload, formulaireRelance, historiqueChangementStatut,
  historiqueFiche, historiqueSuiteFaite, isSignedStatus, preparerChangementStatut, suiteFaiteAvecChangement,
  suiviLongTermeDe,
} from "./prospectionSaisie.mjs";

const jourDe = (ctx) => ctx.jour || new Date().toISOString().slice(0, 10);
const instantDe = (ctx) => (ctx.maintenant ? ctx.maintenant() : new Date().toISOString());

// Valeur à jour de donnees (lue en base juste avant d'écrire) : on ne réécrit
// jamais donnees à partir d'une copie périmée gardée à l'écran.
export async function lireDonneesProspect({ supabase }, prospectId) {
  const { data, error: err } = await supabase.from("invest_prospects").select("donnees").eq("id", prospectId).single();
  if (err) return { erreur: `Non enregistré : lecture du suivi impossible (${err.message || "erreur inconnue"}).` };
  return { donnees: data?.donnees || {} };
}

// Personnes déjà connues (prospects + fiches clients), relues à chaque saisie :
// un collègue a pu créer la même personne il y a une minute.
export async function lireConnusProspection({ supabase }) {
  const [rp, rc] = await Promise.all([
    supabase.from("invest_prospects").select("id,nom,prenom,email,telephone,statut,converted_client_id,is_deleted").eq("is_deleted", false),
    supabase.from("invest_clients").select("id,nom,prenom,email,telephone,statut"),
  ]);
  if (rp.error || rc.error) return { erreur: (rp.error || rc.error).message, prospects: [], clients: [] };
  return { erreur: null, prospects: rp.data || [], clients: rc.data || [] };
}

// Entrée d'historique automatique. Renvoie la ligne écrite, ou null (rien à
// écrire, ou écriture refusée : l'échec est seulement tracé dans la console).
export async function ajouterHistoriqueProspect(ctx, entree) {
  const payload = chargeHistorique(entree, { profil: ctx.profil, maintenant: instantDe(ctx) });
  if (!payload) return null;

  const { data, error: err } = await ctx.supabase
    .from("invest_prospect_actions")
    .insert(payload)
    .select("*")
    .single();

  if (err) {
    console.warn("Historique non ajouté", err);
    return null;
  }

  return data;
}

// Mail « nouveau prospect » / « prospect signé » (fonction notify-new-prospect).
// Ne lève jamais : renvoie { ok, message }.
export async function notifierNouveauProspect(ctx, prospect, mode = "création") {
  if (!prospect?.id) {
    return { ok: false, message: "Prospect introuvable pour la notification." };
  }

  try {
    const { data, error: notifyErr } = await ctx.supabase.functions.invoke("notify-new-prospect", {
      body: chargeNotificationProspect(prospect, mode, instantDe(ctx)),
    });

    if (notifyErr) {
      const details = notifyErr?.message || JSON.stringify(notifyErr);
      console.warn("Notification nouveau prospect non envoyée", notifyErr);
      return { ok: false, message: details || "Erreur Edge Function notify-new-prospect." };
    }

    if (!data?.ok) {
      const details = data?.error || data?.warning || data?.message || "La fonction notify-new-prospect n'a pas confirmé l'envoi du mail.";
      console.warn("Notification nouveau prospect non confirmée", data);
      return { ok: false, message: details };
    }

    return { ok: true, message: `Mail envoyé via ${data.provider || "notification"}.` };
  } catch (err) {
    const details = err?.message || String(err);
    console.warn("Notification nouveau prospect non envoyée", err);
    return { ok: false, message: details || "Erreur inconnue pendant l'envoi du mail." };
  }
}

// ── Fiche sauvegardée : création d'un prospect ou modification ──────────────
//
// form : le formulaire de la fiche ; fiche : la fiche ouverte (null = création).
// Renvoie { erreur } (rien n'a été écrit), { arrete: true, doublon, phrase }
// (personne déjà connue : rien n'a été créé) ou
// { ok: true, isNew, prospect, notification, notificationSignature }.
// ui.arbitrerDoublon({ doublon, phrase }) : rend « creer » pour créer quand
//   même un homonyme (jamais pour un même e-mail ou un même téléphone) ; sans
//   cette fonction, une personne déjà connue n'est pas créée ;
// ui.apresEnregistrement(prospect) : après la fiche et son historique, avant le mail.
export async function enregistrerFicheProspect(ctx, { form, fiche = null }, ui = {}) {
  const { supabase, profil } = ctx;
  const isNew = !fiche?.id;
  const payload = formToPayload(form, profil, isNew);

  const controle = controlerFiche({ form, payload, isNew, jour: jourDe(ctx) });
  if (!controle.ok) return { erreur: controle.erreur };

  if (isNew) {
    payload.donnees = donneesCreation({ payload, form, jour: jourDe(ctx) });
  } else {
    const lu = await lireDonneesProspect(ctx, fiche.id);
    if (lu.erreur) return { erreur: lu.erreur };
    const d = donneesModification({ payload, form, fiche, donneesLues: lu.donnees, jour: jourDe(ctx), longTerme: controle.longTerme });
    if (!d.ok) return { erreur: d.erreur };
    payload.donnees = d.donnees;
  }

  if (isNew) {
    // Jamais deux lignes pour la même personne : e-mail, téléphone ou nom + prénom.
    const connus = await lireConnusProspection(ctx);
    if (connus.erreur) return { erreur: `Impossible de vérifier les doublons (${connus.erreur}) : rien n'a été créé.` };
    const doublon = chercherDoublon(payload, connus);
    if (doublon) {
      const phrase = messageDoublon(doublon);
      if (!ui.arbitrerDoublon) return { erreur: `${phrase} Rien n'a été créé.`, doublon, phrase };
      const choix = await ui.arbitrerDoublon({ doublon, phrase });
      if (choix !== "creer" || doublon.fort) return { arrete: true, doublon, phrase };
    }
  }

  let res;

  if (isNew) {
    res = await supabase
      .from("invest_prospects")
      .insert(payload)
      .select("*")
      .single();
  } else {
    res = await supabase
      .from("invest_prospects")
      .update(payload)
      .eq("id", fiche.id)
      .select("*")
      .single();
  }

  if (res.error) return { erreur: res.error.message || "Erreur de sauvegarde." };

  for (const entry of historiqueFiche({ isNew, avant: fiche, apres: res.data })) {
    await ajouterHistoriqueProspect(ctx, entry);
  }

  if (ui.apresEnregistrement) await ui.apresEnregistrement(res.data);

  let notification = null;
  let notificationSignature = null;
  if (isNew) {
    notification = await notifierNouveauProspect(ctx, res.data, "création manuelle");
  } else if (!isSignedStatus(fiche?.statut) && isSignedStatus(res.data?.statut)) {
    notificationSignature = await notifierNouveauProspect(ctx, res.data, res.data?.statut === "converti" ? "conversion client" : "passage en signé");
  }

  return { ok: true, isNew, prospect: res.data, notification, notificationSignature };
}

// Relance planifiée sans ouvrir la fiche : exactement une fiche sauvegardée où
// seules la prochaine action et sa date changent (mêmes contrôles, même
// historique « Prochaine action mise à jour »).
export async function planifierRelanceProspect(ctx, { prospect, prochaine_action, date_prochaine_action }, ui = {}) {
  if (!prospect?.id) return { erreur: "Prospect introuvable : actualise la page." };
  // Une fiche saisie dans le CRM Clients n'est pas une ligne de Prospection : elle se modifie là-bas.
  if (prospect._depuisCrm) return { erreur: "Cette personne est une fiche du CRM Clients : sa relance se planifie dans le CRM." };
  return enregistrerFicheProspect(ctx, { form: formulaireRelance(prospect, { prochaine_action, date_prochaine_action }), fiche: prospect }, ui);
}

// ── Changement d'étape ──────────────────────────────────────────────────────
//
// Écrit le statut (et les champs liés : suite, motif de perte) puis l'historique.
// Renvoie { erreur } en cas d'échec, sinon { ok: true, prospect, statut, changementEtape: true }.
// options.suivi : clés de donnees.suivi à écrire en plus (ex. long_terme) ;
// options.resultat : résultat à noter dans l'historique (remise à plat) ;
// options.typeHistorique : type de l'entrée d'historique (« appel » depuis « Ma journée »).
// ui.avantEcriture({ extra, statut }), ui.echecEcriture(err), ui.apresEcriture(prospect),
// ui.apresHistorique(prospect), ui.mailSignature(resultat), ui.termine({ statut }).
export async function appliquerStatutProspect(ctx, { prospect, nouveauStatut, extra = {}, resumeExtra = "", options = {} }, ui = {}) {
  if (!prospect) return { erreur: "Prospect introuvable : actualise la page." };
  const prospectId = prospect.id;
  const prepare = preparerChangementStatut({ prospect, nouveauStatut, extra });
  const newStatus = prepare.statut;
  extra = prepare.extra;
  // Changer d'étape est une vraie décision : le compteur de reports sans échange repart à 0.
  const lu = await lireDonneesProspect(ctx, prospectId);
  if (lu.erreur) return { erreur: lu.erreur };
  extra = { ...extra, donnees: donneesAvecSuivi(lu.donnees, { ...(options.suivi || {}), reports_sans_echange: 0 }) };

  if (ui.avantEcriture) ui.avantEcriture({ extra, statut: newStatus });

  const { data, error: err } = await ctx.supabase
    .from("invest_prospects")
    .update({
      ...extra,
      statut: newStatus,
      updated_by: auteur(ctx.profil),
    })
    .eq("id", prospectId)
    .select("*")
    .single();

  if (err) {
    if (ui.echecEcriture) await ui.echecEcriture(err);
    return { erreur: `Non enregistré : ${err.message || "erreur inconnue"}` };
  }

  if (ui.apresEcriture) ui.apresEcriture(data);

  await ajouterHistoriqueProspect(ctx, historiqueChangementStatut({ prospect, statut: newStatus, enregistre: data, extra, resumeExtra, options }));

  if (ui.apresHistorique) await ui.apresHistorique(data);

  let notificationSignature = null;
  if (!isSignedStatus(prospect.statut) && isSignedStatus(newStatus)) {
    notificationSignature = await notifierNouveauProspect(ctx, data, newStatus === "converti" ? "conversion client" : "passage en signé");
    if (ui.mailSignature) ui.mailSignature(notificationSignature);
  }

  if (ui.termine) ui.termine({ statut: newStatus });

  return { ok: true, prospect: data, statut: newStatus, changementEtape: true, notificationSignature };
}

// « Classer perdu » avec son motif. apresAppel = { resultat, note } quand
// « Pas intéressé » vient de la saisie rapide d'un appel (l'historique est
// alors une entrée de type « appel »).
export async function classerPerduProspect(ctx, { prospect, raison, apresAppel = null }, ui = {}) {
  const c = classementPerdu({ raison, jour: jourDe(ctx), apresAppel });
  return appliquerStatutProspect(ctx, { prospect, nouveauStatut: "perdu", extra: c.extra, resumeExtra: c.resumeExtra, options: c.options }, ui);
}

// ── « Fait, prochaine étape » et compte rendu d'appel ───────────────────────
//
// Résultat obligatoire (écrit dans l'historique). Un échange, un RDV… remet le
// compteur de reports à 0 ; un répondeur compte comme un report ; un changement
// d'étape remet toujours à 0.
// options.appel = { note } : même chemin pour la saisie rapide « Appelé » ;
// l'historique est alors une entrée de type « appel ».
// Renvoie { erreur }, sinon { ok: true, prospect, changementEtape, avertissement }.
// ui : celles du changement d'étape, plus ui.suiteEcrite(prospect) et
// ui.suiteHistorisee(prospect) quand l'étape ne change pas.
export async function enregistrerSuiteFaite(ctx, { prospect, suite, nouveauStatut, resultatId, options = {} }, ui = {}) {
  const jour = jourDe(ctx);
  const appel = options.appel || null;
  const champs = champsDeSuite(suite);
  const changement = Boolean(nouveauStatut && statutCible(prospect.statut, nouveauStatut) !== prospect.statut);
  const lu = await lireDonneesProspect(ctx, prospect.id);
  if (lu.erreur) return { erreur: lu.erreur };
  const f = validerFait({ resultat: resultatId, changementEtape: changement }, lu.donnees);
  if (!f.ok) return { erreur: f.erreur };
  const v = validerSuiteEtLongTerme(suite, jour);
  if (!v.ok) return { erreur: v.erreur };
  if (changement) {
    const s = suiteFaiteAvecChangement({ champs, appel, resultat: f.resultat, suivi: suiviLongTermeDe(lu.donnees, suite, jour) });
    return appliquerStatutProspect(ctx, {
      prospect: ctx.trouverProspect ? ctx.trouverProspect(prospect.id) : prospect,
      nouveauStatut, extra: champs, resumeExtra: s.resumeExtra, options: s.options,
    }, ui);
  }
  const donnees = donneesAvecSuivi(lu.donnees, { ...suiviLongTermeDe(lu.donnees, suite, jour), reports_sans_echange: f.reports });
  const { data, error: err } = await ctx.supabase
    .from("invest_prospects")
    .update({ ...champs, donnees, updated_by: auteur(ctx.profil) })
    .eq("id", prospect.id)
    .select("*")
    .single();
  if (err) return { erreur: `Non enregistré : ${err.message}` };
  if (ui.suiteEcrite) ui.suiteEcrite(data);
  const historique = await ajouterHistoriqueProspect(ctx, historiqueSuiteFaite({ prospect, champs, appel, resultat: f.resultat, resultatId, reports: f.reports }));
  if (ui.suiteHistorisee) await ui.suiteHistorisee(data);
  // Suite enregistrée mais historique refusé : on le dit (l'appel ne serait pas tracé).
  const avertissement = appel && !historique
    ? "Suite enregistrée, mais l'appel n'a pas pu être noté dans l'historique : note-le depuis la fiche du prospect."
    : null;
  return { ok: true, prospect: data, changementEtape: false, avertissement };
}

// Saisie rapide « Appelé » : même chemin que « Fait, prochaine étape »
// (résultat, compteur de reports, suite, changement d'étape), historique de
// type « appel ». resultat = identifiant du résultat (RESULTATS_FAIT).
export async function enregistrerAppelProspect(ctx, { prospect, resultat, note, suite, nouveauStatut }, ui = {}) {
  return enregistrerSuiteFaite(ctx, { prospect, suite, nouveauStatut, resultatId: resultat, options: { appel: { note } } }, ui);
}
