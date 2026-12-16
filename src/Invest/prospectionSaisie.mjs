// src/Invest/prospectionSaisie.mjs — Prospection : préparation des
// enregistrements (création d'un prospect, fiche sauvegardée, compte rendu
// d'appel, relance, changement d'étape).
//
// Module pur : aucun accès base, aucune horloge, aucun effet de bord. Le jour
// (« AAAA-MM-JJ ») et l'instant (ISO) arrivent en paramètre.
//
// Ces règles vivaient dans Prospection.jsx ; elles en ont été sorties À
// L'IDENTIQUE (projet invest-mobile, tâche 5a) pour que la saisie rapide du
// bouton « + » écrive exactement ce que la page écrit. Les écritures
// elles-mêmes sont dans prospectionEnregistrements.js.
import { etapeAffichage, libelleStatut, statutCible } from "./prospectionRelances.mjs";
import { validerCreation } from "./prospectionSources.mjs";
import {
  MESSAGE_TROP_LOIN, depasseHorizon, donneesAvecSuivi, estActif, estLongTerme, estUnReport,
  libelleMotifPerte, longTermeAEcrire, reportAutorise, reportsSansEchange, resumeAppel,
  validerLongTerme, validerSuite,
} from "./prospectionSuivi.mjs";

// Adresse qui reçoit le mail « nouveau prospect » / « prospect signé ».
export const NEW_PROSPECT_NOTIFICATION_EMAIL = "matthieu.fumoleau@groupe-profero.com";

export const EMPTY_FORM = {
  nom: "",
  prenom: "",
  societe: "",
  telephone: "",
  email: "",
  source: "",
  responsable: "",
  statut: "nouveau",
  objectif: "",
  budget_global: "",
  zone_recherche: "",
  prochaine_action: "",
  date_prochaine_action: "",
  prochain_point_etape: "",
  date_prochain_point_etape: "",
  long_terme: false,
  justification_long_terme: "",
  date_rdv: "",
  honoraires_estimes_ht: "",
  commentaire: "",
};

// Libellés des étapes, tels qu'ils sont écrits dans l'historique (« Statut mis
// à jour : Contact → RDV »). Mêmes textes que la liste STATUTS de
// Prospection.jsx (égalité tenue par verif-invest-prospection-enregistrements).
export const LIBELLES_ETAPES = {
  nouveau: "Nouveau",
  contact: "Contact",
  relance: "À relancer",
  rdv: "RDV",
  proposition: "Proposition",
  signe: "Signé",
  perdu: "Perdu",
};

// Même règle que statusOf() de la page : « converti » se lit « Signé », les
// trois relances « À relancer », une valeur inconnue « Nouveau ».
export function libelleEtape(statut) {
  if (statut === "converti") return LIBELLES_ETAPES.signe;
  const etape = etapeAffichage(statut);
  return Object.hasOwn(LIBELLES_ETAPES, etape) ? LIBELLES_ETAPES[etape] : LIBELLES_ETAPES.nouveau;
}

export function auteur(profil) {
  return profil?.email || profil?.nom || profil?.prenom || profil?.role || "Profero";
}

export function num(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

export function txt(v) {
  return String(v || "").trim();
}

export function dateOnly(v) {
  return v ? String(v).slice(0, 10) : "";
}

export function fmtDate(v) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleDateString("fr-FR");
  } catch {
    return "—";
  }
}

export function isSignedStatus(statut) {
  return ["signe", "converti"].includes(statut);
}

export function prospectToForm(p) {
  if (!p) return { ...EMPTY_FORM };

  return {
    nom: p.nom || "",
    prenom: p.prenom || "",
    societe: p.societe || "",
    telephone: p.telephone || "",
    email: p.email || "",
    source: p.source || "",
    responsable: p.responsable || "",
    statut: p.statut || "nouveau",
    objectif: p.objectif || "",
    budget_global: p.budget_global ?? "",
    zone_recherche: p.zone_recherche || "",
    prochaine_action: p.prochaine_action || "",
    date_prochaine_action: dateOnly(p.date_prochaine_action),
    prochain_point_etape: p.donnees?.suivi?.prochain_point_etape || p.donnees?.prochain_point_etape || "",
    date_prochain_point_etape: dateOnly(p.donnees?.suivi?.date_prochain_point_etape || p.donnees?.date_prochain_point_etape),
    long_terme: estLongTerme(p.donnees),
    justification_long_terme: p.donnees?.suivi?.long_terme?.justification || "",
    date_rdv: dateOnly(p.date_rdv),
    honoraires_estimes_ht: p.honoraires_estimes_ht ?? p.ca_potentiel_ht ?? "",
    commentaire: p.commentaire || "",
    donnees: p.donnees || {},
  };
}

export function formToPayload(form, profil, isNew = false) {
  const honoraires = num(form.honoraires_estimes_ht);

  const payload = {
    nom: txt(form.nom),
    prenom: txt(form.prenom),
    societe: txt(form.societe),
    telephone: txt(form.telephone),
    email: txt(form.email),
    source: txt(form.source),
    responsable: txt(form.responsable),
    statut: txt(form.statut) || "nouveau",
    objectif: txt(form.objectif),
    budget_global: num(form.budget_global),
    zone_recherche: txt(form.zone_recherche),
    prochaine_action: txt(form.prochaine_action),
    date_prochaine_action: form.date_prochaine_action || null,
    date_rdv: form.date_rdv || null,
    honoraires_estimes_ht: honoraires,
    ca_potentiel_ht: honoraires,
    commentaire: txt(form.commentaire),
    donnees: {
      ...(form.donnees || {}),
      suivi: {
        ...((form.donnees || {}).suivi || {}),
        prochain_point_etape: txt(form.prochain_point_etape),
        date_prochain_point_etape: form.date_prochain_point_etape || null,
      },
    },
    updated_by: auteur(profil),
    is_deleted: false,
  };

  if (isNew) payload.created_by = auteur(profil);

  return payload;
}

// ── Création : formulaire de départ ─────────────────────────────────────────

// Fiche vierge de « Nouveau prospect » : conseiller = la personne connectée,
// prochaine action « Appeler » le jour même.
export function formulaireNouveauProspect(profil, jour) {
  return {
    ...EMPTY_FORM,
    responsable: profil?.prenom || profil?.nom || "",
    prochaine_action: "Appeler",
    date_prochaine_action: jour,
  };
}

// Relance planifiée hors de la page : la fiche telle qu'elle est enregistrée,
// où seules la prochaine action et sa date changent. S'enregistre ensuite comme
// une fiche sauvegardée (mêmes contrôles : 31 jours, reports sans échange).
export function formulaireRelance(prospect, { prochaine_action, date_prochaine_action }) {
  return {
    ...prospectToForm(prospect),
    prochaine_action,
    date_prochaine_action,
  };
}

// ── Fiche sauvegardée (création ou modification) ────────────────────────────

const BLOC_PROCHAINE_ACTION = "(bloc « Prochaine action » de la fiche)";

// Contrôles faits avant toute lecture en base. { ok, erreur } ou { ok, longTerme }.
export function controlerFiche({ form, payload, isNew, jour }) {
  if (!payload.nom && !payload.prenom && !payload.societe) {
    return { ok: false, erreur: "Renseigne au minimum un prénom, un nom ou une société." };
  }

  // Un nouveau prospect saisi à la main part avec un conseiller et une source
  // (l'import en masse et la modification d'une fiche existante n'y passent pas).
  if (isNew) {
    const c = validerCreation(payload);
    if (!c.ok) return { ok: false, erreur: c.erreur };
  }

  // Case « Prospect long terme » : cochée, elle exige une justification.
  const lt = validerLongTerme({ coche: form.long_terme, justification: form.justification_long_terme });
  if (!lt.ok) return { ok: false, erreur: `${lt.erreur} ${BLOC_PROCHAINE_ACTION}` };
  const longTerme = Boolean(form.long_terme);

  // Un nouveau prospect actif part avec une prochaine action datée (31 jours au plus, sauf long terme).
  if (isNew && estActif(payload.statut)) {
    const v = validerSuite(payload, jour, { longTerme });
    if (!v.ok) return { ok: false, erreur: `${v.erreur} ${BLOC_PROCHAINE_ACTION}` };
  }

  return { ok: true, longTerme };
}

// Colonne donnees d'un prospect créé : la case « long terme » de la fiche.
export function donneesCreation({ payload, form, jour }) {
  return donneesAvecSuivi(payload.donnees, {
    long_terme: longTermeAEcrire(null, { coche: form.long_terme, justification: form.justification_long_terme }, jour),
  });
}

// Fiche existante : on repart de donnees lues en base (jamais d'une copie
// périmée) et on n'y remplace que les clés de suivi de la fiche.
// { ok: false, erreur } ou { ok: true, donnees }.
export function donneesModification({ payload, form, fiche, donneesLues, jour, longTerme }) {
  const patchSuivi = {
    prochain_point_etape: payload.donnees.suivi.prochain_point_etape,
    date_prochain_point_etape: payload.donnees.suivi.date_prochain_point_etape,
    long_terme: longTermeAEcrire(donneesLues?.suivi?.long_terme, { coche: form.long_terme, justification: form.justification_long_terme }, jour),
  };
  const dateChangee = dateOnly(payload.date_prochaine_action) !== dateOnly(fiche.date_prochaine_action);
  if (dateChangee && !fiche._depuisCrm && estActif(payload.statut)
    && depasseHorizon(payload.date_prochaine_action, jour, { longTerme })) {
    return { ok: false, erreur: `${MESSAGE_TROP_LOIN} ${BLOC_PROCHAINE_ACTION}` };
  }
  // Repousser la date sans changer d'étape = un report sans échange ; refusé au 3e.
  if (!fiche._depuisCrm && estUnReport(fiche, payload)) {
    const autorise = reportAutorise(donneesLues);
    if (!autorise.ok) {
      return { ok: false, erreur: `Date de la prochaine action non repoussée : ${autorise.raison}. Rien n'a été enregistré.` };
    }
    patchSuivi.reports_sans_echange = reportsSansEchange(donneesLues) + 1;
  }
  return { ok: true, donnees: donneesAvecSuivi(donneesLues, patchSuivi) };
}

// Entrées d'historique écrites après l'enregistrement d'une fiche : « création »
// pour un nouveau prospect ; sinon « suivi » et / ou « point étape » selon ce
// qui a changé. `avant` = la fiche avant modification, `apres` = la ligne
// renvoyée par la base.
export function historiqueFiche({ isNew, avant, apres }) {
  const historyEntries = [];

  if (isNew) {
    historyEntries.push({
      prospectId: apres.id,
      type_action: "création",
      resume: "Prospect créé dans le CRM Prospection.",
      resultat: "Création prospect",
      prochaine_action: apres.prochaine_action || "",
      date_prochaine_action: apres.date_prochaine_action || null,
      donnees: { creation_prospect: true },
    });
  } else {
    const before = prospectToForm(avant);
    const after = prospectToForm(apres);

    const beforeNextAction = txt(before.prochaine_action);
    const afterNextAction = txt(after.prochaine_action);
    const beforeNextDate = dateOnly(before.date_prochaine_action);
    const afterNextDate = dateOnly(after.date_prochaine_action);

    if (beforeNextAction !== afterNextAction || beforeNextDate !== afterNextDate) {
      historyEntries.push({
        prospectId: apres.id,
        type_action: "suivi",
        resume: `Prochaine action mise à jour : ${afterNextAction || "Action non renseignée"}${afterNextDate ? ` · ${fmtDate(afterNextDate)}` : " · date non renseignée"}`,
        resultat: "Suivi commercial mis à jour",
        prochaine_action: afterNextAction,
        date_prochaine_action: afterNextDate || null,
        donnees: {
          suivi_modifie: true,
          champ: "prochaine_action",
          ancienne_action: beforeNextAction,
          ancienne_date: beforeNextDate || null,
          nouvelle_action: afterNextAction,
          nouvelle_date: afterNextDate || null,
        },
      });
    }

    const beforeStep = txt(before.prochain_point_etape);
    const afterStep = txt(after.prochain_point_etape);
    const beforeStepDate = dateOnly(before.date_prochain_point_etape);
    const afterStepDate = dateOnly(after.date_prochain_point_etape);

    if (beforeStep !== afterStep || beforeStepDate !== afterStepDate) {
      historyEntries.push({
        prospectId: apres.id,
        type_action: "point étape",
        resume: `Point d’étape mis à jour : ${afterStep || "Point d’étape non renseigné"}${afterStepDate ? ` · ${fmtDate(afterStepDate)}` : " · date non renseignée"}`,
        resultat: "Point d’étape mis à jour",
        prochaine_action: apres.prochaine_action || "",
        date_prochaine_action: apres.date_prochaine_action || null,
        donnees: {
          suivi_modifie: true,
          champ: "point_etape",
          ancien_point_etape: beforeStep,
          ancienne_date_point_etape: beforeStepDate || null,
          nouveau_point_etape: afterStep,
          nouvelle_date_point_etape: afterStepDate || null,
        },
      });
    }
  }

  return historyEntries;
}

// ── Historique et notification : charges utiles ─────────────────────────────

// Ligne de invest_prospect_actions pour une entrée d'historique automatique.
// null quand il n'y a rien à écrire (pas de prospect, résumé vide).
export function chargeHistorique({
  prospectId,
  type_action = "note",
  resume = "",
  resultat = "",
  prochaine_action = "",
  date_prochaine_action = null,
  donnees = {},
}, { profil, maintenant }) {
  if (!prospectId || !String(resume || "").trim()) return null;

  return {
    prospect_id: prospectId,
    created_by: auteur(profil),
    date_action: maintenant,
    type_action,
    resume: String(resume || "").trim(),
    resultat,
    prochaine_action: prochaine_action || null,
    date_prochaine_action: date_prochaine_action || null,
    donnees: {
      source: "CRM Prospection",
      auteur: auteur(profil),
      historique_automatique: true,
      ...donnees,
    },
  };
}

// Corps envoyé à la fonction notify-new-prospect.
export function chargeNotificationProspect(prospect, mode, maintenant) {
  return {
    to: NEW_PROSPECT_NOTIFICATION_EMAIL,
    mode,
    prospect: {
      id: prospect.id,
      nom: prospect.nom || "",
      prenom: prospect.prenom || "",
      societe: prospect.societe || "",
      telephone: prospect.telephone || "",
      email: prospect.email || "",
      source: prospect.source || "",
      responsable: prospect.responsable || "",
      objectif: prospect.objectif || "",
      budget_global: prospect.budget_global || null,
      zone_recherche: prospect.zone_recherche || "",
      prochaine_action: prospect.prochaine_action || "",
      date_prochaine_action: prospect.date_prochaine_action || null,
      date_rdv: prospect.date_rdv || null,
      honoraires_estimes_ht: prospect.honoraires_estimes_ht || prospect.ca_potentiel_ht || null,
      commentaire: prospect.commentaire || "",
      created_at: prospect.created_at || maintenant,
    },
  };
}

// ── Suite, appel, changement d'étape ────────────────────────────────────────

export function libelleSuite(suite) {
  return ` · prochaine action : ${suite.prochaine_action} le ${fmtDate(suite.date_prochaine_action)}`;
}

// Champs de suite (« prochaine action + date ») tels qu'ils sont écrits.
export function champsDeSuite(suite) {
  return { prochaine_action: suite.prochaine_action.trim(), date_prochaine_action: suite.date_prochaine_action };
}

// Case « long terme » des champs de suite → clé donnees.suivi.long_terme.
export function suiviLongTermeDe(donnees, suite, jour) {
  return {
    long_terme: longTermeAEcrire(donnees?.suivi?.long_terme, { coche: suite.long_terme, justification: suite.justification_long_terme }, jour),
  };
}

// Changement d'étape : statut réellement écrit et champs liés.
export function preparerChangementStatut({ prospect, nouveauStatut, extra = {} }) {
  const statut = statutCible(prospect.statut, nouveauStatut);
  // Un prospect qui revient dans le pipe perd son ancien motif de perte (il reste dans l'historique).
  if (prospect.statut === "perdu" && statut !== "perdu") extra = { raison_perte: null, date_perte: null, ...extra };
  return { statut, extra };
}

// Entrée d'historique d'un changement d'étape. `enregistre` = la ligne renvoyée par la base.
export function historiqueChangementStatut({ prospect, statut, enregistre, extra = {}, resumeExtra = "", options = {} }) {
  return {
    prospectId: prospect.id,
    type_action: options.typeHistorique || "changement statut",
    resume: `Statut mis à jour : ${libelleStatut(prospect.statut, libelleEtape(prospect.statut))} → ${libelleStatut(statut, libelleEtape(statut))}${resumeExtra}`,
    resultat: options.resultat || "Statut modifié",
    prochaine_action: enregistre.prochaine_action || "",
    date_prochaine_action: enregistre.date_prochaine_action || null,
    donnees: {
      changement_statut: true,
      ancien_statut: prospect.statut,
      nouveau_statut: statut,
      ...(extra.raison_perte ? { raison_perte: extra.raison_perte } : {}),
    },
  };
}

// « Fait, prochaine étape » avec changement d'étape : texte et options passés
// au changement de statut. `appel` = { note } pour la saisie rapide « Appelé ».
export function suiteFaiteAvecChangement({ champs, appel, resultat, suivi }) {
  return {
    resumeExtra: appel ? ` · ${resumeAppel(resultat, appel.note)}${libelleSuite(champs)}` : ` (remise à plat) · résultat : ${resultat}${libelleSuite(champs)}`,
    options: { suivi, resultat, ...(appel ? { typeHistorique: "appel" } : {}) },
  };
}

// « Fait, prochaine étape » sans changement d'étape : entrée d'historique
// (« appel » pour la saisie rapide, « note » pour la remise à plat).
export function historiqueSuiteFaite({ prospect, champs, appel, resultat, resultatId, reports }) {
  return {
    prospectId: prospect.id,
    type_action: appel ? "appel" : "note",
    resume: appel
      ? `${resumeAppel(resultat, appel.note)}${libelleSuite(champs)}`
      : `Remise à plat : « ${prospect.prochaine_action || "aucune action"} » faite · résultat : ${resultat}${libelleSuite(champs)}`,
    resultat,
    ...champs,
    donnees: {
      ...(appel ? { saisie_rapide_appel: true, note: String(appel.note || "").trim() || null } : { remise_a_plat: true }),
      resultat_fait: resultatId, ancienne_action: prospect.prochaine_action || null, ancienne_date: prospect.date_prochaine_action || null, reports_sans_echange: reports,
    },
  };
}

// « Classer perdu » (fenêtre du motif). apresAppel = { resultat, note } quand
// « Pas intéressé » a été choisi dans la saisie rapide d'un appel.
export function classementPerdu({ raison, jour, apresAppel = null }) {
  return {
    extra: { raison_perte: raison, date_perte: jour, prochaine_action: null, date_prochaine_action: null },
    resumeExtra: ` · motif : ${libelleMotifPerte(raison)}${apresAppel ? ` · ${resumeAppel(apresAppel.resultat, apresAppel.note)}` : ""}`,
    options: apresAppel ? { resultat: apresAppel.resultat, typeHistorique: "appel" } : {},
  };
}
