// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/parcEquipements.mjs — règles du parc d'équipements clim
// (projet Pôle Énergie, tâche 1.1 ; docs/projets/pole-energie.md, étape 1 ;
// plan de lancement de François, partie 2 « Parc d'équipements » et étape 8
// « Contrôle d'étanchéité selon la charge »).
//
// Module pur : aucun import, aucun accès Supabase, aucune horloge, aucun effet
// de bord. Les dates arrivent en paramètre (« AAAA-MM-JJ ») ; la date du jour
// est fournie par l'appelant. Façade front : parcEquipements.js.
//
// Invariant « une impossibilité doit rester visible » : un fluide inconnu ou
// une charge non renseignée donnent « t éq. CO₂ non calculable », jamais 0 ni
// « aucun contrôle ». Une date manquante donne un état explicite, jamais une
// date inventée.
// ─────────────────────────────────────────────────────────────────────────────

// ─── PRP (pouvoir de réchauffement planétaire) des fluides courants ─────────
// Source : règlement (UE) n° 517/2014 relatif aux gaz à effet de serre fluorés
// (« F-Gas »), annexe I (substances pures : HFC-32 = 675, HFC-134a = 1 430…),
// annexe II (HFO-1234yf = 4), annexe IV (propane R290 = 3, CO₂ R744 = 1) et
// méthode de calcul des mélanges de l'annexe IV (PRP = somme des PRP des
// composants pondérés par leur part en masse). Ce sont les valeurs à 100 ans
// du 4e rapport du GIEC, celles du plan de lancement (« 1 kg de R32 =
// 0,675 t »). Le règlement (UE) 2024/573, qui remplace le 517/2014, publie des
// valeurs mises à jour : à confirmer avec l'organisme agréé avant d'en changer
// (une seule table ici, rien d'autre à modifier).
export const PRP_FLUIDES = Object.freeze({
  R32: 675,       // HFC-32 (annexe I)
  R410A: 2088,    // R32 50 % + R125 50 % (mélange, annexe I / IV)
  R407C: 1774,    // R32 23 % + R125 25 % + R134a 52 %
  R134A: 1430,    // HFC-134a (annexe I)
  R404A: 3922,    // R125 44 % + R143a 52 % + R134a 4 %
  R454B: 466,     // R32 68,9 % + R1234yf 31,1 %
  R452B: 698,     // R32 67 % + R125 7 % + R1234yf 26 %
  R1234YF: 4,     // HFO-1234yf (annexe II)
  R290: 3,        // propane (annexe IV)
  R744: 1,        // CO₂ (référence)
});

/** Fluides proposés dans la liste du formulaire (libellé usuel). */
export const FLUIDES_PROPOSES = Object.freeze([
  "R32", "R410A", "R290", "R454B", "R407C", "R134a", "R452B", "R404A", "R1234yf", "R744",
]);

export const TYPES_UNITE_PARC = Object.freeze([
  Object.freeze({ id: "interieure", label: "Unité intérieure" }),
  Object.freeze({ id: "exterieure", label: "Unité extérieure" }),
  Object.freeze({ id: "monobloc", label: "Monobloc" }),
]);

// Seuils du plan (étape 8) : annuel dès 5 t éq. CO₂, semestriel dès 50 t,
// trimestriel dès 500 t ; aucun contrôle en dessous de 5 t. Les réductions de
// fréquence liées à un système de détection des fuites ne sont pas citées par
// le plan : elles ne sont pas appliquées.
export const FREQUENCES_CONTROLE = Object.freeze([
  Object.freeze({ code: "trimestriel", seuil: 500, mois: 3, libelle: "Trimestriel (dès 500 t éq. CO₂)" }),
  Object.freeze({ code: "semestriel", seuil: 50, mois: 6, libelle: "Semestriel (dès 50 t éq. CO₂)" }),
  Object.freeze({ code: "annuel", seuil: 5, mois: 12, libelle: "Annuel (dès 5 t éq. CO₂)" }),
]);

export const NON_CALCULABLE = "t éq. CO₂ non calculable";
export const NON_RENSEIGNE = "non renseigné";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());

/** Nombre saisi (virgule ou point) → nombre, ou null si vide / illisible (jamais 0 par défaut). */
export function lireNombre(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = texte(v).replace(/\s/g, "").replace(",", ".");
  if (s === "" || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** « r-410a », « R 410 A » → « R410A » (clé de PRP_FLUIDES). Vide → "". */
export function normaliserFluide(fluide) {
  return texte(fluide).toUpperCase().replace(/[\s\-_.]/g, "");
}

/** PRP du fluide, ou null s'il n'est pas dans la table (fluide inconnu ou vide). */
export function prpFluide(fluide) {
  const cle = normaliserFluide(fluide);
  return cle && Object.prototype.hasOwnProperty.call(PRP_FLUIDES, cle) ? PRP_FLUIDES[cle] : null;
}

/** Nombre au format français, sans zéros inutiles (max `decimales`). */
export function nombreFr(n, decimales = 3) {
  if (n === null || n === undefined || !Number.isFinite(n)) return "";
  const arrondi = Number(n.toFixed(decimales));
  const [ent, dec] = String(arrondi).split(".");
  const entier = ent.replace(/\B(?=(\d{3})+(?!\d))/g, "\u202f");
  return dec ? `${entier},${dec}` : entier;
}

/**
 * t éq. CO₂ = charge (kg) × PRP / 1000.
 * → { tonnes: nombre | null, calculable, raison, texte }
 * Fluide inconnu ou charge non renseignée : tonnes = null, texte « t éq. CO₂
 * non calculable (…) ». Une charge de 0 saisie donne 0 t (calculable).
 */
export function teqCo2({ fluide, chargeKg, typeUnite = null, contexteCharge = null } = {}) {
  const charge = lireNombre(chargeKg);
  const prp = prpFluide(fluide);
  const raisons = [];
  if (!texte(fluide)) raisons.push("fluide non renseigné");
  else if (prp === null) raisons.push(`fluide « ${texte(fluide)} » inconnu`);
  // Unité venue d'une fiche de mise en service signée (tâche 1.2) : la charge
  // du circuit est portée par l'unité extérieure, ou reste à répartir quand la
  // fiche compte plusieurs unités extérieures pour une seule charge.
  const motifFiche = charge === null ? LIBELLE_CONTEXTE_CHARGE[contexteCharge] || null : null;
  if (motifFiche) {
    const raison = [motifFiche, ...raisons].join(", ");
    const autres = raisons.length ? ` (${raisons.join(", ")})` : "";
    return { tonnes: null, calculable: false, raison, texte: `${NON_CALCULABLE} — ${motifFiche}${autres}` };
  }
  if (charge === null) {
    raisons.push(typeUnite === "interieure"
      ? "charge non renseignée (pour un split, la charge du circuit se saisit sur l'unité extérieure)"
      : "charge non renseignée");
  } else if (charge < 0) raisons.push("charge négative");
  if (raisons.length) {
    const raison = raisons.join(", ");
    return { tonnes: null, calculable: false, raison, texte: `${NON_CALCULABLE} (${raison})` };
  }
  const tonnes = (charge * prp) / 1000;
  return { tonnes, calculable: true, raison: null, texte: `${nombreFr(tonnes)} t éq. CO₂` };
}

/**
 * Fréquence du contrôle d'étanchéité d'après les t éq. CO₂.
 * → { code: "non_calculable" | "aucun" | "annuel" | "semestriel" | "trimestriel", mois: nombre | null, libelle }
 */
export function frequenceControle(tonnes) {
  if (tonnes === null || tonnes === undefined || !Number.isFinite(tonnes) || tonnes < 0) {
    return { code: "non_calculable", mois: null, libelle: `Fréquence inconnue (${NON_CALCULABLE})` };
  }
  const f = FREQUENCES_CONTROLE.find((x) => tonnes >= x.seuil);
  if (f) return { code: f.code, mois: f.mois, libelle: f.libelle };
  return { code: "aucun", mois: null, libelle: "Aucun contrôle obligatoire (moins de 5 t éq. CO₂)" };
}

// ─── Dates (« AAAA-MM-JJ », sans horloge) ───────────────────────────────────
const RE_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const bissextile = (a) => (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
const joursDuMois = (a, m) => [31, bissextile(a) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
const deux = (n) => String(n).padStart(2, "0");

/** Date « AAAA-MM-JJ » valide → { a, m, j }, sinon null. */
export function lireDate(v) {
  const r = RE_DATE.exec(texte(v).slice(0, 10));
  if (!r) return null;
  const a = Number(r[1]); const m = Number(r[2]); const j = Number(r[3]);
  if (m < 1 || m > 12 || j < 1 || j > joursDuMois(a, m)) return null;
  return { a, m, j };
}

/** Ajoute `mois` mois à une date ; le jour est ramené au dernier jour du mois si besoin (31/01 + 1 mois = 28 ou 29/02). */
export function ajouterMois(dateIso, mois) {
  const d = lireDate(dateIso);
  if (!d || !Number.isInteger(mois)) return null;
  const total = d.a * 12 + (d.m - 1) + mois;
  const a = Math.floor(total / 12);
  const m = (total % 12) + 1;
  const j = Math.min(d.j, joursDuMois(a, m));
  return `${a}-${deux(m)}-${deux(j)}`;
}

/** « 2026-12-17 » → « 17/12/2026 » ; date illisible → "". */
export function dateFr(dateIso) {
  const d = lireDate(dateIso);
  return d ? `${deux(d.j)}/${deux(d.m)}/${d.a}` : "";
}

/**
 * Prochain contrôle d'étanchéité dû.
 * Base : `dateReference` (par ex. date du dernier contrôle, quand les
 * interventions existeront) si elle est fournie, sinon la date de mise en
 * service. Échéance = base + intervalle de la fréquence. `aujourdhui` (fourni
 * par l'appelant) sert seulement à dire si le contrôle est dû.
 * → { etat, date, du, texte }
 *    etat : "non_calculable" | "aucun" | "date_inconnue" | "a_venir" | "du"
 */
export function prochainControle({ frequence, dateMiseEnService = null, dateReference = null, aujourdhui = null } = {}) {
  const f = frequence || frequenceControle(null);
  if (f.code === "non_calculable") return { etat: "non_calculable", date: null, du: null, texte: `Prochain contrôle inconnu (${NON_CALCULABLE})` };
  if (f.code === "aucun") return { etat: "aucun", date: null, du: false, texte: "Aucun contrôle obligatoire" };
  const base = lireDate(dateReference) ? dateReference : lireDate(dateMiseEnService) ? dateMiseEnService : null;
  if (!base) return { etat: "date_inconnue", date: null, du: null, texte: "Prochain contrôle inconnu (date de mise en service non renseignée)" };
  const date = ajouterMois(String(base).slice(0, 10), f.mois);
  if (!lireDate(aujourdhui)) return { etat: "a_venir", date, du: null, texte: `Prochain contrôle le ${dateFr(date)}` };
  const du = date <= String(aujourdhui).slice(0, 10);
  return du
    ? { etat: "du", date, du: true, texte: `Contrôle dû depuis le ${dateFr(date)}` }
    : { etat: "a_venir", date, du: false, texte: `Prochain contrôle le ${dateFr(date)}` };
}

/**
 * Garantie fabricant à une date donnée (`aDate`, fournie par l'appelant).
 * → { etat: "inconnue" | "sous_garantie" | "terminee", texte }
 */
export function statutGarantie(finGarantie, aDate) {
  if (!lireDate(finGarantie)) return { etat: "inconnue", texte: "Fin de garantie non renseignée" };
  if (!lireDate(aDate)) return { etat: "inconnue", texte: `Fin de garantie le ${dateFr(finGarantie)} (date du jour inconnue)` };
  const fin = String(finGarantie).slice(0, 10);
  return fin >= String(aDate).slice(0, 10)
    ? { etat: "sous_garantie", texte: `Sous garantie jusqu'au ${dateFr(fin)}` }
    : { etat: "terminee", texte: `Garantie terminée le ${dateFr(fin)}` };
}

export function libelleTypeUnite(id) {
  return TYPES_UNITE_PARC.find((t) => t.id === id)?.label || NON_RENSEIGNE;
}

/** Vrai si l'équipement est retiré du parc (date de retrait posée). */
export function estRetire(e) {
  return !!lireDate(e?.retire_le);
}

// ─── Unités venues d'une fiche de mise en service signée (tâche 1.2) ────────
// La fiche n'a qu'une charge pour tout le circuit (charge usine + complément).
// La base (déclencheur energie_parc_depuis_mise_en_service) la porte sur
// l'unité extérieure quand il n'y en a qu'une ; les unités intérieures restent
// sans charge ; avec plusieurs unités extérieures, aucune ne reçoit la charge
// (pas de répartition au hasard) : elle est « à répartir ».
export const CONTEXTES_CHARGE = Object.freeze({ PORTEE_PAR_EXTERIEURE: "portee_par_exterieure", A_REPARTIR: "a_repartir" });
export const LIBELLE_CONTEXTE_CHARGE = Object.freeze({
  portee_par_exterieure: "charge portée par l'unité extérieure",
  a_repartir: "charge du circuit à répartir",
});

/**
 * Pourquoi une unité issue d'une fiche n'a pas de charge.
 * `liste` : le parc lu (pour compter les unités extérieures de la même fiche).
 * → "portee_par_exterieure" | "a_repartir" | null (charge saisie, ou unité
 *   saisie à la main : message habituel).
 */
export function contexteCharge(e, liste = []) {
  if (!e || !texte(e.mise_en_service_id) || lireNombre(e.charge_kg) !== null) return null;
  if (e.type_unite === "interieure") return CONTEXTES_CHARGE.PORTEE_PAR_EXTERIEURE;
  if (e.type_unite !== "exterieure") return null;
  const exterieures = (Array.isArray(liste) ? liste : [])
    .filter((x) => texte(x?.mise_en_service_id) === texte(e.mise_en_service_id) && x?.type_unite === "exterieure");
  return exterieures.length > 1 ? CONTEXTES_CHARGE.A_REPARTIR : null;
}

/** Équipements (non retirés) dont la charge du circuit reste à répartir. */
export function equipementsChargeARepartir(liste = []) {
  const l = Array.isArray(liste) ? liste : [];
  return l.filter((e) => !estRetire(e) && contexteCharge(e, l) === CONTEXTES_CHARGE.A_REPARTIR);
}

/**
 * Date du dernier contrôle d'étanchéité VALIDÉ de l'équipement, dans la table
 * { id d'équipement: "AAAA-MM-JJ" } calculée par src/Energie/interventions.mjs
 * (datesDernierControleValide). Absente → null (le prochain contrôle part de
 * la mise en service).
 */
function dateDernierControle(dates, e) {
  if (!dates || typeof dates !== "object" || !e) return null;
  const d = dates[texte(e.id)];
  return lireDate(d) ? String(d).slice(0, 10) : null;
}

/**
 * Tout ce que la liste affiche pour un équipement, calculé en un seul endroit.
 * `aujourdhui` : date du jour fournie par l'appelant. `liste` (facultatif) :
 * le parc lu, pour reconnaître une charge « à répartir » entre plusieurs
 * unités extérieures d'une même fiche. `datesDernierControle` (tâche 1.3a,
 * facultatif) : dates du dernier contrôle d'étanchéité validé par équipement
 * (interventions.mjs) ; le prochain contrôle part alors de ce contrôle.
 */
export function syntheseEquipement(e, aujourdhui, liste = [], { datesDernierControle = null } = {}) {
  const contexte = contexteCharge(e, liste);
  const co2 = teqCo2({ fluide: e?.fluide, chargeKg: e?.charge_kg, typeUnite: e?.type_unite, contexteCharge: contexte });
  const portee = contexte === CONTEXTES_CHARGE.PORTEE_PAR_EXTERIEURE;
  const frequence = portee
    ? { code: "non_calculable", mois: null, libelle: "Suivie sur l'unité extérieure du circuit" }
    : frequenceControle(co2.tonnes);
  const retire = estRetire(e);
  const controle = retire
    ? { etat: "retire", date: null, du: false, texte: "Retiré du parc : plus de contrôle" }
    : portee
      ? { etat: "non_calculable", date: null, du: null, texte: "Contrôle d'étanchéité suivi sur l'unité extérieure du circuit" }
      : prochainControle({ frequence, dateMiseEnService: e?.date_mise_en_service, dateReference: dateDernierControle(datesDernierControle, e), aujourdhui });
  return {
    co2, frequence, controle, retire,
    garantie: statutGarantie(e?.fin_garantie, aujourdhui),
    retrait: retire ? `Retiré du parc le ${dateFr(e.retire_le)}${texte(e.retrait_motif) ? ` — ${texte(e.retrait_motif)}` : ""}` : null,
  };
}

// ─── Saisie (formulaire) ↔ ligne de la table energie_equipements ────────────
export const CHAMPS_TEXTE = Object.freeze(["client_nom", "adresse", "marque", "modele", "numero_serie", "fluide", "retrait_motif"]);

export function equipementVide() {
  return {
    client_id: "", client_nom: "", adresse: "", chantier_id: "",
    type_unite: "exterieure", marque: "", modele: "", numero_serie: "",
    puissance_kw: "", fluide: "", charge_kg: "",
    date_mise_en_service: "", fin_garantie: "",
    retire: false, retire_le: "", retrait_motif: "",
  };
}

/** Ligne lue en base → saisie (tout en texte, null → ""). */
export function depuisLigne(l = {}) {
  const v = equipementVide();
  for (const k of Object.keys(v)) {
    if (k === "retire") continue;
    v[k] = l?.[k] === null || l?.[k] === undefined ? "" : String(l[k]);
  }
  if (!TYPES_UNITE_PARC.some((t) => t.id === v.type_unite)) v.type_unite = "exterieure";
  v.date_mise_en_service = v.date_mise_en_service.slice(0, 10);
  v.fin_garantie = v.fin_garantie.slice(0, 10);
  v.retire_le = v.retire_le.slice(0, 10);
  v.retire = !!lireDate(v.retire_le);
  return v;
}

/** Saisie → colonnes à écrire (nombres en nombre ou null ; vide → null ; aucun 0 inventé). */
export function versLigne(s = {}) {
  const t = (k) => texte(s[k]) || null;
  const date = (k) => (lireDate(s[k]) ? texte(s[k]).slice(0, 10) : null);
  const retire = !!s.retire;
  return {
    client_id: t("client_id"),
    client_nom: t("client_nom"),
    adresse: t("adresse"),
    chantier_id: t("chantier_id"),
    type_unite: TYPES_UNITE_PARC.some((x) => x.id === s.type_unite) ? s.type_unite : null,
    marque: t("marque"),
    modele: t("modele"),
    numero_serie: t("numero_serie"),
    puissance_kw: lireNombre(s.puissance_kw),
    fluide: t("fluide"),
    charge_kg: lireNombre(s.charge_kg),
    date_mise_en_service: date("date_mise_en_service"),
    fin_garantie: date("fin_garantie"),
    retire_le: retire ? date("retire_le") : null,
    retrait_motif: retire ? t("retrait_motif") : null,
  };
}

/** Ce qui empêche d'enregistrer (liste vide = enregistrable). */
export function erreursSaisie(s = {}) {
  const e = [];
  if (!texte(s.client_nom) && !texte(s.client_id)) e.push("client");
  if (!TYPES_UNITE_PARC.some((x) => x.id === s.type_unite)) e.push("type d'unité");
  const p = texte(s.puissance_kw);
  if (p && (lireNombre(p) === null || lireNombre(p) <= 0)) e.push("puissance (nombre de kW supérieur à 0)");
  const c = texte(s.charge_kg);
  if (c && (lireNombre(c) === null || lireNombre(c) < 0)) e.push("charge (nombre de kg, 0 ou plus)");
  if (texte(s.date_mise_en_service) && !lireDate(s.date_mise_en_service)) e.push("date de mise en service");
  if (texte(s.fin_garantie) && !lireDate(s.fin_garantie)) e.push("fin de garantie");
  if (s.retire) {
    if (!lireDate(s.retire_le)) e.push("date de retrait du parc");
    if (!texte(s.retrait_motif)) e.push("motif du retrait du parc");
  }
  return e;
}

// ─── Filtres de la liste ────────────────────────────────────────────────────
const sansAccents = (s) => texte(s).toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");

/**
 * Filtre la liste. `controleDu` : seulement les contrôles dus à `aujourdhui`
 * (à partir du dernier contrôle validé si `datesDernierControle` est fourni).
 * `fluide` : code (« R32 »), « inconnu » pour les fluides hors table, "" = tous.
 * Les équipements retirés sont masqués sauf `inclureRetires`.
 */
export function filtrerEquipements(liste, { client = "", fluide = "", controleDu = false, inclureRetires = false } = {}, aujourdhui = null, { datesDernierControle = null } = {}) {
  const q = sansAccents(client);
  return (Array.isArray(liste) ? liste : []).filter((e) => {
    if (!inclureRetires && estRetire(e)) return false;
    if (q && !sansAccents(`${e?.client_nom || ""} ${e?.adresse || ""}`).includes(q)) return false;
    if (fluide === "inconnu") { if (prpFluide(e?.fluide) !== null) return false; }
    else if (fluide && normaliserFluide(e?.fluide) !== normaliserFluide(fluide)) return false;
    if (controleDu && syntheseEquipement(e, aujourdhui, liste, { datesDernierControle }).controle.etat !== "du") return false;
    return true;
  });
}
