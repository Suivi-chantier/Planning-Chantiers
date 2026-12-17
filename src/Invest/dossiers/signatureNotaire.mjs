// src/Invest/dossiers/signatureNotaire.mjs — Geste « Signature chez le notaire »
// (projet issue-projet-client, tâche 3 ; étape modifiée le 17/12/2026 : l'acte signé NE clôture PAS le dossier,
// il le fait passer en Suivi — logique des 4 phases du projet crm-frise-4-phases).
//
// Module PUR : aucun accès Supabase, aucune horloge (la date du jour, l'instant et l'horodatage du fichier sont
// passés en paramètre), aucun effet de bord. Il prépare, dans l'ordre, les écritures que le composant
// SignatureNotaire.jsx exécute ensuite une par une :
//   1. dépôt de l'acte : le fichier PDF (bucket invest-documents, chemin de la mission, comme l'onglet Documents)
//      puis la ligne invest_dossier_pieces (pièce du client, catégorie « acte_authentique », reçue à la date de
//      signature). Si l'une des deux échoue, rien d'autre n'est écrit ;
//   2. étapes d'achat restantes (Financement, Structuration, Acquisition) ni terminées ni « non applicable » :
//      terminées, en respectant TRANSITIONS (voir planEtapeAchat), commentaire daté « Acte signé le JJ/MM/AAAA » ;
//   3. étape Suivi → « en cours », prochaine action « Lancer travaux / mise en location », sans échéance, Profero ;
//   4. acquisition en cours (onglet Acquisition) choisie → acte signé à la date de signature.
// Le dossier n'est JAMAIS clôturé ici (statut et date_cloture intacts) : la clôture vers l'archive est manuelle.
// Rien n'est jamais supprimé. Une écriture qui échoue au milieu est dite précisément (messageEchecSignature).
//
// Le libellé « Acte signé le JJ/MM/AAAA » n'est calculé QUE par ce module (libelleActeSigne / acteSigneVue),
// à partir de la ligne de document « Acte authentique » : fiche dossier et récapitulatif l'utilisent tous les deux.
//
// Façade front : ./signatureNotaire.js (export * from "./signatureNotaire.mjs").

import { ETAPES_PARCOURS, STATUTS_ETAPE, STATUTS_DOSSIER_NON_CLOS } from "./parcours.mjs";
import { commentaireAvecMotif, transitionAutorisee } from "./transitions.mjs";
import { cheminFichier } from "./piecesMission.mjs";

export const LIBELLE_GESTE_SIGNATURE = "Signature chez le notaire";
export const PROCHAINE_ACTION_SUIVI = "Lancer travaux / mise en location";
export const CATEGORIE_ACTE = "acte_authentique";
export const LIBELLE_CATEGORIE_ACTE = "Acte authentique";
export const GENRE_ACTE = "piece_client";
export const SANS_ACQUISITION = "aucune";
export const TAILLE_MAX_ACTE = 50 * 1024 * 1024; // même limite que l'onglet Documents

/** Étapes de la phase Achat : le geste y est proposé et les termine toutes. */
export const ETAPES_ACHAT = Object.freeze(["financement", "structuration", "acquisition"]);

const texte = (v) => String(v ?? "").trim();
const DATE_ISO = /^\d{4}-\d{2}-\d{2}$/;
const dateFr = (iso) => String(iso ?? "").slice(0, 10).split("-").reverse().join("/");
const jour = (v) => String(v ?? "").slice(0, 10);
const libelleEtape = (cle) => {
  const ref = ETAPES_PARCOURS.find((e) => e.cle === cle);
  return ref ? `${ref.numero}. ${ref.libelle}` : String(cle ?? "");
};
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;

/** Libellé unique, affiché partout : « Acte signé le JJ/MM/AAAA ». */
export function libelleActeSigne(dateIso) {
  return DATE_ISO.test(jour(dateIso)) ? `Acte signé le ${dateFr(dateIso)}` : "";
}

/** Intitulé de la ligne de document (unique par mission et par date, contrainte de la base). */
export function libellePieceActe(dateIso) {
  return `${LIBELLE_CATEGORIE_ACTE} signé le ${dateFr(dateIso)}`;
}

/**
 * Acte signé à afficher pour une mission : la ligne de document « Acte authentique » déposée la plus récente.
 * @param {object[]} pieces lignes invest_dossier_pieces de la mission
 * @returns {null | { libelle: string, date: string, chemin: string, nomFichier: string, nombre: number }}
 */
export function acteSigneVue(pieces = []) {
  const actes = (Array.isArray(pieces) ? pieces : [])
    .filter((p) => p && p.categorie === CATEGORIE_ACTE && texte(p.chemin) && DATE_ISO.test(jour(p.recu_le)))
    .sort((a, b) => jour(b.recu_le).localeCompare(jour(a.recu_le)));
  if (!actes.length) return null;
  const a = actes[0];
  return { libelle: libelleActeSigne(a.recu_le), date: jour(a.recu_le), chemin: a.chemin, nomFichier: texte(a.nom_fichier) || "Acte", nombre: actes.length };
}

/**
 * Le geste est-il proposé dans « Autres actions » de cette étape ?
 * @param {string} cle      étape ouverte
 * @param {object} contexte { clos, lignes } — lignes du dossier si l'appelant les a ; absentes (null),
 *                          l'existence de l'étape Suivi est vérifiée à l'ouverture du geste.
 */
export function gesteSignatureNotaireDisponible(cle, { clos = false, lignes = null } = {}) {
  if (clos) return false;
  if (!ETAPES_ACHAT.includes(cle)) return false;
  if (Array.isArray(lignes)) return lignes.some((l) => l && !l.operation_id && l.etape === "suivi");
  return true;
}

/** Contrôle du fichier choisi : PDF obligatoire, 50 Mo au plus. */
export function erreursFichierActe(fichier) {
  if (!fichier || !texte(fichier.nom)) return ["Joignez l'acte authentique (PDF)."];
  const pdf = /\.pdf$/i.test(texte(fichier.nom)) && (!texte(fichier.type) || texte(fichier.type) === "application/pdf");
  if (!pdf) return ["L'acte doit être un fichier PDF."];
  if (!(Number(fichier.taille) > 0)) return ["Le fichier de l'acte est vide."];
  if (Number(fichier.taille) > TAILLE_MAX_ACTE) return ["Le fichier de l'acte dépasse 50 Mo."];
  return [];
}

/** Contrôle de la date de signature : obligatoire, valide, pas dans le futur. */
export function erreursDateSignature(dateSignature, aujourdhui) {
  const d = texte(dateSignature);
  if (!d) return ["Indiquez la date de signature de l'acte."];
  if (!DATE_ISO.test(d) || Number.isNaN(Date.parse(`${d}T00:00:00Z`))) return ["Date de signature invalide."];
  if (d > texte(aujourdhui)) return ["La date de signature ne peut pas être dans le futur."];
  return [];
}

/** Acquisitions où l'acte peut être reporté : ni abandonnée, ni acte déjà signé, compromis signé au plus tard le jour de l'acte (contraintes de la base). */
export function acquisitionsSignables(acquisitions = [], dateSignature = "") {
  return (Array.isArray(acquisitions) ? acquisitions : [])
    .filter((a) => a?.id && !texte(a.abandon_le) && !texte(a.acte_signe_le) && texte(a.compromis_signe_le)
      && (!DATE_ISO.test(texte(dateSignature)) || jour(a.compromis_signe_le) <= texte(dateSignature)));
}

/** Acquisitions en cours où l'acte NE PEUT PAS être reporté, avec la raison (dite dans le récapitulatif). */
export function acquisitionsNonSignables(acquisitions = [], dateSignature = "") {
  return (Array.isArray(acquisitions) ? acquisitions : [])
    .filter((a) => a?.id && !texte(a.abandon_le) && !texte(a.acte_signe_le))
    .filter((a) => !acquisitionsSignables([a], dateSignature).length)
    .map((a) => ({ id: a.id, libelle: nomAcquisition(a), raison: !texte(a.compromis_signe_le)
      ? "compromis non renseigné dans l'onglet Acquisition" : `compromis daté du ${dateFr(a.compromis_signe_le)}, après la date de l'acte` }));
}

export function nomAcquisition(a) {
  return texte(a?.libelle) || "acquisition sans libellé";
}

const balleProfero = (monId) => ({ balle: "profero", balle_utilisateur_id: texte(monId) || null, balle_tiers_libelle: null });

/**
 * Écritures d'une étape d'achat (0, 1 ou 2), dans le respect de TRANSITIONS :
 *  - terminée / non applicable : rien ;
 *  - en cours / en attente → terminée (1 écriture) ;
 *  - bloquée → en cours → terminée (2 écritures : « bloquée → terminée » est interdit) ;
 *  - à venir, étape Acquisition → en cours → terminée (2 écritures, début et fin = date de l'acte : l'acquisition
 *    a bien eu lieu, puisque l'acte est signé) ;
 *  - à venir, Financement ou Structuration → « non applicable » avec motif (1 écriture) : l'étape n'a pas été
 *    suivie dans le CRM avant l'acte ; la dire terminée inventerait des dates. Le conseiller peut la rouvrir.
 * date_fin = date de l'acte, sauf si l'étape a commencé après (contrainte de la base : fin ≥ début) : la base
 * pose alors la date du geste, et le récapitulatif le dit.
 */
export function planEtapeAchat(ligne, dateSignature, aujourdhui, monId = "") {
  const motif = libelleActeSigne(dateSignature);
  const commentaire = commentaireAvecMotif(ligne.commentaire, LIBELLE_GESTE_SIGNATURE, motif, aujourdhui);
  const finPossible = (debut) => !texte(debut) || jour(debut) <= dateSignature;
  const fin = (debut) => (finPossible(debut) ? { date_fin: dateSignature } : {});
  const ecr = (de, vers, patch, note = "") => ({ type: "etape", id: ligne.id, etape: ligne.etape, de, vers, patch, note });
  switch (ligne.statut) {
    case "terminee":
    case "non_applicable":
      return [];
    case "en_cours":
    case "en_attente":
      return [ecr(ligne.statut, "terminee", { statut: "terminee", ...fin(ligne.date_debut), commentaire },
        finPossible(ligne.date_debut) ? "" : "fin datée du jour (l'étape a commencé après l'acte)")];
    case "bloquee":
      return [
        ecr("bloquee", "en_cours", { statut: "en_cours", ...balleProfero(monId), commentaire }),
        ecr("en_cours", "terminee", { statut: "terminee", ...fin(ligne.date_debut) },
          finPossible(ligne.date_debut) ? "" : "fin datée du jour (l'étape a commencé après l'acte)"),
      ];
    case "a_venir":
      if (ligne.etape === "acquisition") {
        return [
          ecr("a_venir", "en_cours", { statut: "en_cours", date_debut: dateSignature, ...balleProfero(monId), commentaire }),
          ecr("en_cours", "terminee", { statut: "terminee", date_fin: dateSignature }),
        ];
      }
      return [ecr("a_venir", "non_applicable", {
        statut: "non_applicable",
        commentaire: commentaireAvecMotif(ligne.commentaire, "Non applicable", `${motif} sans que cette étape ait été suivie dans le CRM`, aujourdhui),
      })];
    default:
      return null; // statut inconnu : refusé par preparerSignatureNotaire
  }
}

/** Écriture de l'étape Suivi (null = déjà en cours, rien à écrire). */
export function planSuivi(ligne, dateSignature, aujourdhui, monId = "") {
  if (ligne.statut === "en_cours") return null;
  const patch = {
    statut: "en_cours", ...balleProfero(monId),
    prochaine_action: PROCHAINE_ACTION_SUIVI, prochaine_action_id: null, echeance: null,
    commentaire: commentaireAvecMotif(ligne.commentaire, LIBELLE_GESTE_SIGNATURE, libelleActeSigne(dateSignature), aujourdhui),
  };
  if (ligne.statut === "a_venir") patch.date_debut = dateSignature;
  return { type: "suivi", id: ligne.id, etape: "suivi", de: ligne.statut, vers: "en_cours", patch };
}

/**
 * Prépare toutes les écritures du geste, dans l'ordre.
 * @param {object} p
 * @param {object}   p.dossier       { id, client_id, statut }
 * @param {object[]} p.lignes        lignes invest_dossier_etapes du dossier
 * @param {object[]} p.acquisitions  lignes invest_dossier_acquisitions du dossier
 * @param {object[]} p.pieces        lignes invest_dossier_pieces du dossier (au moins genre, libelle)
 * @param {object}   p.saisie        { date_signature, acquisition_id }
 * @param {object}   p.fichier       { nom, type, taille } du PDF choisi
 * @param {string}   p.monId         collaborateur qui fait le geste (Profero agit sur le Suivi)
 * @param {string}   p.auteur        nom ou e-mail (created_by de la ligne de document)
 * @param {string}   p.aujourdhui    AAAA-MM-JJ
 * @param {string}   p.maintenantIso instant ISO
 * @param {number}   p.horodatage    millisecondes (nom du fichier dans le stockage)
 */
export function preparerSignatureNotaire({ dossier = null, lignes = [], acquisitions = [], pieces = [], saisie = {}, fichier = null,
  monId = "", auteur = "", aujourdhui = "", maintenantIso = "", horodatage = null } = {}) {
  const echec = (erreurs) => ({ erreurs, ecritures: [], recap: null });
  if (!DATE_ISO.test(texte(aujourdhui))) return echec(["Date du jour manquante."]);
  if (!texte(maintenantIso) || Number.isNaN(Date.parse(maintenantIso))) return echec(["Heure de l'enregistrement manquante."]);
  if (!Number.isFinite(horodatage)) return echec(["Horodatage du fichier manquant."]);
  if (!dossier?.id || !dossier?.client_id) return echec(["Dossier introuvable : rechargez l'écran."]);
  if (!STATUTS_DOSSIER_NON_CLOS.includes(dossier.statut)) return echec(["Ce dossier est clos : la signature ne peut plus être enregistrée."]);

  const erreurs = [];
  const dateSignature = texte(saisie.date_signature);
  erreurs.push(...erreursDateSignature(dateSignature, aujourdhui));
  erreurs.push(...erreursFichierActe(fichier));

  const duDossier = (Array.isArray(lignes) ? lignes : []).filter((l) => l && !l.operation_id && (!l.dossier_id || l.dossier_id === dossier.id));
  const suivi = duDossier.find((l) => l.etape === "suivi");
  if (!suivi) erreurs.push("Ce dossier n'a pas d'étape Suivi : la signature ne peut pas être enregistrée.");

  const dateOk = !erreursDateSignature(dateSignature, aujourdhui).length;
  if (dateOk && (Array.isArray(pieces) ? pieces : []).some((p) => p?.genre === GENRE_ACTE && texte(p.libelle) === libellePieceActe(dateSignature))) {
    erreurs.push(`Un acte signé le ${dateFr(dateSignature)} est déjà rangé dans les documents de la mission.`);
  }

  const signables = dateOk ? acquisitionsSignables(acquisitions, dateSignature) : [];
  const choix = texte(saisie.acquisition_id);
  let acquisition = null;
  if (signables.length) {
    if (!choix) erreurs.push("Indiquez le bien acheté (ou « aucune acquisition »).");
    else if (choix !== SANS_ACQUISITION) {
      acquisition = signables.find((a) => a.id === choix) ?? null;
      if (!acquisition) erreurs.push("Ce bien ne peut pas recevoir l'acte : rechargez l'écran.");
    }
  } else if (choix && choix !== SANS_ACQUISITION && dateOk) erreurs.push("Ce bien ne peut pas recevoir l'acte : rechargez l'écran.");
  if (erreurs.length) return echec([...new Set(erreurs)]);

  const ecritures = [];
  // 1. Dépôt de l'acte : fichier, puis ligne de document.
  const chemin = cheminFichier(dossier.client_id, dossier.id, GENRE_ACTE, fichier.nom, horodatage);
  ecritures.push({ type: "depot_fichier", chemin, contentType: "application/pdf", nomFichier: texte(fichier.nom) });
  ecritures.push({
    type: "piece_acte", chemin,
    ligne: {
      dossier_id: dossier.id, client_id: dossier.client_id, genre: GENRE_ACTE, categorie: CATEGORIE_ACTE,
      libelle: libellePieceActe(dateSignature), obligatoire: false, statut: "recue", recu_le: dateSignature,
      chemin, nom_fichier: texte(fichier.nom), created_by: texte(auteur) || null, updated_at: maintenantIso,
    },
  });

  // 2. Étapes d'achat restantes.
  const achat = ETAPES_ACHAT.map((cle) => duDossier.find((l) => l.etape === cle)).filter(Boolean);
  const etapesRecap = [];
  for (const l of achat) {
    const plan = planEtapeAchat(l, dateSignature, aujourdhui, monId);
    if (plan === null) return echec([`${libelleEtape(l.etape)} : statut « ${l.statut} » inconnu.`]);
    for (const e of plan) {
      if (!transitionAutorisee(e.de, e.vers)) return echec([`${libelleEtape(l.etape)} : passage « ${STATUTS_ETAPE[e.de]} » → « ${STATUTS_ETAPE[e.vers]} » interdit.`]);
      ecritures.push(e);
    }
    const finale = plan.length ? plan[plan.length - 1] : null;
    etapesRecap.push({
      etape: l.etape, libelle: libelleEtape(l.etape), avant: STATUTS_ETAPE[l.statut] ?? l.statut,
      apres: finale ? STATUTS_ETAPE[finale.vers] : null, note: plan.map((e) => e.note).filter(Boolean).join(" ; "),
    });
  }

  // 3. Suivi en cours.
  const ecrSuivi = planSuivi(suivi, dateSignature, aujourdhui, monId);
  if (ecrSuivi) {
    if (!transitionAutorisee(ecrSuivi.de, "en_cours")) return echec([`Suivi : passage « ${STATUTS_ETAPE[ecrSuivi.de]} » → « En cours » interdit.`]);
    ecritures.push(ecrSuivi);
  }

  // 4. Acquisition : acte signé à la date de l'acte.
  if (acquisition) {
    ecritures.push({ type: "acquisition_acte", id: acquisition.id, libelle: nomAcquisition(acquisition), patch: { acte_signe_le: dateSignature, updated_at: maintenantIso } });
  }

  const anterieures = duDossier
    .filter((l) => ["recherche", "opportunites"].includes(l.etape) && ["en_cours", "en_attente", "bloquee"].includes(l.statut))
    .map((l) => `${libelleEtape(l.etape)} (${STATUTS_ETAPE[l.statut]})`);
  const nonSignables = dateOk ? acquisitionsNonSignables(acquisitions, dateSignature) : [];
  const recap = {
    libelle: libelleActeSigne(dateSignature),
    fichier: texte(fichier.nom),
    etapes: etapesRecap,
    suivi: ecrSuivi ? { avant: STATUTS_ETAPE[suivi.statut] ?? suivi.statut } : null,
    bien: acquisition ? nomAcquisition(acquisition) : null,
    sansBienRaison: acquisition ? null
      : signables.length ? "aucun bien choisi"
        : nonSignables.length ? nonSignables.map((x) => `« ${x.libelle} » : ${x.raison}`).join(" ; ")
          : "aucune acquisition en cours enregistrée dans l'onglet Acquisition",
    anterieures,
    phrase: phraseRecapSignature(etapesRecap.filter((e) => e.apres).length, !!ecrSuivi, acquisition ? nomAcquisition(acquisition) : null),
  };
  return { erreurs: [], ecritures, recap };
}

/** « acte rangé dans les documents, 2 étapes d'achat terminées, Suivi en cours, bien « … » marqué acte signé ». */
export function phraseRecapSignature(nEtapes, suiviEcrit, bien) {
  return [
    "acte rangé dans les documents",
    nEtapes ? pluriel(nEtapes, "étape d'achat mise à jour", "étapes d'achat mises à jour") : "étapes d'achat déjà terminées",
    suiviEcrit ? "Suivi en cours" : "Suivi déjà en cours",
    bien ? `bien « ${bien} » marqué acte signé` : "aucun bien mis à jour dans l'onglet Acquisition",
    "dossier non clôturé",
  ].join(", ");
}

/** Ce que dit une écriture une fois faite (ou à faire). */
export function libelleEcriture(e) {
  if (!e) return "";
  if (e.type === "depot_fichier") return `dépôt du fichier « ${e.nomFichier} »`;
  if (e.type === "piece_acte") return "acte rangé dans les documents de la mission";
  if (e.type === "etape") return `étape ${libelleEtape(e.etape)} : ${STATUTS_ETAPE[e.de]} → ${STATUTS_ETAPE[e.vers]}`;
  if (e.type === "suivi") return `étape ${libelleEtape("suivi")} mise en cours (« ${PROCHAINE_ACTION_SUIVI} »)`;
  if (e.type === "acquisition_acte") return `bien « ${e.libelle} » marqué acte signé`;
  return String(e.type);
}

/**
 * Écriture à moitié faite : dit ce qui est fait et ce qui ne l'est pas.
 * Échec du dépôt (fichier ou ligne de document) : rien d'autre n'est écrit.
 */
export function messageEchecSignature(ecritures = [], index = 0, raison = "") {
  const r = texte(raison).replace(/[.\s]+$/, "") || "raison inconnue";
  const enCause = libelleEcriture(ecritures[index]);
  if (index <= 1) {
    return `Signature chez le notaire non enregistrée : ${enCause} impossible (${r}). Rien n'a été enregistré dans le dossier `
      + "(étapes, Suivi et acquisition inchangés). Réessayez.";
  }
  const faites = ecritures.slice(0, index).filter((e) => e.type !== "depot_fichier").map(libelleEcriture);
  const restantes = ecritures.slice(index).map(libelleEcriture);
  return `Signature chez le notaire interrompue : ${enCause} impossible (${r}). Déjà fait : ${faites.join(" ; ")}. `
    + `Pas fait : ${restantes.join(" ; ")}. Rien n'a été supprimé ; terminez les points restants à la main (étapes, onglet Acquisition).`;
}

/** Message de réussite. */
export function messageReussiteSignature(recap) {
  return `${recap?.libelle ?? ""} : ${recap?.phrase ?? ""}.`;
}
