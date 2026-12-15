// src/Invest/disciplineCrm.mjs — Tableau de suivi de la discipline CRM
// (tâche 6 du projet docs/projets/crm-rigueur-commerciaux.md).
//
// Pour la direction, au point pipeline du lundi : par commercial et par
// semaine, ce qui a été tenu dans le CRM Prospection.
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. Le
// jour (« AAAA-MM-JJ », Paris) et les lignes lues en base arrivent en
// paramètre ; l'écran (TableauDisciplineCrm.jsx) lit, ce module compte.
//
// Sources (déjà écrites en base, aucun recalcul parallèle) :
//   - invest_prospect_actions (historique des prospects) : échanges, reports,
//     RDV obtenus — reconstitués semaine par semaine ;
//   - invest_consultations_urgence (journal de la tâche 3b) : consultations ;
//   - invest_prospects (état actuel) : en retard / sans suite, par la MÊME
//     règle que l'écran « À mettre à jour » et « Ma journée »
//     (fileMiseAJourCommercial du module partagé prospectionSuivi.mjs).
//
// Ce qui n'est PAS mesurable, et l'écran le dit au lieu d'afficher 0 :
//   - « en retard » et « sans suite » à une date passée : la base ne garde
//     pas de photo de l'état des prospects ; on ne les donne que pour
//     aujourd'hui (ligne de la semaine en cours) ;
//   - consultations d'urgence avant l'ouverture du journal (15/12/2026).

import {
  RESULTATS_FAIT,
  fileMiseAJourCommercial,
  joursRetardSuite,
  ajouterJours,
  estResponsable,
} from "./prospectionSuivi.mjs";

/** Rôles qui voient le tableau (contrôle à l'affichage, comme « Ma journée »). */
export const ROLES_TABLEAU_DISCIPLINE = ["admin"];

export function peutVoirTableauDiscipline(role) {
  return ROLES_TABLEAU_DISCIPLINE.includes(role);
}

/** Identifiant de la vue dans la page Prospection. */
export const VUE_DISCIPLINE = "discipline";

/** Nombre de semaines affichées (semaine en cours comprise). */
export const SEMAINES_TABLEAU = 8;

/** Ouverture du journal des consultations d'urgence (migration de la tâche 3b). */
export const DEBUT_JOURNAL_CONSULTATIONS = "2026-12-15";

/** Types d'historique saisis à la main qui sont un échange avec le prospect. */
export const TYPES_ECHANGE = ["note", "appel", "email", "whatsapp", "rdv", "relance"];

/** Étapes avant le RDV : en sortir vers « rdv » = un RDV obtenu. */
function avantRdv(statut) {
  const s = String(statut || "nouveau");
  return s === "nouveau" || s === "contact" || s.startsWith("relance");
}

const RE_JOUR = /^\d{4}-\d{2}-\d{2}$/;

function jourValide(v) {
  const s = String(v || "").slice(0, 10);
  return RE_JOUR.test(s) && Number.isFinite(Date.parse(s)) ? s : "";
}

const FORMAT_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" });

/** Jour (« AAAA-MM-JJ », heure de Paris) d'un horodatage de la base ; "" si illisible. */
export function jourParis(horodatage) {
  if (!horodatage) return "";
  const t = Date.parse(String(horodatage));
  if (!Number.isFinite(t)) return "";
  return FORMAT_PARIS.format(new Date(t));
}

/** Lundi de la semaine d'un jour. */
export function lundiDe(jour) {
  const j = jourValide(jour);
  if (!j) return "";
  const d = new Date(`${j}T00:00:00Z`);
  const decalage = (d.getUTCDay() + 6) % 7; // lundi = 0
  return ajouterJours(j, -decalage);
}

/** Numéro de semaine ISO d'un lundi. */
function numeroSemaine(lundi) {
  const jeudi = new Date(`${ajouterJours(lundi, 3)}T00:00:00Z`);
  const debutAnnee = new Date(Date.UTC(jeudi.getUTCFullYear(), 0, 1));
  return Math.floor((jeudi - debutAnnee) / 86400000 / 7) + 1;
}

const jjmm = (j) => `${j.slice(8, 10)}/${j.slice(5, 7)}`;

/**
 * Semaines du tableau, de la plus récente (en cours) à la plus ancienne.
 * [{ debut, fin, libelle, enCours }] ; debut = lundi, fin = dimanche.
 */
export function semainesTableau(jour, n = SEMAINES_TABLEAU) {
  const lundi = lundiDe(jour);
  if (!lundi) return [];
  const res = [];
  for (let i = 0; i < n; i++) {
    const debut = ajouterJours(lundi, -7 * i);
    const fin = ajouterJours(debut, 6);
    res.push({ debut, fin, libelle: `S${numeroSemaine(debut)} · ${jjmm(debut)} → ${jjmm(fin)}`, enCours: i === 0 });
  }
  return res;
}

function resultatFait(entree) {
  const d = entree?.donnees || {};
  if (d.resultat_fait) return RESULTATS_FAIT.find((r) => r.id === d.resultat_fait) || null;
  const label = String(entree?.resultat || "").trim();
  return label ? RESULTATS_FAIT.find((r) => r.label === label) || null : null;
}

/**
 * Nature d'une entrée d'historique : { echange, report, rdvObtenu }.
 *
 * Échange noté :
 *   - entrée saisie à la main (« Ajouter une action » de la fiche) de type
 *     note, appel, e-mail, WhatsApp, RDV ou relance ; une tâche assignée n'en
 *     est pas une ;
 *   - « Fait » (remise à plat, écran « À mettre à jour ») ou « Appelé »
 *     (« Ma journée ») avec un résultat qui est un échange (Échange, RDV pris,
 *     Pas intéressé, Autre). « Répondeur / pas de réponse » n'est pas un
 *     échange (même règle que le compteur de reports de la tâche 2).
 * Report (même règle que le compteur de reports sans échange) :
 *   - « Reporter » de la remise à plat (+3 jours, +1 semaine, +1 mois) ;
 *   - « Fait » ou « Appelé » avec « Répondeur » sans changement d'étape ;
 *   - date de prochaine action repoussée depuis la fiche (entrée « suivi »
 *     dont la nouvelle date est plus tard que l'ancienne).
 * RDV obtenu :
 *   - passage à l'étape « RDV » depuis Nouveau, Contact ou À relancer ;
 *   - résultat « RDV pris » (remise à plat ou « Appelé »).
 * RDV annulé (rdvAnnule) : retour de l'étape « RDV » vers Nouveau, Contact ou
 *   À relancer ; un RDV obtenu puis annulé dans la même semaine ne compte pas
 *   (clic d'erreur corrigé aussitôt).
 * Le reste (création, attribution, conversion, opportunité, changement
 * d'étape sans résultat, point d'étape) n'est ni un échange ni un report.
 */
export function natureEntree(entree) {
  const res = { echange: false, report: false, rdvObtenu: false, rdvAnnule: false };
  if (!entree) return res;
  const d = entree.donnees && typeof entree.donnees === "object" ? entree.donnees : {};
  const type = String(entree.type_action || "").trim().toLowerCase();
  const changement = d.changement_statut === true;

  if (changement && d.nouveau_statut === "rdv" && avantRdv(d.ancien_statut)) res.rdvObtenu = true;
  if (changement && d.ancien_statut === "rdv" && avantRdv(d.nouveau_statut)) res.rdvAnnule = true;

  if (d.historique_automatique !== true) {
    if (TYPES_ECHANGE.includes(type) && d.tache_assignee !== true) res.echange = true;
    return res;
  }

  if (type === "relance" && d.remise_a_plat === true) { res.report = true; return res; }

  if (type === "suivi" && d.champ === "prochaine_action") {
    const a = jourValide(d.ancienne_date);
    const b = jourValide(d.nouvelle_date);
    if (a && b && b > a) res.report = true;
    return res;
  }

  const r = resultatFait(entree);
  if (r && (d.resultat_fait || d.saisie_rapide_appel || d.remise_a_plat || type === "appel" || changement)) {
    if (r.echange) res.echange = true;
    else if (!changement) res.report = true;
    if (r.id === "rdv") res.rdvObtenu = true;
  }
  return res;
}

const cleEmail = (v) => String(v || "").trim().toLowerCase();

/** L'auteur d'une entrée (e-mail, parfois un nom) est-il ce commercial ? */
export function estAuteur(commercial, auteur) {
  const a = String(auteur || "").trim();
  if (!a || !commercial) return false;
  if (a.includes("@")) return cleEmail(a) === cleEmail(commercial.email);
  return estResponsable(commercial.nom, a);
}

/** Dans la file « À mettre à jour » : sans suite = pas d'action écrite ou pas de date lisible ; sinon en retard. */
export function estSansSuite(p, jour) {
  return !String(p?.prochaine_action || "").trim() || joursRetardSuite(p, jour) === null;
}

/**
 * Tableau de discipline.
 *   jour        : « AAAA-MM-JJ » (aujourd'hui, Paris)
 *   commerciaux : [{ nom, email }] (utilisateurs actifs au rôle commercial)
 *   actions     : lignes de invest_prospect_actions (created_at, created_by, type_action, resultat, donnees, prospect_id)
 *   consultations : lignes de invest_consultations_urgence (cree_le, auteur_email)
 *   prospects   : liste de la page Prospection (même liste que « Ma journée »)
 *   chargement  : { commerciaux, actions, consultations, prospects } chacun
 *                 "en_cours" | "erreur" | "ok"
 * Renvoie { etat, raison, semaines, lignes } avec etat :
 *   "en_attente"   — liste des commerciaux pas encore lue ;
 *   "impossible"   — liste des commerciaux illisible : on le dit ;
 *   "aucun_commercial" — aucun commercial actif ;
 *   "ok".
 * lignes : [{ commercial, semaines: [cellule] }], une cellule par semaine
 * (même ordre que `semaines`). Chaque mesure est { valeur, note } : valeur
 * null quand la mesure est impossible, note dit pourquoi (jamais un 0 trompeur).
 */
export function tableauDiscipline({ jour, commerciaux, actions, consultations, prospects, chargement = {}, nbSemaines = SEMAINES_TABLEAU } = {}) {
  const semaines = semainesTableau(jour, nbSemaines);
  if (chargement.commerciaux === "erreur") return { etat: "impossible", raison: "la liste des commerciaux n'a pas pu être lue", semaines, lignes: [] };
  if (chargement.commerciaux !== "ok") return { etat: "en_attente", raison: null, semaines, lignes: [] };
  const liste = (commerciaux || []).filter((c) => c && (c.email || c.nom));
  if (!liste.length) return { etat: "aucun_commercial", raison: null, semaines, lignes: [] };

  const indexSemaine = new Map(semaines.map((s, i) => [s.debut, i]));
  const semaineDe = (horodatage) => {
    const l = lundiDe(jourParis(horodatage));
    return indexSemaine.has(l) ? indexSemaine.get(l) : -1;
  };

  const etatSource = (cle, libelle) => {
    if (chargement[cle] === "ok") return null;
    if (chargement[cle] === "erreur") return `${libelle} n'a pas pu être lu`;
    return "chargement en cours";
  };
  const noteHistorique = etatSource("actions", "l'historique des prospects");
  const noteConsult = etatSource("consultations", "le journal des consultations d'urgence");
  const noteProspects = etatSource("prospects", "la liste des prospects");

  // Historique dans l'ordre chronologique (pour les RDV annulés dans la semaine).
  const horodatage = (e) => String(e?.created_at || e?.date_action || "");
  const historique = noteHistorique ? [] : [...(actions || [])].filter(Boolean).sort((a, b) => horodatage(a).localeCompare(horodatage(b)));

  const lignes = liste.map((commercial) => {
    const compte = semaines.map(() => ({ echanges: 0, reports: 0, rdv: new Set(), consultations: 0 }));
    for (const e of historique) {
      const i = semaineDe(horodatage(e));
      if (i < 0) continue;
      const n = natureEntree(e);
      const prospect = String(e.prospect_id || e.id);
      // Retour en arrière (quel que soit l'auteur) : le RDV de la semaine ne compte plus.
      if (n.rdvAnnule) compte[i].rdv.delete(prospect);
      if (!estAuteur(commercial, e.created_by)) continue;
      if (n.echange) compte[i].echanges += 1;
      if (n.report) compte[i].reports += 1;
      if (n.rdvObtenu) compte[i].rdv.add(prospect);
    }
    if (!noteConsult) {
      for (const c of consultations || []) {
        if (cleEmail(c?.auteur_email) !== cleEmail(commercial.email)) continue;
        const i = semaineDe(c.cree_le);
        if (i >= 0) compte[i].consultations += 1;
      }
    }
    let retard = null;
    if (!noteProspects) {
      const file = fileMiseAJourCommercial(prospects, jour, commercial.nom);
      const sans = file.filter((p) => estSansSuite(p, jour)).length;
      retard = { enRetard: file.length - sans, sansSuite: sans };
    }

    const cellules = semaines.map((s, i) => {
      const histo = (valeur) => (noteHistorique ? { valeur: null, note: noteHistorique } : { valeur, note: null });
      let consult;
      if (s.fin < DEBUT_JOURNAL_CONSULTATIONS) consult = { valeur: null, note: `journal ouvert le ${jjmm(DEBUT_JOURNAL_CONSULTATIONS)}/${DEBUT_JOURNAL_CONSULTATIONS.slice(0, 4)}` };
      else if (noteConsult) consult = { valeur: null, note: noteConsult };
      else consult = { valeur: compte[i].consultations, note: null };
      const photo = (cle) => {
        if (!s.enCours) return { valeur: null, note: "non mesurable pour une semaine passée (pas de photo gardée en base)" };
        if (noteProspects) return { valeur: null, note: noteProspects };
        return { valeur: retard[cle], note: "aujourd'hui" };
      };
      return {
        echanges: histo(compte[i].echanges),
        reports: histo(compte[i].reports),
        rdvObtenus: histo(compte[i].rdv.size),
        consultations: consult,
        enRetard: photo("enRetard"),
        sansSuite: photo("sansSuite"),
      };
    });
    return { commercial, semaines: cellules };
  });

  return { etat: "ok", raison: null, semaines, lignes };
}

/** Colonnes du tableau, avec leur explication (affichée au survol et sous le tableau). */
export const COLONNES_DISCIPLINE = [
  { id: "echanges", titre: "Échanges notés", explication: "Entrées d'historique écrites par le commercial cette semaine-là : note, appel, e-mail, WhatsApp, RDV ou relance ajoutés sur la fiche, et « Fait » / « Appelé » avec un résultat autre que « Répondeur ». Une tâche assignée n'est pas un échange." },
  { id: "reports", titre: "Reports", explication: "Prochaines actions repoussées sans changement d'étape : « Reporter » de la remise à plat, « Répondeur » (pas de réponse), ou date repoussée depuis la fiche (même règle que le compteur « reporté sans échange »). Une date repoussée juste après avoir noté un échange compte aussi comme un report." },
  { id: "rdvObtenus", titre: "RDV obtenus", explication: "Prospects passés à l'étape RDV (depuis Nouveau, Contact ou À relancer) ou notés « RDV pris », comptés une fois par prospect et par semaine ; un passage en RDV annulé dans la même semaine (retour à Contact ou À relancer) ne compte pas." },
  { id: "consultations", titre: "Consultations d'urgence", explication: "Fiches ouvertes en lecture seule pendant le blocage, d'après le journal des consultations (ouvert le 15/12/2026 ; le blocage commence le 04/01/2027)." },
  { id: "enRetard", titre: "En retard", explication: "Aujourd'hui seulement : prospects actifs du commercial dont la prochaine action est datée d'hier ou avant (même liste que l'écran « À mettre à jour »). Non mesurable pour une semaine passée." },
  { id: "sansSuite", titre: "Sans suite", explication: "Aujourd'hui seulement : prospects actifs du commercial sans prochaine action (ou sans date). Non mesurable pour une semaine passée." },
];
