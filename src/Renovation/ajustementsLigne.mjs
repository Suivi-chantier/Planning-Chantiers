// ─── Ajustements d'UNE ligne de chiffrage ────────────────────────────────────
// Module pur (aucun accès Supabase, aucune horloge implicite, aucun effet de
// bord) : les données arrivent en paramètre.
//
// Une ligne issue de la bibliothèque garde son ouvrage comme BASE, et on lui
// ajoute des ajustements qui ne concernent qu'elle :
//   • heures par unité (remplace la cadence de l'ouvrage) ;
//   • quantités de matériaux par unité : modifiée, retirée (0) ou ajoutée
//     (matériau absent de l'ouvrage) ;
//   • texte du devis (le code de l'ouvrage est conservé).
// La bibliothèque et les autres lignes ne sont jamais touchées.
//
// Colonne profero_ouvrages_selectionnes.ajustements_ligne (jsonb, null = aucun) :
//   {
//     version: 1,
//     base: { texte, cadence, cout_materiaux, materiaux: [{ materiau_id, nom, unite, quantite, prix_unitaire }] },
//     heures_unitaires: number | null,
//     materiaux: { [materiau_id]: { quantite, nom, unite, prix_unitaire } },
//     texte: string | null,
//     modifie_le, modifie_par
//   }
// `base` = l'état de la ligne AVANT ajustement (snapshot figé). Les prix des
// matériaux sont ceux figés sur la ligne : ajuster une ligne n'actualise pas
// les prix depuis la bibliothèque (c'est le rôle du bouton ↻, qui réapplique
// ensuite les ajustements par-dessus la nouvelle base).
//
// Le prix ajusté suit la même formule que le reste du chiffrage :
//   prix = matériaux × coef + coût direct × coef + heures × taux horaire de vente
// avec le coefficient et le taux DÉJÀ appliqués à la ligne (coef_vente,
// taux_horaire_vente). Les colonnes figées (cout_materiaux_unitaire,
// calcul_detail.heures_unitaires…) reçoivent les valeurs ajustées : le total
// d'heures du devis, la fenêtre « Conditions de vente » et les exports lisent
// donc la ligne ajustée sans aucun recalcul parallèle.
import { parseCodeOuvrage } from "./codeOuvrage.mjs";

export const AJUSTEMENTS_VERSION = 1;

const str = (v) => String(v ?? "").trim();
function num(v) {
  if (v == null || (typeof v === "string" && v.trim() === "")) return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? n : null;
}
function arrondir(n, d = 2) {
  const v = num(n);
  if (v == null) return null;
  const f = 10 ** d;
  const signe = v < 0 ? -1 : 1;
  return signe * Math.round((Math.abs(v) + 1e-9) * f) / f;
}
const egal = (a, b, eps = 1e-6) => (a == null && b == null) || (a != null && b != null && Math.abs(a - b) < eps);

// ─── Lecture ─────────────────────────────────────────────────────────────────
/** Texte de l'ouvrage sans son code (« E-002 : Installation… » → « Installation… »). */
export function texteSansCode(item) {
  const s = str(item);
  const c = parseCodeOuvrage(s);
  return c ? c.reste : s;
}

/** Libellé complet de la ligne : code conservé, texte remplacé. */
export function composerItem(code, texte) {
  const c = str(code), t = str(texte);
  return c ? `${c} : ${t}` : t;
}

/** Ajustements enregistrés sur la ligne, ou null (rien d'ajusté / format inconnu). */
export function lireAjustements(ligne) {
  const a = ligne?.ajustements_ligne;
  if (!a || typeof a !== "object" || !a.base) return null;
  return a;
}

/** La ligne porte-t-elle au moins un ajustement ? */
export function ligneEstAjustee(ligne) {
  const a = lireAjustements(ligne);
  if (!a) return false;
  return a.heures_unitaires != null || Object.keys(a.materiaux || {}).length > 0 || a.texte != null;
}

/**
 * Base d'une ligne = son état AVANT ajustement. Déjà ajustée : la base
 * enregistrée. Sinon : le snapshot figé de la ligne (texte, cadence, matériaux).
 */
export function baseDepuisLigne(ligne) {
  const a = lireAjustements(ligne);
  if (a) return normaliserBase(a.base);
  const d = ligne?.calcul_detail || {};
  return normaliserBase({
    texte: texteSansCode(ligne?.item),
    cadence: d.heures_unitaires,
    cout_materiaux: ligne?.cout_materiaux_unitaire,
    materiaux: Array.isArray(d.materiaux) ? d.materiaux : [],
  });
}

function normaliserBase(b) {
  const base = b || {};
  return {
    texte: str(base.texte),
    cadence: num(base.cadence),
    // Coût matériaux unitaire FIGÉ de la base : le coût ajusté = ce coût + les
    // écarts saisis, pour qu'une ligne sans écart garde EXACTEMENT son prix
    // (les anciennes lignes ont des arrondis différents selon leur date).
    cout_materiaux: num(base.cout_materiaux),
    materiaux: (Array.isArray(base.materiaux) ? base.materiaux : [])
      .filter(m => m && m.materiau_id != null)
      .map(m => ({
        materiau_id: String(m.materiau_id),
        nom: str(m.nom),
        unite: str(m.unite),
        quantite: num(m.quantite),
        prix_unitaire: num(m.prix_unitaire),
      })),
  };
}

/**
 * Base tirée d'un ouvrage de BIBLIOTHÈQUE (actualisation ↻) : texte, cadence,
 * liens matériaux avec les prix actuels de la bibliothèque.
 */
export function baseDepuisOuvrage(ouvrage, materiaux = []) {
  const index = indexer(materiaux);
  const liens = (Array.isArray(ouvrage?.materiaux_liens) ? ouvrage.materiaux_liens : []).filter(l => l && l.materiau_id != null);
  const materiauxBase = liens.map(l => {
    const m = index.get(String(l.materiau_id)) || {};
    return { materiau_id: l.materiau_id, nom: m.nom, unite: m.unite, quantite: l.quantite, prix_unitaire: m.prix_unitaire };
  });
  // Même calcul que coutMateriauxUnitaire (chiffragePricing) : somme brute puis arrondi.
  const complet = materiauxBase.every(m => num(m.prix_unitaire) != null && num(m.quantite) != null);
  return normaliserBase({
    texte: texteSansCode(ouvrage?.libelle),
    cadence: ouvrage?.cadence,
    cout_materiaux: complet ? arrondir(materiauxBase.reduce((s, m) => s + num(m.prix_unitaire) * num(m.quantite), 0)) : null,
    materiaux: materiauxBase,
  });
}

function indexer(materiaux) {
  if (materiaux instanceof Map) return materiaux;
  const map = new Map();
  (Array.isArray(materiaux) ? materiaux : []).forEach(m => { if (m && m.id != null) map.set(String(m.id), m); });
  return map;
}

// ─── Saisie ──────────────────────────────────────────────────────────────────
/**
 * Brouillon éditable d'une ligne : base + valeurs effectives.
 * @returns {{ base, texte, heures, materiaux: Array<{materiau_id, nom, unite, prix_unitaire, quantiteBase, quantite}> }}
 */
export function brouillonDepuisLigne(ligne) {
  const base = baseDepuisLigne(ligne);
  const a = lireAjustements(ligne) || {};
  const over = a.materiaux || {};
  const lignes = base.materiaux.map(m => {
    const o = over[m.materiau_id];
    return { ...m, quantiteBase: m.quantite, quantite: o ? num(o.quantite) : m.quantite };
  });
  Object.entries(over).forEach(([id, o]) => {
    if (base.materiaux.some(m => m.materiau_id === id)) return;
    lignes.push({ materiau_id: id, nom: str(o.nom), unite: str(o.unite), prix_unitaire: num(o.prix_unitaire), quantiteBase: null, quantite: num(o.quantite) });
  });
  return {
    base,
    texte: a.texte != null ? str(a.texte) : base.texte,
    heures: a.heures_unitaires != null ? num(a.heures_unitaires) : base.cadence,
    materiaux: lignes,
  };
}

/** Statut d'un matériau du brouillon : base | modifie | retire | ajoute. */
export function statutMateriau(m) {
  if (m.quantiteBase == null) return "ajoute";
  if ((num(m.quantite) ?? 0) === 0) return "retire";
  return egal(num(m.quantite), num(m.quantiteBase)) ? "base" : "modifie";
}

/**
 * Ajustements à enregistrer depuis un brouillon. Seules les différences avec
 * la base sont gardées ; null si plus rien n'est ajusté (retour à l'ouvrage).
 * @returns {{ ajustements: object|null, erreurs: string[] }}
 */
export function ajustementsDepuisBrouillon(brouillon, { date = null, auteur = null } = {}) {
  const erreurs = [];
  const base = normaliserBase(brouillon?.base);
  const heures = num(brouillon?.heures);
  if (heures == null || heures <= 0) erreurs.push("Heures par unité absentes ou nulles : une ligne garde toujours un temps de pose");
  const materiaux = {};
  (brouillon?.materiaux || []).forEach(m => {
    const id = String(m.materiau_id);
    const q = num(m.quantite);
    if (q == null || q < 0) { erreurs.push(`Quantité invalide : ${m.nom || id}`); return; }
    const b = base.materiaux.find(x => x.materiau_id === id);
    if (b) {
      if (!egal(q, b.quantite)) materiaux[id] = { quantite: q, nom: b.nom, unite: b.unite, prix_unitaire: b.prix_unitaire };
    } else if (q > 0) {
      if (num(m.prix_unitaire) == null) erreurs.push(`Matériau sans prix : ${m.nom || id}`);
      materiaux[id] = { quantite: q, nom: str(m.nom), unite: str(m.unite), prix_unitaire: num(m.prix_unitaire) };
    }
  });
  const texteSaisi = str(brouillon?.texte);
  if (!texteSaisi) erreurs.push("Le texte de la ligne ne peut pas être vide");
  const texte = texteSaisi && texteSaisi !== base.texte ? texteSaisi : null;
  const heuresAj = heures != null && !egal(heures, base.cadence) ? arrondir(heures, 4) : null;
  if (erreurs.length) return { ajustements: null, erreurs };
  if (heuresAj == null && texte == null && Object.keys(materiaux).length === 0) return { ajustements: null, erreurs };
  return {
    ajustements: {
      version: AJUSTEMENTS_VERSION,
      base,
      heures_unitaires: heuresAj,
      materiaux,
      texte,
      modifie_le: date,
      modifie_par: auteur,
    },
    erreurs,
  };
}

// ─── Calcul ──────────────────────────────────────────────────────────────────
/** Matériaux effectifs (base + ajustements) au format calcul_detail.materiaux. */
export function materiauxEffectifs(base, ajustements) {
  const b = normaliserBase(base);
  const over = ajustements?.materiaux || {};
  const lignes = [];
  const ligne = (id, nom, unite, q, prix) => ({
    materiau_id: id, nom, unite, quantite: q, prix_unitaire: prix,
    total: prix != null && q != null ? arrondir(prix * q) : null,
  });
  b.materiaux.forEach(m => {
    const o = over[m.materiau_id];
    const q = o ? num(o.quantite) : m.quantite;
    if (q === 0) return;                                  // retiré
    lignes.push(ligne(m.materiau_id, m.nom, m.unite, q, m.prix_unitaire));
  });
  Object.entries(over).forEach(([id, o]) => {
    if (b.materiaux.some(m => m.materiau_id === id)) return;
    const q = num(o.quantite);
    if (!q) return;
    lignes.push(ligne(id, str(o.nom), str(o.unite), q, num(o.prix_unitaire)));
  });
  return lignes;
}

/**
 * Recalcule UNE ligne avec des ajustements (ou sans : ajustements = null ⇒
 * retour à la base). Le coefficient, le taux horaire de vente, le coût horaire
 * et le coût direct restent ceux figés sur la ligne.
 * N'écrit rien : renvoie le patch à appliquer à CETTE ligne seulement.
 * @returns {{ possible, erreurs, avant, apres, patch }}
 */
export function calculerLigneAjustee(ligne, ajustements, { date = null } = {}) {
  const l = ligne || {};
  const d = l.calcul_detail || {};
  const erreurs = [];
  const base = ajustements ? normaliserBase(ajustements.base) : baseDepuisLigne(l);
  const coef = num(l.coef_vente);
  const taux = num(l.taux_horaire_vente) ?? num(d.taux_horaire_vente);
  const coutHoraire = num(d.cout_horaire);
  const coutDirect = num(l.cout_direct_unitaire) ?? 0;
  if (!str(l.calcul_version) || !l.bibliotheque_id) erreurs.push("Ligne sans calcul figé (prix saisi à la main) : ajustement impossible");
  if (coef == null || coef <= 0) erreurs.push("Coefficient de vente absent sur cette ligne");
  if (taux == null || taux <= 0) erreurs.push("Taux horaire de vente absent sur cette ligne");

  const heures = ajustements?.heures_unitaires != null ? num(ajustements.heures_unitaires) : base.cadence;
  if (heures == null || heures <= 0) erreurs.push("Heures par unité absentes");
  const mats = materiauxEffectifs(base, ajustements);
  mats.forEach(m => {
    if (m.prix_unitaire == null) erreurs.push(`Matériau sans prix : ${m.nom || m.materiau_id}`);
    if (m.quantite == null) erreurs.push(`Quantité manquante : ${m.nom || m.materiau_id}`);
  });

  const avant = {
    heures: num(d.heures_unitaires),
    coutMateriaux: num(l.cout_materiaux_unitaire),
    coutTotal: num(l.cout_total_unitaire),
    prix: num(l.prix_unitaire),
    margePct: num(l.taux_marge_pct),
    texte: texteSansCode(l.item),
    nbMateriaux: Array.isArray(d.materiaux) ? d.materiaux.length : 0,
  };
  if (erreurs.length) return { possible: false, erreurs, avant, apres: null, patch: null };

  // Coût matériaux = coût figé de la base + écarts (quantité ajustée − quantité
  // de base) × prix figé. Sans base figée : somme des matériaux effectifs.
  const over = ajustements?.materiaux || {};
  let ecart = 0;
  base.materiaux.forEach(m => {
    const o = over[m.materiau_id];
    if (o) ecart += (m.prix_unitaire ?? 0) * ((num(o.quantite) ?? 0) - (m.quantite ?? 0));
  });
  Object.entries(over).forEach(([id, o]) => {
    if (!base.materiaux.some(m => m.materiau_id === id)) ecart += (num(o.prix_unitaire) ?? 0) * (num(o.quantite) ?? 0);
  });
  const coutMat = base.cout_materiaux != null
    ? Math.max(0, arrondir(base.cout_materiaux + ecart))
    : arrondir(mats.reduce((s, m) => s + m.prix_unitaire * m.quantite, 0));
  const coutMO = coutHoraire != null && coutHoraire > 0 ? arrondir(heures * coutHoraire) : null;
  const coutTotal = coutMO != null ? arrondir(coutMat + coutMO + coutDirect) : null;
  const prixMat = arrondir(coutMat * coef);
  const prixDirect = arrondir(coutDirect * coef);
  const prixMO = arrondir(heures * taux);
  const prix = arrondir(prixMat + prixDirect + prixMO);
  const margeU = coutTotal != null ? arrondir(prix - coutTotal) : null;
  const margePct = coutTotal != null && prix > 0 ? arrondir((prix - coutTotal) / prix * 100) : null;
  const texte = ajustements?.texte != null ? str(ajustements.texte) : base.texte;
  const code = str(l.code_ouvrage) || parseCodeOuvrage(l.item)?.code || "";

  const apres = { heures, coutMateriaux: coutMat, coutMainOeuvre: coutMO, coutTotal, prixMateriaux: prixMat, prixDirect, prixMainOeuvre: prixMO, prix, margeUnitaire: margeU, margePct, texte, nbMateriaux: mats.length };
  const patch = {
    item: composerItem(code, texte),
    cout_materiaux_unitaire: coutMat,
    cout_main_oeuvre_unitaire: coutMO,
    cout_total_unitaire: coutTotal,
    prix_unitaire: prix,
    taux_marge_pct: margePct,
    ajustements_ligne: ajustements || null,
    calcul_detail: {
      ...d,
      heures_unitaires: heures,
      materiaux: mats,
      prix_materiaux_unitaire: prixMat,
      prix_direct_unitaire: prixDirect,
      prix_main_oeuvre_unitaire: prixMO,
      main_oeuvre_seule: mats.length === 0,
      ajustee: !!ajustements,
      ...(date ? { ajustement_le: date } : {}),
    },
  };
  return { possible: true, erreurs: [], avant, apres, patch };
}

// ─── Actualisation depuis la bibliothèque (↻) ─────────────────────────────────
/**
 * Ouvrage de bibliothèque avec les ajustements de la ligne appliqués
 * par-dessus : à passer à calculerOuvrage / creerSnapshotOuvrage pour que
 * l'actualisation garde les ajustements (texte, heures, matériaux).
 */
export function ouvrageAjuste(ouvrage, ajustements) {
  if (!ouvrage || !ajustements) return ouvrage;
  const over = ajustements.materiaux || {};
  const liens = (Array.isArray(ouvrage.materiaux_liens) ? ouvrage.materiaux_liens : []).filter(l => l && l.materiau_id != null);
  const out = [];
  liens.forEach(l => {
    const o = over[String(l.materiau_id)];
    const q = o ? num(o.quantite) : l.quantite;
    if (o && q === 0) return;
    out.push({ ...l, quantite: q });
  });
  Object.entries(over).forEach(([id, o]) => {
    if (liens.some(l => String(l.materiau_id) === id)) return;
    const q = num(o.quantite);
    if (q) out.push({ materiau_id: id, quantite: q });
  });
  const code = parseCodeOuvrage(ouvrage.libelle)?.code;
  return {
    ...ouvrage,
    libelle: ajustements.texte != null ? composerItem(code, ajustements.texte) : ouvrage.libelle,
    cadence: ajustements.heures_unitaires != null ? ajustements.heures_unitaires : ouvrage.cadence,
    materiaux_liens: out,
  };
}

/**
 * Ajustements recalés sur la NOUVELLE base (ouvrage actualisé) : les écarts
 * saisis sont conservés, la base devient l'ouvrage de la bibliothèque.
 * Un retrait d'un matériau qui n'est plus dans l'ouvrage n'a plus d'objet.
 */
export function rebaserAjustements(ajustements, ouvrage, materiaux = []) {
  if (!ajustements) return null;
  const base = baseDepuisOuvrage(ouvrage, materiaux);
  const index = indexer(materiaux);
  const over = {};
  Object.entries(ajustements.materiaux || {}).forEach(([id, o]) => {
    const b = base.materiaux.find(m => m.materiau_id === id);
    const q = num(o.quantite);
    if (!b && !q) return;
    if (b && egal(q, b.quantite)) return;
    const m = index.get(id);
    over[id] = { quantite: q, nom: str(m?.nom ?? o.nom), unite: str(m?.unite ?? o.unite), prix_unitaire: num(m?.prix_unitaire ?? o.prix_unitaire) };
  });
  const heures = ajustements.heures_unitaires != null && !egal(num(ajustements.heures_unitaires), base.cadence) ? num(ajustements.heures_unitaires) : null;
  const texte = ajustements.texte != null && str(ajustements.texte) !== base.texte ? str(ajustements.texte) : null;
  if (heures == null && texte == null && Object.keys(over).length === 0) return null;
  return { ...ajustements, base, heures_unitaires: heures, materiaux: over, texte };
}

/** Résumé court des ajustements, pour l'infobulle et le badge de la ligne. */
export function resumerAjustements(ligne) {
  const a = lireAjustements(ligne);
  if (!a) return [];
  const out = [];
  const base = normaliserBase(a.base);
  if (a.heures_unitaires != null) {
    const delta = arrondir(num(a.heures_unitaires) - (base.cadence ?? 0), 2);
    out.push(`Heures : ${fmt(a.heures_unitaires)} h/u au lieu de ${fmt(base.cadence)} h/u (${delta > 0 ? "+" : ""}${fmt(delta)} h)`);
  }
  Object.entries(a.materiaux || {}).forEach(([id, o]) => {
    const b = base.materiaux.find(m => m.materiau_id === id);
    const nom = str(o.nom) || id;
    if (!b) out.push(`Ajouté : ${nom} × ${fmt(o.quantite)}`);
    else if (!num(o.quantite)) out.push(`Retiré : ${nom}`);
    else out.push(`${nom} : ${fmt(o.quantite)} au lieu de ${fmt(b.quantite)}`);
  });
  if (a.texte != null) out.push("Texte du devis modifié");
  return out;
}

function fmt(n) {
  const v = num(n);
  if (v == null) return "—";
  return String(arrondir(v, 3)).replace(".", ",");
}

// ─── Import du devis dans le Phasage ─────────────────────────────────────────
const normTexte = (s) => str(s).toLowerCase().replace(/\s+/g, " ");

/** Heures et matériaux EFFECTIFS d'une ligne (ajustés si elle l'est). */
function compositionLigne(ligne) {
  const d = ligne?.calcul_detail || {};
  return {
    heuresUnitaires: num(d.heures_unitaires),
    materiauxLiens: (Array.isArray(d.materiaux) ? d.materiaux : [])
      .filter(m => m && m.materiau_id != null)
      .map(m => ({ materiau_id: m.materiau_id, quantite: num(m.quantite) })),
  };
}
const signatureComposition = (c) => JSON.stringify([c.heuresUnitaires, [...c.materiauxLiens].sort((a, b) => String(a.materiau_id).localeCompare(String(b.materiau_id))).map(m => [String(m.materiau_id), m.quantite])]);

/**
 * Ligne de chiffrage correspondant à une ligne du devis importé dans le
 * Phasage, pour reprendre ses heures et matériaux AJUSTÉS au lieu de ceux de
 * la bibliothèque.
 *   1. lignes du (des) chiffrage(s) rattaché(s) au chantier issues du même ouvrage ;
 *   2. resserrées sur le même texte (le devis reprend le texte de la ligne),
 *      sinon sur la même quantité ;
 *   3. aucune ajustée → « aucune » (comportement d'avant : bibliothèque) ;
 *      toutes de même composition → « ajustee » ; sinon « ambigu » (on ne
 *      devine pas : bibliothèque, et l'aperçu le signale).
 * @param item    { bibliothequeId, libelle, quantite } (ligne du devis importé)
 * @param lignes  lignes profero_ouvrages_selectionnes des chiffrages du chantier
 * @returns {{ statut: 'aucune'|'ajustee'|'ambigu', ligne?, heuresUnitaires?, materiauxLiens?, resume?, nb? }}
 */
export function ajustementPourImport({ bibliothequeId = null, libelle = "", quantite = null } = {}, lignes = []) {
  if (bibliothequeId == null) return { statut: "aucune" };
  const candidates = (Array.isArray(lignes) ? lignes : []).filter(l => l && l.bibliotheque_id != null && String(l.bibliotheque_id) === String(bibliothequeId));
  if (candidates.length === 0) return { statut: "aucune" };
  const t = normTexte(libelle);
  let retenues = t ? candidates.filter(l => normTexte(l.item) === t || normTexte(texteSansCode(l.item)) === normTexte(texteSansCode(libelle))) : [];
  if (retenues.length === 0 && num(quantite) != null) retenues = candidates.filter(l => egal(num(l.quantite), num(quantite)));
  if (retenues.length === 0) retenues = candidates;
  if (!retenues.some(ligneEstAjustee)) return { statut: "aucune" };
  const compos = retenues.map(compositionLigne);
  const sig = signatureComposition(compos[0]);
  if (!compos.every(c => signatureComposition(c) === sig) || compos[0].heuresUnitaires == null || compos[0].heuresUnitaires <= 0) {
    return { statut: "ambigu", nb: retenues.length };
  }
  const ligne = retenues.find(ligneEstAjustee);
  return { statut: "ajustee", ligne, ...compos[0], resume: resumerAjustements(ligne) };
}
