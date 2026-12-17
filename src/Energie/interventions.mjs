// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/interventions.mjs — interventions sur le parc d'équipements clim
// (projet Pôle Énergie, tâche 1.3a ; docs/projets/pole-energie.md, étape 1 ;
// plan de lancement de François, partie 2, « Interventions »).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// dates arrivent en paramètre (« AAAA-MM-JJ ») ; la date du jour est fournie
// par l'appelant. Façade front : interventions.js.
//
// Règle de François (17/12/2026) : une intervention saisie (par un technicien
// ou au bureau) est validée par le bureau. Tant qu'elle est « saisie », elle
// n'entre PAS dans les cumuls de fluide ni dans le calcul du prochain contrôle
// d'étanchéité, et elle est signalée « en attente de validation ». Une
// intervention rejetée n'entre nulle part.
//
// Invariant « une impossibilité doit rester visible » : un poids non saisi
// vaut null (« non renseigné »), jamais 0 ; il est compté à part dans les
// cumuls ; un fluide absent est regroupé sous « fluide non renseigné ».
// ─────────────────────────────────────────────────────────────────────────────
import { syntheseEquipement, lireNombre, lireDate, dateFr, nombreFr, normaliserFluide, NON_RENSEIGNE } from "./parcEquipements.mjs";

export const TYPES_INTERVENTION = Object.freeze([
  Object.freeze({ id: "mise_en_service", label: "Mise en service" }),
  Object.freeze({ id: "entretien", label: "Entretien" }),
  Object.freeze({ id: "controle_etancheite", label: "Contrôle d'étanchéité" }),
  Object.freeze({ id: "depannage", label: "Dépannage" }),
  Object.freeze({ id: "recuperation", label: "Récupération de fluide" }),
]);
export const STATUTS_INTERVENTION = Object.freeze(["saisie", "validee", "rejetee"]);
export const RESULTATS_ETANCHEITE = Object.freeze([
  Object.freeze({ id: "ok", label: "OK, aucune fuite" }),
  Object.freeze({ id: "fuite", label: "Fuite détectée" }),
]);
export const EN_ATTENTE = "En attente de validation par le bureau";
export const FLUIDE_NON_RENSEIGNE = "fluide non renseigné";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);

export function libelleTypeIntervention(id) {
  return TYPES_INTERVENTION.find((t) => t.id === id)?.label || NON_RENSEIGNE;
}

/** Statut affiché : « En attente de validation… », « Validée par X le … », « Rejetée par X le … : motif ». */
export function libelleStatut(i) {
  if (i?.statut === "validee") {
    const le = dateFr(texte(i.validee_le).slice(0, 10));
    return `Validée${texte(i.validee_par) ? ` par ${texte(i.validee_par)}` : ""}${le ? ` le ${le}` : ""}`;
  }
  if (i?.statut === "rejetee") {
    const le = dateFr(texte(i.rejetee_le).slice(0, 10));
    return `Rejetée${texte(i.rejetee_par) ? ` par ${texte(i.rejetee_par)}` : ""}${le ? ` le ${le}` : ""}${texte(i.motif_rejet) ? ` : ${texte(i.motif_rejet)}` : ""}`;
  }
  return EN_ATTENTE;
}

export const estValidee = (i) => i?.statut === "validee";
export const estEnAttente = (i) => i?.statut === "saisie";
/** Seule une intervention « saisie » se modifie, se valide ou se rejette (la base le refuse aussi). */
export const estModifiable = estEnAttente;

/** Tri : la plus récente d'abord (date d'intervention, puis heure de saisie). */
function plusRecenteDabord(a, b) {
  const da = jour(a?.date_intervention) || ""; const db = jour(b?.date_intervention) || "";
  if (da !== db) return da < db ? 1 : -1;
  const ca = texte(a?.created_at); const cb = texte(b?.created_at);
  return ca === cb ? 0 : ca < cb ? 1 : -1;
}

/**
 * Historique d'un équipement, le plus récent d'abord ; chaque ligne porte
 * `enAttente` (non validée) et `statutTexte`.
 */
export function historiqueEquipement(interventions, equipementId) {
  const id = texte(equipementId);
  return (Array.isArray(interventions) ? interventions : [])
    .filter((i) => id && texte(i?.equipement_id) === id)
    .sort(plusRecenteDabord)
    .map((i) => ({ ...i, enAttente: estEnAttente(i), statutTexte: libelleStatut(i) }));
}

/**
 * Dernier contrôle d'étanchéité d'un équipement.
 * → { valide: intervention | null, enAttente: [contrôles saisis non validés, plus récent d'abord], texte }
 * Seul un contrôle VALIDÉ compte ; un contrôle en attente est signalé à part.
 */
export function dernierControleEtancheite(interventions, equipementId) {
  const controles = historiqueEquipement(interventions, equipementId).filter((i) => i.type === "controle_etancheite");
  const valide = controles.find(estValidee) || null;
  const enAttente = controles.filter(estEnAttente);
  let t = valide
    ? `Dernier contrôle le ${dateFr(jour(valide.date_intervention))} : ${valide.resultat_etancheite === "fuite"
      ? `fuite détectée${texte(valide.localisation_fuite) ? ` (${texte(valide.localisation_fuite)})` : ""}`
      : "aucune fuite"}`
    : "Aucun contrôle d'étanchéité validé";
  if (enAttente.length) t += ` — contrôle du ${dateFr(jour(enAttente[0].date_intervention))} ${EN_ATTENTE.toLowerCase()}`;
  return { valide, enAttente, texte: t };
}

/** { id d'équipement: date du dernier contrôle d'étanchéité VALIDÉ } (base du prochain contrôle). */
export function datesDernierControleValide(interventions) {
  const out = {};
  for (const i of Array.isArray(interventions) ? interventions : []) {
    if (i?.type !== "controle_etancheite" || !estValidee(i)) continue;
    const d = jour(i.date_intervention); const id = texte(i.equipement_id);
    if (!d || !id) continue;
    if (!out[id] || d > out[id]) out[id] = d;
  }
  return out;
}

/**
 * Prochain contrôle d'étanchéité dû d'un équipement : à partir du dernier
 * contrôle VALIDÉ, sinon de la mise en service (prochainControle de
 * parcEquipements.mjs, par syntheseEquipement : même calcul que la page Parc).
 * → { ...controle, base: "dernier_controle" | "mise_en_service", dernier, attente }
 */
export function prochainControleEquipement(equipement, interventions, aujourdhui, liste = []) {
  const dates = datesDernierControleValide(interventions);
  const syn = syntheseEquipement(equipement, aujourdhui, liste, { datesDernierControle: dates });
  const dernier = dernierControleEtancheite(interventions, equipement?.id);
  return {
    ...syn.controle,
    base: dates[texte(equipement?.id)] ? "dernier_controle" : "mise_en_service",
    dernier,
    attente: dernier.enAttente.length > 0,
  };
}

/**
 * Cumul des kg chargés et récupérés par fluide (base du registre, tâche 3.5).
 * Seules les interventions VALIDÉES comptent ; `du` / `au` (facultatifs,
 * « AAAA-MM-JJ », inclus) bornent la période. Les poids non saisis ne valent
 * pas 0 : ils sont comptés dans `sansPoids`.
 * → { fluides: [{ fluide, kgCharges, kgRecuperes, nbInterventions, sansPoids }], enAttente: nombre }
 */
export function cumulsParFluide(interventions, { du = null, au = null } = {}) {
  const parFluide = new Map();
  let enAttente = 0;
  const debut = jour(du); const fin = jour(au);
  for (const i of Array.isArray(interventions) ? interventions : []) {
    const d = jour(i?.date_intervention);
    if ((debut && (!d || d < debut)) || (fin && (!d || d > fin))) continue;
    if (estEnAttente(i)) { enAttente += 1; continue; }
    if (!estValidee(i)) continue;
    const charges = lireNombre(i.kg_charges); const recuperes = lireNombre(i.kg_recuperes);
    if (charges === null && recuperes === null) continue;   // intervention sans fluide manipulé
    const cle = normaliserFluide(i.fluide) || FLUIDE_NON_RENSEIGNE;
    const c = parFluide.get(cle) || { fluide: cle, kgCharges: 0, kgRecuperes: 0, nbInterventions: 0, sansPoids: 0 };
    c.kgCharges = Math.round((c.kgCharges + (charges || 0)) * 1000) / 1000;
    c.kgRecuperes = Math.round((c.kgRecuperes + (recuperes || 0)) * 1000) / 1000;
    c.nbInterventions += 1;
    parFluide.set(cle, c);
  }
  // une intervention de charge ou de récupération validée sans poids : signalée, jamais 0
  for (const i of Array.isArray(interventions) ? interventions : []) {
    const d = jour(i?.date_intervention);
    if ((debut && (!d || d < debut)) || (fin && (!d || d > fin))) continue;
    if (!estValidee(i) || i.type !== "recuperation") continue;
    if (lireNombre(i.kg_recuperes) !== null) continue;
    const cle = normaliserFluide(i.fluide) || FLUIDE_NON_RENSEIGNE;
    const c = parFluide.get(cle) || { fluide: cle, kgCharges: 0, kgRecuperes: 0, nbInterventions: 0, sansPoids: 0 };
    c.sansPoids += 1;
    parFluide.set(cle, c);
  }
  const fluides = [...parFluide.values()].sort((a, b) => a.fluide.localeCompare(b.fluide, "fr"));
  return { fluides, enAttente };
}

/** « 1,5 kg » ou « non renseigné ». */
export function kgTexte(v) {
  const n = lireNombre(v);
  return n === null ? NON_RENSEIGNE : `${nombreFr(n)} kg`;
}

// ─── Saisie (formulaire) ↔ ligne de la table energie_interventions ──────────
/** Saisie vide pour un équipement (fluide et chantier repris de l'équipement). */
export function interventionVide(equipement = null, aujourdhui = "") {
  return {
    equipement_id: texte(equipement?.id),
    chantier_id: texte(equipement?.chantier_id),
    type: "entretien",
    date_intervention: jour(aujourdhui) || "",
    technicien_nom: "",
    technicien_attestation: "",
    fluide: texte(equipement?.fluide),
    kg_charges: "",
    kg_recuperes: "",
    resultat_etancheite: "",
    localisation_fuite: "",
    observations: "",
    numero_bsff: "",
    photos: "",
    mesures: "",
  };
}

/** Ligne lue en base → saisie (tout en texte ; photos une référence par ligne ; mesures en texte libre « clé : valeur »). */
export function depuisLigne(l = {}) {
  const v = interventionVide();
  for (const k of Object.keys(v)) {
    if (k === "photos" || k === "mesures") continue;
    v[k] = l?.[k] === null || l?.[k] === undefined ? "" : String(l[k]);
  }
  v.date_intervention = v.date_intervention.slice(0, 10);
  v.photos = (Array.isArray(l?.photos) ? l.photos : []).map((p) => texte(typeof p === "object" && p ? p.reference || p.chemin : p)).filter(Boolean).join("\n");
  v.mesures = mesuresVersTexte(l?.mesures);
  return v;
}

/** { a: 1, b: { c: 2 } } → « a : 1 \n b.c : 2 » (lecture et saisie simple des mesures). */
export function mesuresVersTexte(m, prefixe = "") {
  if (!m || typeof m !== "object" || Array.isArray(m)) return "";
  const lignes = [];
  for (const [k, val] of Object.entries(m)) {
    const cle = prefixe ? `${prefixe}.${k}` : k;
    if (val && typeof val === "object" && !Array.isArray(val)) {
      const sous = mesuresVersTexte(val, cle);
      if (sous) lignes.push(sous);
    } else if (texte(val) !== "") lignes.push(`${cle} : ${texte(val)}`);
  }
  return lignes.join("\n");
}

/** « clé : valeur » par ligne → objet (valeurs numériques en nombre). Lignes sans « : » → observations_mesures. */
export function texteVersMesures(t) {
  const out = {};
  const libres = [];
  for (const brut of texte(t).split("\n")) {
    const ligne = brut.trim();
    if (!ligne) continue;
    const p = ligne.indexOf(":");
    if (p <= 0) { libres.push(ligne); continue; }
    const cle = ligne.slice(0, p).trim(); const val = ligne.slice(p + 1).trim();
    if (!cle || !val) continue;
    const n = lireNombre(val);
    out[cle] = n === null ? val : n;
  }
  if (libres.length) out.notes = libres.join(" ; ");
  return out;
}

/** Saisie → colonnes à écrire (nombres ou null ; vide → null ; aucun 0 inventé). Le statut n'est jamais écrit ici. */
export function versLigne(s = {}) {
  const t = (k) => texte(s[k]) || null;
  const resultat = RESULTATS_ETANCHEITE.some((r) => r.id === s.resultat_etancheite) ? s.resultat_etancheite : null;
  return {
    equipement_id: t("equipement_id"),
    chantier_id: t("chantier_id"),
    type: TYPES_INTERVENTION.some((x) => x.id === s.type) ? s.type : null,
    date_intervention: jour(s.date_intervention),
    technicien_nom: t("technicien_nom"),
    technicien_attestation: t("technicien_attestation"),
    fluide: t("fluide"),
    kg_charges: lireNombre(s.kg_charges),
    kg_recuperes: lireNombre(s.kg_recuperes),
    resultat_etancheite: resultat,
    localisation_fuite: resultat === "fuite" ? t("localisation_fuite") : null,
    mesures: texteVersMesures(s.mesures),
    observations: t("observations"),
    numero_bsff: t("numero_bsff"),
    photos: texte(s.photos).split("\n").map((x) => x.trim()).filter(Boolean),
  };
}

/** Ce qui empêche d'enregistrer (liste vide = enregistrable). */
export function erreursSaisie(s = {}) {
  const e = [];
  if (!texte(s.equipement_id)) e.push("équipement");
  if (!TYPES_INTERVENTION.some((x) => x.id === s.type)) e.push("type d'intervention");
  if (!lireDate(s.date_intervention)) e.push("date de l'intervention");
  for (const [k, lib] of [["kg_charges", "kg chargés"], ["kg_recuperes", "kg récupérés"]]) {
    const v = texte(s[k]);
    if (v && (lireNombre(v) === null || lireNombre(v) < 0)) e.push(`${lib} (nombre de kg, 0 ou plus)`);
  }
  if (s.type === "controle_etancheite" && !RESULTATS_ETANCHEITE.some((r) => r.id === s.resultat_etancheite)) e.push("résultat du contrôle d'étanchéité");
  if (s.resultat_etancheite === "fuite" && !texte(s.localisation_fuite)) e.push("localisation de la fuite");
  if (s.type === "recuperation" && !texte(s.kg_recuperes)) e.push("kg récupérés (une récupération se pèse)");
  return e;
}

// ─── Liste (page « Interventions ») ─────────────────────────────────────────
/**
 * Filtre la liste, la plus récente d'abord. `aValider` : seulement les
 * interventions saisies non validées ; `type` : un type ; `equipementId`.
 */
export function filtrerInterventions(liste, { aValider = false, type = "", equipementId = "" } = {}) {
  return (Array.isArray(liste) ? liste : [])
    .filter((i) => (!aValider || estEnAttente(i)) && (!type || i?.type === type) && (!equipementId || texte(i?.equipement_id) === texte(equipementId)))
    .sort(plusRecenteDabord);
}

/** Nombre d'interventions en attente de validation. */
export function nombreAValider(liste) {
  return (Array.isArray(liste) ? liste : []).filter(estEnAttente).length;
}

/** Motif de rejet acceptable (texte non vide). */
export function motifRejetValide(motif) {
  return texte(motif).length > 0;
}

/** Libellé court d'un équipement pour les listes : « Client — Marque Modèle (Unité extérieure) ». */
export function libelleEquipement(e) {
  if (!e) return "équipement introuvable";
  const modele = [e.marque, e.modele].filter((x) => texte(x)).join(" ");
  const type = { interieure: "unité intérieure", exterieure: "unité extérieure", monobloc: "monobloc" }[e.type_unite] || "";
  return `${texte(e.client_nom) || NON_RENSEIGNE} — ${modele || "modèle non renseigné"}${type ? ` (${type}${texte(e.numero_serie) ? `, n° ${texte(e.numero_serie)}` : ""})` : ""}`;
}
