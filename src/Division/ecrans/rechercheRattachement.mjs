// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — écran de recherche « Bien ou opération » (projet
// plan-decoupe-premiers-retours, tâche 3, demande de François du 17/12/2026 :
// la liste déroulante de 123 biens et 41 opérations était trop longue).
//
// Recherche à chaque frappe (référence, adresse, ville, nom de l'opération ;
// sans accents ni casse), filtres combinables (type, conseiller / chargé
// d'affaires, ville, avis du bien, « avec une étude »), compteurs par valeur,
// cartes de résultat et « Études récentes ».
//
// Données reçues en paramètre (aucune requête ici) : les biens lus par
// listerBiensPourPlan, les opérations lues par chargerOperations, les études
// non archivées (division_etudes) et les liens opération → bien
// (operations.invest_bien_id). Le nombre d'études suit le passage bien →
// opération comme la liste des études (ciblesEtudes) : l'étude d'un bien se
// compte aussi sur l'opération qui en est issue.
//
// Une impossibilité reste visible : un champ vide s'affiche « non renseigné »,
// des études illisibles donnent un nombre inconnu (null), jamais 0.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord.
// Façade navigateur : rechercheRattachement.js. Couvert par
// scripts/verif-plan-recherche.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { libelleBien, adresseBien } from "../visite/repriseVisite.mjs";
import { AVIS_BIEN, avisDuBien } from "../../Invest/statutBien.mjs";
import { valeurRattachement, rattachementDeLEtude, libelleRattachement, ciblesEtudes } from "./rattachementEtude.mjs";

export const NON_RENSEIGNE = "Non renseigné";
export const VIDE_AFFICHE = "non renseigné";
export const TYPES_RECHERCHE = Object.freeze([
  Object.freeze({ cle: "tous", libelle: "Tous" }),
  Object.freeze({ cle: "bien", libelle: "Biens Invest" }),
  Object.freeze({ cle: "operation", libelle: "Opérations Réno" }),
]);
export const AVIS_RECHERCHE = AVIS_BIEN;
/** Ton d'état (couleursPlan) de chaque avis : affichage seulement. */
export const TON_AVIS = Object.freeze({ "À qualifier": "inconnu", "Intéressant": "succes", "À négocier": "reserve", "Pas intéressant": "bloquant" });
export const FILTRES_VIDES = Object.freeze({ recherche: "", type: "tous", personne: null, ville: null, avis: null, avecEtude: false });

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
/** Texte comparable : minuscules, sans accents, espaces réduits. */
export const normaliser = (v) => texte(v).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’`]/g, "'").replace(/\s+/g, " ");
const ouNonRenseigne = (v) => texte(v) || NON_RENSEIGNE;

/** Ville d'une adresse libre (« 3 rue X, 49125 Briollay » → « Briollay ») ; "" si on ne la lit pas. */
export function villeDeAdresse(adresse) {
  const m = /\b\d{5}\s+([^,\d][^,]*?)\s*$/.exec(texte(adresse));
  return m ? m[1].trim() : "";
}

/** Nombre d'études par rattachement « type:id » (études non archivées), en suivant bien ↔ opération. */
function compteurEtudes(etudes, liens) {
  const parCle = new Map();
  for (const e of Array.isArray(etudes) ? etudes : []) {
    if (!e || e.archivee_le) continue;
    const r = rattachementDeLEtude(e);
    if (r) parCle.set(`${r.type}:${r.id}`, (parCle.get(`${r.type}:${r.id}`) || 0) + 1);
  }
  const bienDeOp = new Map(), opsDuBien = new Map();
  for (const l of Array.isArray(liens) ? liens : []) {
    if (!l?.id || !texte(l.invest_bien_id)) continue;
    bienDeOp.set(String(l.id), texte(l.invest_bien_id));
    opsDuBien.set(texte(l.invest_bien_id), [...(opsDuBien.get(texte(l.invest_bien_id)) || []), String(l.id)]);
  }
  return (type, id) => {
    const lien = type === "operation" ? { bienDeLOperation: bienDeOp.get(String(id)) || null } : { operationsDuBien: opsDuBien.get(String(id)) || [] };
    const { bienIds, operationIds } = ciblesEtudes({ type, id: String(id) }, lien);
    return bienIds.reduce((n, b) => n + (parCle.get(`bien:${b}`) || 0), 0) + operationIds.reduce((n, o) => n + (parCle.get(`operation:${o}`) || 0), 0);
  };
}

/**
 * Éléments de l'écran (biens et opérations non archivés), triés par titre.
 * etudes === null (études illisibles) → nbEtudes null (« études non lues »).
 */
export function elementsRecherche({ biens = [], operations = [], etudes = [], liens = [] } = {}) {
  const compter = etudes === null ? () => null : compteurEtudes(etudes, liens);
  const b = (Array.isArray(biens) ? biens : []).filter((x) => x?.id && !x.archive_le).map((x) => ({
    valeur: valeurRattachement("bien", x.id), type: "bien", id: String(x.id),
    titre: libelleBien(x), adresse: adresseBien(x), ville: texte(x.ville),
    avis: avisDuBien(x.statut), personne: texte(x.conseiller_profero), rolePersonne: "Conseiller",
    nbEtudes: compter("bien", x.id),
    cherche: normaliser([x.reference_interne, x.adresse, x.code_postal, x.ville].map(texte).join(" ")),
  }));
  const o = (Array.isArray(operations) ? operations : []).filter((x) => x?.id && !x.archive_le).map((x) => ({
    valeur: valeurRattachement("operation", x.id), type: "operation", id: String(x.id),
    titre: texte(x.nom) || "Opération sans nom", adresse: texte(x.adresse), ville: villeDeAdresse(x.adresse),
    avis: null, personne: texte(x.charge_affaires_nom), rolePersonne: "Chargé d'affaires",
    nbEtudes: compter("operation", x.id),
    cherche: normaliser([x.nom, x.adresse].map(texte).join(" ")),
  }));
  return [...b, ...o].sort((x, y) => x.titre.localeCompare(y.titre, "fr") || x.type.localeCompare(y.type));
}

// Chaque filtre, testé seul (pour les compteurs : un filtre ne compte pas contre lui-même).
const TESTS = {
  recherche: (e, f) => normaliser(f.recherche).split(" ").filter(Boolean).every((m) => e.cherche.includes(m)),
  type: (e, f) => !f.type || f.type === "tous" || e.type === f.type,
  personne: (e, f) => !f.personne || ouNonRenseigne(e.personne) === f.personne,
  ville: (e, f) => !f.ville || ouNonRenseigne(e.ville) === f.ville,
  avis: (e, f) => !f.avis || e.avis === f.avis,
  avecEtude: (e, f) => !f.avecEtude || (e.nbEtudes || 0) > 0,
};
const passe = (e, f, sauf = null) => Object.keys(TESTS).every((k) => k === sauf || TESTS[k](e, f));

/** Éléments qui passent tous les filtres. */
export function filtrerElements(elements, filtres = FILTRES_VIDES) {
  const f = { ...FILTRES_VIDES, ...(filtres || {}) };
  return (Array.isArray(elements) ? elements : []).filter((e) => passe(e, f));
}

/** Valeurs proposées d'un filtre, avec leur nombre (les autres filtres appliqués) ; « Non renseigné » en dernier. */
function valeursAvecNombre(elements, f, cle, lire) {
  const n = new Map();
  for (const e of elements) if (passe(e, f, cle)) { const v = lire(e); if (v !== null) n.set(v, (n.get(v) || 0) + 1); }
  if (f[cle] && !n.has(f[cle])) n.set(f[cle], 0); // la valeur choisie reste visible (et effaçable) même à 0
  return [...n.entries()].map(([valeur, nombre]) => ({ valeur, nombre }))
    .sort((a, b) => (a.valeur === NON_RENSEIGNE) - (b.valeur === NON_RENSEIGNE) || a.valeur.localeCompare(b.valeur, "fr"));
}

/** Options des filtres : { types, personnes, villes, avis, avecEtude } avec leurs nombres. */
export function optionsFiltres(elements, filtres = FILTRES_VIDES) {
  const f = { ...FILTRES_VIDES, ...(filtres || {}) };
  const l = Array.isArray(elements) ? elements : [];
  const nbType = (t) => l.filter((e) => passe(e, f, "type") && (t === "tous" || e.type === t)).length;
  return {
    types: TYPES_RECHERCHE.map((t) => ({ ...t, nombre: nbType(t.cle) })),
    personnes: valeursAvecNombre(l, f, "personne", (e) => ouNonRenseigne(e.personne)),
    villes: valeursAvecNombre(l, f, "ville", (e) => ouNonRenseigne(e.ville)),
    avis: AVIS_RECHERCHE.map((a) => ({ valeur: a, nombre: l.filter((e) => passe(e, f, "avis") && e.avis === a).length })),
    avecEtude: l.filter((e) => passe(e, f, "avecEtude") && (e.nbEtudes || 0) > 0).length,
  };
}

/** Au moins un filtre ou une recherche en cours ? */
export function filtresActifs(filtres = FILTRES_VIDES) {
  const f = { ...FILTRES_VIDES, ...(filtres || {}) };
  return !!(texte(f.recherche) || (f.type && f.type !== "tous") || f.personne || f.ville || f.avis || f.avecEtude);
}

/** « 1 résultat », « 12 résultats », « Aucun résultat ». */
export const compteurResultats = (n) => (n === 0 ? "Aucun résultat" : n === 1 ? "1 résultat" : `${n} résultats`);

/** Message quand rien ne passe : « Aucun résultat pour « … » avec ces filtres ». */
export function messageAucunResultat(filtres = FILTRES_VIDES) {
  const f = { ...FILTRES_VIDES, ...(filtres || {}) };
  const q = texte(f.recherche);
  const autres = filtresActifs({ ...f, recherche: "" });
  if (q) return `Aucun résultat pour « ${q} »${autres ? " avec ces filtres" : ""}`;
  return autres ? "Aucun résultat avec ces filtres" : "Aucun bien ni opération à afficher";
}

/** Texte d'une valeur de carte : vide → « non renseigné », jamais vide. */
export const afficherChamp = (v) => texte(v) || VIDE_AFFICHE;

/** Nombre d'études d'une carte : « aucune étude », « 1 étude », « 3 études », inconnu → « études non lues ». */
export function libelleNbEtudes(n) {
  if (n === null || n === undefined) return "études non lues";
  return n === 0 ? "aucune étude" : n === 1 ? "1 étude" : `${n} études`;
}

/**
 * Études récentes : les dernières études non archivées, par date de mise à jour
 * (sinon de création), avec le libellé de leur bien ou opération.
 */
export function etudesRecentes(etudes, listes = {}, max = 5) {
  const date = (e) => texte(e?.updated_at) || texte(e?.created_at);
  return (Array.isArray(etudes) ? etudes : []).filter((e) => e?.id && !e.archivee_le)
    .sort((a, b) => date(b).localeCompare(date(a))).slice(0, Math.max(0, max))
    .map((e) => ({ etude: e, date: date(e), rattachement: rattachementDeLEtude(e), libelle: libelleRattachement(rattachementDeLEtude(e), listes) }));
}
