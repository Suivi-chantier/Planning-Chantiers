// ─────────────────────────────────────────────────────────────────────────────
// miseEnServiceClim — fiche de mise en service d'une climatisation (projet
// Profero Énergie, tâche 4 ; docs/projets/profero-energie.md, étape 4).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : miseEnServiceClim.js.
//
// Contenu (pas de modèle papier, décision de François du 16/12/2026) :
//   date d'intervention ; matériel (unités intérieures / extérieures : marque,
//   modèle, numéro de série, pièce desservie) ; fluide (type, charge usine,
//   complément, charge totale calculée) ; essai d'étanchéité (azote, pression,
//   durée, résultat) ; tirage au vide (valeur + unité, durée) ; mesures de
//   fonctionnement (soufflage / reprise en froid et/ou en chaud, observations) ;
//   technicien (nom pris dans la liste des ouvriers, attestation d'aptitude,
//   attestation de capacité de l'entreprise).
//
// Invariant « une impossibilité doit rester visible » : un nombre non saisi
// vaut null (« non renseigné »), jamais 0. La charge totale n'est calculée que
// si la charge usine ET le complément sont saisis (un complément nul se saisit
// « 0 »).
//
// Statut : « brouillon », puis « signee » (tâche 5) : le client signe à
// l'écran, le contenu est figé (contenuSigne) et haché (sha256, fait dans la
// couche données), la base refuse ensuite toute modification. « Refaire une
// mise en service » crée une nouvelle fiche (ficheRefaite), l'ancienne reste.
// ─────────────────────────────────────────────────────────────────────────────

export const STATUTS_MISE_EN_SERVICE = Object.freeze(["brouillon", "signee"]);
export const LIBELLE_STATUT = Object.freeze({ brouillon: "Brouillon", signee: "Signée" });

/** Identifiant de la forme du contenu figé à la signature (à changer si la forme change). */
export const FORMAT_CONTENU_SIGNE = "mise-en-service-clim-v1";

/** Texte d'engagement affiché au client au-dessus du cadre de signature. */
export const TEXTE_ENGAGEMENT_CLIENT = "Je reconnais que l'installation décrite ci-dessus a été mise en service en ma présence et que cette fiche m'a été présentée.";

export const TYPES_UNITE = Object.freeze([
  Object.freeze({ id: "interieure", label: "Unité intérieure" }),
  Object.freeze({ id: "exterieure", label: "Unité extérieure" }),
]);
export const TYPES_FLUIDE = Object.freeze([
  Object.freeze({ id: "R32", label: "R32" }),
  Object.freeze({ id: "R410A", label: "R410A" }),
  Object.freeze({ id: "R290", label: "R290" }),
  Object.freeze({ id: "autre", label: "Autre (préciser)" }),
]);
export const UNITES_VIDE = Object.freeze(["mbar", "Pa"]);
export const RESULTATS_ETANCHEITE = Object.freeze([
  Object.freeze({ id: "ok", label: "OK" }),
  Object.freeze({ id: "non_ok", label: "Non OK" }),
]);
export const METHODE_ETANCHEITE = "azote";
export const NON_RENSEIGNE = "non renseigné";
export const A_RENSEIGNER = "à renseigner";

/** Clé de planning_config.societe où lire le n° d'attestation de capacité de l'entreprise. */
export const CLE_ATTESTATION_CAPACITE = "attestation_capacite_fluides";

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());

/**
 * Lit un nombre saisi (virgule ou point). Vide, absent ou illisible → null
 * (« non renseigné »), jamais 0.
 */
export function lireNombre(v) {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const s = texte(v).replace(/\s/g, "").replace(",", ".");
  if (!s || !/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

const versSaisie = (n) => (n === null || n === undefined ? "" : String(n));

/** Unité vide (« interieure » ou « exterieure »). */
export function uniteVide(type = "interieure") {
  return { type: type === "exterieure" ? "exterieure" : "interieure", marque: "", modele: "", numero_serie: "", piece: "" };
}

/**
 * Fiche vide, prête à saisir : une unité extérieure et une unité intérieure.
 * `attestationCapacite` : valeur trouvée en configuration (ou rien).
 */
export function ficheVide({ attestationCapacite = "" } = {}) {
  return {
    statut: "brouillon",
    date_intervention: "",
    unites: [uniteVide("exterieure"), uniteVide("interieure")],
    fluide: { type: "", precision: "", charge_usine_kg: "", complement_kg: "" },
    etancheite: { methode: METHODE_ETANCHEITE, pression_bar: "", duree_min: "", resultat: "" },
    tirage_vide: { valeur: "", unite: "mbar", duree_min: "" },
    mesures: {
      froid: { soufflage_c: "", reprise_c: "" },
      chaud: { soufflage_c: "", reprise_c: "" },
      observations: "",
    },
    technicien: { nom: "", attestation_aptitude: "", attestation_capacite_entreprise: texte(attestationCapacite) },
  };
}

/** Valeur de configuration de l'attestation de capacité (planning_config.societe) ou "". */
export function attestationCapaciteDepuisConfig(societe) {
  if (!societe || typeof societe !== "object") return "";
  return texte(societe[CLE_ATTESTATION_CAPACITE]);
}

/**
 * Charge totale de fluide = charge usine + complément.
 * → { kg: number|null, texte, manque: [libellés] }
 * Un des deux non renseigné → kg null, texte « non renseignée (…) ».
 */
export function chargeTotale(fluide = {}) {
  const usine = lireNombre(fluide?.charge_usine_kg);
  const complement = lireNombre(fluide?.complement_kg);
  const manque = [];
  if (usine === null) manque.push("charge usine");
  if (complement === null) manque.push("complément de charge");
  if (manque.length) return { kg: null, texte: `non renseignée (${manque.join(" et ")} à saisir)`, manque };
  const kg = Math.round((usine + complement) * 1000) / 1000;
  return { kg, texte: `${String(kg).replace(".", ",")} kg`, manque };
}

/** Libellé d'une unité pour les messages : « unité extérieure 1 », « unité intérieure 2 ». */
function libellesUnites(unites) {
  const compte = { interieure: 0, exterieure: 0 };
  return unites.map((u) => {
    const type = u?.type === "exterieure" ? "exterieure" : "interieure";
    compte[type] += 1;
    return `unité ${type === "exterieure" ? "extérieure" : "intérieure"} ${compte[type]}`;
  });
}

/**
 * Champs encore manquants pour la future signature (tâche 5), dans l'ordre de
 * la fiche. Liste vide = fiche complète.
 */
export function champsManquants(fiche) {
  const f = fiche || {};
  const m = [];
  if (!texte(f.date_intervention)) m.push("date d'intervention");

  const unites = Array.isArray(f.unites) ? f.unites : [];
  if (!unites.some((u) => u?.type === "exterieure")) m.push("au moins une unité extérieure");
  if (!unites.some((u) => u?.type !== "exterieure")) m.push("au moins une unité intérieure");
  const noms = libellesUnites(unites);
  unites.forEach((u, i) => {
    const absents = [];
    if (!texte(u?.marque)) absents.push("marque");
    if (!texte(u?.modele)) absents.push("modèle");
    if (!texte(u?.numero_serie)) absents.push("numéro de série");
    if (u?.type !== "exterieure" && !texte(u?.piece)) absents.push("pièce desservie");
    if (absents.length) m.push(`${noms[i]} : ${absents.join(", ")}`);
  });

  const fl = f.fluide || {};
  if (!texte(fl.type)) m.push("type de fluide");
  else if (fl.type === "autre" && !texte(fl.precision)) m.push("précision du fluide (« autre »)");
  if (lireNombre(fl.charge_usine_kg) === null) m.push("charge usine (kg)");
  if (lireNombre(fl.complement_kg) === null) m.push("complément de charge (kg, « 0 » s'il n'y en a pas)");

  const et = f.etancheite || {};
  if (lireNombre(et.pression_bar) === null) m.push("pression de l'essai d'étanchéité (bar)");
  if (lireNombre(et.duree_min) === null) m.push("durée de l'essai d'étanchéité (min)");
  if (!texte(et.resultat)) m.push("résultat de l'essai d'étanchéité");

  const tv = f.tirage_vide || {};
  if (lireNombre(tv.valeur) === null) m.push(`vide atteint (${UNITES_VIDE.includes(tv.unite) ? tv.unite : "mbar"})`);
  if (lireNombre(tv.duree_min) === null) m.push("durée du tirage au vide (min)");

  const me = f.mesures || {};
  const mode = (x) => ({ s: lireNombre(x?.soufflage_c), r: lireNombre(x?.reprise_c) });
  const froid = mode(me.froid);
  const chaud = mode(me.chaud);
  const complet = (x) => x.s !== null && x.r !== null;
  const entame = (x) => x.s !== null || x.r !== null;
  if (!complet(froid) && !complet(chaud)) {
    if (!entame(froid) && !entame(chaud)) m.push("mesures de fonctionnement (soufflage et reprise, en froid ou en chaud)");
  }
  [["froid", froid], ["chaud", chaud]].forEach(([nom, x]) => {
    if (entame(x) && !complet(x)) m.push(`mesure en ${nom} : ${x.s === null ? "température de soufflage" : "température de reprise"}`);
  });

  const te = f.technicien || {};
  if (!texte(te.nom)) m.push("technicien");
  if (!texte(te.attestation_aptitude)) m.push("n° d'attestation d'aptitude du technicien");
  if (!texte(te.attestation_capacite_entreprise)) m.push("n° d'attestation de capacité de l'entreprise");
  return m;
}

/** Texte affiché dans le bloc : « À compléter avant signature : … » ou fiche complète. */
export function texteAComplete(fiche) {
  const m = champsManquants(fiche);
  if (!m.length) return "Fiche complète : prête pour la signature du client.";
  return `À compléter avant signature : ${m.join(" ; ")}.`;
}

/** Signale un essai d'étanchéité non concluant (affiché, n'empêche pas d'enregistrer). */
export function alerteEtancheite(fiche) {
  return fiche?.etancheite?.resultat === "non_ok"
    ? "Essai d'étanchéité non OK : la mise en service ne devrait pas être signée en l'état."
    : null;
}

// ─── Conversion saisie ↔ ligne de la table chantier_mises_en_service_clim ──

const nombreOuNull = (v) => lireNombre(v);

/** Contenu saisi → colonnes à écrire (nombres en nombre ou null, textes nettoyés). */
export function versLigne(fiche) {
  const f = fiche || {};
  const fl = f.fluide || {};
  const et = f.etancheite || {};
  const tv = f.tirage_vide || {};
  const me = f.mesures || {};
  const te = f.technicien || {};
  const mode = (x) => ({ soufflage_c: nombreOuNull(x?.soufflage_c), reprise_c: nombreOuNull(x?.reprise_c) });
  const date = texte(f.date_intervention);
  return {
    date_intervention: /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    unites: (Array.isArray(f.unites) ? f.unites : []).map((u) => {
      const type = u?.type === "exterieure" ? "exterieure" : "interieure";
      return {
        type,
        marque: texte(u?.marque), modele: texte(u?.modele), numero_serie: texte(u?.numero_serie),
        piece: type === "interieure" ? texte(u?.piece) : "",
      };
    }),
    fluide: {
      type: TYPES_FLUIDE.some((t) => t.id === fl.type) ? fl.type : "",
      precision: fl.type === "autre" ? texte(fl.precision) : "",
      charge_usine_kg: nombreOuNull(fl.charge_usine_kg),
      complement_kg: nombreOuNull(fl.complement_kg),
    },
    etancheite: {
      methode: METHODE_ETANCHEITE,
      pression_bar: nombreOuNull(et.pression_bar),
      duree_min: nombreOuNull(et.duree_min),
      resultat: RESULTATS_ETANCHEITE.some((r) => r.id === et.resultat) ? et.resultat : "",
    },
    tirage_vide: {
      valeur: nombreOuNull(tv.valeur),
      unite: UNITES_VIDE.includes(tv.unite) ? tv.unite : "mbar",
      duree_min: nombreOuNull(tv.duree_min),
    },
    mesures: { froid: mode(me.froid), chaud: mode(me.chaud), observations: texte(me.observations) },
    technicien: {
      nom: texte(te.nom),
      attestation_aptitude: texte(te.attestation_aptitude),
      attestation_capacite_entreprise: texte(te.attestation_capacite_entreprise),
    },
  };
}

/** Ligne lue en base → contenu à saisir (null → champ vide, jamais 0). */
export function depuisLigne(ligne) {
  const l = ligne || {};
  const vide = ficheVide();
  const fl = l.fluide || {};
  const et = l.etancheite || {};
  const tv = l.tirage_vide || {};
  const me = l.mesures || {};
  const te = l.technicien || {};
  const mode = (x) => ({ soufflage_c: versSaisie(x?.soufflage_c), reprise_c: versSaisie(x?.reprise_c) });
  return {
    statut: STATUTS_MISE_EN_SERVICE.includes(l.statut) ? l.statut : vide.statut,
    date_intervention: texte(l.date_intervention),
    unites: Array.isArray(l.unites)
      ? l.unites.map((u) => ({ ...uniteVide(u?.type), marque: texte(u?.marque), modele: texte(u?.modele), numero_serie: texte(u?.numero_serie), piece: texte(u?.piece) }))
      : vide.unites,
    fluide: { type: texte(fl.type), precision: texte(fl.precision), charge_usine_kg: versSaisie(fl.charge_usine_kg), complement_kg: versSaisie(fl.complement_kg) },
    etancheite: { methode: METHODE_ETANCHEITE, pression_bar: versSaisie(et.pression_bar), duree_min: versSaisie(et.duree_min), resultat: texte(et.resultat) },
    tirage_vide: { valeur: versSaisie(tv.valeur), unite: UNITES_VIDE.includes(tv.unite) ? tv.unite : "mbar", duree_min: versSaisie(tv.duree_min) },
    mesures: { froid: mode(me.froid), chaud: mode(me.chaud), observations: texte(me.observations) },
    technicien: { nom: texte(te.nom), attestation_aptitude: texte(te.attestation_aptitude), attestation_capacite_entreprise: texte(te.attestation_capacite_entreprise) },
  };
}

/** Résumé d'une fiche pour la liste : « Intervention du 2026-12-17 — 2 unités — Brouillon ». */
export function resumeFiche(ligne) {
  const date = texte(ligne?.date_intervention);
  const n = Array.isArray(ligne?.unites) ? ligne.unites.length : 0;
  const statut = LIBELLE_STATUT[ligne?.statut] || texte(ligne?.statut) || "statut inconnu";
  const quand = date ? `Intervention du ${date.split("-").reverse().join("/")}` : "Date d'intervention non renseignée";
  return `${quand} — ${n} unité${n > 1 ? "s" : ""} — ${statut}`;
}

/** Liste des ouvriers (planning_config.ouvriers) → noms triés, sans doublon ni vide. */
export function listeTechniciens(ouvriers, nomActuel = "") {
  const noms = (Array.isArray(ouvriers) ? ouvriers : [])
    .map((o) => texte(typeof o === "object" && o ? o.nom : o)).filter(Boolean);
  const actuel = texte(nomActuel);
  if (actuel && !noms.includes(actuel)) noms.push(actuel);   // ancien ouvrier : on ne le perd pas
  return [...new Set(noms)].sort((a, b) => a.localeCompare(b, "fr"));
}

// ─── Tâche 5 : signature, verrouillage, « Refaire » ─────────────────────────

/** Une fiche signée ne se modifie plus (la base le refuse aussi). */
export function estSignee(ligne) {
  return ligne?.statut === "signee";
}

/**
 * Peut-on faire signer le client ? Calculé sur la fiche ENREGISTRÉE (ligne
 * lue en base) : on ne signe jamais autre chose que ce qui est en base.
 * @param {object} p
 * @param {object?} p.ligne        ligne enregistrée (null = jamais enregistrée)
 * @param {object?} p.fiche        saisie en cours à l'écran
 * @param {string?} p.clientErreur client illisible ou introuvable
 * @returns {{ possible: boolean, raisons: string[], manquants: string[] }}
 */
export function etatSignature({ ligne = null, fiche = null, clientErreur = null } = {}) {
  if (!ligne || !ligne.id) return { possible: false, raisons: ["enregistrez d'abord la fiche"], manquants: fiche ? champsManquants(fiche) : [] };
  if (estSignee(ligne)) return { possible: false, raisons: ["fiche déjà signée"], manquants: [] };
  const enregistree = depuisLigne(ligne);
  const raisons = [];
  if (fiche && JSON.stringify(versLigne(fiche)) !== JSON.stringify(versLigne(enregistree))) {
    raisons.push("modifications non enregistrées : enregistrez le brouillon avant de faire signer");
  }
  const manquants = champsManquants(enregistree);
  if (manquants.length) raisons.push(`champs manquants : ${manquants.join(" ; ")}`);
  if (clientErreur) raisons.push(`client du chantier illisible (${clientErreur})`);
  return { possible: raisons.length === 0, raisons, manquants };
}

/**
 * Contenu figé à la signature, haché pour l'empreinte. Repris tel quel des
 * colonnes de la ligne lue en base (la base vérifie qu'il leur correspond).
 * Ne contient rien qui change sans que la fiche change (ni updated_at, ni
 * heure de signature).
 * @param {object} p
 * @param {object} p.ligne      ligne chantier_mises_en_service_clim (brouillon complet)
 * @param {object} p.chantier   { id, nom }
 * @param {string?} p.client    libellé du client (null = aucun client renseigné)
 * @param {string?} p.adresse   adresse de l'opération (null = non renseignée)
 */
export function contenuSigne({ ligne, chantier = {}, client = null, adresse = null }) {
  if (!ligne || !ligne.id) throw new Error("Fiche absente.");
  const date = texte(ligne.date_intervention);
  return {
    format: FORMAT_CONTENU_SIGNE,
    fiche_id: String(ligne.id),
    refait_depuis: ligne.refait_depuis ? String(ligne.refait_depuis) : null,
    chantier: { id: String(ligne.chantier_id ?? chantier?.id ?? ""), nom: texte(chantier?.nom) || null },
    client: texte(client) || null,
    adresse: texte(adresse) || null,
    date_intervention: date ? date.slice(0, 10) : null,
    unites: Array.isArray(ligne.unites) ? ligne.unites : [],
    fluide: ligne.fluide && typeof ligne.fluide === "object" ? ligne.fluide : {},
    etancheite: ligne.etancheite && typeof ligne.etancheite === "object" ? ligne.etancheite : {},
    tirage_vide: ligne.tirage_vide && typeof ligne.tirage_vide === "object" ? ligne.tirage_vide : {},
    mesures: ligne.mesures && typeof ligne.mesures === "object" ? ligne.mesures : {},
    technicien: ligne.technicien && typeof ligne.technicien === "object" ? ligne.technicien : {},
  };
}

/**
 * Signature reçue de l'écran → valeur de colonne { nom, image }.
 * Refuse un nom vide ou une image qui n'est pas un PNG en data URL.
 */
export function valeurSignature({ nom, image } = {}) {
  const n = texte(nom);
  if (!n) throw new Error("Nom du signataire obligatoire.");
  if (typeof image !== "string" || !image.startsWith("data:image/png;base64,")) throw new Error("Image de signature illisible.");
  return { nom: n, image };
}

/**
 * « Refaire une mise en service » : contenu de la NOUVELLE fiche (brouillon),
 * créée à partir d'une fiche signée. Repris : matériel, fluide, technicien
 * (même installation). Remis à blanc : date d'intervention, essai
 * d'étanchéité, tirage au vide et mesures, qui doivent être refaits.
 * L'ancienne fiche n'est pas touchée.
 */
export function ficheRefaite(ligneSignee, { attestationCapacite = "" } = {}) {
  if (!ligneSignee || !ligneSignee.id) throw new Error("Fiche d'origine absente.");
  if (!estSignee(ligneSignee)) throw new Error("Seule une fiche signée se refait (un brouillon se modifie).");
  const base = depuisLigne(ligneSignee);
  const vide = ficheVide({ attestationCapacite });
  const fiche = {
    ...vide,
    unites: base.unites,
    fluide: base.fluide,
    technicien: { ...base.technicien, attestation_capacite_entreprise: base.technicien.attestation_capacite_entreprise || vide.technicien.attestation_capacite_entreprise },
  };
  return { ...versLigne(fiche), refait_depuis: String(ligneSignee.id) };
}
