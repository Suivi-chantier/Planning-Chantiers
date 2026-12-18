// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/relancesEnergie.mjs — tableau « À faire » de l'espace Énergie
// (projet Pôle Énergie, tâche 4.3 ; plan de lancement de François, tableau
// « Relances et notifications »).
//
// Rassemble en une seule liste les relances du plan, chacune avec son
// échéance et la page où agir. AUCUNE échéance n'est recalculée ici : chaque
// date et chaque état viennent du module pur déjà en ligne qui les affiche
// sur sa propre page :
//   - contrôle d'étanchéité dû ........ interventions.mjs (prochainControleEquipement,
//                                        même calcul que la page Parc) ;
//   - fin de garantie fabricant ....... parcEquipements.mjs (statutGarantie) ;
//   - contrat à reconduire ............ contratsEntretien.mjs (echeanceContrat, 1 mois avant) ;
//   - entretien à planifier ........... contratsEntretien.mjs (prochaineVisite) ;
//   - attestation d'aptitude .......... habilitations.mjs (etatHabilitation, 6 mois avant) ;
//   - étalonnage de l'outillage ....... outillageFluides.mjs (syntheseOutillage, 1 mois avant) ;
//   - documents du coffre ............. coffreEntreprise.mjs (syntheseCoffre : 6 mois avant
//                                        pour l'attestation de capacité, 60 jours sinon) ;
//   - intervention à valider .......... interventions.mjs (estEnAttente) ;
//   - attestation d'entretien ......... attestationEntretien.mjs (etatAttestation, 15 jours
//                                        après l'entretien, même texte que la page Interventions).
// Seules les fenêtres « à prévoir » propres au tableau sont fixées ici (voir
// les constantes PREAVIS_*), appliquées à des dates calculées ailleurs.
//
// Droits : une source absente (undefined) n'est pas montrée — l'appelant ne
// la fournit que si l'utilisateur peut déjà ouvrir la page correspondante.
// Une source illisible (null) donne une relance « lecture impossible »,
// jamais une liste vide. Une échéance non calculable donne une relance
// « à compléter », jamais omise.
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord ; la
// date du jour arrive en paramètre. Façade : relancesEnergie.js.
// Contrôlé par scripts/verif-energie-relances.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { lireDate, ajouterMois, dateFr, estRetire, statutGarantie, contexteCharge, CONTEXTES_CHARGE } from "./parcEquipements.mjs";
import { prochainControleEquipement, estEnAttente, libelleTypeIntervention, libelleEquipement } from "./interventions.mjs";
import { echeanceContrat, prochaineVisite, estTermine } from "./contratsEntretien.mjs";
import { etatHabilitation, estActive, libelleHabilitation, TYPE_FLUIDES } from "./habilitations.mjs";
import { syntheseOutillage, estDetecteur } from "./outillageFluides.mjs";
import { syntheseCoffre, libelleDocument } from "./coffreEntreprise.mjs";
import { etatAttestation } from "./attestationEntretien.mjs";

// ─── Pages où agir (identifiants de src/Energie/pagesEnergie.mjs et access.js) ─
export const PAGE_PARC = "energie-parc";
export const PAGE_INTERVENTIONS = "energie-interventions";
export const PAGE_CONTRATS = "energie-contrats";
export const PAGE_HABILITATIONS = "energie-habilitations";
export const PAGE_COFFRE = "energie-coffre";
export const PAGE_OUTILLAGE = "inventaire-equipes";

// ─── Fenêtres « à prévoir » du tableau ──────────────────────────────────────
/** Plan : « Entretien à planifier — 23 mois après la dernière visite » = 1 mois avant la visite due (24 mois). */
export const PREAVIS_ENTRETIEN_MOIS = 1;
/** Plan : « Fin de garantie fabricant — 2 mois avant » (proposition de contrat). */
export const PREAVIS_GARANTIE_MOIS = 2;
/** Plan : « Contrôle d'étanchéité dû — selon la fréquence calculée » ; annoncé 1 mois avant (choix du tableau). */
export const PREAVIS_CONTROLE_MOIS = 1;

export const NIVEAUX = Object.freeze({
  lecture_impossible: { rang: 0, label: "Lecture impossible", color: "#ef4444" },
  en_retard: { rang: 1, label: "En retard", color: "#ef4444" },
  a_faire: { rang: 2, label: "À faire", color: "#f59e0b" },
  a_completer: { rang: 3, label: "À compléter", color: "#64748b" },
});

export const CATEGORIES = Object.freeze({
  controle_etancheite: "Contrôle d'étanchéité",
  garantie: "Fin de garantie fabricant",
  contrat_reconduction: "Contrat à reconduire",
  entretien: "Entretien à planifier",
  habilitation: "Attestation d'aptitude / habilitation",
  etalonnage: "Étalonnage de l'outillage fluides",
  coffre: "Document du coffre administratif",
  intervention_a_valider: "Intervention à valider",
  attestation_entretien: "Attestation d'entretien à envoyer",
});

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);
/** Vrai si la date `date` est dans la fenêtre de `mois` mois qui la précède (ou passée). */
const dansFenetre = (date, mois, auj) => !!(date && auj && ajouterMois(date, -mois) <= auj);

function relance(o) {
  return {
    id: o.id, categorie: o.categorie, categorieLabel: CATEGORIES[o.categorie] || o.categorie,
    niveau: o.niveau, echeance: o.echeance || null, echeanceTexte: o.echeance ? dateFr(o.echeance) : "",
    objet: o.objet, texte: o.texte, page: o.page, equipementId: o.equipementId || null,
  };
}

function lectureImpossible(categorie, page, quoi, erreur) {
  return relance({
    id: `lecture-${categorie}`, categorie, niveau: "lecture_impossible", page,
    objet: quoi, texte: `Lecture impossible${erreur ? ` (${erreur})` : ""} : les relances de cette rubrique ne peuvent pas être calculées, la liste n'est pas vide.`,
  });
}

// ─── Parc : contrôles d'étanchéité et fins de garantie ─────────────────────
function relancesParc(parc, interventions, auj, erreurs) {
  const out = [];
  if (parc === null) {
    out.push(lectureImpossible("controle_etancheite", PAGE_PARC, "Parc d'équipements", erreurs.parc));
    return out;
  }
  const actifs = parc.filter((e) => e && !estRetire(e));
  // Garantie : ne dépend que du parc.
  for (const e of actifs) {
    const g = statutGarantie(e.fin_garantie, auj);
    const fin = jour(e.fin_garantie);
    if (g.etat === "inconnue" && !fin) {
      out.push(relance({ id: `garantie-${e.id}`, categorie: "garantie", niveau: "a_completer", page: PAGE_PARC, equipementId: e.id,
        objet: libelleEquipement(e), texte: "Fin de garantie non renseignée : relance « proposer un contrat d'entretien » non calculable." }));
    } else if (g.etat === "sous_garantie" && dansFenetre(fin, PREAVIS_GARANTIE_MOIS, auj)) {
      out.push(relance({ id: `garantie-${e.id}`, categorie: "garantie", niveau: "a_faire", page: PAGE_PARC, equipementId: e.id, echeance: fin,
        objet: libelleEquipement(e), texte: `${g.texte} : proposer un contrat d'entretien au client.` }));
    }
  }
  // Contrôle d'étanchéité : part du dernier contrôle VALIDÉ, il faut donc l'historique.
  if (interventions === null) {
    out.push(lectureImpossible("controle_etancheite", PAGE_PARC, "Historique des interventions (contrôles d'étanchéité)", erreurs.interventions));
    return out;
  }
  const liste = Array.isArray(interventions) ? interventions : [];
  for (const e of actifs) {
    const ctx = contexteCharge(e, parc);
    if (ctx === CONTEXTES_CHARGE.PORTEE_PAR_EXTERIEURE) continue; // suivi sur l'unité extérieure du circuit
    const c = prochainControleEquipement(e, liste, auj, parc);
    const attente = c.attente ? " — un contrôle est en attente de validation par le bureau" : "";
    const base = { id: `etancheite-${e.id}`, categorie: "controle_etancheite", page: PAGE_PARC, equipementId: e.id, objet: libelleEquipement(e) };
    if (c.etat === "du") out.push(relance({ ...base, niveau: "en_retard", echeance: c.date, texte: `${c.texte}${attente}` }));
    else if (c.etat === "a_venir" && dansFenetre(c.date, PREAVIS_CONTROLE_MOIS, auj)) out.push(relance({ ...base, niveau: "a_faire", echeance: c.date, texte: `${c.texte}${attente}` }));
    else if (c.etat === "non_calculable" || c.etat === "date_inconnue") {
      const raison = ctx === CONTEXTES_CHARGE.A_REPARTIR ? "Prochain contrôle inconnu (charge du circuit à répartir entre les unités extérieures)" : c.texte;
      out.push(relance({ ...base, niveau: "a_completer", texte: `${raison}${attente}` }));
    }
  }
  return out;
}

// ─── Interventions en attente de validation ─────────────────────────────────
function relancesInterventions(interventions, parc, erreurs) {
  if (interventions === null) return [lectureImpossible("intervention_a_valider", PAGE_INTERVENTIONS, "Interventions", erreurs.interventions)];
  const eqs = Array.isArray(parc) ? parc : [];
  return interventions.filter(estEnAttente).map((i) => {
    const e = eqs.find((x) => texte(x?.id) === texte(i.equipement_id)) || null;
    const d = jour(i.date_intervention);
    return relance({ id: `intervention-${i.id}`, categorie: "intervention_a_valider", niveau: "a_faire", page: PAGE_INTERVENTIONS, echeance: d,
      objet: e ? libelleEquipement(e) : "équipement non lu",
      texte: `${libelleTypeIntervention(i.type)}${d ? ` du ${dateFr(d)}` : " (date non renseignée)"}${texte(i.technicien_nom) ? ` par ${texte(i.technicien_nom)}` : ""} : en attente de validation par le bureau.` });
  });
}

// ─── Attestations d'entretien (délai de 15 jours, tâche 4.2) ───────────────
function relancesAttestations(interventions, attestations, parc, auj, erreurs) {
  if (interventions === null) return [];   // déjà signalé « lecture impossible » par la rubrique des interventions
  if (attestations === null) return [lectureImpossible("attestation_entretien", PAGE_INTERVENTIONS, "Registre des attestations d'entretien", erreurs.attestations)];
  const eqs = Array.isArray(parc) ? parc : [];
  const out = [];
  for (const i of interventions) {
    if (i?.type !== "entretien" || i.statut !== "validee") continue;
    const a = etatAttestation(i, attestations, auj);
    if (!["a_envoyer", "en_retard", "non_calculable"].includes(a.code)) continue;
    const e = eqs.find((x) => texte(x?.id) === texte(i.equipement_id)) || null;
    out.push(relance({ id: `attestation-${i.id}`, categorie: "attestation_entretien", page: PAGE_INTERVENTIONS, echeance: a.echeance,
      niveau: a.code === "en_retard" ? "en_retard" : a.code === "a_envoyer" ? "a_faire" : "a_completer",
      objet: e ? libelleEquipement(e) : "équipement non lu", texte: `Entretien du ${dateFr(jour(i.date_intervention))} : ${a.texte}.` }));
  }
  return out;
}

// ─── Contrats : reconduction et entretien à planifier ──────────────────────
function relancesContrats(contrats, liaisons, parc, interventions, auj, erreurs) {
  if (contrats === null || liaisons === null) return [lectureImpossible("entretien", PAGE_CONTRATS, "Contrats d'entretien", erreurs.contrats)];
  const out = [];
  const contexte = { equipements: Array.isArray(parc) ? parc : [], liaisons: liaisons || [], interventions: Array.isArray(interventions) ? interventions : [] };
  for (const c of contrats) {
    if (!c || estTermine(c, auj)) continue;
    const objet = `Contrat ${texte(c.client_nom) || "client non renseigné"}${texte(c.adresse) ? ` — ${texte(c.adresse)}` : ""}`;
    const ech = echeanceContrat(c, auj);
    if (ech.etat === "a_reconduire") out.push(relance({ id: `reconduction-${c.id}`, categorie: "contrat_reconduction", niveau: "a_faire", page: PAGE_CONTRATS, echeance: ech.date, objet, texte: ech.texte }));
    else if (ech.etat === "non_renseignee") out.push(relance({ id: `reconduction-${c.id}`, categorie: "contrat_reconduction", niveau: "a_completer", page: PAGE_CONTRATS, objet, texte: ech.texte }));
    // Sans historique d'interventions lisible, la prochaine visite partirait à tort du début du contrat.
    if (interventions === null || parc === null) continue;
    const v = prochaineVisite(c, contexte, auj);
    const base = { id: `entretien-${c.id}`, categorie: "entretien", page: PAGE_CONTRATS, objet };
    if (v.etat === "due") out.push(relance({ ...base, niveau: "en_retard", echeance: v.date, texte: v.texte }));
    else if (v.etat === "a_venir" && dansFenetre(v.date, PREAVIS_ENTRETIEN_MOIS, auj)) out.push(relance({ ...base, niveau: "a_faire", echeance: v.date, texte: `Entretien à planifier : ${v.texte}` }));
    else if (["periodicite_inconnue", "date_inconnue", "aucun_equipement"].includes(v.etat)) out.push(relance({ ...base, niveau: "a_completer", texte: v.texte }));
  }
  if ((interventions === null || parc === null) && contrats.length) {
    out.push(lectureImpossible("entretien", PAGE_CONTRATS, "Entretiens des contrats (parc ou interventions illisibles)", erreurs.interventions || erreurs.parc));
  }
  return out;
}

// ─── Habilitations ──────────────────────────────────────────────────────────
function relancesHabilitations(habilitations, ressources, auj, erreurs) {
  if (habilitations === null) return [lectureImpossible("habilitation", PAGE_HABILITATIONS, "Habilitations", erreurs.habilitations)];
  const nom = (id) => {
    const r = (Array.isArray(ressources) ? ressources : []).find((x) => String(x?.id) === String(id));
    return r ? texte(r.nom_planning) || texte(r.nom) || "collaborateur sans nom" : "collaborateur non retrouvé";
  };
  const out = [];
  const actives = habilitations.filter((h) => h && estActive(h));
  for (const h of actives) {
    const e = etatHabilitation(h, auj);
    const base = { id: `habilitation-${h.id}`, categorie: "habilitation", page: PAGE_HABILITATIONS, objet: `${nom(h.resource_id)} — ${libelleHabilitation(h)}` };
    if (e.code === "expiree") out.push(relance({ ...base, niveau: "en_retard", echeance: e.fin, texte: e.texte }));
    else if (e.code === "echeance") out.push(relance({ ...base, niveau: "a_faire", echeance: e.fin, texte: e.texte }));
    else if (e.code === "date_inconnue" || e.code === "inconnu") out.push(relance({ ...base, niveau: "a_completer", texte: e.texte }));
  }
  if (!actives.some((h) => h.type === TYPE_FLUIDES)) {
    out.push(relance({ id: "habilitation-aucune-aptitude", categorie: "habilitation", niveau: "a_completer", page: PAGE_HABILITATIONS,
      objet: "Attestations d'aptitude fluides", texte: "Aucune attestation d'aptitude fluides enregistrée : aucune échéance à suivre, et aucune mise en service ne peut être signée." }));
  }
  return out;
}

// ─── Outillage fluides (module Matériel) ────────────────────────────────────
function relancesOutillage(outillage, auj, erreurs) {
  if (outillage === null) return [lectureImpossible("etalonnage", PAGE_OUTILLAGE, "Outillage fluides", erreurs.outillage)];
  const out = [];
  for (const s of syntheseOutillage(outillage, auj)) {
    const o = s.outil;
    const objet = `${[texte(o.code), texte(o.nom)].filter(Boolean).join(" ") || "outil sans nom"}${s.type ? ` (${s.type})` : ""}`;
    const base = { id: `etalonnage-${o.id}`, categorie: "etalonnage", page: PAGE_OUTILLAGE, objet };
    const t = `${s.libelle[0].toUpperCase()}${s.libelle.slice(1)}`;
    if (s.etat === "expire") out.push(relance({ ...base, niveau: "en_retard", echeance: s.echeance, texte: t }));
    else if (s.etat === "bientot") out.push(relance({ ...base, niveau: "a_faire", echeance: s.echeance, texte: t }));
    // Date d'étalonnage manquante : à compléter seulement si l'outil a une périodicité
    // (détecteur : 12 mois par défaut, ou périodicité saisie) ; un outil sans
    // étalonnage périodique (pompe à vide…) n'a pas d'échéance à suivre.
    else if (s.etat === "date_a_verifier" || (s.etat === "date_inconnue" && s.periodicite)) out.push(relance({ ...base, niveau: "a_completer", texte: t }));
  }
  if (!outillage.some(estDetecteur)) {
    out.push(relance({ id: "etalonnage-aucun-detecteur", categorie: "etalonnage", niveau: "a_completer", page: PAGE_OUTILLAGE,
      objet: "Détecteur de fuites", texte: "Aucun détecteur de fuites enregistré dans l'outillage fluides : aucun étalonnage à suivre, et aucune mise en service ne peut être signée." }));
  }
  return out;
}

// ─── Coffre administratif ───────────────────────────────────────────────────
function relancesCoffre(documents, auj, erreurs) {
  if (documents === null) return [lectureImpossible("coffre", PAGE_COFFRE, "Coffre administratif", erreurs.documents)];
  const syn = syntheseCoffre(documents, auj);
  const niveau = { expire: "en_retard", echeance_proche: "a_faire", date_inconnue: "a_completer" };
  const out = syn.alertes.map((a) => relance({ id: `coffre-${a.document.id}`, categorie: "coffre", niveau: niveau[a.etat], page: PAGE_COFFRE,
    echeance: a.etat === "date_inconnue" ? null : a.fin, objet: libelleDocument(a.document), texte: a.texte }));
  if (syn.attestation.aucuneDansLeCoffre) {
    out.push(relance({ id: "coffre-aucune-attestation", categorie: "coffre", niveau: "a_completer", page: PAGE_COFFRE,
      objet: "Attestation de capacité", texte: "Aucune attestation de capacité dans le coffre : échéance non calculable, et aucune mise en service ne peut être signée." }));
  }
  return out;
}

/**
 * Toutes les relances visibles, les plus urgentes d'abord.
 * `sources` : { parc, interventions, attestations, contrats, liaisons, habilitations, ressources, outillage, documents }
 *   - absente (undefined) : rubrique non montrée (page non autorisée) ;
 *   - null : lecture en échec → relance « lecture impossible » ;
 *   - tableau : lignes lues.
 * `pages` : { [idPage]: true } — rubriques autorisées pour l'utilisateur
 *   (le parc est toujours montré : le tableau vit sur la page Parc).
 * `erreurs` : messages de lecture, par source (facultatif).
 */
export function relancesEnergie({ aujourdhui, sources = {}, pages = {}, erreurs = {} } = {}) {
  const auj = jour(aujourdhui);
  const s = sources || {};
  const ok = (p) => !!(pages && pages[p]);
  let out = [];
  if (s.parc !== undefined) out = out.concat(relancesParc(s.parc, s.interventions === undefined ? [] : s.interventions, auj, erreurs));
  if (ok(PAGE_INTERVENTIONS) && s.interventions !== undefined) out = out.concat(relancesInterventions(s.interventions, s.parc, erreurs));
  if (ok(PAGE_INTERVENTIONS) && s.interventions !== undefined && s.attestations !== undefined) out = out.concat(relancesAttestations(s.interventions, s.attestations, s.parc, auj, erreurs));
  if (ok(PAGE_CONTRATS) && s.contrats !== undefined) out = out.concat(relancesContrats(s.contrats, s.liaisons === undefined ? [] : s.liaisons, s.parc === undefined ? [] : s.parc, s.interventions === undefined ? [] : s.interventions, auj, erreurs));
  if (ok(PAGE_HABILITATIONS) && s.habilitations !== undefined) out = out.concat(relancesHabilitations(s.habilitations, s.ressources, auj, erreurs));
  if (ok(PAGE_OUTILLAGE) && s.outillage !== undefined) out = out.concat(relancesOutillage(s.outillage, auj, erreurs));
  if (ok(PAGE_COFFRE) && s.documents !== undefined) out = out.concat(relancesCoffre(s.documents, auj, erreurs));
  return trierRelances(out);
}

/** Tri : lecture impossible, en retard, à faire, à compléter ; puis échéance la plus proche ; puis rubrique. */
export function trierRelances(liste) {
  return (Array.isArray(liste) ? liste : []).slice().sort((a, b) =>
    (NIVEAUX[a.niveau].rang - NIVEAUX[b.niveau].rang)
    || String(a.echeance || "9999").localeCompare(String(b.echeance || "9999"))
    || a.categorieLabel.localeCompare(b.categorieLabel, "fr")
    || String(a.objet).localeCompare(String(b.objet), "fr"));
}

/** Nombre de relances par niveau → { lecture_impossible, en_retard, a_faire, a_completer, total }. */
export function compterRelances(liste) {
  const c = { lecture_impossible: 0, en_retard: 0, a_faire: 0, a_completer: 0, total: 0 };
  for (const r of Array.isArray(liste) ? liste : []) { c[r.niveau] += 1; c.total += 1; }
  return c;
}

/** Phrase de synthèse du tableau. */
export function texteSynthese(liste) {
  const c = compterRelances(liste);
  if (!c.total) return "Rien à faire : aucune échéance en retard ou à venir, aucune information à compléter.";
  const p = (n, s, pl) => `${n} ${n > 1 ? pl : s}`;
  return [
    c.lecture_impossible && p(c.lecture_impossible, "rubrique illisible", "rubriques illisibles"),
    c.en_retard && p(c.en_retard, "en retard", "en retard"),
    c.a_faire && p(c.a_faire, "à faire", "à faire"),
    c.a_completer && p(c.a_completer, "information à compléter", "informations à compléter"),
  ].filter(Boolean).join(" · ");
}
