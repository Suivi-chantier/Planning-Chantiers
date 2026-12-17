// ─────────────────────────────────────────────────────────────────────────────
// relancesCycleVie — QUI relancer, QUAND, et pourquoi pas (Refonte Opérations,
// lot 3). Relances par e-mail au RESPONSABLE de la famille de l'étape
// (Réglages → Relances ; projet « relances-cycle-vie-responsables ») :
//   Famille Devis :
//   - « devis »               : devis envoyé et pas encore signé ;
//   Famille Facturation (tâche 2 du projet pour les trois dernières) :
//   - « acompte »             : facture d'acompte émise et pas encore réglée ;
//   - « acompte_non_facture » : devis signé, aucune facture d'acompte émise ;
//   - « solde_non_emis »      : réception (PV) faite, facture de solde pas émise ;
//   - « solde_non_regle »     : facture de solde émise et pas encore réglée.
//   Famille Phasage (tâche 3 du projet) :
//   - « phasage »             : chantier planifié ou en cours dont l'étape
//                               « Phasage créé » n'est pas validée. Date de
//                               début : première date prévue au phasage,
//                               sinon premier jour posé au planning (tâche 7).
// Première relance au bout du délai réglé (7 jours par défaut, Réglages), puis
// une par semaine jusqu'à la signature / l'encaissement. Phasage : première
// relance le MÊME délai AVANT la date de début du chantier, puis une par
// semaine jusqu'à la validation de l'étape (y compris chantier commencé).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun envoi. La date du
// jour, les réglages, le journal des relances déjà envoyées et l'adresse du
// destinataire arrivent en paramètre. Utilisé :
//   - par la tâche planifiée api/_cron/cron-relances-cycle-vie.js (envoi) ;
//   - par la fiche chantier (étapes « Relance devis » / « Relance acompte ») ;
//   - par la simulation du compte rendu (aucun envoi).
// Façade front : relancesCycleVie.js.
//
// INTERRUPTEUR : réglage planning_config « relances_cycle_vie » = { actif,
// delai_jours, responsables: { devis, facturation, phasage } (identifiants
// d'utilisateurs), responsables_noms: { … } (noms au moment de
// l'enregistrement, pour l'affichage aux non-administrateurs) }. Absent, illisible ou actif ≠ true → ÉTEINT. Éteint, rien ne
// part (statut « desactivee »), mais l'écran dit toujours ce qui serait dû.
//
// ANTI-DOUBLON : une relance = (chantier, type, date de référence, période).
// La période 0 est la première relance (référence + délai), la 1 une semaine
// plus tard, etc. Une période déjà envoyée n'est jamais renvoyée ; une période
// manquée (tâche non passée) n'est pas rattrapée : on envoie la période en cours.
// RÈGLE DES 7 JOURS (tous types, 17/12/2026) : en plus, jamais deux relances
// du même chantier et du même type à moins de 7 jours d'écart, quelle que
// soit la période ou la date de référence (« prochaine au plus tôt le … »).
//
// DESTINATAIRE : une personne fixe par famille (Devis, Facturation, Phasage),
// réglée dans Réglages → Relances. Le module ne devine personne : pas de
// responsable réglé, compte supprimé, inactif, ouvrier ou sans adresse réelle
// → « relance impossible : … », affiché sur la fiche chantier.
// ─────────────────────────────────────────────────────────────────────────────

import { etatsCycleVie, etatAcompteChantier, etatSoldeChantier, facturationEtapesCycleVie } from "./cycleVie.mjs";
import { etatFacturation, lireEcheancierChantier } from "./facturationClient.mjs";
import { chargeAffairesEffectif, estChantierPerdu } from "./statutsChantier.mjs";
import { estChantierArchive, STATUT_A_L_ETUDE, STATUT_TERMINE } from "./chantierActif.mjs";
import { getEtape, evaluerEtape, etatPhasageMateriaux } from "./cycleVie.mjs";
import { statutChantier, trouverPhasage } from "./factureAEmettre.mjs";
import { premiereDatePrevuePhasage } from "./securiteAlertesPush.mjs";
import { dateDepuisSemaineJour } from "./securitePreRemplissage.mjs";
import { celluleRemplie } from "./planningSousTraitant.mjs";

export const CLE_REGLAGES_RELANCES = "relances_cycle_vie";
export const DELAI_RELANCE_DEFAUT = 7;
export const INTERVALLE_RELANCE_JOURS = 7;
export const DELAI_RELANCE_MIN = 1;
export const DELAI_RELANCE_MAX = 60;
export const TYPES_RELANCE = Object.freeze(["devis", "acompte", "acompte_non_facture", "solde_non_emis", "solde_non_regle", "phasage"]);

/** Familles de relances : une personne responsable par famille. */
export const FAMILLES_RELANCE = Object.freeze(["devis", "facturation", "phasage"]);
export const LIBELLES_FAMILLES_RELANCE = Object.freeze({ devis: "Devis", facturation: "Facturation", phasage: "Phasage" });
/** Famille de chaque type de relance (le responsable de la famille la reçoit). */
export const FAMILLE_PAR_TYPE_RELANCE = Object.freeze({
  devis: "devis", acompte: "facturation",
  acompte_non_facture: "facturation", solde_non_emis: "facturation", solde_non_regle: "facturation",
  phasage: "phasage",
});
/**
 * Responsables PROPOSÉS par l'écran Réglages → Relances tant que rien n'est
 * enregistré (choix de François, 17/12/2026). Simple pré-sélection à l'écran :
 * les décisions n'utilisent que le réglage enregistré.
 */
export const RESPONSABLES_PROPOSES = Object.freeze({ devis: "Loris Bessonneau", facturation: "Camille Landais", phasage: "François Huet" });

/**
 * Libellés de chaque type :
 *   objet     : fin de l'objet de l'e-mail (« Relance <objet> — chantier »)
 *   etape     : nom affiché sur la fiche chantier
 *   reference : ce qui fait partir le délai (sans article)
 *   depuis    : idem avec article, pour une phrase (« … jours après <depuis> »)
 *   jusqua    : ce qui arrête les relances, avec article
 *   termine   : raison affichée quand les relances sont arrêtées
 *   sansObjet : raison affichée tant que la référence n'existe pas
 *   titre     : titre de l'e-mail
 *   avant     : true = la première relance part le délai AVANT la date de
 *               référence (phasage : avant le début du chantier) ; sinon APRÈS
 */
export const LIBELLES_RELANCE = Object.freeze({
  devis: Object.freeze({
    objet: "devis non signé", etape: "Relance devis", reference: "envoi du devis", fin: "signature",
    depuis: "l'envoi du devis", jusqua: "la signature",
    termine: "Relances arrêtées : signature constatée.",
    sansObjet: "Pas de relance tant que le devis n'est pas envoyé (étape « Devis envoyé »).",
    titre: "Devis envoyé, toujours pas signé",
  }),
  acompte: Object.freeze({
    objet: "facture d'acompte non réglée", etape: "Relance acompte", reference: "émission de la facture d'acompte", fin: "encaissement",
    depuis: "l'émission de la facture d'acompte", jusqua: "l'encaissement",
    termine: "Relances arrêtées : encaissement constaté.",
    sansObjet: "Pas de relance tant que la facture d'acompte n'est pas émise.",
    titre: "Facture d'acompte émise, toujours pas réglée",
  }),
  acompte_non_facture: Object.freeze({
    objet: "facture d'acompte non émise", etape: "Relance facture d'acompte", reference: "signature du devis", fin: "émission de la facture d'acompte",
    depuis: "la signature du devis", jusqua: "l'émission de la facture d'acompte",
    termine: "Relances arrêtées : facture d'acompte émise.",
    sansObjet: "Pas de relance tant que le devis n'est pas signé (étape « Devis signé »).",
    titre: "Devis signé, facture d'acompte pas encore émise",
  }),
  solde_non_emis: Object.freeze({
    objet: "facture de solde non émise", etape: "Relance facture de solde", reference: "réception (PV)", fin: "émission de la facture de solde",
    depuis: "la réception (date du PV)", jusqua: "l'émission de la facture de solde",
    termine: "Relances arrêtées : facture de solde émise.",
    sansObjet: "Pas de relance tant que la réception n'est pas validée (étape « Réception + PV »).",
    titre: "Réception faite, facture de solde pas encore émise",
  }),
  solde_non_regle: Object.freeze({
    objet: "facture de solde non réglée", etape: "Relance règlement du solde", reference: "émission de la facture de solde", fin: "règlement",
    depuis: "l'émission de la facture de solde", jusqua: "son règlement",
    termine: "Relances arrêtées : facture de solde réglée.",
    sansObjet: "Pas de relance tant que la facture de solde n'est pas émise.",
    titre: "Facture de solde émise, toujours pas réglée",
  }),
  phasage: Object.freeze({
    objet: "phasage pas encore créé", etape: "Relance phasage", reference: "début du chantier", fin: "validation de « Phasage créé »",
    depuis: "le début du chantier", jusqua: "la validation de l'étape « Phasage créé »",
    termine: "Relances arrêtées : « Phasage créé » validé.",
    sansObjet: "Pas de relance phasage : chantier ni planifié ni en cours.",
    titre: "Le chantier approche et le phasage n'est pas créé",
    avant: true,
  }),
});

/**
 * Statuts de chantier concernés par la relance phasage : signé et pas
 * terminé (Planifié, En cours, En pause). À l'étude : le devis n'est pas
 * signé, rien à préparer ; Terminé : le phasage n'a plus d'objet.
 */
export const STATUTS_RELANCE_PHASAGE = Object.freeze(["planifie", "en_cours", "en_pause"]);

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const jour = (v) => {
  const s = String(v ?? "").slice(0, 10);
  return ISO.test(s) ? s : null;
};
const jj = (iso) => (iso ? iso.split("-").reverse().join("/") : "");

/** Nombre de jours entre deux dates AAAA-MM-JJ (b − a), en UTC. */
export function joursEntre(a, b) {
  const da = Date.parse(`${a}T00:00:00Z`);
  const db = Date.parse(`${b}T00:00:00Z`);
  if (!Number.isFinite(da) || !Number.isFinite(db)) return null;
  return Math.round((db - da) / 86400000);
}

export function ajouterJours(iso, n) {
  const d = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(d)) return null;
  return new Date(d + n * 86400000).toISOString().slice(0, 10);
}

const objet = (v) => (v && typeof v === "object" && !Array.isArray(v) ? v : {});
const texte = (v) => {
  if (typeof v !== "string" && typeof v !== "number") return null;
  const s = String(v).trim();
  return s || null;
};

/**
 * Réglages tolérants : tout ce qui n'est pas explicitement actif est éteint ;
 * un responsable absent ou illisible vaut null (= personne de réglé).
 */
export function lireReglagesRelances(valeur) {
  const v = objet(valeur);
  const d = Number.parseInt(v.delai_jours, 10);
  const resp = objet(v.responsables);
  const noms = objet(v.responsables_noms);
  return {
    actif: v.actif === true,
    delaiJours: Number.isFinite(d) ? Math.min(DELAI_RELANCE_MAX, Math.max(DELAI_RELANCE_MIN, d)) : DELAI_RELANCE_DEFAUT,
    responsables: Object.fromEntries(FAMILLES_RELANCE.map((f) => [f, texte(resp[f])])),
    nomsResponsables: Object.fromEntries(FAMILLES_RELANCE.map((f) => [f, texte(resp[f]) ? texte(noms[f]) : null])),
  };
}

/** Personnes proposables comme responsable : comptes actifs, hors rôle ouvrier. */
export function utilisateursResponsables(utilisateurs) {
  return (Array.isArray(utilisateurs) ? utilisateurs : [])
    .filter((u) => u && u.id && u.actif !== false && u.role !== "ouvrier")
    .sort((a, b) => String(a.nom || "").localeCompare(String(b.nom || ""), "fr"));
}

const normNom = (s) => String(s || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/**
 * Pré-sélection de l'écran quand rien n'est enregistré : cherche chaque nom
 * de RESPONSABLES_PROPOSES parmi les personnes proposables (nom exact, sans
 * tenir compte des accents ni des majuscules). Introuvable → null.
 * → { devis: id|null, facturation: id|null, phasage: id|null }
 */
export function proposerResponsables(utilisateurs, noms = RESPONSABLES_PROPOSES) {
  const liste = utilisateursResponsables(utilisateurs);
  return Object.fromEntries(FAMILLES_RELANCE.map((f) => {
    const u = liste.find((x) => normNom(x.nom) === normNom(noms?.[f]));
    return [f, u ? String(u.id) : null];
  }));
}

/**
 * Responsable d'une famille (ou d'un type de relance), à partir du réglage.
 *   famille | type : "devis" | "facturation" | "phasage" | type de relance
 *   reglages       : lireReglagesRelances(…)
 *   utilisateurs   : liste COMPLÈTE des comptes { id, nom, email, actif, role }
 *                    (tâche planifiée, administrateur) ; null = non lue
 *                    (non-administrateur : seul le nom enregistré s'affiche,
 *                    l'adresse n'est pas vérifiée).
 * → { famille, libelleFamille, id, nom, email, probleme }
 *   email    : adresse réelle | null (introuvable) | undefined (non vérifiée)
 *   probleme : null | "introuvable" | "inactif" | "ouvrier"
 */
export function responsableRelance({ famille = null, type = null, reglages = null, utilisateurs = null } = {}) {
  const fam = famille || FAMILLE_PAR_TYPE_RELANCE[type] || null;
  const libelleFamille = LIBELLES_FAMILLES_RELANCE[fam] || String(fam || "");
  const r = reglages || lireReglagesRelances(null);
  const id = r.responsables?.[fam] || null;
  const nomEnregistre = r.nomsResponsables?.[fam] || null;
  const base = { famille: fam, libelleFamille, id, nom: nomEnregistre, email: null, probleme: null };
  if (!id) return base;
  if (!Array.isArray(utilisateurs)) return { ...base, email: undefined };
  const u = utilisateurs.find((x) => x && String(x.id) === String(id));
  if (!u) return { ...base, probleme: "introuvable" };
  const nom = u.nom || nomEnregistre;
  if (u.actif === false) return { ...base, nom, probleme: "inactif" };
  if (u.role === "ouvrier") return { ...base, nom, probleme: "ouvrier" };
  return { ...base, nom, email: emailCompte(u) };
}

/** Lignes du journal envoyées pour ce chantier / type / référence. */
function envoyees(journal, { chantierId, type, reference }) {
  return (Array.isArray(journal) ? journal : []).filter((r) => r
    && String(r.chantier_id) === String(chantierId)
    && r.type === type
    && (reference == null || r.reference === reference)
    && r.statut === "envoyee");
}

/**
 * Décision pour UNE relance d'UN chantier.
 *   type           : un des TYPES_RELANCE
 *   chantierId
 *   reference      : date qui fait partir le délai (AAAA-MM-JJ) ou null
 *   termine        : ce qui arrête les relances est constaté
 *   impossible     : raison (texte) quand la relance ne peut pas être
 *                    décidée proprement (étape validée sans date, échéance
 *                    « solde » absente, facturation non lue…) : statut
 *                    « impossible », jamais une date inventée ; null sinon
 *   sansObjet      : raison « sans objet » propre au chantier (phasage :
 *                    chantier à l'étude ou terminé) ; null = raison du type
 *   perdu          : chantier marqué perdu (estChantierPerdu)
 *   responsable    : responsableRelance(…) — personne responsable de la
 *                    famille ; email `undefined` = non vérifié (l'écran
 *                    d'un non-administrateur ne lit pas les adresses)
 *   journal        : lignes de relances_cycle_vie (tous chantiers acceptés)
 *   reglages       : lireReglagesRelances(…)
 *   todayISO       : date du jour AAAA-MM-JJ (Paris)
 *   libelleReference : nom de la date de référence dans les textes (phasage :
 *                    « début prévu au phasage » / « premier jour au
 *                    planning ») ; null = celui du type
 * → { statut, raison, periode, prochaineLe, nbEnvoyees, derniereLe, destinataire,
 *     destinataireNom, famille, libelleFamille }
 *   statut : "terminee" | "perdu" | "sans_objet" | "impossible" | "en_attente"
 *          | "deja_envoyee" | "desactivee" | "a_envoyer"
 */
export function decisionRelance({
  type, chantierId, reference = null, termine = false, perdu = false, impossible = null, sansObjet = null,
  responsable = null, journal = [], reglages = lireReglagesRelances(null), todayISO, libelleReference = null,
} = {}) {
  const libType = LIBELLES_RELANCE[type] || LIBELLES_RELANCE.devis;
  // Phasage : la référence dit d'où vient la date (« début prévu au phasage »
  // / « premier jour au planning », referencePhasage().libelleReference).
  const lib = libelleReference ? { ...libType, reference: String(libelleReference) } : libType;
  const ref = jour(reference);
  const toutes = envoyees(journal, { chantierId, type, reference: null })
    .sort((a, b) => String(a.envoye_le || "").localeCompare(String(b.envoye_le || "")));
  const nbEnvoyees = toutes.length;
  const derniereLe = nbEnvoyees ? jour(toutes[nbEnvoyees - 1].envoye_le) : null;
  const famille = FAMILLE_PAR_TYPE_RELANCE[type] || "devis";
  const libFam = LIBELLES_FAMILLES_RELANCE[famille];
  const destinataireNom = responsable?.id ? (responsable.nom || null) : null;
  const base = { type, libelle: lib.etape, nbEnvoyees, derniereLe, periode: null, prochaineLe: null, destinataire: null, destinataireNom, famille, libelleFamille: libFam };
  const sortie = (statut, raison, extra = {}) => ({ ...base, statut, raison, ...extra });

  if (termine) return sortie("terminee", lib.termine);
  if (perdu) return sortie("perdu", "Aucune relance : chantier marqué perdu.");
  if (impossible) return sortie("impossible", String(impossible));
  if (!ref) return sortie("sans_objet", sansObjet || lib.sansObjet);
  if (!responsable || !responsable.id) {
    return sortie("impossible", `relance impossible : aucun responsable ${libFam} réglé dans Réglages → Relances`);
  }
  const qui = responsable.nom || `le responsable ${libFam}`;
  if (responsable.probleme === "introuvable") {
    return sortie("impossible", `relance impossible : le compte du responsable ${libFam}${responsable.nom ? ` (${responsable.nom})` : ""} n'existe plus — à changer dans Réglages → Relances`);
  }
  if (responsable.probleme === "inactif") {
    return sortie("impossible", `relance impossible : le compte de ${qui} (responsable ${libFam}) est inactif — à changer dans Réglages → Relances`);
  }
  if (responsable.probleme === "ouvrier") {
    return sortie("impossible", `relance impossible : ${qui} (responsable ${libFam}) a le rôle ouvrier, qui ne reçoit pas de relance — à changer dans Réglages → Relances`);
  }
  if (responsable.email !== undefined && !String(responsable.email || "").trim()) {
    return sortie("impossible", `relance impossible : adresse e-mail de ${qui} (responsable ${libFam}) introuvable`);
  }
  if (!ISO.test(String(todayISO || ""))) return sortie("impossible", "Date du jour inconnue : décision impossible.");

  const delai = reglages?.delaiJours ?? DELAI_RELANCE_DEFAUT;
  // Phasage (lib.avant) : la première relance part le délai AVANT la référence.
  const premiere = ajouterJours(ref, lib.avant ? -delai : delai);
  const ecart = joursEntre(premiere, todayISO);
  if (ecart === null) return sortie("impossible", "Date de référence illisible.");
  if (ecart < 0) {
    return sortie("en_attente", `Première relance prévue le ${jj(premiere)} (${lib.reference} le ${jj(ref)} ${lib.avant ? "−" : "+"} ${delai} jours).`, { prochaineLe: premiere });
  }
  const motif = lib.avant ? `${lib.objet}, ${lib.reference} le ${jj(ref)}` : `${lib.objet} depuis le ${jj(ref)}`;
  const periode = Math.floor(ecart / INTERVALLE_RELANCE_JOURS);
  const prochaineLe = ajouterJours(premiere, (periode + 1) * INTERVALLE_RELANCE_JOURS);
  const destinataire = responsable.email ? String(responsable.email).trim() : null;
  const deja = envoyees(journal, { chantierId, type, reference: ref }).some((r) => Number(r.periode) === periode);
  // Au plus tôt 7 jours après le dernier envoi (règle des 7 jours ci-dessous) :
  // la prochaine annoncée n'est jamais plus tôt que ce que la règle laissera partir.
  const septJoursApres = derniereLe ? ajouterJours(derniereLe, INTERVALLE_RELANCE_JOURS) : null;
  if (deja) {
    const suivante = septJoursApres && septJoursApres > prochaineLe ? septJoursApres : prochaineLe;
    return sortie("deja_envoyee", `Relance de la semaine déjà envoyée ; prochaine le ${jj(suivante)}.`, { periode, prochaineLe: suivante, destinataire });
  }
  // Règle des 7 jours, TOUS types (décision de François du 17/12/2026,
  // « applique la règle des 7 jours partout ») : une relance partie il y a
  // moins d'une semaine, quelles que soient sa référence et sa période,
  // compte comme celle de la semaine. Jamais deux relances du même chantier
  // et du même type à moins de 7 jours d'écart — ni quand le premier envoi
  // réel tombe en milieu de période (envoi jeudi, nouvelle période lundi),
  // ni quand la date de référence bouge (phasage : début au planning).
  const depuisDerniere = derniereLe ? joursEntre(derniereLe, todayISO) : null;
  if (depuisDerniere !== null && depuisDerniere < INTERVALLE_RELANCE_JOURS) {
    return sortie("deja_envoyee", `Relance déjà envoyée le ${jj(derniereLe)} ; prochaine au plus tôt le ${jj(septJoursApres)}.`, { periode, prochaineLe: septJoursApres, destinataire });
  }
  if (!reglages?.actif) {
    return sortie("desactivee", `Relance due (${motif}), mais les relances automatiques sont désactivées dans les Réglages.`, { periode, prochaineLe, destinataire });
  }
  return sortie("a_envoyer", `Relance à envoyer : ${motif}.`, { periode, prochaineLe, destinataire });
}

/**
 * Références des relances d'un chantier, À PARTIR DES MÊMES DONNÉES que
 * la fiche chantier (une seule règle, écran et tâche planifiée) :
 *   etats   : états du nouveau cycle (cycleVie.etatsCycleVie(…).etats)
 *   acompte : cycleVie.etatAcompteChantier(…)
 *   solde   : cycleVie.etatSoldeChantier(…) (null = non chargé)
 * Devis   : référence = date d'import du devis envoyé (étape validée) ;
 *           terminé = « Devis signé » validé.
 * Acompte : référence = date d'émission de la facture d'acompte ;
 *           terminé = facture réglée, ou « Acompte encaissé » validé à la main.
 * Acompte non facturé : référence = date de signature saisie sur « Devis
 *           signé » (étape validée sans date → impossible) ; terminé = une
 *           facture d'acompte est émise (etatAcompteChantier), ou « Acompte
 *           encaissé » validé.
 * Solde non émis : référence = date de réception saisie sur « Réception +
 *           PV » (sans date → impossible) ; terminé = étape « Facture de
 *           solde » validée (etatSoldeChantier → evaluerEtape).
 * Solde non réglé : référence = date d'émission de la facture de solde ;
 *           terminé = réglée (règle de l'acompte, etatReglementFacture).
 */
export function referencesRelances({ etats = {}, acompte = null, solde = null } = {}) {
  const envoi = etats?.devis_envoye;
  const signe = etats?.devis_signe;
  const pv = etats?.reception_pv;
  const dateSignature = signe?.fait ? jour(signe?.donnees?.date) : null;
  const dateReception = pv?.fait ? jour(pv?.donnees?.date) : null;
  const acompteEncaisse = !!(acompte?.encaisse || etats?.acompte_encaisse?.fait === true);
  const soldeNonLu = !solde || solde.charge === false;
  const sansEcheance = !soldeNonLu && solde.echeance === false;
  return {
    devis: {
      reference: envoi?.fait ? jour(envoi.date) : null,
      termine: etats?.devis_signe?.fait === true,
    },
    acompte: {
      reference: acompte?.facture ? acompte.emiseLe || null : null,
      termine: !!(acompte?.encaisse || etats?.acompte_encaisse?.fait === true),
      billId: acompte?.billId ?? null,
      numero: acompte?.numero ?? null,
    },
    acompte_non_facture: {
      reference: dateSignature,
      termine: !!acompte?.facture || acompteEncaisse,
      impossible: signe?.fait && !dateSignature
        ? "relance impossible : « Devis signé » est validé sans date de signature — la saisir sur l'étape pour que la relance puisse partir."
        : null,
    },
    solde_non_emis: {
      reference: dateReception,
      termine: solde?.emise === true,
      impossible: !pv?.fait ? null
        : !dateReception ? "relance impossible : « Réception + PV » est validée sans date de réception — la saisir sur l'étape pour que la relance puisse partir."
        : soldeNonLu ? "relance impossible : facturation du chantier non lue."
        : sansEcheance ? "relance impossible : l'échéancier de facturation de ce chantier n'a pas d'échéance « solde »."
        : null,
    },
    solde_non_regle: {
      reference: solde?.emise ? solde.emiseLe || null : null,
      termine: solde?.emise === true && solde?.regle === true,
      impossible: solde?.emise && !solde.emiseLe ? "relance impossible : date d'émission de la facture de solde inconnue." : null,
      billId: solde?.billId ?? null,
      numero: solde?.numero ?? null,
    },
  };
}

/**
 * Premier jour où le chantier est posé au planning hebdomadaire.
 *   cellules : lignes planning_cells DU chantier { week_id, jour, planifie,
 *              reel, ouvriers, vehicules } ; null / non-tableau = planning
 *              non lu.
 * Une case compte si elle est remplie au sens de la grille du planning
 * (celluleRemplie, planningSousTraitant.mjs) ; sa date vient de la semaine
 * et du jour (dateDepuisSemaineJour). Case vide ou date illisible : ignorée.
 * → "AAAA-MM-JJ" | null (aucune case remplie lisible, ou planning non lu)
 */
export function premierJourPlanning(cellules) {
  if (!Array.isArray(cellules)) return null;
  let min = null;
  for (const c of cellules) {
    if (!celluleRemplie(c)) continue;
    const d = dateDepuisSemaineJour(c.week_id, c.jour);
    if (d && (min === null || d < min)) min = d;
  }
  return min;
}

/** Colonnes de planning_cells lues pour la relance phasage (fiche et tâche planifiée). */
export const COLONNES_PLANNING_RELANCE_PHASAGE = "chantier_id, week_id, jour, planifie, reel, ouvriers, vehicules";

/** Nom de la date de début dans les textes, selon sa source. */
export const LIBELLES_SOURCE_DEBUT_PHASAGE = Object.freeze({
  phasage: "début prévu au phasage",
  planning: "premier jour au planning",
});

/**
 * Référence de la relance phasage d'UN chantier, À PARTIR DES MÊMES DONNÉES
 * que la fiche chantier :
 *   chantier : ligne chantiers ; phasage : le phasage que la fiche lui
 *   attribue (trouverPhasage), ligne complète (ouvrages) ou null ;
 *   cellulesPlanning : cases planning_cells DU chantier (null = non lues).
 * Terminé  = étape « Phasage créé » validée, par la MÊME évaluation que la
 *            fiche (evaluerEtape + etatPhasageMateriaux) ;
 * Référence = date de début du chantier :
 *            1. première date prévue du phasage (premiereDatePrevuePhasage,
 *               la date « Démarrage prévu » des alertes de la fiche
 *               sécurité) — prioritaire quand elle existe ;
 *            2. sinon premier jour posé au planning (premierJourPlanning) —
 *               décision de François du 17/12/2026 (« prends le planning ») ;
 *            dans le passé (chantier commencé) : normal, relance chaque
 *            semaine.
 * Concernés : statut de la fiche (statutChantier) Planifié, En cours ou En
 *            pause ; sinon « sans objet » avec la raison. Aucune des deux
 *            dates → « relance impossible », jamais une date de remplacement.
 * → { reference, termine, impossible, sansObjet, debut, source,
 *     libelleReference, debutPhasage, debutPlanning, statut, etatEtape }
 *   source : "phasage" | "planning" | null
 */
/** Raison affichée quand la relance phasage n'a pas d'objet, par statut de la fiche. */
const RAISONS_SANS_OBJET_PHASAGE = Object.freeze({
  [STATUT_A_L_ETUDE]: "Pas de relance phasage tant que le devis n'est pas signé (chantier à l'étude).",
  [STATUT_TERMINE]: "Pas de relance phasage : chantier terminé.",
});

export function referencePhasage({ chantier = null, phasage = null, cellulesPlanning = null } = {}) {
  const ph = phasage || null;
  const etape = evaluerEtape(getEtape("phasage_cree"), { phasage: etatPhasageMateriaux(ph) });
  const statut = statutChantier(chantier, ph);
  const debutPhasage = ph ? premiereDatePrevuePhasage(ph.ouvrages) : null;
  const planningLu = Array.isArray(cellulesPlanning);
  const debutPlanning = premierJourPlanning(cellulesPlanning);
  const source = debutPhasage ? "phasage" : debutPlanning ? "planning" : null;
  const debut = debutPhasage || debutPlanning || null;
  const concerne = STATUTS_RELANCE_PHASAGE.includes(statut);
  const sansObjet = concerne ? null
    : (RAISONS_SANS_OBJET_PHASAGE[statut] || `Pas de relance phasage pour un chantier au statut « ${statut} ».`);
  const cotePhasage = !ph ? "aucun phasage n'est lié à ce chantier"
    : "aucune tâche du phasage n'a de date prévue";
  const cotePlanning = planningLu ? "le chantier n'est posé sur aucun jour du planning"
    : "le planning du chantier n'a pas pu être lu";
  const impossible = !concerne || debut ? null
    : `relance impossible : date de début du chantier inconnue — ${cotePhasage}, et ${cotePlanning}.`;
  return {
    reference: concerne ? debut : null,
    termine: etape.fait === true,
    impossible, sansObjet, debut, source,
    libelleReference: source ? LIBELLES_SOURCE_DEBUT_PHASAGE[source] : null,
    debutPhasage, debutPlanning, statut,
    etatEtape: etape.raison || null,
  };
}

/** Adresse d'envoi d'un compte : actif, e-mail réel (pas un identifiant local). */
export function emailCompte(utilisateur) {
  if (!utilisateur || utilisateur.actif === false) return null;
  const e = String(utilisateur.email || "").trim();
  if (!e || !e.includes("@") || e.toLowerCase().endsWith("@profero.local")) return null;
  return e;
}

/**
 * Dossiers de relance de TOUS les chantiers, à partir des tables lues par la
 * tâche planifiée (mêmes règles que la fiche chantier) :
 *   chantiers, operations     : lignes des tables (non archivées retenues)
 *   lignesCycleVie            : chantier_cycle_vie
 *   phasages                  : { chantier_id, chantier_nom, plan_travaux, ouvrages,
 *                               updated_at } — le plus récent par chantier pour
 *                               l'ancien cycle repris ; pour la relance phasage,
 *                               celui que la fiche attribue (trouverPhasage)
 *   factures, reglements      : chantier_factures_client / _reglements
 *   quoteParChantier          : { chantierId: quoteId ProGBat } (chiffrage rattaché)
 *   utilisateurs              : { id, email, actif }
 *   echeancierDefaut          : lignes du réglage planning_config
 *                               « echeancier_facturation » (null = défaut Profero)
 *   cellulesPlanning          : planning_cells { chantier_id, week_id, jour,
 *                               planifie, reel, ouvriers, vehicules } (relance
 *                               phasage : premier jour au planning si le
 *                               phasage n'a aucune date) ; null = non lues
 * Facture de solde : MÊME calcul que la fiche — échéancier du chantier
 * (surcharge du phasage, sinon réglage, sinon défaut), factures du bloc
 * Facturation (source « manuel », comme la fiche), etatFacturation, factures
 * ProGBat rattachées à l'échéance « solde » (facturationEtapesCycleVie), puis
 * l'étape « Facture de solde » (etatSoldeChantier).
 * `chargeAffaires` reste fourni pour information : depuis le projet
 * « relances-cycle-vie-responsables », il n'est PLUS le destinataire (c'est
 * le responsable de la famille, voir planifierRelances).
 * → [{ chantierId, chantierNom, operationNom, perdu, chargeAffaires,
 *      devis: { reference, termine, quoteId }, acompte: { reference, termine, billId, numero } }]
 */
export function construireDossiersRelances({
  chantiers = [], operations = [], lignesCycleVie = [], phasages = [],
  factures = [], reglements = [], quoteParChantier = {}, utilisateurs = [], echeancierDefaut = null,
  cellulesPlanning = null,
} = {}) {
  const opParId = new Map((operations || []).map((o) => [o.id, o]));
  const userParId = new Map((utilisateurs || []).map((u) => [String(u.id), u]));
  const phasageParChantier = new Map();
  (phasages || []).forEach((ph) => {
    if (!ph?.chantier_id) return;
    const cur = phasageParChantier.get(ph.chantier_id);
    if (!cur || String(ph.updated_at || "") > String(cur.updated_at || "")) phasageParChantier.set(ph.chantier_id, ph);
  });
  const grouper = (liste, cle) => {
    const m = new Map();
    (liste || []).forEach((x) => { const k = x?.[cle]; if (k == null) return; if (!m.has(String(k))) m.set(String(k), []); m.get(String(k)).push(x); });
    return m;
  };
  const lignesPar = grouper(lignesCycleVie, "chantier_id");
  const facturesPar = grouper(factures, "chantier_id");
  // Planning hebdomadaire (relance phasage) : null = non lu pour TOUS les
  // chantiers (« planning non lu », jamais « aucun jour au planning »).
  const planningPar = Array.isArray(cellulesPlanning) ? grouper(cellulesPlanning, "chantier_id") : null;

  return (chantiers || []).filter((c) => c && c.id && !estChantierArchive(c)).map((c) => {
    const op = opParId.get(c.operation_id) || null;
    const meta = phasageParChantier.get(c.id)?.plan_travaux?.meta || null;
    const { etats } = etatsCycleVie({ meta, lignes: lignesPar.get(String(c.id)) || [] });
    const fc = facturesPar.get(String(c.id)) || [];
    const ids = new Set(fc.map((f) => String(f.id)));
    const reglementsCh = (reglements || []).filter((r) => ids.has(String(r.facture_id)));
    const acompte = etatAcompteChantier({ factures: fc, reglements: reglementsCh });
    const echeancier = Array.isArray(echeancierDefaut) && echeancierDefaut.length
      ? lireEcheancierChantier(meta || {}, echeancierDefaut) : lireEcheancierChantier(meta || {});
    // Même carte que la fiche (facturationEtapesCycleVie) : factures manuelles
    // pour l'échéancier, plus les factures ProGBat rattachées à l'échéance « solde ».
    const facturation = facturationEtapesCycleVie({
      etat: etatFacturation({
        echeancier: echeancier.lignes, factures: fc.filter((f) => f.source === "manuel"), etatsEtapes: etats,
      }),
      factures: fc,
    });
    const solde = etatSoldeChantier({ facturation, reglements: reglementsCh });
    const refs = referencesRelances({ etats, acompte, solde });
    const quoteId = quoteParChantier?.[c.id] ?? acompte.quoteId ?? null;
    const ca = chargeAffairesEffectif(c, op);
    return {
      chantierId: c.id, chantierNom: c.nom || c.id, operationNom: op?.nom || null,
      perdu: estChantierPerdu(c),
      chargeAffaires: ca.id ? { id: ca.id, nom: ca.nom, email: emailCompte(userParId.get(String(ca.id))) } : null,
      devis: { ...refs.devis, quoteId },
      acompte: refs.acompte,
      acompte_non_facture: { ...refs.acompte_non_facture, quoteId },
      solde_non_emis: { ...refs.solde_non_emis, quoteId },
      solde_non_regle: refs.solde_non_regle,
      phasage: referencePhasage({
        chantier: c, phasage: trouverPhasage(phasages || [], c),
        cellulesPlanning: planningPar ? (planningPar.get(String(c.id)) || []) : null,
      }),
    };
  });
}

/**
 * Plan d'envoi de la tâche planifiée (et de la simulation).
 *   dossiers     : [{ chantierId, chantierNom, operationNom, perdu,
 *                     devis: { reference, termine, quoteId },
 *                     acompte: { reference, termine, billId, numero },
 *                     acompte_non_facture / solde_non_emis / solde_non_regle :
 *                       { reference, termine, impossible, … } }]
 *                  (un type absent du dossier = référence inconnue : sans objet)
 *   utilisateurs : liste COMPLÈTE des comptes { id, nom, email, actif, role } :
 *                  chaque relance part au responsable de sa famille
 *                  (absente = aucun compte connu = relances impossibles).
 * → { aEnvoyer: [{ chantierId, type, reference, periode, destinataire,
 *                  destinataireId (utilisateurs.id du responsable, pour la
 *                  notification sur téléphone), destinataireNom, famille, dossier }],
 *     parStatut: { statut: nombre }, decisions: [...] }
 * Réglages éteints → aEnvoyer est TOUJOURS vide.
 */
export function planifierRelances({ dossiers = [], journal = [], reglages, todayISO, utilisateurs = [] } = {}) {
  const r = reglages || lireReglagesRelances(null);
  const comptes = Array.isArray(utilisateurs) ? utilisateurs : [];
  const responsables = Object.fromEntries(TYPES_RELANCE.map((type) => [type, responsableRelance({ type, reglages: r, utilisateurs: comptes })]));
  const decisions = [];
  const parStatut = {};
  const aEnvoyer = [];
  (Array.isArray(dossiers) ? dossiers : []).forEach((d) => {
    TYPES_RELANCE.forEach((type) => {
      const source = d?.[type] || {};
      const dec = decisionRelance({
        type, chantierId: d.chantierId, reference: source.reference, termine: !!source.termine,
        impossible: source.impossible || null, sansObjet: source.sansObjet || null, perdu: !!d.perdu, responsable: responsables[type], journal, reglages: r, todayISO,
        libelleReference: source.libelleReference || null,
      });
      decisions.push({ chantierId: d.chantierId, type, ...dec });
      parStatut[dec.statut] = (parStatut[dec.statut] || 0) + 1;
      if (dec.statut === "a_envoyer" && r.actif && dec.destinataire) {
        aEnvoyer.push({ chantierId: d.chantierId, type, reference: jour(source.reference), periode: dec.periode, destinataire: dec.destinataire, destinataireId: responsables[type]?.id || null, destinataireNom: dec.destinataireNom, famille: dec.famille, dossier: d });
      }
    });
  });
  return { aEnvoyer, parStatut, decisions };
}

const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));

/**
 * Contenu de l'e-mail d'une relance. `lien` = résultat de lienRelance(…) :
 * lien ProGBat { url, libelle, titre, raison } ou, pour le phasage, lien vers
 * la fiche chantier dans l'application ({ …, app: true }).
 * → { subject, html }
 */
export function contenuEmailRelance({ type, dossier, periode, lien, delaiJours = DELAI_RELANCE_DEFAUT, todayISO }) {
  const lib = LIBELLES_RELANCE[type] || LIBELLES_RELANCE.devis;
  const libFam = LIBELLES_FAMILLES_RELANCE[FAMILLE_PAR_TYPE_RELANCE[type] || "devis"];
  const ref = jour(dossier?.[type]?.reference);
  const ilYa = (n) => (n == null ? "" : n > 0 ? ` (il y a ${n} jour${n > 1 ? "s" : ""})` : n < 0 ? ` (dans ${-n} jour${n < -1 ? "s" : ""})` : " (aujourd'hui)");
  const jours = ref && todayISO ? joursEntre(ref, todayISO) : null;
  const nom = dossier?.chantierNom || "Chantier";
  const op = dossier?.operationNom ? `${dossier.operationNom} › ` : "";
  const subject = `Relance ${lib.objet} — ${op}${nom}`;
  const titre = lib.titre;
  const ch = `<strong>${esc(op)}${esc(nom)}</strong>`;
  const le = `<strong>${esc(jj(ref))}</strong>${ilYa(jours)}`;
  const num = (n) => (n ? ` <strong>${esc(n)}</strong>` : "");
  const detail = {
    devis: `Le devis du chantier ${ch} a été envoyé le ${le} et n'est pas encore signé.`,
    acompte: `La facture d'acompte${num(dossier?.acompte?.numero)} du chantier ${ch} a été émise le ${le} et n'est pas encore réglée.`,
    acompte_non_facture: `Le devis du chantier ${ch} a été signé le ${le} et aucune facture d'acompte n'est encore émise.`,
    solde_non_emis: `La réception du chantier ${ch} a eu lieu le ${le} (date du PV) et la facture de solde n'est pas encore émise.`,
    solde_non_regle: `La facture de solde${num(dossier?.solde_non_regle?.numero)} du chantier ${ch} a été émise le ${le} et n'est pas encore réglée.`,
    phasage: `Le chantier ${ch} ${jours != null && jours > 0 ? "a commencé" : "commence"} le ${le} (${dossier?.phasage?.source === "planning" ? "premier jour posé au planning ; aucune date prévue au phasage" : "première date prévue au phasage"}) et l'étape « Phasage créé » n'est pas validée${dossier?.phasage?.etatEtape ? ` : ${esc(dossier.phasage.etatEtape)}` : "."}`,
  }[type] || `Chantier ${ch} : ${esc(lib.objet)} depuis le ${le}.`;
  const bouton = lien?.url && lien.app
    ? `<p style="margin:18px 0"><a href="${esc(lien.url)}" style="background:#FFC200;color:#080a0d;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">${esc(lien.libelle || "Ouvrir dans Profero")}</a></p>
       ${lien.raison ? `<p style="margin:0;color:#888;font-size:12px">${esc(lien.raison)}</p>` : ""}`
    : lien?.url
    ? `<p style="margin:18px 0"><a href="${esc(lien.url)}" style="background:#FFC200;color:#080a0d;padding:10px 16px;border-radius:8px;text-decoration:none;font-weight:700">${esc(lien.libelle || "Ouvrir dans ProGBat")}</a></p>
       <p style="margin:0;color:#888;font-size:12px">${esc(lien.raison ? `${lien.raison} ` : "")}Le lien n'ouvre la bonne fiche que si l'entreprise « PROFERO RENOVATION » est active dans ProGBat.</p>`
    : `<p style="margin:12px 0;color:#b45309">Lien ProGBat indisponible : ${esc(lien?.raison || "identifiant ProGBat inconnu")}</p>`;
  const html = `<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;color:#1a1f2e">
  <div style="background:#080a0d;padding:22px;border-radius:10px 10px 0 0;border-bottom:3px solid #FFC200">
    <div style="color:#FFC200;font-size:12px;letter-spacing:2px;text-transform:uppercase;font-weight:700;margin-bottom:6px">Profero · Relance ${esc(periode != null ? `n° ${periode + 1}` : "")}</div>
    <div style="color:#fff;font-size:19px;font-weight:800">${esc(titre)}</div>
  </div>
  <div style="background:#fff;border:1px solid #e0e4ef;border-top:none;border-radius:0 0 10px 10px;padding:22px;font-size:14px;line-height:1.7">
    <p style="margin:0 0 10px">${detail}</p>
    <p style="margin:0;color:#666">Vous recevez ce rappel en tant que responsable ${esc(libFam)} (réglable dans Réglages → Relances) : première relance ${esc(delaiJours)} jours ${lib.avant ? "avant" : "après"} ${esc(lib.depuis)}, puis au plus une par semaine jusqu'à ${esc(lib.jusqua)}.</p>
    ${bouton}
  </div>
  <div style="text-align:center;margin-top:14px;font-size:11px;color:#999">E-mail automatique · Relances réglables dans Réglages → Relances</div>
</div>`;
  return { subject, html };
}

/** Adresse de l'application (liens des e-mails, comme les e-mails Invest). */
export const URL_APPLICATION_DEFAUT = "https://app.groupe-profero.com";

/**
 * Lien vers la fiche chantier dans l'application (même forme que les liens
 * des notifications : « /?page=chantiers&chantier=… »). L'étape « Phasage
 * créé » est dans le cycle de vie de la fiche ; il n'existe pas de lien
 * direct vers la page Phasage d'un chantier.
 */
export function lienFicheChantier(chantierId, urlApplication = URL_APPLICATION_DEFAUT) {
  const base = String(urlApplication || URL_APPLICATION_DEFAUT).replace(/\/+$/, "");
  if (!chantierId) return { url: base, libelle: "Ouvrir Profero", app: true, raison: "Chantier inconnu : le lien ouvre l'application." };
  return { url: `${base}/?page=chantiers&chantier=${encodeURIComponent(String(chantierId))}`, libelle: "Ouvrir la fiche chantier dans Profero", app: true,
    raison: "Le phasage se complète depuis la page Phasage du chantier (matériaux prévus sur les ouvrages)." };
}

/**
 * Lien de l'e-mail d'une relance : ProGBat, sauf phasage (fiche chantier
 * dans l'application). `lienProgbat` = la fonction du
 * module progbatLiens (passée en paramètre : ce module reste sans dépendance).
 *   devis               → le devis ;
 *   acompte             → la facture d'acompte ;
 *   acompte_non_facture → le devis (c'est de là qu'on crée la facture) ;
 *   solde_non_emis      → le devis (idem) ;
 *   solde_non_regle     → la facture de solde ;
 *   phasage             → la fiche chantier dans l'application.
 * Identifiant inconnu → liste des factures ProGBat, et l'e-mail le dit.
 */
export function lienRelance({ type, dossier, lienProgbat, urlApplication = URL_APPLICATION_DEFAUT }) {
  const d = dossier || {};
  const devisOuListe = (quoteId, raison) => (quoteId ? lienProgbat("devis", quoteId)
    : { ...lienProgbat("facture", null), raison });
  switch (type) {
    case "devis": return lienProgbat("devis", d.devis?.quoteId);
    case "acompte": return lienProgbat("facture", d.acompte?.billId, { nom: d.acompte?.numero || "" });
    case "acompte_non_facture":
      return devisOuListe(d.acompte_non_facture?.quoteId, "Devis ProGBat du chantier inconnu : le lien ouvre la liste des factures.");
    case "solde_non_emis":
      return devisOuListe(d.solde_non_emis?.quoteId, "Devis ProGBat du chantier inconnu : le lien ouvre la liste des factures.");
    case "solde_non_regle":
      return lienProgbat("facture", d.solde_non_regle?.billId, { nom: d.solde_non_regle?.numero || "" });
    case "phasage": return lienFicheChantier(d.chantierId, urlApplication);
    default: return lienProgbat("facture", null);
  }
}

// ─── Notification sur téléphone (projet relances-cycle-vie-responsables, tâche 4) ──
/**
 * Type de notification (catalogue de supabase/functions/_partage/
 * notificationsPushV1.mjs, TYPE_RELANCES_CYCLE_VIE) : envoyé à UNE personne
 * nommée par le mode « personne » de send-push.
 */
export const TYPE_NOTIFICATION_RELANCES = "R1";
const TEXTE_NOTIFICATION_MAX = 1000;

/** Empreinte courte et stable d'un texte (FNV-1a 32 bits, hexadécimal). */
function empreinte(texteSource) {
  let h = 0x811c9dc5;
  for (let i = 0; i < texteSource.length; i++) {
    h ^= texteSource.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/**
 * Notifications à envoyer APRÈS un passage de la tâche planifiée : UNE par
 * responsable, qui liste les relances PARTIES PAR E-MAIL pendant ce passage
 * (la tâche planifiée ne passe ici que les relances dont l'e-mail a réussi :
 * e-mail en échec = pas de notification pour cette relance).
 *   envoyees : [{ destinataireId (utilisateurs.id), destinataireNom,
 *                 chantierId, chantierNom, type, periode }]
 *   todayISO : date du jour (Paris)
 * → [{ utilisateur_id, destinataireNom, nb, type: "R1", titre, texte, lien,
 *      cle_regroupement }]
 * Lien : la fiche chantier s'il n'y a qu'un chantier, sinon la page
 * Opérations. Clé de regroupement : le jour + l'empreinte de la liste — un
 * même passage rejoué ne crée aucun doublon ; une relance d'un autre passage
 * (e-mail en échec retenté) donne une autre notification.
 */
export function notificationsRelancesEnvoyees({ envoyees = [], todayISO } = {}) {
  const parPersonne = new Map();
  (Array.isArray(envoyees) ? envoyees : []).forEach((e) => {
    const id = texte(e?.destinataireId);
    if (!id || !e?.chantierId || !LIBELLES_RELANCE[e.type]) return;
    if (!parPersonne.has(id)) parPersonne.set(id, { nom: e.destinataireNom || null, lignes: [] });
    parPersonne.get(id).lignes.push(e);
  });
  const sorties = [];
  for (const [id, { nom, lignes }] of parPersonne) {
    const triees = [...lignes].sort((a, b) => String(a.chantierNom || "").localeCompare(String(b.chantierNom || ""), "fr")
      || TYPES_RELANCE.indexOf(a.type) - TYPES_RELANCE.indexOf(b.type));
    const nb = triees.length;
    const chantiers = [...new Set(triees.map((l) => String(l.chantierId)))];
    const titre = nb === 1
      ? `Relance : ${LIBELLES_RELANCE[triees[0].type].objet}`
      : `${nb} relances du cycle de vie`;
    const morceaux = triees.map((l) => `${l.chantierNom || "Chantier"} (${LIBELLES_RELANCE[l.type].objet})`);
    const debut = `${nb} relance${nb > 1 ? "s" : ""} envoyée${nb > 1 ? "s" : ""} par e-mail : `;
    let liste = "";
    let pris = 0;
    for (const m of morceaux) {
      const reste = nb - pris - 1;
      const suite = reste > 0 ? `, … et ${reste} autre${reste > 1 ? "s" : ""}.` : ".";
      const essai = liste ? `${liste}, ${m}` : m;
      if ((debut + essai + suite).length > TEXTE_NOTIFICATION_MAX - 40 && pris > 0) break;
      liste = essai;
      pris++;
    }
    const restants = nb - pris;
    const corps = `${debut}${liste}${restants > 0 ? `, … et ${restants} autre${restants > 1 ? "s" : ""}` : ""}.`;
    const lien = chantiers.length === 1
      ? `/?page=chantiers&chantier=${encodeURIComponent(chantiers[0])}`
      : "/?page=operations";
    const cleListe = triees.map((l) => `${l.chantierId}|${l.type}|${l.periode ?? ""}`).join(";");
    sorties.push({
      utilisateur_id: id, destinataireNom: nom, nb, type: TYPE_NOTIFICATION_RELANCES,
      titre, texte: corps.slice(0, TEXTE_NOTIFICATION_MAX), lien,
      cle_regroupement: `${TYPE_NOTIFICATION_RELANCES}:${jour(todayISO) || "jour-inconnu"}:${empreinte(`${id}#${cleListe}`)}`,
    });
  }
  return sorties;
}
