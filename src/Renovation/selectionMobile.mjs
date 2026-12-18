// ─────────────────────────────────────────────────────────────────────────────
// Plusieurs tâches d'un coup, sur téléphone (projet « Phasage sur téléphone,
// interface repensée (v2) », tâche 3 ; docs/projets/phasage-mobile-v2.md).
//
// Ce module décide QUELLES tâches reçoivent une action groupée et rédige les
// messages ; il n'écrit rien. L'écriture reste celle de la feuille « mise à
// jour rapide » et de l'ordinateur (majAvancementTache, toggleOuvrier,
// updateTache, rattacherTaches), appelée par l'écran pour chaque tâche
// retenue. Aucune règle nouvelle :
//   - avancement : une tâche suivie en quantités (même condition que la
//     feuille : MODE_QUANTITE et allumée, calculée par l'écran) est laissée
//     telle quelle — son avancement vient des comptes rendus ;
//   - ouvrier : on AJOUTE seulement ; une tâche où il figure déjà n'est pas
//     touchée (toggleOuvrier le retirerait) ; personne n'est jamais retiré ;
//   - « Tout choisir » : les tâches affichées par la vue dense (filtre actif,
//     finies repliées comprises : une tâche repliée n'est pas affichée).
//
// Module PUR (façade selectionMobile.js) : aucun accès Supabase, aucune
// horloge, aucun effet de bord. Les données arrivent en paramètre.
// ─────────────────────────────────────────────────────────────────────────────

/** Durée d'appui qui fait entrer dans le mode « plusieurs tâches ». */
export const DELAI_APPUI_LONG_MS = 500;
/** Au-delà de ce déplacement du doigt, c'est un défilement : l'appui long est annulé. */
export const SEUIL_DEPLACEMENT_PX = 10;
/** Boutons d'avancement groupé (« Fini » = 100 %). */
export const POURCENTAGES_GROUPES = [25, 50, 75, 100];

/** Le doigt a-t-il bougé assez pour que ce soit un défilement ? */
export function appuiDeplace(depart, point, seuil = SEUIL_DEPLACEMENT_PX) {
  if (!depart || !point) return false;
  return Math.hypot((point.x || 0) - (depart.x || 0), (point.y || 0) - (depart.y || 0)) > seuil;
}

/** Coche ou décoche une tâche (nouvel ensemble, ids en texte). */
export function basculerChoix(selection, id) {
  const n = new Set(selection || []);
  const k = String(id);
  if (n.has(k)) n.delete(k); else n.add(k);
  return n;
}

/** Ajoute une tâche (appui long : jamais de décochage). */
export function ajouterChoix(selection, id) {
  const n = new Set(selection || []);
  n.add(String(id));
  return n;
}

/** Ids des tâches affichées par la vue dense (vueOuvrageDense), dans l'ordre. */
export function idsVisibles(vue) {
  return [...(vue?.pleines || []), ...(vue?.finies || [])].map((l) => String(l.tache.id));
}

/** Toutes les tâches affichées sont-elles déjà choisies ? */
export function toutEstChoisi(selection, visibles) {
  const s = selection || new Set();
  return (visibles || []).length > 0 && visibles.every((id) => s.has(String(id)));
}

/**
 * « Tout choisir » : ajoute toutes les tâches affichées ; si elles l'étaient
 * déjà toutes, « Tout retirer » les enlève (les autres choix restent).
 */
export function choisirTout(selection, visibles) {
  const n = new Set(selection || []);
  if (toutEstChoisi(n, visibles)) visibles.forEach((id) => n.delete(String(id)));
  else visibles.forEach((id) => n.add(String(id)));
  return n;
}

/** Tâches choisies, dans l'ordre du phasage : { ouvrageId, ouvrage, tache }. */
export function tachesChoisies(ouvrages, selection) {
  const s = selection || new Set();
  const res = [];
  for (const o of ouvrages || []) {
    for (const t of o.taches || []) {
      if (s.has(String(t.id))) res.push({ ouvrageId: o.id, ouvrage: o, tache: t });
    }
  }
  return res;
}

/**
 * Avancement groupé : tâches à écrire et tâches laissées telles quelles.
 * @param {Array<{ enQuantite:boolean }>} entrees  enQuantite calculé par l'écran (même condition que la feuille)
 */
export function cibleAvancement(entrees) {
  const cibles = [], exclues = [];
  for (const e of entrees || []) (e.enQuantite ? exclues : cibles).push(e);
  return { cibles, exclues };
}

/** Ouvrier groupé : tâches où l'ajouter ; celles où il figure déjà ne bougent pas. */
export function cibleOuvrier(entrees, nom) {
  const cibles = [], deja = [];
  for (const e of entrees || []) {
    const liste = Array.isArray(e.tache?.ouvriers) ? e.tache.ouvriers : [];
    (liste.includes(nom) ? deja : cibles).push(e);
  }
  return { cibles, deja };
}

const pluriel = (n, un, plusieurs) => (n > 1 ? plusieurs : un);
/** « 1 tâche », « 3 tâches ». */
export const nbTaches = (n) => `${n} ${pluriel(n, "tâche", "tâches")}`;

/** Bandeau du haut. */
export function libelleBandeau(n) {
  if (!n) return "Aucune tâche choisie";
  return `${nbTaches(n)} ${pluriel(n, "choisie", "choisies")}`;
}

/** « 2026-12-18 » → « 18/12/2026 » (texte, sans horloge). */
export function dateCourte(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "";
}

/** Message après « 25 / 50 / 75 % / Fini ». Une exclusion est toujours dite. */
export function messageAvancement({ n, pct, exclues = 0 }) {
  const parties = [];
  if (n > 0) parties.push(`${nbTaches(n)} ${pluriel(n, "passée", "passées")} à ${pct} %`);
  if (exclues > 0) {
    parties.push(`${nbTaches(exclues)} ${pluriel(exclues, "suivie", "suivies")} en quantités ${pluriel(exclues, "laissée", "laissées")} telle${exclues > 1 ? "s" : ""} quelle${exclues > 1 ? "s" : ""} (avancement calculé depuis les comptes rendus)`);
  }
  if (!parties.length) return "Aucune tâche modifiée";
  return parties.join(" · ");
}

/** Message après « Affecter un ouvrier ». */
export function messageOuvrier({ nom, n, deja = 0 }) {
  const parties = [];
  if (n > 0) parties.push(`${nom} affecté à ${nbTaches(n)}`);
  if (deja > 0) parties.push(n > 0 ? `déjà sur ${nbTaches(deja)}` : `${nom} était déjà sur ${pluriel(deja, "la tâche choisie", `les ${deja} tâches choisies`)}`);
  return parties.join(" · ") || "Aucune tâche modifiée";
}

/** Message après « Planifier une date ». */
export function messageDate({ n, dateISO }) {
  return `${nbTaches(n)} ${pluriel(n, "planifiée", "planifiées")} le ${dateCourte(dateISO)}`;
}

/** Message après « Rattacher à une pièce » (nomPiece null = détachées). */
export function messagePiece({ n, nomPiece }) {
  return nomPiece
    ? `${nbTaches(n)} ${pluriel(n, "rattachée", "rattachées")} à ${nomPiece}`
    : `${nbTaches(n)} ${pluriel(n, "détachée", "détachées")} de leur pièce`;
}
