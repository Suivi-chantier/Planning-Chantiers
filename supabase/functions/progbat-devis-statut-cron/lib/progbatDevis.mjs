// COPIE GÉNÉRÉE — ne pas éditer ici. Source : src/Renovation/progbatDevis.mjs (node scripts/sync-progbat-edge-lib.mjs)
// ─────────────────────────────────────────────────────────────────────────────
// progbatDevis — LECTURE SEULE des devis ProGBat (tableau d'avancement des
// situations, tâche 1a-bis : docs/projets/tableau-avancement-situations.md).
//
// L'application ne connaissait un devis ProGBat que par ses factures
// (chantier_factures_client.progbat_quote_id). Ce module transforme la liste
// GET /company/quotes en lignes de la table public.progbat_devis : code
// (« D-260264 »), libellé, affaire / chantier ProGBat, client, montant HT,
// statut et date de statut (date d'acceptation quand le devis est accepté),
// nature principal / avenant.
//
// UN SEUL VERBE VERS ProGBat : GET. Le module ne sait pas appeler ProGBat :
// l'appelant (Edge Function progbat-devis-statut-cron, action « devis ») lui
// passe `progbat.lirePage({ limit, offset })`, qui ne fait que des GET.
// La seule écriture est dans la base Profero (table progbat_devis) : jamais de
// suppression ; un devis qui disparaît de ProGBat est marqué
// present_dans_progbat = false, et seulement si la liste a été lue en entier.
//
// MODULE PUR : aucun accès Supabase, aucune horloge (`maintenant` injecté),
// aucun effet de bord. Façade front : progbatDevis.js. Copié dans
// supabase/functions/progbat-devis-statut-cron/lib/ par
// scripts/sync-progbat-edge-lib.mjs. Vérifié par scripts/verif-progbat-devis.mjs
// (données fictives).
//
// PRINCIPAL OU AVENANT. ProGBat ne le dit pas : la réponse d'un devis n'a ni
// champ « avenant », ni devis parent (vérifié le 12/12/2026 sur la forme de
// GET /company/quotes : id, code, object, businessId / businessLabel, yardId /
// yardLabel, thirdId, clientName, dealNetTotal, status, statusDate,
// documentDate, revisionNumber…). Meilleur indicateur fiable, vérifié sur les
// 445 devis réels le 12/12/2026 (Kathleen : 1 devis + 2 avenants, comme
// l'Excel de l'intervenante) :
//   1. le libellé dit « avenant » / « travaux supplémentaires » / « TS » ;
//   2. sinon, le devis porte sur le MÊME chantier ProGBat (yardId) qu'un devis
//      accepté, et il est daté (documentDate) APRÈS le premier devis accepté de
//      ce chantier ProGBat : c'est un devis venu s'ajouter au marché signé.
//      Les devis d'une même date (Briollay : 7 lots signés le même jour)
//      restent tous principaux. Un devis refusé n'est jamais classé avenant
//      par la date.
// Sinon → principal. Le motif est enregistré (nature_motif) pour que l'écran
// le dise au survol.
// ─────────────────────────────────────────────────────────────────────────────

export const TABLE_DEVIS = "progbat_devis";
export const PAGE_DEVIS = 100;
/** Garde : 30 pages de 100 = 3 000 devis. Au-delà, la lecture est déclarée incomplète. */
export const MAX_PAGES_DEVIS = 30;

export const NATURE = Object.freeze({ PRINCIPAL: "principal", AVENANT: "avenant" });

/** Colonnes écrites, et elles seules (liste blanche). */
export const CHAMPS_ECRITS_DEVIS = Object.freeze([
  "progbat_quote_id", "code", "objet",
  "progbat_business_id", "affaire_libelle", "progbat_yard_id", "yard_libelle",
  "progbat_third_id", "client_nom",
  "montant_ht", "montant_tva", "montant_ttc",
  "statut", "statut_le", "date_document", "date_validite", "revision_numero",
  "nature", "nature_motif", "present_dans_progbat", "lu_le",
]);

const str = (v) => (v == null ? "" : String(v).replace(/\s+/g, " ").trim());
const texteOuNull = (v) => str(v) || null;

/** Identifiant ProGBat exploitable : entier > 0 ; 0, vide ou illisible → null. */
export function idProgbat(v) {
  if (v === null || v === undefined || v === "") return null;
  const s = String(v).trim();
  if (!/^\d+$/.test(s)) return null;
  const n = Number(s);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Montant : nombre fini arrondi au centime, sinon null (jamais 0 par défaut). */
export function montant(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : null;
}

/**
 * Date « AAAA-MM-JJ » (les 10 premiers caractères d'une date ISO), sinon null.
 * ProGBat renvoie « 1970-01-01 » (date zéro) quand une date n'est pas
 * renseignée (55 devis sur 445 le 12/12/2026, pour statusDate) : toute date
 * antérieure à 1990 est donc une ABSENCE, enregistrée null, jamais une date.
 */
export const ANNEE_MIN_DATE = 1990;
export function dateJour(v) {
  const s = str(v);
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!m) return null;
  if (Number(m[1]) < ANNEE_MIN_DATE) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3])
    ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const entierOuNull = (v) => (Number.isInteger(v) ? v : typeof v === "string" && /^-?\d+$/.test(v.trim()) ? Number(v) : null);

const sansAccents = (s) => str(s).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Mentions qui font d'un devis un avenant (comparées sans accents ni casse). */
export const MENTIONS_AVENANT = Object.freeze([
  { motif: /\bavenants?\b/, libelle: "« avenant »" },
  { motif: /\btravaux supplementaires?\b/, libelle: "« travaux supplémentaires »" },
  { motif: /(^|[^a-z0-9])ts\s*\d*([^a-z0-9]|$)/, libelle: "« TS »" },
]);

/**
 * Principal ou avenant d'après le LIBELLÉ seul (règle 1).
 * → { nature, motif }
 */
export function natureDevis(objet) {
  const t = sansAccents(objet);
  for (const m of MENTIONS_AVENANT) {
    if (m.motif.test(t)) return { nature: NATURE.AVENANT, motif: `Avenant : le libellé du devis contient ${m.libelle} (ProGBat n'a pas de champ « avenant »).` };
  }
  return {
    nature: NATURE.PRINCIPAL,
    motif: t
      ? "Principal : aucune mention d'avenant dans le libellé du devis (ProGBat n'a pas de champ « avenant »)."
      : "Principal par défaut : devis sans libellé (ProGBat n'a pas de champ « avenant »).",
  };
}

const dateFr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "");
const STATUT_REFUSE = 2;

/**
 * Règle 2, sur l'ensemble des devis lus : un devis non refusé, du même
 * chantier ProGBat qu'un devis accepté et daté après le premier devis accepté
 * de ce chantier, est un avenant. Le libellé (règle 1) prime. Renvoie de
 * nouvelles lignes (nature, nature_motif), sans modifier celles reçues.
 */
export function qualifierNatures(lignes = []) {
  const premier = new Map();   // yard → premier devis accepté (date, id)
  for (const l of lignes) {
    if (l?.statut !== 1 || l.progbat_yard_id == null || !l.date_document) continue;
    const p = premier.get(l.progbat_yard_id);
    if (!p || l.date_document < p.date_document || (l.date_document === p.date_document && l.progbat_quote_id < p.progbat_quote_id)) premier.set(l.progbat_yard_id, l);
  }
  return lignes.map((l) => {
    const parLibelle = natureDevis(l?.objet);
    if (parLibelle.nature === NATURE.AVENANT) return { ...l, nature: parLibelle.nature, nature_motif: parLibelle.motif };
    const p = l?.progbat_yard_id != null ? premier.get(l.progbat_yard_id) : null;
    if (p && l.statut !== STATUT_REFUSE && l.date_document && l.date_document > p.date_document) {
      return {
        ...l,
        nature: NATURE.AVENANT,
        nature_motif: `Avenant : daté du ${dateFr(l.date_document)}, après le premier devis accepté du même chantier ProGBat (${p.code} du ${dateFr(p.date_document)}). ProGBat n'a pas de champ « avenant ».`,
      };
    }
    return { ...l, nature: parLibelle.nature, nature_motif: parLibelle.motif };
  });
}

/**
 * Un devis de la liste ProGBat → ligne de progbat_devis.
 * → { ok: true, ligne } | { ok: false, raison }
 * Aucune coordonnée (adresse, téléphone, SIRET) n'est reprise : seul le nom du
 * client, pour reconnaître le devis.
 */
export function normaliserDevis(q, { maintenant } = {}) {
  if (!q || typeof q !== "object" || Array.isArray(q)) return { ok: false, raison: "élément illisible" };
  const id = idProgbat(q.id);
  if (id == null) return { ok: false, raison: "identifiant absent ou illisible" };
  const code = str(q.code);
  if (!code) return { ok: false, raison: `devis ${id} sans code` };
  const objet = texteOuNull(q.object);
  const n = natureDevis(objet);
  const ligne = {
    progbat_quote_id: id,
    code,
    objet,
    progbat_business_id: idProgbat(q.businessId),
    affaire_libelle: texteOuNull(q.businessLabel),
    progbat_yard_id: idProgbat(q.yardId),
    yard_libelle: texteOuNull(q.yardLabel),
    progbat_third_id: idProgbat(q.thirdId),
    client_nom: texteOuNull(q.clientBusinessName) || texteOuNull(q.clientName),
    montant_ht: montant(q.dealNetTotal),
    montant_tva: montant(q.dealTaxes),
    montant_ttc: montant(q.dealAtiTotal),
    statut: entierOuNull(q.status),
    statut_le: dateJour(q.statusDate),
    date_document: dateJour(q.documentDate),
    date_validite: dateJour(q.validityDate),
    revision_numero: entierOuNull(q.revisionNumber),
    nature: n.nature,
    nature_motif: n.motif,
    present_dans_progbat: true,
    lu_le: maintenant ?? null,
  };
  return { ok: true, ligne };
}

/** Statut « signé » = accepté dans ProGBat (status 1). */
export const STATUT_ACCEPTE = 1;
export const estSigne = (devis) => Number(devis?.statut) === STATUT_ACCEPTE;

// ── Lecture paginée (GET uniquement, via l'appelant) ────────────────────────
/**
 * @param progbat.lirePage({ limit, offset }) → { ok, status, data, total? }
 * → { ok: true, complet, elements, pages, total } | { ok: false, status, erreur }
 * Une erreur sur la PREMIÈRE page : rien n'est lu. Une erreur ensuite, ou la
 * garde de pages atteinte : complet = false (aucun devis ne sera alors marqué
 * absent de ProGBat).
 */
export async function lireTousLesDevis({ progbat, pageSize = PAGE_DEVIS, maxPages = MAX_PAGES_DEVIS } = {}) {
  const elements = [];
  let total = null;
  for (let p = 0; p < maxPages; p++) {
    const r = await progbat.lirePage({ limit: pageSize, offset: p * pageSize });
    if (!r?.ok) {
      if (p === 0) return { ok: false, status: r?.status ?? 0, erreur: r?.message || `Lecture des devis ProGBat impossible (${r?.status ?? 0}).` };
      return { ok: true, complet: false, elements, pages: p, total, motif: `page ${p + 1} en erreur (${r?.status ?? 0})` };
    }
    const lot = Array.isArray(r.data) ? r.data : [];
    if (Number.isInteger(r.total)) total = r.total;
    elements.push(...lot);
    const fini = lot.length < pageSize || (total != null && elements.length >= total);
    if (fini) {
      const complet = total == null || elements.length >= total;
      return { ok: true, complet, elements, pages: p + 1, total, motif: complet ? null : "moins de devis reçus que le total annoncé" };
    }
  }
  return { ok: true, complet: false, elements, pages: maxPages, total, motif: `garde de ${maxPages} pages atteinte` };
}

/**
 * Plan d'écriture : toutes les lignes reçues (upsert par progbat_quote_id),
 * plus les devis connus en base et absents de la liste — seulement si la
 * liste est complète.
 * @param existants  [{ progbat_quote_id, present_dans_progbat }]
 */
export function planifierDevis({ elements = [], complet = false, existants = [], maintenant = null } = {}) {
  const lignes = [];
  const refus = [];
  const vus = new Set();
  for (const q of elements) {
    const r = normaliserDevis(q, { maintenant });
    if (!r.ok) { refus.push(r.raison); continue; }
    if (vus.has(r.ligne.progbat_quote_id)) continue;   // doublon de pagination : une seule ligne
    vus.add(r.ligne.progbat_quote_id);
    lignes.push(r.ligne);
  }
  const qualifiees = qualifierNatures(lignes);
  const absents = complet
    ? existants
      .filter((e) => idProgbat(e?.progbat_quote_id) != null && !vus.has(idProgbat(e.progbat_quote_id)) && e.present_dans_progbat !== false)
      .map((e) => idProgbat(e.progbat_quote_id))
    : [];
  return { lignes: qualifiees, refus, absents };
}

/** Projection sur la liste blanche des colonnes écrites. */
export function projeterDevis(ligne) {
  const out = {};
  for (const c of CHAMPS_ECRITS_DEVIS) if (ligne && ligne[c] !== undefined) out[c] = ligne[c];
  return out;
}

/**
 * Lecture complète et enregistrement.
 * @param depot.chargerExistants() → [{ progbat_quote_id, present_dans_progbat }]
 * @param depot.enregistrer(lignes) → { ok, n } | { ok: false, erreur }   (upsert)
 * @param depot.marquerAbsents(ids) → { ok, n } | { ok: false, erreur }
 * @param progbat.lirePage           GET uniquement
 */
export async function executerLectureDevis({ depot, progbat, maintenant = null, pageSize = PAGE_DEVIS, maxPages = MAX_PAGES_DEVIS, lot = 200 } = {}) {
  if (!maintenant) throw new Error("Date du serveur non fournie.");
  const lu = await lireTousLesDevis({ progbat, pageSize, maxPages });
  if (!lu.ok) return { ok: false, status: lu.status, erreur: lu.erreur, ecritures: { supabase: 0, progbat: 0 } };
  const existants = (await depot.chargerExistants()) || [];
  const plan = planifierDevis({ elements: lu.elements, complet: lu.complet, existants, maintenant });
  const rapport = {
    ok: true,
    recus: lu.elements.length,
    total_annonce: lu.total,
    complet: lu.complet,
    motif_incomplet: lu.motif || null,
    pages: lu.pages,
    enregistres: 0,
    refuses: plan.refus.length,
    refus: plan.refus.slice(0, 20),
    marques_absents: 0,
    acceptes: plan.lignes.filter(estSigne).length,
    avenants: plan.lignes.filter((l) => l.nature === NATURE.AVENANT).length,
    erreurs: [],
    ecritures: { supabase: 0, progbat: 0 },
  };
  for (let i = 0; i < plan.lignes.length; i += lot) {
    const paquet = plan.lignes.slice(i, i + lot).map(projeterDevis);
    const r = await depot.enregistrer(paquet);
    if (r?.ok) { rapport.enregistres += paquet.length; rapport.ecritures.supabase += paquet.length; }
    else rapport.erreurs.push(`enregistrement des devis ${i + 1} à ${i + paquet.length} : ${r?.erreur || "refusé par la base"}`);
  }
  if (plan.absents.length) {
    const r = await depot.marquerAbsents(plan.absents);
    if (r?.ok) { rapport.marques_absents = plan.absents.length; rapport.ecritures.supabase += plan.absents.length; }
    else rapport.erreurs.push(`marquage des devis absents : ${r?.erreur || "refusé par la base"}`);
  }
  rapport.ok = rapport.erreurs.length === 0 && rapport.complet;
  return rapport;
}

// ── Rattachement d'un devis à un chantier de l'application ──────────────────
// Même chemin que les factures (progbatLiaison.mjs) : le chantier ProGBat
// (yard) d'abord, via chantier_progbat_yards (posé à la main) puis
// chantiers.progbat_yard_id (posé à la création depuis l'application) ; à
// défaut, l'affaire ProGBat (chantiers.progbat_business_id). Rien n'est
// deviné sur un nom ou un montant : un devis qui ne se rattache pas reste
// « non rattaché ».
/**
 * @param yards     [{ progbat_yard_id, chantier_id }]       (chantier_progbat_yards)
 * @param chantiers [{ id, progbat_yard_id, progbat_business_id }]
 * → { chantier_id, source } | { chantier_id: null, source: null, raison }
 */
export function rattacherDevis(devis, { yards = [], chantiers = [] } = {}) {
  const y = idProgbat(devis?.progbat_yard_id);
  const b = idProgbat(devis?.progbat_business_id);
  const candidats = (liste) => [...new Set(liste.map((x) => String(x)))];
  if (y != null) {
    const parTable = candidats(yards.filter((l) => idProgbat(l?.progbat_yard_id) === y && l?.chantier_id).map((l) => l.chantier_id));
    if (parTable.length === 1) return { chantier_id: parTable[0], source: "yard" };
    if (parTable.length > 1) return { chantier_id: null, source: null, raison: `chantier ProGBat ${y} rattaché à ${parTable.length} chantiers` };
    const parChantier = candidats(chantiers.filter((c) => idProgbat(c?.progbat_yard_id) === y).map((c) => c.id));
    if (parChantier.length === 1) return { chantier_id: parChantier[0], source: "yard_chantier" };
    if (parChantier.length > 1) return { chantier_id: null, source: null, raison: `chantier ProGBat ${y} porté par ${parChantier.length} chantiers` };
  }
  if (b != null) {
    const parAffaire = candidats(chantiers.filter((c) => idProgbat(c?.progbat_business_id) === b).map((c) => c.id));
    if (parAffaire.length === 1) return { chantier_id: parAffaire[0], source: "affaire" };
    if (parAffaire.length > 1) return { chantier_id: null, source: null, raison: `affaire ProGBat ${b} portée par ${parAffaire.length} chantiers` };
  }
  return { chantier_id: null, source: null, raison: y == null && b == null ? "devis sans chantier ProGBat" : "chantier ProGBat non rattaché dans l'application" };
}
