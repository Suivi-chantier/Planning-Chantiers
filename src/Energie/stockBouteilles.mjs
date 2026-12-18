// ─────────────────────────────────────────────────────────────────────────────
// src/Energie/stockBouteilles.mjs — stock de bouteilles de fluide frigorigène
// (projet Pôle Énergie, tâche 3.4 ; docs/projets/pole-energie.md, étape 3 ;
// plan de lancement de François : « suivre chaque bouteille (fluide, poids
// entrée/sortie, chantier) pour que le bilan annuel se calcule seul »).
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// lignes des tables energie_bouteilles et energie_bouteilles_mouvements (et,
// pour le rapprochement, energie_interventions) arrivent en paramètre.
// Façade front : stockBouteilles.js.
//
// Bilan d'une bouteille : le kg restant = dernière pesée − tare. Il n'est
// JAMAIS supposé : tare non renseignée, poids d'entrée non pesé ou dernier
// mouvement sans pesée → « non calculable » avec la raison, jamais 0.
// Les kg sortis lors d'une sortie = poids au départ − poids au retour ; pour
// une bouteille neuve ce sont des kg chargés, pour une bouteille de
// récupération une hausse de poids = des kg récupérés. Les kg déclarés sur
// une intervention (energie_interventions.kg_charges / kg_recuperes) sont
// LUS et affichés à côté, jamais recalculés ni recopiés.
//
// Préparation du registre annuel (tâche 3.5, non fait ici) : chaque bilan
// expose ses sorties datées (kg chargés ou récupérés, calculables ou non),
// le fluide acheté (bouteille neuve) et le fluide rendu au fournisseur.
// ─────────────────────────────────────────────────────────────────────────────
import { lireNombre, lireDate, dateFr, nombreFr, normaliserFluide, NON_RENSEIGNE } from "./parcEquipements.mjs";

export const TYPES_BOUTEILLE = Object.freeze([
  Object.freeze({ id: "neuve", label: "Neuve (fluide acheté)" }),
  Object.freeze({ id: "recuperation", label: "Récupération (fluide récupéré)" }),
]);
export const TYPES_MOUVEMENT = Object.freeze([
  Object.freeze({ id: "sortie", label: "Sortie vers un chantier / un équipement" }),
  Object.freeze({ id: "retour", label: "Retour au dépôt (pesée)" }),
  Object.freeze({ id: "pesee", label: "Pesée de contrôle" }),
  Object.freeze({ id: "retour_fournisseur", label: "Retour au fournisseur" }),
]);
export const ETATS_BOUTEILLE = Object.freeze({
  en_stock: "En stock",
  sortie: "Sortie",
  rendue: "Rendue au fournisseur",
});
export const NON_CALCULABLE_KG = "kg restant non calculable";
// Tolérance d'affichage des écarts entre deux pesées au dépôt (précision d'une balance de chantier).
export const TOLERANCE_ECART_KG = 0.01;

const texte = (v) => (v === null || v === undefined ? "" : String(v).trim());
const jour = (v) => (lireDate(v) ? texte(v).slice(0, 10) : null);
const arrondi = (n) => Math.round(n * 1000) / 1000;
const kg = (n) => `${nombreFr(n)} kg`;
const dfr = (d) => dateFr(d) || "date non renseignée";

export function libelleTypeBouteille(id) {
  return TYPES_BOUTEILLE.find((t) => t.id === id)?.label || NON_RENSEIGNE;
}
export function libelleTypeMouvement(id) {
  return TYPES_MOUVEMENT.find((t) => t.id === id)?.label || NON_RENSEIGNE;
}
const momentPesee = { sortie: "au départ", retour: "au retour", pesee: "pesée de contrôle", retour_fournisseur: "au retour fournisseur" };

/** Mouvements d'une bouteille dans l'ordre chronologique (date, puis heure de saisie). */
export function mouvementsDeBouteille(mouvements, bouteilleId) {
  const id = texte(bouteilleId);
  return (Array.isArray(mouvements) ? mouvements : [])
    .filter((m) => id && texte(m?.bouteille_id) === id)
    .slice()
    .sort((a, b) => {
      const da = jour(a?.date_mouvement) || ""; const db = jour(b?.date_mouvement) || "";
      if (da !== db) return da < db ? -1 : 1;
      const ca = texte(a?.created_at); const cb = texte(b?.created_at);
      return ca === cb ? 0 : ca < cb ? -1 : 1;
    });
}

/**
 * Kg d'une sortie (poids au départ − poids au retour), selon le type de bouteille.
 * → { calculable, kg, sens: "charge" | "recupere" | null, texte, anomalie }
 */
function kgDeLaSortie(typeBouteille, sortie, retour) {
  const p1 = lireNombre(sortie?.poids_kg);
  if (!retour) return { calculable: false, kg: null, sens: null, texte: "en cours (pas encore revenue)", anomalie: null };
  const p2 = lireNombre(retour?.poids_kg);
  if (p1 === null || p2 === null) {
    const manque = [p1 === null ? `au départ du ${dfr(jour(sortie.date_mouvement))}` : null, p2 === null ? `au retour du ${dfr(jour(retour.date_mouvement))}` : null].filter(Boolean).join(" et ");
    return { calculable: false, kg: null, sens: null, texte: `non calculable — pesée manquante ${manque}`, anomalie: null };
  }
  const diff = arrondi(p1 - p2);
  if (typeBouteille === "recuperation") {
    if (diff > 0) {
      return { calculable: false, kg: null, sens: null, texte: `non calculable — poids en baisse de ${kg(diff)} sur une bouteille de récupération`,
        anomalie: `Sortie du ${dfr(jour(sortie.date_mouvement))} : poids en baisse de ${kg(diff)} sur une bouteille de récupération (pesée à vérifier)` };
    }
    return { calculable: true, kg: arrondi(-diff), sens: "recupere", texte: `${kg(-diff)} récupérés dans la bouteille`, anomalie: null };
  }
  if (diff < 0) {
    return { calculable: false, kg: null, sens: null, texte: `non calculable — poids en hausse de ${kg(-diff)} sur une bouteille neuve`,
      anomalie: `Sortie du ${dfr(jour(sortie.date_mouvement))} : poids en hausse de ${kg(-diff)} sur une bouteille neuve (pesée à vérifier)` };
  }
  return { calculable: true, kg: diff, sens: "charge", texte: `${kg(diff)} sortis de la bouteille`, anomalie: null };
}

/**
 * Rapprochement d'une sortie avec l'intervention rattachée : les kg déclarés
 * sur l'intervention sont lus tels quels (energie_interventions), jamais
 * recalculés. → texte | null
 */
export function rapprochementIntervention(sortie, interventions) {
  const id = texte(sortie?.mouvement?.intervention_id);
  if (!id) return null;
  const i = (Array.isArray(interventions) ? interventions : []).find((x) => texte(x?.id) === id);
  if (!i) return "Intervention rattachée illisible ou introuvable : kg déclarés inconnus";
  const declare = sortie.sens === "recupere" ? lireNombre(i.kg_recuperes) : lireNombre(i.kg_charges);
  const quoi = sortie.sens === "recupere" ? "récupérés" : "chargés";
  if (declare === null) return `Intervention : kg ${quoi} non renseignés`;
  let t = `Intervention : ${kg(declare)} ${quoi} déclarés`;
  if (sortie.calculable) {
    const ecart = arrondi(sortie.kg - declare);
    t += Math.abs(ecart) > TOLERANCE_ECART_KG ? ` — écart de ${kg(Math.abs(ecart))} avec la pesée` : " — conforme à la pesée";
  }
  if (i.statut === "saisie") t += " (intervention en attente de validation)";
  return t;
}

/**
 * Bilan d'une bouteille à partir de ses pesées.
 * → {
 *     bouteille, fluide, etat ("en_stock" | "sortie" | "rendue"), etatTexte,
 *     kgRestant (nombre | null), calculable, kgTexte,
 *     dernierePesee: { date, kg, moment } | null,
 *     kgAchetes (bouteille neuve : poids d'entrée − tare, sinon null),
 *     contenuEntree (poids d'entrée − tare | null),
 *     renduFournisseur: { date, kg | null, texte } | null,
 *     sorties: [{ mouvement, retour, date, dateRetour, calculable, kg, sens, texte, intervention }],
 *     ecarts: [texte], anomalies: [texte], mouvements (ordre chronologique)
 *   }
 */
export function bilanBouteille(bouteille, mouvements = [], { interventions = [] } = {}) {
  const b = bouteille || {};
  const liste = mouvementsDeBouteille(mouvements, b.id);
  const tare = lireNombre(b.tare_kg);
  const entree = lireNombre(b.poids_entree_kg);
  const anomalies = [];
  const ecarts = [];
  const sorties = [];
  const contenu = (poids) => (tare === null || poids === null ? null : arrondi(poids - tare));

  let etat = "en_stock";
  let sortieOuverte = null;
  let renduFournisseur = null;
  // dernier événement pesable : l'entrée, puis chaque mouvement
  let dernier = { date: jour(b.date_entree), kg: entree, moment: "à l'entrée" };
  let dernierAuDepot = entree === null ? null : { date: jour(b.date_entree), kg: entree };

  for (const m of liste) {
    const d = jour(m.date_mouvement);
    const p = lireNombre(m.poids_kg);
    if (etat === "rendue") {
      anomalies.push(`${libelleTypeMouvement(m.type)} du ${dfr(d)} enregistré(e) après le retour au fournisseur du ${dfr(renduFournisseur?.date)}`);
    }
    if (m.type === "sortie") {
      if (sortieOuverte) {
        anomalies.push(`Sortie du ${dfr(d)} alors que la sortie du ${dfr(jour(sortieOuverte.date_mouvement))} n'a pas de retour enregistré`);
        sorties.push({ mouvement: sortieOuverte, retour: null, date: jour(sortieOuverte.date_mouvement), dateRetour: null,
          calculable: false, kg: null, sens: null, texte: "non calculable — retour non enregistré" });
      }
      if (etat !== "sortie" && p !== null && dernierAuDepot && Math.abs(p - dernierAuDepot.kg) > TOLERANCE_ECART_KG) {
        ecarts.push(`Écart de ${kg(Math.abs(arrondi(p - dernierAuDepot.kg)))} entre la pesée du ${dfr(dernierAuDepot.date)} et le départ du ${dfr(d)} (bouteille au dépôt entre-temps)`);
      }
      sortieOuverte = m;
      if (etat !== "rendue") etat = "sortie";
    } else if (m.type === "retour") {
      if (!sortieOuverte) {
        anomalies.push(`Retour du ${dfr(d)} sans sortie enregistrée avant`);
      } else {
        const r = kgDeLaSortie(b.type, sortieOuverte, m);
        if (r.anomalie) anomalies.push(r.anomalie);
        sorties.push({ mouvement: sortieOuverte, retour: m, date: jour(sortieOuverte.date_mouvement), dateRetour: d, ...r });
        sortieOuverte = null;
      }
      if (etat !== "rendue") etat = "en_stock";
      dernierAuDepot = p === null ? null : { date: d, kg: p };
    } else if (m.type === "pesee") {
      if (etat === "en_stock" && p !== null && dernierAuDepot && Math.abs(p - dernierAuDepot.kg) > TOLERANCE_ECART_KG) {
        ecarts.push(`Écart de ${kg(Math.abs(arrondi(p - dernierAuDepot.kg)))} entre la pesée du ${dfr(dernierAuDepot.date)} et la pesée de contrôle du ${dfr(d)} (bouteille au dépôt)`);
      }
      if (etat === "en_stock") dernierAuDepot = p === null ? dernierAuDepot : { date: d, kg: p };
    } else if (m.type === "retour_fournisseur") {
      if (sortieOuverte) {
        anomalies.push(`Retour au fournisseur du ${dfr(d)} alors que la sortie du ${dfr(jour(sortieOuverte.date_mouvement))} n'a pas de retour enregistré`);
        sorties.push({ mouvement: sortieOuverte, retour: null, date: jour(sortieOuverte.date_mouvement), dateRetour: null,
          calculable: false, kg: null, sens: null, texte: "non calculable — retour non enregistré" });
        sortieOuverte = null;
      }
      const c = contenu(p);
      renduFournisseur = {
        date: d, kg: c !== null && c >= 0 ? c : null,
        texte: p === null ? `Rendue au fournisseur le ${dfr(d)} — poids non pesé : kg rendus non calculables`
          : tare === null ? `Rendue au fournisseur le ${dfr(d)} — tare non renseignée : kg rendus non calculables`
            : c < 0 ? `Rendue au fournisseur le ${dfr(d)} — poids pesé inférieur à la tare : pesée à vérifier`
              : `Rendue au fournisseur le ${dfr(d)} avec ${kg(c)} de fluide`,
      };
      etat = "rendue";
    }
    dernier = { date: d, kg: p, moment: momentPesee[m.type] || "" };
  }
  if (sortieOuverte) {
    sorties.push({ mouvement: sortieOuverte, retour: null, date: jour(sortieOuverte.date_mouvement), dateRetour: null,
      ...kgDeLaSortie(b.type, sortieOuverte, null) });
  }
  for (const s of sorties) s.intervention = rapprochementIntervention(s, interventions);

  // kg restant : dernière pesée − tare, jamais supposé
  let kgRestant = null;
  let raison = null;
  if (etat === "rendue") raison = "bouteille rendue au fournisseur";
  else if (tare === null) raison = "tare non renseignée";
  else if (entree === null && liste.length === 0) raison = "poids à l'entrée non pesé";
  else if (dernier.kg === null) raison = `pesée manquante (${dernier.moment ? `${dernier.moment}, ` : ""}${dfr(dernier.date)})`;
  else if (dernier.kg - tare < -TOLERANCE_ECART_KG / 10) raison = `poids pesé (${kg(dernier.kg)}) inférieur à la tare (${kg(tare)}) : pesée à vérifier`;
  else kgRestant = Math.max(0, arrondi(dernier.kg - tare));

  const calculable = kgRestant !== null;
  let kgTexte;
  if (etat === "rendue") kgTexte = renduFournisseur?.texte || ETATS_BOUTEILLE.rendue;
  else if (!calculable) kgTexte = `${NON_CALCULABLE_KG} — ${raison}`;
  else if (etat === "sortie") kgTexte = `${kg(kgRestant)} au départ (pesée du ${dfr(dernier.date)}) — à repeser au retour`;
  else kgTexte = `${kg(kgRestant)} restant (pesée du ${dfr(dernier.date)}${dernier.moment ? `, ${dernier.moment}` : ""})`;

  const contenuEntree = contenu(entree);
  const derniereSortie = sorties.length ? sorties[sorties.length - 1] : null;
  const etatTexte = etat === "sortie" && derniereSortie
    ? `Sortie depuis le ${dfr(derniereSortie.date)}`
    : etat === "rendue" ? `Rendue au fournisseur le ${dfr(renduFournisseur?.date)}` : ETATS_BOUTEILLE.en_stock;

  return {
    bouteille: b,
    fluide: texte(b.fluide),
    etat,
    etatTexte,
    kgRestant,
    calculable,
    raison,
    kgTexte,
    dernierePesee: dernier.kg === null ? null : { date: dernier.date, kg: dernier.kg, moment: dernier.moment },
    kgAchetes: b.type === "neuve" && contenuEntree !== null && contenuEntree >= 0 ? contenuEntree : null,
    contenuEntree,
    renduFournisseur,
    sorties,
    ecarts,
    anomalies,
    mouvements: liste,
  };
}

/** Mouvements possibles selon l'état de la bouteille (l'écran ne propose que ceux-là). */
export function mouvementsPossibles(bilan) {
  if (!bilan || bilan.etat === "rendue") return [];
  if (bilan.etat === "sortie") return ["retour", "pesee"];
  return ["sortie", "pesee", "retour_fournisseur"];
}

/**
 * Bilans de toutes les bouteilles + stock par fluide (bouteilles non rendues).
 * Un kg non calculable n'est jamais compté comme 0 : la bouteille est
 * comptée dans `nonCalculables` et le total du fluide est dit partiel.
 * → { bilans, parFluide: [{ fluide, kg, bouteilles, nonCalculables, texte }] }
 */
export function syntheseStock(bouteilles, mouvements, { interventions = [] } = {}) {
  const bilans = (Array.isArray(bouteilles) ? bouteilles : []).map((b) => bilanBouteille(b, mouvements, { interventions }));
  const map = new Map();
  for (const bl of bilans) {
    if (bl.etat === "rendue") continue;
    const cle = normaliserFluide(bl.fluide) || "FLUIDE NON RENSEIGNÉ";
    const c = map.get(cle) || { fluide: texte(bl.fluide) || "fluide non renseigné", kg: 0, bouteilles: 0, nonCalculables: 0 };
    c.bouteilles += 1;
    if (bl.calculable) c.kg = arrondi(c.kg + bl.kgRestant);
    else c.nonCalculables += 1;
    map.set(cle, c);
  }
  const parFluide = [...map.values()].sort((a, b) => a.fluide.localeCompare(b.fluide, "fr")).map((c) => ({
    ...c,
    texte: c.nonCalculables === 0
      ? `${c.fluide} : ${kg(c.kg)} (${c.bouteilles} bouteille${c.bouteilles > 1 ? "s" : ""})`
      : c.nonCalculables === c.bouteilles
        ? `${c.fluide} : ${NON_CALCULABLE_KG} (${c.bouteilles} bouteille${c.bouteilles > 1 ? "s" : ""} sans pesée exploitable)`
        : `${c.fluide} : au moins ${kg(c.kg)} — total partiel, ${c.nonCalculables} bouteille${c.nonCalculables > 1 ? "s" : ""} sur ${c.bouteilles} non calculable${c.nonCalculables > 1 ? "s" : ""}`,
  }));
  return { bilans, parFluide };
}

/** Filtre des bilans : fluide, recherche (n°, fournisseur), bouteilles rendues affichées ou non. */
export function filtrerBilans(bilans, { fluide = "", recherche = "", inclureRendues = false } = {}) {
  const f = normaliserFluide(fluide);
  const q = texte(recherche).toLowerCase();
  return (Array.isArray(bilans) ? bilans : []).filter((bl) => {
    if (!inclureRendues && bl.etat === "rendue") return false;
    if (f && normaliserFluide(bl.fluide) !== f) return false;
    if (q && !`${texte(bl.bouteille?.numero)} ${texte(bl.bouteille?.fournisseur)}`.toLowerCase().includes(q)) return false;
    return true;
  });
}

// ─── Saisie (formulaire) ↔ lignes des tables ────────────────────────────────
const nombreOuNull = (v) => lireNombre(v);
const texteOuNull = (v) => texte(v) || null;

export function bouteilleVide(aujourdhui = "") {
  return { fluide: "", numero: "", fournisseur: "", type: "neuve", tare_kg: "", poids_entree_kg: "", date_entree: jour(aujourdhui) || "", observations: "" };
}
export function depuisLigneBouteille(l = {}) {
  const v = bouteilleVide();
  const n = (x) => (lireNombre(x) === null ? "" : nombreFr(lireNombre(x)).replace(/\u202f/g, ""));
  return { ...v, fluide: texte(l.fluide), numero: texte(l.numero), fournisseur: texte(l.fournisseur), type: texte(l.type) || "neuve",
    tare_kg: n(l.tare_kg), poids_entree_kg: n(l.poids_entree_kg), date_entree: jour(l.date_entree) || "", observations: texte(l.observations) };
}
/** Saisie → colonnes de energie_bouteilles (vide → null, jamais 0). */
export function versLigneBouteille(s = {}) {
  return {
    fluide: texte(s.fluide), numero: texte(s.numero), fournisseur: texteOuNull(s.fournisseur), type: texte(s.type),
    tare_kg: nombreOuNull(s.tare_kg), poids_entree_kg: nombreOuNull(s.poids_entree_kg), date_entree: jour(s.date_entree), observations: texteOuNull(s.observations),
  };
}
export function erreursBouteille(s = {}) {
  const e = [];
  if (!texte(s.fluide)) e.push("fluide");
  if (!texte(s.numero)) e.push("n° ou identifiant de la bouteille");
  if (!TYPES_BOUTEILLE.some((t) => t.id === s.type)) e.push("type (neuve ou récupération)");
  if (!jour(s.date_entree)) e.push("date d'entrée");
  const tare = lireNombre(s.tare_kg);
  if (texte(s.tare_kg) && (tare === null || tare <= 0)) e.push("tare (nombre de kg, plus que 0)");
  const p = lireNombre(s.poids_entree_kg);
  if (texte(s.poids_entree_kg) && (p === null || p < 0)) e.push("poids à l'entrée (nombre de kg)");
  return e;
}
/** Points qui n'empêchent pas l'enregistrement mais rendront le bilan non calculable. */
export function avertissementsBouteille(s = {}) {
  const a = [];
  if (!texte(s.tare_kg)) a.push("Tare non renseignée : le kg restant ne pourra pas être calculé.");
  if (!texte(s.poids_entree_kg)) a.push("Poids à l'entrée non pesé : le kg restant ne pourra pas être calculé avant une première pesée.");
  const tare = lireNombre(s.tare_kg); const p = lireNombre(s.poids_entree_kg);
  if (tare !== null && p !== null && p < tare) a.push("Poids à l'entrée inférieur à la tare : pesée à vérifier.");
  return a;
}

export function mouvementVide(type = "sortie", aujourdhui = "") {
  return { type, date_mouvement: jour(aujourdhui) || "", poids_kg: "", chantier_id: "", equipement_id: "", intervention_id: "", technicien_nom: "", observations: "" };
}
export function depuisLigneMouvement(l = {}) {
  const p = lireNombre(l.poids_kg);
  return { type: texte(l.type), date_mouvement: jour(l.date_mouvement) || "", poids_kg: p === null ? "" : nombreFr(p).replace(/\u202f/g, ""),
    chantier_id: texte(l.chantier_id), equipement_id: texte(l.equipement_id), intervention_id: texte(l.intervention_id),
    technicien_nom: texte(l.technicien_nom), observations: texte(l.observations) };
}
/** Saisie → colonnes de energie_bouteilles_mouvements ; la destination n'est gardée que pour une sortie. */
export function versLigneMouvement(s = {}, bouteilleId = null) {
  const sortie = s.type === "sortie";
  const l = {
    type: texte(s.type), date_mouvement: jour(s.date_mouvement), poids_kg: nombreOuNull(s.poids_kg),
    chantier_id: sortie ? texteOuNull(s.chantier_id) : null,
    equipement_id: sortie ? texteOuNull(s.equipement_id) : null,
    intervention_id: sortie ? texteOuNull(s.intervention_id) : null,
    technicien_nom: texteOuNull(s.technicien_nom), observations: texteOuNull(s.observations),
  };
  if (bouteilleId) l.bouteille_id = bouteilleId;
  return l;
}
export function erreursMouvement(s = {}) {
  const e = [];
  if (!TYPES_MOUVEMENT.some((t) => t.id === s.type)) e.push("type de mouvement");
  if (!jour(s.date_mouvement)) e.push("date");
  const p = lireNombre(s.poids_kg);
  if (texte(s.poids_kg) && (p === null || p < 0)) e.push("poids pesé (nombre de kg)");
  if (s.type === "pesee" && !texte(s.poids_kg)) e.push("poids pesé (une pesée de contrôle se pèse)");
  if (s.type === "sortie" && !texte(s.chantier_id) && !texte(s.equipement_id) && !texte(s.intervention_id)) e.push("destination (chantier, équipement ou intervention)");
  return e;
}
export function avertissementsMouvement(s = {}) {
  if (texte(s.poids_kg)) return [];
  return ["Poids non pesé : le bilan de la bouteille sera « non calculable — pesée manquante » tant qu'une pesée ne suit pas."];
}
