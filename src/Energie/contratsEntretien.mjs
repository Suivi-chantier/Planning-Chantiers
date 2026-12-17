// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/contratsEntretien.mjs — contrats d'entretien du parc clim
// (projet Pôle Énergie, tâche 4.1 ; docs/projets/pole-energie.md, étape 4 ;
// plan de lancement de François : « Contrats d'entretien : formule, prix,
// échéance, prochaine visite, reconduction » ; formule « visite obligatoire
// tous les 2 ans maximum, option annuelle, dépannage prioritaire »).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// dates arrivent en paramètre (« AAAA-MM-JJ ») ; la date du jour est fournie
// par l'appelant. Façade front : contratsEntretien.js.
//
// Une visite réalisée = une intervention « entretien » VALIDÉE de
// energie_interventions (lue, jamais recopiée). Une intervention encore
// « saisie » ne compte pas : elle est signalée « en attente de validation »
// (même règle que interventions.mjs). Une intervention rejetée n'entre nulle
// part.
//
// Invariant « une impossibilité doit rester visible » : prix, date de début,
// durée ou périodicité absents → « non renseigné », jamais une date ou un
// montant inventés. Le prix annuel HT affiché (ligne du contrat, total des
// contrats) vient toujours de prixAnnuelTexte / totalContrats.
// ─────────────────────────────────────────────────────────────────────────────
import { lireDate, lireNombre, ajouterMois, dateFr, nombreFr, estRetire, NON_RENSEIGNE } from "./parcEquipements.mjs";
import { estValidee, estEnAttente } from "./interventions.mjs";

export const FORMULES_CONTRAT = Object.freeze([
  Object.freeze({ id: "biennale", label: "Visite tous les 2 ans (obligatoire)", periodiciteMois: 24 }),
  Object.freeze({ id: "annuelle", label: "Visite annuelle (option)", periodiciteMois: 12 }),
]);
/** Valeurs proposées par le formulaire d'un nouveau contrat (jamais imposées aux contrats existants). */
export const DUREE_PROPOSEE_MOIS = 12;
/** Le plan : « Contrat d'entretien à reconduire — 1 mois avant l'échéance ». */
export const PREAVIS_RECONDUCTION_MOIS = 1;
export const EN_ATTENTE_VALIDATION = "en attente de validation par le bureau";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);
const entier = (v) => { const n = lireNombre(v); return n !== null && Number.isInteger(n) ? n : null; };
const pluriel = (n, mot) => `${n} ${mot}${n > 1 ? "s" : ""}`;

export function libelleFormule(id) {
  return FORMULES_CONTRAT.find((f) => f.id === id)?.label || NON_RENSEIGNE;
}

/** Description courte de la formule : « Visite annuelle (option) + dépannage prioritaire ». */
export function texteFormule(c) {
  return `${libelleFormule(c?.formule)}${c?.depannage_prioritaire ? " + dépannage prioritaire" : ""}`;
}

/** Montant en euros au format français, deux décimales si besoin : « 1 234,5 » → « 1 234,50 € ». */
export function eurosFr(n) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const s = nombreFr(n, 2);
  return `${/,\d$/.test(s) ? `${s}0` : s} €`;
}

/** Prix annuel HT affiché. Absent → « Prix annuel non renseigné » (jamais 0 €). */
export function prixAnnuelTexte(prix) {
  const p = lireNombre(prix);
  return p === null ? "Prix annuel non renseigné" : `${eurosFr(p)} HT / an`;
}

/** Périodicité affichée. */
export function periodiciteTexte(mois) {
  const m = entier(mois);
  if (m === null || m < 1) return "Périodicité des visites non renseignée";
  if (m === 12) return "Une visite par an";
  if (m === 24) return "Une visite tous les 2 ans";
  return `Une visite tous les ${m} mois`;
}

/**
 * Échéance du contrat à la date `aujourdhui`.
 * Avec reconduction tacite, l'échéance est la fin de la période en cours
 * (date de début + k × durée) ; sans reconduction, la fin de la première
 * période. « À reconduire » dans le mois qui précède l'échéance.
 * → { etat, date, texte }
 *    etat : "resilie" | "resiliation_prevue" | "non_renseignee" | "a_venir"
 *           | "en_cours" | "a_reconduire" | "echu"
 */
export function echeanceContrat(c, aujourdhui) {
  const auj = jour(aujourdhui);
  const resil = jour(c?.resilie_le);
  if (resil && (!auj || resil <= auj)) return { etat: "resilie", date: resil, texte: `Résilié le ${dateFr(resil)}` };
  const debut = jour(c?.date_debut);
  const duree = entier(c?.duree_mois);
  const manque = [!debut && "date de début non renseignée", !(duree > 0) && "durée non renseignée"].filter(Boolean);
  if (manque.length) {
    const t = `Échéance non renseignée (${manque.join(", ")})`;
    return resil ? { etat: "resiliation_prevue", date: resil, texte: `Résiliation au ${dateFr(resil)} — ${t}` } : { etat: "non_renseignee", date: null, texte: t };
  }
  const premiere = ajouterMois(debut, duree);
  const tacite = c?.reconduction_tacite !== false;
  if (resil) return { etat: "resiliation_prevue", date: resil, texte: `Résiliation au ${dateFr(resil)}` };
  if (!auj) return { etat: "en_cours", date: premiere, texte: `Première échéance le ${dateFr(premiere)}` };
  if (debut > auj) return { etat: "a_venir", date: premiere, texte: `Commence le ${dateFr(debut)}, échéance le ${dateFr(premiere)}` };
  let date = premiere;
  if (tacite) {
    for (let k = 2; date < auj && k <= 2400; k += 1) date = ajouterMois(debut, k * duree);
  } else if (date < auj) {
    return { etat: "echu", date, texte: `Échu le ${dateFr(date)} (sans reconduction tacite)` };
  }
  const bientot = ajouterMois(date, -PREAVIS_RECONDUCTION_MOIS) <= auj;
  if (tacite) {
    return bientot
      ? { etat: "a_reconduire", date, texte: `Reconduction tacite le ${dateFr(date)} (dans moins d'un mois)` }
      : { etat: "en_cours", date, texte: `Échéance le ${dateFr(date)}, reconduction tacite` };
  }
  return bientot
    ? { etat: "a_reconduire", date, texte: `À renouveler : échéance le ${dateFr(date)} (dans moins d'un mois, sans reconduction tacite)` }
    : { etat: "en_cours", date, texte: `Échéance le ${dateFr(date)}, sans reconduction tacite` };
}

/** Vrai si le contrat est terminé (résilié ou échu) à cette date. */
export function estTermine(c, aujourdhui) {
  return ["resilie", "echu"].includes(echeanceContrat(c, aujourdhui).etat);
}

/** Rattachements en cours (non retirés) d'un contrat. */
export function liaisonsActives(contratId, liaisons) {
  const id = texte(contratId);
  return (Array.isArray(liaisons) ? liaisons : []).filter((l) => id && texte(l?.contrat_id) === id && !jour(l?.retire_le));
}

/** Entretiens d'un équipement, le plus récent d'abord : { valide, enAttente[] }. */
function entretiensEquipement(interventions, equipementId) {
  const id = texte(equipementId);
  const liste = (Array.isArray(interventions) ? interventions : [])
    .filter((i) => id && i?.type === "entretien" && texte(i?.equipement_id) === id && jour(i?.date_intervention))
    .sort((a, b) => (jour(a.date_intervention) < jour(b.date_intervention) ? 1 : jour(a.date_intervention) > jour(b.date_intervention) ? -1 : 0));
  const valide = liste.find(estValidee) || null;
  const enAttente = liste.filter((i) => estEnAttente(i) && (!valide || jour(i.date_intervention) >= jour(valide.date_intervention)));
  return { valide, enAttente };
}

/**
 * Prochaine visite d'entretien d'un contrat.
 * Pour chaque équipement rattaché (non retiré du contrat ni du parc) : dernier
 * entretien VALIDÉ + périodicité, sinon date de début du contrat + périodicité.
 * La prochaine visite du contrat est la plus proche.
 * `equipements` : le parc lu ; `liaisons` : energie_contrats_equipements ;
 * `interventions` : energie_interventions.
 * → { etat, date, texte, parEquipement: [{ equipementId, equipement, derniere, enAttente, base, date, etat, texte }], retiresDuParc }
 *    etat : "termine" | "aucun_equipement" | "periodicite_inconnue" | "date_inconnue" | "a_venir" | "due"
 */
export function prochaineVisite(c, { equipements = [], liaisons = [], interventions = [] } = {}, aujourdhui = null) {
  const auj = jour(aujourdhui);
  const ech = echeanceContrat(c, auj);
  if (ech.etat === "resilie" || ech.etat === "echu") {
    return { etat: "termine", date: null, texte: `Aucune visite à planifier (contrat ${ech.etat === "resilie" ? "résilié" : "échu"})`, parEquipement: [], retiresDuParc: 0 };
  }
  const parc = Array.isArray(equipements) ? equipements : [];
  const rattaches = liaisonsActives(c?.id, liaisons).map((l) => ({ id: texte(l.equipement_id), e: parc.find((x) => texte(x?.id) === texte(l.equipement_id)) || null }));
  const retiresDuParc = rattaches.filter((r) => r.e && estRetire(r.e)).length;
  const suivis = rattaches.filter((r) => !(r.e && estRetire(r.e)));
  const noteRetires = retiresDuParc ? ` — ${pluriel(retiresDuParc, "équipement")} retiré${retiresDuParc > 1 ? "s" : ""} du parc non suivi${retiresDuParc > 1 ? "s" : ""}` : "";
  if (!suivis.length) {
    return { etat: "aucun_equipement", date: null, texte: `Prochaine visite non calculable (aucun équipement rattaché)${noteRetires}`, parEquipement: [], retiresDuParc };
  }
  const periode = entier(c?.periodicite_mois);
  const debut = jour(c?.date_debut);
  const parEquipement = suivis.map(({ id, e }) => {
    const { valide, enAttente } = entretiensEquipement(interventions, id);
    const attente = enAttente.length ? ` — entretien du ${dateFr(jour(enAttente[0].date_intervention))} ${EN_ATTENTE_VALIDATION}` : "";
    const base = valide ? "dernier_entretien" : debut ? "debut_contrat" : null;
    const depart = valide ? jour(valide.date_intervention) : debut;
    let date = null; let etat; let t;
    if (!(periode > 0)) { etat = "periodicite_inconnue"; t = "Prochaine visite non renseignée (périodicité non renseignée)"; }
    else if (!depart) { etat = "date_inconnue"; t = "Prochaine visite non renseignée (aucun entretien validé, date de début du contrat non renseignée)"; }
    else {
      date = ajouterMois(depart, periode);
      etat = auj && date <= auj ? "due" : "a_venir";
      t = `${etat === "due" ? "Visite due depuis le" : "Prochaine visite le"} ${dateFr(date)} (${valide ? `dernier entretien le ${dateFr(depart)}` : `début du contrat le ${dateFr(depart)}, aucun entretien validé`})`;
    }
    return { equipementId: id, equipement: e, derniere: valide, enAttente, base, date, etat, texte: `${t}${attente}` };
  });
  if (!(periode > 0)) return { etat: "periodicite_inconnue", date: null, texte: `Prochaine visite non renseignée (périodicité non renseignée)${noteRetires}`, parEquipement, retiresDuParc };
  const datees = parEquipement.filter((p) => p.date).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const sansDate = parEquipement.length - datees.length;
  const noteSansDate = sansDate ? ` — ${pluriel(sansDate, "équipement")} sans date de départ` : "";
  const enAttente = parEquipement.some((p) => p.enAttente.length) ? ` — un entretien est ${EN_ATTENTE_VALIDATION}` : "";
  if (!datees.length) {
    return { etat: "date_inconnue", date: null, texte: `Prochaine visite non renseignée (aucun entretien validé, date de début du contrat non renseignée)${noteRetires}${enAttente}`, parEquipement, retiresDuParc };
  }
  const p = datees[0];
  return {
    etat: p.etat, date: p.date,
    texte: `${p.etat === "due" ? "Visite due depuis le" : "Prochaine visite le"} ${dateFr(p.date)}${noteSansDate}${noteRetires}${enAttente}`,
    parEquipement, retiresDuParc,
  };
}

/** Tout ce que la page affiche pour un contrat. */
export function syntheseContrat(c, contexte = {}, aujourdhui = null) {
  return {
    formule: texteFormule(c),
    prix: prixAnnuelTexte(c?.prix_annuel_ht),
    periodicite: periodiciteTexte(c?.periodicite_mois),
    echeance: echeanceContrat(c, aujourdhui),
    visite: prochaineVisite(c, contexte, aujourdhui),
  };
}

/**
 * Total des prix annuels HT des contrats non terminés (ni résiliés ni échus).
 * Un contrat sans prix est compté à part, jamais pour 0 €.
 * → { nbContrats, totalHt, sansPrix, texte }
 */
export function totalContrats(contrats, aujourdhui) {
  const actifs = (Array.isArray(contrats) ? contrats : []).filter((c) => !estTermine(c, aujourdhui));
  let total = 0; let sansPrix = 0;
  for (const c of actifs) {
    const p = lireNombre(c?.prix_annuel_ht);
    if (p === null) sansPrix += 1; else total += p;
  }
  total = Math.round(total * 100) / 100;
  const t = actifs.length
    ? `${pluriel(actifs.length, "contrat")} en cours : ${eurosFr(total)} HT / an${sansPrix ? ` (${sansPrix} sans prix renseigné, non compté${sansPrix > 1 ? "s" : ""})` : ""}`
    : "Aucun contrat en cours";
  return { nbContrats: actifs.length, totalHt: total, sansPrix, texte: t };
}

// ─── Filtres de la liste ────────────────────────────────────────────────────
const sansAccents = (s) => texte(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/** Filtre la liste. Les contrats terminés (résiliés, échus) sont masqués sauf `inclureTermines`. */
export function filtrerContrats(contrats, { client = "", visiteDue = false, aReconduire = false, inclureTermines = false } = {}, contexte = {}, aujourdhui = null) {
  const q = sansAccents(client);
  return (Array.isArray(contrats) ? contrats : []).filter((c) => {
    if (!inclureTermines && estTermine(c, aujourdhui)) return false;
    if (q && !sansAccents(`${c?.client_nom || ""} ${c?.adresse || ""}`).includes(q)) return false;
    if (aReconduire && echeanceContrat(c, aujourdhui).etat !== "a_reconduire") return false;
    if (visiteDue && prochaineVisite(c, contexte, aujourdhui).etat !== "due") return false;
    return true;
  });
}

// ─── Saisie (formulaire) ↔ ligne de energie_contrats_entretien ──────────────
export function contratVide() {
  return {
    client_id: "", client_nom: "", adresse: "", chantier_id: "",
    formule: "biennale", depannage_prioritaire: false, prix_annuel_ht: "",
    date_debut: "", duree_mois: String(DUREE_PROPOSEE_MOIS), reconduction_tacite: true,
    periodicite_mois: String(FORMULES_CONTRAT[0].periodiciteMois),
    observations: "", resilie: false, resilie_le: "", motif_resiliation: "",
    equipement_ids: [],
  };
}

/** Ligne lue en base (+ ses rattachements) → saisie (texte, null → ""). */
export function depuisLigne(l = {}, liaisons = []) {
  const v = contratVide();
  for (const k of ["client_id", "client_nom", "adresse", "chantier_id", "formule", "prix_annuel_ht", "date_debut", "duree_mois", "periodicite_mois", "observations", "resilie_le", "motif_resiliation"]) {
    v[k] = l?.[k] === null || l?.[k] === undefined ? "" : String(l[k]);
  }
  if (!FORMULES_CONTRAT.some((f) => f.id === v.formule)) v.formule = "biennale";
  v.prix_annuel_ht = v.prix_annuel_ht.replace(".", ",");
  v.date_debut = v.date_debut.slice(0, 10);
  v.resilie_le = v.resilie_le.slice(0, 10);
  v.depannage_prioritaire = !!l?.depannage_prioritaire;
  v.reconduction_tacite = l?.reconduction_tacite !== false;
  v.resilie = !!lireDate(v.resilie_le);
  v.equipement_ids = liaisonsActives(l?.id, liaisons).map((x) => texte(x.equipement_id));
  return v;
}

/** Saisie → colonnes à écrire (vide → null ; aucun 0 ni aucune date inventés). */
export function versLigne(s = {}) {
  const t = (k) => texte(s[k]) || null;
  const resilie = !!s.resilie;
  return {
    client_id: t("client_id"),
    client_nom: t("client_nom"),
    adresse: t("adresse"),
    chantier_id: t("chantier_id"),
    formule: FORMULES_CONTRAT.some((f) => f.id === s.formule) ? s.formule : null,
    depannage_prioritaire: !!s.depannage_prioritaire,
    prix_annuel_ht: lireNombre(s.prix_annuel_ht),
    date_debut: jour(s.date_debut),
    duree_mois: entier(s.duree_mois),
    reconduction_tacite: s.reconduction_tacite !== false,
    periodicite_mois: entier(s.periodicite_mois),
    observations: t("observations"),
    resilie_le: resilie ? jour(s.resilie_le) : null,
    motif_resiliation: resilie ? t("motif_resiliation") : null,
  };
}

/** Ce qui empêche d'enregistrer (liste vide = enregistrable). */
export function erreursSaisie(s = {}) {
  const e = [];
  if (!texte(s.client_nom) && !texte(s.client_id)) e.push("client");
  if (!FORMULES_CONTRAT.some((f) => f.id === s.formule)) e.push("formule");
  const p = texte(s.prix_annuel_ht);
  if (p && (lireNombre(p) === null || lireNombre(p) < 0)) e.push("prix annuel HT (montant en euros, 0 ou plus)");
  if (texte(s.date_debut) && !lireDate(s.date_debut)) e.push("date de début");
  const d = texte(s.duree_mois);
  if (d && !(entier(d) >= 1 && entier(d) <= 120)) e.push("durée (nombre entier de mois, de 1 à 120)");
  const per = texte(s.periodicite_mois);
  if (per && !(entier(per) >= 1 && entier(per) <= 24)) e.push("périodicité des visites (de 1 à 24 mois : 2 ans au plus)");
  if (s.resilie) {
    if (!lireDate(s.resilie_le)) e.push("date de résiliation");
    if (!texte(s.motif_resiliation)) e.push("motif de la résiliation");
  }
  return e;
}

/**
 * Écritures à faire sur energie_contrats_equipements pour que les équipements
 * couverts deviennent `choisis` : nouveaux rattachements, retraits (date du
 * jour, jamais de suppression), rattachements retirés à réactiver.
 * → { ajouter: [equipement_id], retirer: [id de rattachement], reactiver: [id de rattachement] }
 */
export function changementsRattachements(contratId, liaisons, choisis) {
  const id = texte(contratId);
  const veut = new Set((Array.isArray(choisis) ? choisis : []).map(texte).filter(Boolean));
  const du = (Array.isArray(liaisons) ? liaisons : []).filter((l) => id && texte(l?.contrat_id) === id);
  const connus = new Set(du.map((l) => texte(l.equipement_id)));
  return {
    ajouter: [...veut].filter((e) => !connus.has(e)),
    retirer: du.filter((l) => !jour(l.retire_le) && !veut.has(texte(l.equipement_id))).map((l) => l.id),
    reactiver: du.filter((l) => jour(l.retire_le) && veut.has(texte(l.equipement_id))).map((l) => l.id),
  };
}

/**
 * Équipements proposés pour un contrat : ceux du parc non retirés, du même
 * client (fiche client ou nom) sauf `tous`, plus ceux déjà cochés.
 */
export function equipementsProposes(parc, { client_id = "", client_nom = "" } = {}, dejaCoches = [], { tous = false } = {}) {
  const coches = new Set((dejaCoches || []).map(texte));
  const nom = sansAccents(client_nom);
  return (Array.isArray(parc) ? parc : []).filter((e) => {
    if (coches.has(texte(e?.id))) return true;
    if (estRetire(e)) return false;
    if (tous) return true;
    if (texte(client_id) && texte(e?.client_id) === texte(client_id)) return true;
    return !!nom && sansAccents(e?.client_nom) === nom;
  });
}
