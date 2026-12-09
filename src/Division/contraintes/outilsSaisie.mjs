// Outils de saisie de l'écran Contraintes — réécriture PURE de l'interface de Profero Plan :
// features/editor/drawing.ts (accrochage, construction des géométries en MÈTRES), pick.ts (désignation),
// symbols.ts (codage visuel), app/PlanStage.tsx (type de contrainte par outil, opération créée) et
// features/editor/PropertiesPanel.tsx (opérations des fiches : nature des murs, valeurs, confirmation,
// existence, verrou, commentaire, position, suppression, contraintes rattachées).
//
// Chaque outil produit EXACTEMENT l'opération de Profero Plan (format { op, … } de plan_state.py) ;
// l'opération est ensuite appliquée par executerActionPlan (versions, annuler / rétablir, conflits).
// Aucune géométrie n'est « devinée » : une saisie insuffisante ne produit rien.

import { TYPES, BY_TYPE } from "../regles/catalogue.mjs";

// ── Outils (PlanStage TOOL_META) ─────────────────────────────────────────────
export const OUTILS = Object.freeze({
  select: { libelle: "Sélection", aide: "Cliquez un élément ; glissez pour déplacer la vue ; molette pour zoomer." },
  point: { libelle: "Point", aide: "Cliquez pour placer la contrainte (accrochage aux sommets)." },
  line: { libelle: "Ligne", aide: "Cliquez les points ; double-clic ou Entrée pour terminer ; Échap pour annuler." },
  polygon: { libelle: "Zone", aide: "Cliquez les sommets ; double-clic ou Entrée pour fermer la zone ; Échap pour annuler." },
  measure: { libelle: "Mesure", aide: "Deux clics pour mesurer (accrochage aux sommets)." },
});
export const LISTE_OUTILS = Object.freeze(["select", "point", "line", "polygon", "measure"]);

/** Géométrie de CONTRAINTE saisie par l'outil (toolGeometry). */
export const GEOMETRIE_OUTIL = Object.freeze({ select: null, point: "Point", line: "LineString", polygon: "Polygon", measure: null });
/** Type proposé par défaut pour chaque géométrie (DEFAULT_TYPE). */
export const TYPE_PAR_DEFAUT = Object.freeze({ Point: "SOIL_STACK", LineString: "INTERIOR_DOOR", Polygon: "MANDATORY_CIRCULATION_ZONE" });

/** Types du référentiel saisissables avec un outil (dans l'ordre du référentiel). */
export function typesPourOutil(outil) {
  const g = GEOMETRIE_OUTIL[outil];
  return g ? TYPES.filter((t) => t.geometries.includes(g)) : [];
}
/** Type actif après changement d'outil : conservé s'il convient, sinon le type par défaut. */
export function typeActif(outil, courant) {
  const g = GEOMETRIE_OUTIL[outil];
  const types = typesPourOutil(outil);
  if (!g || types.some((t) => t.type === courant)) return courant;
  return TYPE_PAR_DEFAUT[g] ?? types[0]?.type ?? "";
}

// ── Accrochage et construction (drawing.ts) ──────────────────────────────────
/** Point accroché : sommet le plus proche à moins de `tolMonde` m, sinon la grille (si pas), sinon le point. */
export function accrocher(p, sommets, tolMonde, pasGrille = null) {
  let meilleur = null;
  let d0 = tolMonde;
  for (const v of sommets) {
    const d = Math.hypot(v[0] - p[0], v[1] - p[1]);
    if (d <= d0) { meilleur = v; d0 = d; }
  }
  if (meilleur) return { point: [meilleur[0], meilleur[1]], accroche: "vertex" };
  if (pasGrille) return { point: [Math.round(p[0] / pasGrille) * pasGrille, Math.round(p[1] / pasGrille) * pasGrille], accroche: "grid" };
  return { point: [p[0], p[1]], accroche: null };
}

/** Géométrie saisie (buildGeometry) ; null si la saisie est insuffisante. */
export function geometrieSaisie(outil, points) {
  const net = points.filter((p, i) => i === 0 || p[0] !== points[i - 1][0] || p[1] !== points[i - 1][1]);
  if (outil === "point") return net.length >= 1 ? { type: "Point", coordinates: net[0] } : null;
  if (outil === "line") return net.length >= 2 ? { type: "LineString", coordinates: [...net] } : null;
  if (outil === "polygon") {
    if (net.length < 3) return null;
    const anneau = [...net];
    const [f, l] = [anneau[0], anneau[anneau.length - 1]];
    if (f[0] !== l[0] || f[1] !== l[1]) anneau.push(f);
    return { type: "Polygon", coordinates: [anneau] };
  }
  return null;
}

/** Sommets accrochables (collectVertices), hors nuages de points. */
export function sommetsAccrochables(geometries, limite = 20000) {
  const out = [];
  const parcourir = (c) => {
    if (out.length >= limite) return;
    if (Array.isArray(c) && c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number") out.push([c[0], c[1]]);
    else if (Array.isArray(c)) c.forEach(parcourir);
  };
  for (const g of geometries) if (g && g.type !== "MultiPoint") parcourir(g.coordinates);
  return out;
}

// ── Désignation (pick.ts) ────────────────────────────────────────────────────
function distSegment(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  const t = l2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}
function distChemin(p, pts) {
  let d = Infinity;
  for (let i = 0; i + 1 < pts.length; i++) d = Math.min(d, distSegment(p, pts[i], pts[i + 1]));
  return d;
}
export function dansAnneau(p, anneau) {
  let dedans = false;
  for (let i = 0, j = anneau.length - 1; i < anneau.length; j = i++) {
    const [xi, yi] = anneau[i], [xj, yj] = anneau[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}
/**
 * Élément désigné (pickObject) : élément ponctuel / linéaire / contour à moins de `tolPx` (le plus
 * proche) ; sinon le plus petit polygone (selon area_m2 du moteur) qui contient le point.
 * elements : [{ id, geometry, area_m2 }].
 */
export function elementSous(elements, p, tolPx, echelle) {
  const tol = tolPx / echelle;
  let best = null;
  for (const o of elements) {
    const g = o.geometry || {};
    let d = Infinity;
    if (g.type === "Point") d = Math.hypot(p[0] - g.coordinates[0], p[1] - g.coordinates[1]);
    else if (g.type === "LineString") d = distChemin(p, g.coordinates);
    else if (g.type === "Polygon") d = distChemin(p, g.coordinates[0]);
    if (d <= tol && (!best || d < best.d)) best = { id: o.id, d };
  }
  if (best) return best.id;
  let dedans = null;
  for (const o of elements) {
    const g = o.geometry || {};
    if (g.type !== "Polygon" || !dansAnneau(p, g.coordinates[0])) continue;
    if (!dedans || (o.area_m2 ?? Infinity) < (dedans.area_m2 ?? Infinity)) dedans = o;
  }
  return dedans ? dedans.id : null;
}

/** Éléments désignables d'un état (objets hors nuages de points, murs par leur emprise, contraintes dessinées). */
export function elementsDesignables(objets, contraintes) {
  return [
    ...objets.filter((o) => o.kind !== "MULTIPOINT" && o.geometry).map((o) => {
      const fp = o.properties?.footprint_m;
      if (fp && o.element_type === "WALL") {
        const p = o.properties;
        return { id: o.id, geometry: { type: "Polygon", coordinates: [[...fp, fp[0]]] }, area_m2: (p.thickness_m ?? 0.3) * (p.length_m ?? 1) };
      }
      return { id: o.id, geometry: o.geometry, area_m2: o.area_m2 };
    }),
    ...contraintes.filter((c) => c.geometry).map((c) => ({ id: c.id, geometry: c.geometry, area_m2: 0 })),
  ];
}

// ── Codage visuel (symbols.ts) : forme + motif de trait + code texte, jamais la seule couleur ──
export const STYLE_CATEGORIE = Object.freeze({
  STRUCTURE: { couleur: "#9a3412", forme: "square", tirets: [], libelle: "Structure (carré, trait plein)" },
  NETWORK: { couleur: "#1d4ed8", forme: "circle", tirets: [6, 3], libelle: "Réseaux (cercle, tirets)" },
  ENVELOPE: { couleur: "#0f766e", forme: "triangle", tirets: [10, 3, 2, 3], libelle: "Enveloppe (triangle, trait mixte)" },
  CIRCULATION: { couleur: "#a16207", forme: "diamond", tirets: [2, 3], libelle: "Circulation (losange, pointillés)" },
  GEOMETRY: { couleur: "#7e22ce", forme: "hexagon", tirets: [12, 4], libelle: "Géométrie (hexagone, tirets longs)" },
});
export const STYLE_MUR = Object.freeze({
  BEARING: { remplissage: "#1f2937", tirets: undefined, epaisseur: 2.5, libelle: "Porteur (plein foncé, contour épais)" },
  NON_BEARING: { remplissage: "#d1d5db", tirets: [6, 3], epaisseur: 1.2, libelle: "Non porteur (clair, contour tireté)" },
  UNKNOWN: { remplissage: "#9ca3af", tirets: [1.5, 2.5], epaisseur: 1, libelle: "Nature inconnue (gris, contour pointillé)" },
});
export function pointsForme(forme, cx, cy, r) {
  const n = { square: 4, circle: 16, triangle: 3, diamond: 4, hexagon: 6 }[forme];
  const rot = { square: Math.PI / 4, circle: 0, triangle: -Math.PI / 2, diamond: 0, hexagon: 0 }[forme];
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = rot + (2 * Math.PI * i) / n;
    out.push(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  return out;
}
/** Étiquette d'une contrainte sur le plan : symbole, « ? » si non confirmée, cadenas si verrouillée. */
export const etiquetteContrainte = (c) => `${BY_TYPE[c.type]?.symbol ?? c.type}${c.confirmation !== "CONFIRMED" ? "?" : ""}${c.locked ? " 🔒" : ""}`;

/** Nature structurelle de chaque mur (contrainte WALL_STRUCTURE, valeur saisie) — affichage (PlanStage.wallStatus). */
export function statutsMurs(contraintes) {
  return Object.fromEntries(contraintes.filter((c) => c.type === "WALL_STRUCTURE" && c.target_stable_id)
    .map((c) => [c.target_stable_id, String(c.values?.status ?? "UNKNOWN")]));
}

// ── Opérations (format de Profero Plan) ──────────────────────────────────────
/** Outil de dessin : contrainte du type choisi avec la géométrie saisie (PlanStage.onGeometry). */
export const opAjout = (type, geometrie) => ({ op: "add_constraint", type, geometry: geometrie });
/** « Ajouter une contrainte rattachée » à un objet (ex. hauteur sous plafond d'une pièce). */
export const opRattacher = (cible, type) => ({ op: "add_constraint", type, target_stable_id: cible });
/** Nature structurelle d'un mur (boutons Porteur / Non porteur / Inconnu). */
export const opNatureMur = (mur, statut) => ({ op: "set_wall_structure", wall_stable_id: mur, status: statut });
/** « Cloison modifiable » (oui / non / inconnu) : « oui » sur un mur de nature inconnue le déclare non porteur. */
export function opCloisonModifiable(mur, valeur, statutActuel) {
  return { op: "set_wall_structure", wall_stable_id: mur, ...(valeur === "true" && statutActuel === "UNKNOWN" ? { status: "NON_BEARING" } : {}),
    modifiable: valeur === "" ? null : valeur === "true" };
}
/** Valeur saisie → valeur (fromInput) : champ vide = INCONNU (null), jamais une valeur par défaut. */
export function valeurSaisie(champ, s) {
  if (s === "" || s === null || s === undefined) return null;
  if (champ.kind === "number") return Number(String(s).replace(",", "."));
  if (champ.kind === "bool") return s === "true";
  return s;
}
/** Valeur → texte du formulaire (toInput). */
export const texteSaisie = (v) => (v === null || v === undefined ? "" : String(v));
/** Saisie numérique illisible (le bouton « Enregistrer les valeurs » reste inactif). */
export function saisieInvalide(type, saisie) {
  return (BY_TYPE[type]?.fields ?? []).some((f) => f.kind === "number" && saisie[f.name] && Number.isNaN(Number(String(saisie[f.name]).replace(",", "."))));
}
/** « Enregistrer les valeurs » : tous les champs du type, vides = inconnus. */
export function opValeurs(contrainte, type, saisie) {
  return { op: "update_constraint", stable_id: contrainte,
    values: Object.fromEntries((BY_TYPE[type]?.fields ?? []).map((f) => [f.name, valeurSaisie(f, saisie[f.name] ?? "")])) };
}
export const opConfirmation = (contrainte, valeur) => ({ op: "update_constraint", stable_id: contrainte, confirmation: valeur });
export const opExistence = (contrainte, valeur) => ({ op: "update_constraint", stable_id: contrainte, existence: valeur });
export const opSupprimer = (contrainte) => ({ op: "delete_constraint", stable_id: contrainte });
/** Bouton Verrouiller / Déverrouiller (bascule). */
export const opVerrou = (element, verrouille) => ({ op: "set_locked", stable_id: element, locked: !verrouille });
/** « Enregistrer le commentaire » : texte vide = commentaire effacé. */
export const opCommentaire = (element, texte) => ({ op: "set_comment", stable_id: element, comment: texte || null });
/** Position saisie (x, y en m, virgule acceptée) ou glisser sur le plan : nouvelle position d'un élément ponctuel. */
export function opDeplacer(contrainte, x, y) {
  return { op: "update_constraint", stable_id: contrainte, geometry: { type: "Point", coordinates: [Number(String(x).replace(",", ".")), Number(String(y).replace(",", "."))] } };
}
/** Reclasser un objet (Mode Expert de l'original) : type, ou « NONE » = aucun de ces types. */
export const opReclasser = (objet, valeur) => ({ op: "classify", stable_id: objet, element_type: valeur === "NONE" ? null : valeur });
/** « Confirmer « Mur » » sur un objet proposé. */
export const opConfirmerObjet = (objet) => ({ op: "confirm_elements", stable_ids: [objet] });

/** Types de contraintes rattachables à un objet (hors nature du mur, hors doublon unique). */
export function typesRattachables(objet, rattachees) {
  return TYPES.filter((t) => objet?.element_type && t.targets.includes(objet.element_type) && t.type !== "WALL_STRUCTURE"
    && !(t.unique_per_target && rattachees.some((c) => c.type === t.type)));
}

/**
 * Opération produite par un outil de l'écran, décrit comme dans les cas de référence
 * (tests/division/contraintes) : { outil, … }. null si la saisie ne produit rien.
 * `revue` : nécessaire pour « confirmer_elements ».
 */
export function operationOutil(o, revue = null) {
  switch (o.outil) {
    case "point": case "line": case "polygon": {
      const g = geometrieSaisie(o.outil, o.clics);
      return g ? opAjout(o.type, g) : null;
    }
    case "nature_mur": return opNatureMur(o.mur, o.statut);
    case "cloison_modifiable": return opCloisonModifiable(o.mur, o.valeur, o.statut_actuel);
    case "rattacher": return opRattacher(o.cible, o.type);
    case "valeurs": return saisieInvalide(o.type, o.saisie) ? null : opValeurs(o.contrainte, o.type, o.saisie);
    case "existence": return opExistence(o.contrainte, o.valeur);
    case "confirmation": return opConfirmation(o.contrainte, o.valeur);
    case "verrou": return opVerrou(o.element, o.verrouille);
    case "commentaire": return opCommentaire(o.element, o.texte);
    case "deplacer": return opDeplacer(o.contrainte, o.x, o.y);
    case "supprimer": return opSupprimer(o.contrainte);
    case "confirmer_elements": return revue ? { op: "confirm_elements", stable_ids: Object.values(revue.unconfirmed_elements).flat() } : null;
    default: return null;
  }
}

/** Libellés (écran). */
export const LIBELLE_CONFIRMATION = Object.freeze({
  CONFIRMED: "Confirmée", OBSERVED: "Observée (non vérifiée)", PROPOSED: "Supposée", UNKNOWN: "Inconnue",
});
export const LIBELLE_EXISTENCE = Object.freeze({ EXISTING: "Existant", PLANNED: "Projeté", UNKNOWN: "Inconnu" });
export const LIBELLE_MUR = Object.freeze({ BEARING: "Porteur", NON_BEARING: "Non porteur", UNKNOWN: "Inconnu" });
export const LIBELLE_OBJET = Object.freeze({ WALL: "Mur", DOOR: "Porte", WINDOW: "Fenêtre", ROOM: "Pièce", OPENING: "Ouverture" });
