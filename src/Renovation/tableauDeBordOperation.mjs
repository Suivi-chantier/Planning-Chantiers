// tableauDeBordOperation.mjs — règles de sélection et de tri du Tableau de bord
// de la page Opération (projet refonte-page-operation-fiche-chantier, tâche 3) :
// photo du bâtiment, notes des logements, to-do des logements.
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre (date du jour, identifiant, instant compris).
// Façade front : tableauDeBordOperation.js.
//
// Construction d'une to-do (nouvelleTodo) et patch de coche (patchCoche) :
// MÊME forme que la page Notes & To-do, qui les utilise aussi — une to-do
// ajoutée depuis l'opération est indiscernable d'une to-do ajoutée depuis
// Notes & To-do.

// ── Photo du bâtiment ────────────────────────────────────────────────────────
// Une opération n'a pas (encore) de photo propre : on prend celle du premier
// logement qui en a une, dans l'ordre des logements, et on dit lequel.
// photoParChantier : { [chantier_id]: url } — la photo de la fiche chantier
// (phasages.photo_batiment, retrouvé par trouverPhasage comme sur la fiche).
// Retour : { url, source: "operation" | "logement", chantierId, chantierNom }
// ou null quand aucune photo n'existe.
export function choisirPhotoOperation({ photoOperation = null, chantiersOp = [], photoParChantier = {} } = {}) {
  const propre = typeof photoOperation === "string" ? photoOperation.trim() : "";
  if (propre) return { url: propre, source: "operation", chantierId: null, chantierNom: null };
  for (const c of chantiersOp || []) {
    const url = typeof photoParChantier?.[c?.id] === "string" ? photoParChantier[c.id].trim() : "";
    if (url) return { url, source: "logement", chantierId: c.id, chantierNom: c.nom || c.id };
  }
  return null;
}

// ── Notes du chantier → texte lisible ────────────────────────────────────────
// Les notes de la fiche sont du HTML simple (gras, italique, couleur) écrit
// par l'éditeur de la fiche. Sur l'opération on les lit en texte brut : les
// retours à la ligne sont gardés, les balises retirées, les entités décodées.
const ENTITES = { nbsp: " ", amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", "#39": "'" };
export function htmlNoteVersTexte(html) {
  if (typeof html !== "string" || !html) return "";
  const t = html
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*(div|p)(\s[^>]*)?>/gi, "\n")
    .replace(/<\/\s*(li|h[1-6])\s*>/gi, "\n")
    .replace(/<[^>]*>/g, "")
    .replace(/&(nbsp|amp|lt|gt|quot|apos|#39);/gi, (_, e) => ENTITES[e.toLowerCase()] ?? "")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(parseInt(n, 10)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n");
  return t.trim();
}

// Notes regroupées par logement, dans l'ordre des logements de l'opération.
// lignes : [{ chantier_id, contenu, updated_at }] (table chantier_notes).
// Retour : { avecNote: [{ chantierId, nom, couleur, texte, majLe }], sansNote: [{ chantierId, nom }] }
// Une note vide (ou réduite à des balises) compte comme « sans note ».
export function notesParLogement(chantiersOp = [], lignes = []) {
  const parId = {};
  (lignes || []).forEach((l) => { if (l && l.chantier_id) parId[l.chantier_id] = l; });
  const avecNote = [];
  const sansNote = [];
  (chantiersOp || []).forEach((c) => {
    const l = parId[c.id];
    const texte = htmlNoteVersTexte(l?.contenu || "");
    if (texte) avecNote.push({ chantierId: c.id, nom: c.nom || c.id, couleur: c.couleur || null, texte, majLe: l.updated_at || null });
    else sansNote.push({ chantierId: c.id, nom: c.nom || c.id });
  });
  return { avecNote, sansNote };
}

// ── To-do des logements de l'opération ──────────────────────────────────────
const PRIO_ORDRE = { haute: 0, normale: 1, basse: 2 };

// « en retard » = non faite et date limite strictement avant aujourd'hui
// (même règle que la bulle « Mes tâches »).
export function estEnRetard(todo, todayISO) {
  return !!todo && !todo.fait && !!todo.date_limite && !!todayISO && todo.date_limite < todayISO;
}

// Filtre les to-do rattachées à un logement de l'opération (une to-do sans
// chantier n'apparaît jamais) et les trie : non faites d'abord — en retard,
// puis priorité, puis échéance la plus proche, puis la plus récente — ;
// faites ensuite, la dernière cochée en premier.
export function todosOperation(todos = [], chantierIds = [], todayISO = "") {
  const ids = new Set(chantierIds || []);
  const liste = (Array.isArray(todos) ? todos : []).filter((t) => t && t.chantier_id && ids.has(t.chantier_id));
  const ouvertes = liste.filter((t) => !t.fait).sort((a, b) => {
    const ra = estEnRetard(a, todayISO) ? 0 : 1, rb = estEnRetard(b, todayISO) ? 0 : 1;
    if (ra !== rb) return ra - rb;
    const pa = PRIO_ORDRE[a.priorite] ?? 1, pb = PRIO_ORDRE[b.priorite] ?? 1;
    if (pa !== pb) return pa - pb;
    const da = a.date_limite || "9999-12-31", db = b.date_limite || "9999-12-31";
    if (da !== db) return da < db ? -1 : 1;
    return String(b.created_at || "").localeCompare(String(a.created_at || ""));
  });
  const faites = liste.filter((t) => t.fait).sort((a, b) =>
    String(b.fait_le || b.created_at || "").localeCompare(String(a.fait_le || a.created_at || "")));
  return { ouvertes, faites };
}

// Construit une to-do au format de la page Notes & To-do (planning_config,
// clé bloc_todos). id et maintenant (ISO) sont fournis par l'appelant.
export function nouvelleTodo({
  id, maintenant, texte, priorite = "normale", assignes = [], date_limite = null, echeance_type = null,
  note = "", chantier = null, auteurEmail = null, auteurNom = null,
}) {
  const liste = Array.isArray(assignes) ? assignes : [];
  const premier = liste[0] || null;
  return {
    id,
    texte: String(texte || "").trim(),
    priorite,
    fait: false,
    created_at: maintenant,
    created_by_email: auteurEmail,
    created_by_nom: auteurNom,
    assignes: liste.length > 0 ? liste : null,
    // Champs historiques (1er assigné) : compat BulleTodo / clients PWA pas rechargés.
    assigne_email: premier ? premier.email : null,
    assigne_nom: premier ? premier.nom : null,
    date_limite: date_limite || null,
    echeance_type: date_limite ? (echeance_type || null) : null,
    note: String(note || "").trim() || null,
    chantier_id: chantier ? chantier.id : null,
    chantier_nom: chantier ? chantier.nom : null,
    chantier_couleur: chantier ? chantier.couleur : null,
  };
}

// Patch appliqué quand on coche / décoche une to-do : on trace qui l'a close.
export function patchCoche(devientFait, { email = null, nom = null, maintenant = null } = {}) {
  return devientFait
    ? { fait: true, fait_le: maintenant, fait_par_email: email, fait_par_nom: nom }
    : { fait: false, fait_le: null, fait_par_email: null, fait_par_nom: null };
}
