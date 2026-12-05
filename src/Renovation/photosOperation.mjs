// ─────────────────────────────────────────────────────────────────────────────
// PHOTOS D'UNE OPÉRATION — onglet « Photo » de la page Opération
// (projet refonte-page-operation-fiche-chantier, tâche 5).
//
// Module PUR : aucun accès Supabase, aucune horloge, aucun effet de bord. Les
// données arrivent en paramètre. Façade front : photosOperation.js.
//
// Les sources sont celles de la fiche chantier, rien de plus :
//   - « batiment » : la photo du bâtiment (phasages.photo_batiment, phasage
//     retrouvé par trouverPhasage, comme la fiche) ;
//   - « equipe »   : les « Photos des équipes » (table rapports : photos de la
//     vue chantier et photos jointes à chaque tâche) — même découpage que la
//     galerie de la fiche ;
//   - « cycle_vie » : les preuves jointes aux étapes du cycle de vie quand ce
//     sont des images (bucket privé : l'écran demande une URL signée).
// ─────────────────────────────────────────────────────────────────────────────

export const SOURCES_PHOTO = Object.freeze({
  batiment: "Photo du bâtiment",
  equipe: "Photos des équipes",
  cycle_vie: "Preuves du cycle de vie",
});

// Date d'un compte rendu → "AAAA-MM-JJ" | null. La colonne date_rapport est
// écrite « JJ/MM/AAAA » par l'espace ouvrier ; une forme ISO est aussi lue.
export function dateRapportISO(v) {
  const s = String(v ?? "").trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return null;
}

// Photos des équipes d'un ensemble de comptes rendus : même découpage que la
// galerie « Photos des équipes » de la fiche (photos de la vue chantier, puis
// photos de chaque tâche, libellée par la tâche prévue).
export function photosDesRapports(rapports = []) {
  const out = [];
  for (const r of rapports || []) {
    const date = dateRapportISO(r?.date_rapport);
    for (const url of Array.isArray(r?.photos_chantier) ? r.photos_chantier : []) {
      if (typeof url === "string" && url.trim()) out.push({ url, ouvrier: r.ouvrier || "", date, legende: "Vue chantier", source: "equipe" });
    }
    for (const t of Array.isArray(r?.taches) ? r.taches : []) {
      for (const url of Array.isArray(t?.photos) ? t.photos : []) {
        if (typeof url === "string" && url.trim()) out.push({ url, ouvrier: r.ouvrier || "", date, legende: t.planifie || "Tâche", source: "equipe" });
      }
    }
  }
  return out;
}

const EXT_IMAGE = /\.(jpe?g|png|gif|webp|heic|heif|bmp|avif)$/i;
/** Une pièce jointe est-elle une image ? (type MIME, sinon extension du nom). */
export function estImagePieceJointe(pj) {
  if (!pj || !pj.path) return false;
  const type = String(pj.type || "").toLowerCase();
  if (type) return type.startsWith("image/");
  return EXT_IMAGE.test(String(pj.nom || pj.path));
}

// Preuves images des étapes du cycle de vie d'un logement.
// etats : { [etapeId]: { pieces_jointes } } (etatsCycleVie) ; nonReprises :
// anciennes étapes sans équivalent ; nomEtape : id → libellé.
export function photosCycleVie({ etats = {}, nonReprises = [], nomEtape = (id) => id } = {}) {
  const out = [];
  const ajouter = (pjs, legende) => {
    for (const pj of Array.isArray(pjs) ? pjs : []) {
      if (!estImagePieceJointe(pj)) continue;
      out.push({ path: pj.path, url: null, ouvrier: pj.auteur || "", date: dateRapportISO(pj.date), legende, source: "cycle_vie" });
    }
  };
  for (const [id, etat] of Object.entries(etats || {})) ajouter(etat?.pieces_jointes, nomEtape(id));
  for (const n of nonReprises || []) ajouter(n?.etat?.pieces_jointes, n?.nom || n?.id);
  return out;
}

const parDateDesc = (a, b) => (a.date && b.date ? b.date.localeCompare(a.date) : a.date ? -1 : b.date ? 1 : 0);

/**
 * Galerie de l'opération, groupée par logement (ordre des logements de
 * l'opération), puis par jour (le plus récent d'abord ; sans date en dernier).
 *
 * parChantier : { [chantierId]: { batiment: url|null, equipe: [], cycleVie: [] } }
 * → { logements: [{ id, nom, total, compte: {batiment, equipe, cycle_vie},
 *                   jours: [{ date, photos }] }], total }
 */
export function galerieOperation({ chantiersOp = [], parChantier = {} } = {}) {
  const logements = (chantiersOp || []).map((c) => {
    const src = parChantier?.[c.id] || {};
    const batiment = typeof src.batiment === "string" && src.batiment.trim()
      ? [{ url: src.batiment, ouvrier: "", date: null, legende: "Photo du bâtiment", source: "batiment" }] : [];
    const datees = [...(src.equipe || []), ...(src.cycleVie || [])].slice().sort(parDateDesc);
    const jours = [];
    if (batiment.length) jours.push({ date: "batiment", photos: batiment });
    for (const p of datees) {
      const cle = p.date || "sans-date";
      const dernier = jours[jours.length - 1];
      if (dernier && dernier.date === cle) dernier.photos.push(p);
      else jours.push({ date: cle, photos: [p] });
    }
    return {
      id: c.id, nom: c.nom || c.id,
      total: batiment.length + datees.length,
      compte: { batiment: batiment.length, equipe: (src.equipe || []).length, cycle_vie: (src.cycleVie || []).length },
      jours,
    };
  });
  return { logements, total: logements.reduce((s, l) => s + l.total, 0) };
}

// Comptes rendus du plus récent au plus ancien (fiche chantier, tâche 8).
// date_rapport est un TEXTE « JJ/MM/AAAA » : un tri SQL dessus est
// alphabétique (« 30/09 » passait avant « 01/12 »). On trie donc sur la date
// convertie ; une date illisible va en dernier, jamais à une place inventée.
// Tri stable : à date égale, l'ordre reçu est conservé.
export function trierRapportsRecentsDabord(rapports = []) {
  return (rapports || [])
    .map((r, i) => ({ r, i, d: dateRapportISO(r?.date_rapport) }))
    .sort((a, b) => (a.d && b.d ? b.d.localeCompare(a.d) || a.i - b.i : a.d ? -1 : b.d ? 1 : a.i - b.i))
    .map((x) => x.r);
}

// Date d'un compte rendu pour l'affichage : « JJ/MM/AAAA », ou « date
// inconnue » si elle est illisible (jamais « Invalid Date »).
export function libelleDateRapport(v) {
  const iso = dateRapportISO(v);
  if (!iso) return "date inconnue";
  const [a, m, j] = iso.split("-");
  return `${j}/${m}/${a}`;
}
