// src/Invest/dashboardPresentation.mjs — Regroupement d'AFFICHAGE du tableau de
// bord Invest (projet refonte-invest-audit, tâche 2).
// Module pur : aucun accès base, aucune horloge (le jour arrive en paramètre).
// Il ne change ni le classement ni les données : il range les MÊMES dossiers
// (déjà classés par tableauBord.mjs) en deux niveaux d'urgence, compte les
// tuiles et rédige la phrase d'accueil.

const norm = (v) => String(v ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const arr = (v) => (Array.isArray(v) ? v : []);
const jourDe = (v) => (v ? String(v).slice(0, 10) : "");

/** Libellés de « qui a la main » (même vocabulaire que le Dossier Invest). */
export const MAINS = Object.freeze({
  profero: "Profero", client: "Client", banque: "Banque", notaire: "Notaire", tiers: "Tiers",
});

/** Prénom à afficher dans « Bonjour … » ; chaîne vide si rien n'est connu. */
export function prenomDe(profil) {
  const prenom = String(profil?.prenom || "").trim();
  if (prenom) return prenom.split(/\s+/)[0];
  const nom = String(profil?.nom || "").trim();
  if (nom) return nom.split(/\s+/)[0];
  const mail = String(profil?.email || "").split("@")[0].trim();
  if (!mail) return "";
  const mot = mail.split(/[._-]/)[0];
  return mot ? mot.charAt(0).toUpperCase() + mot.slice(1) : "";
}

/** Un client = une ligne : un même client ou prospect ne sort qu'une fois (le plus urgent est gardé). */
export function sansDoublon(dossiers) {
  const rang = { danger: 0, warning: 1, info: 2, success: 3 };
  const vus = new Map();
  for (const d of arr(dossiers)) {
    const personne = d.type === "client" || (d.type === "prospect" && (d.sourceTable || "invest_clients") === "invest_clients");
    const cle = personne ? `personne_${d.id}` : (d.key || `${d.type}_${d.id}`);
    const deja = vus.get(cle);
    if (!deja || (rang[d.level] ?? 4) < (rang[deja.level] ?? 4)) vus.set(cle, d);
  }
  return [...vus.values()];
}

/** Vrai si le dossier est en retard ou bloqué (une alerte rouge de retard / blocage, ou une échéance passée). */
export function estEnRetardOuBloque(d, jour) {
  if (d?.due_date && jourDe(d.due_date) < jour && d.level === "danger") return true;
  return arr(d?.alerts).some((a) => {
    if (a.level !== "danger") return false;
    const t = norm(`${a.code} ${a.label}`);
    return /bloqu|retard|depass|(^|[^a-z])late|blocked/.test(t) || (a.due_date && jourDe(a.due_date) < jour);
  });
}

/**
 * Deux niveaux d'urgence + le reste.
 * - retard : colonne « à décider » ET en retard ou bloqué ;
 * - aujourdhui : le reste de « à décider », et les dossiers surveillés prévus aujourd'hui ;
 * - reste : tout ce qui est surveillé (autre jour) ou confié à l'équipe.
 * colonnes : { decision, watch, delegated, done } (sortie de repartirEnColonnes, déjà triée).
 */
export function niveauxUrgence(colonnes, jour) {
  const decision = sansDoublon(colonnes?.decision);
  const watch = sansDoublon(colonnes?.watch);
  const retard = decision.filter((d) => estEnRetardOuBloque(d, jour));
  const aujourdhui = [
    ...decision.filter((d) => !estEnRetardOuBloque(d, jour)),
    ...watch.filter((d) => jourDe(d.due_date) === jour),
  ];
  const dejaPris = new Set([...retard, ...aujourdhui].map((d) => d.key));
  const reste = [...watch, ...sansDoublon(colonnes?.delegated)].filter((d) => !dejaPris.has(d.key));
  return { retard, aujourdhui, reste };
}

/**
 * Chiffres des 4 tuiles. Un chiffre non calculable vaut null (affiché « non disponible »), jamais 0.
 * `donneesChargees` faux (chargement en échec) -> tout null.
 */
export function chiffresTuiles({ colonnes, jour, donneesChargees = true }) {
  if (!donneesChargees || !colonnes) return { retard: null, aujourdhui: null, confie: null, traites: null, total: null };
  const n = niveauxUrgence(colonnes, jour);
  const traites = sansDoublon(colonnes.done).length;
  return {
    retard: n.retard.length,
    aujourdhui: n.aujourdhui.length,
    confie: sansDoublon(colonnes.delegated).length,
    traites,
    total: traites + n.retard.length + n.aujourdhui.length,
  };
}

/** Texte de la tuile « Traité aujourd'hui » : « x / total », ou null si non calculable. */
export function texteTraites(c) {
  return c && Number.isFinite(c.traites) && Number.isFinite(c.total) ? `${c.traites} / ${c.total}` : null;
}

/** Qui a la main sur le dossier d'un client (Banque, Notaire…), ou null si inconnu. */
export function laMainDe(item) {
  const type = item?.meta?.etapeAction?.balle?.type || item?.meta?.dossier?.principale?.balle?.type || null;
  if (type) return MAINS[type] || type;
  return null;
}

/** Étiquette « la main : X » d'une carte (partenaire ou responsable) ; null si rien de connu. */
export function etiquetteMain(item) {
  const main = laMainDe(item) || (item?.responsable ? String(item.responsable) : null);
  return main ? `la main : ${main}` : null;
}

/** Filtre « Mes dossiers » : ne garde que ceux dont le responsable correspond (fonction de test fournie). */
export function garderMiens(liste, estMoi) {
  return arr(liste).filter((d) => estMoi(d.responsable));
}

/**
 * Phrase du bandeau : à traiter (dont en retard), dossiers chez un partenaire
 * banque/notaire, dossiers Invest en cours. Un chiffre inconnu est écrit « non disponible ».
 * partenaires / enCours : nombre ou null (non calculable).
 */
export function phraseJournee({ aTraiter, enRetard, partenaires, enCours }) {
  const nd = "non disponible";
  const pluriel = (n, s, p) => (n === 1 ? s : p);
  const traiter = Number.isFinite(aTraiter)
    ? (aTraiter === 0 ? "Rien à traiter pour l'instant" : `${aTraiter} ${pluriel(aTraiter, "dossier à traiter", "dossiers à traiter")}${Number.isFinite(enRetard) ? ` dont ${enRetard} en retard` : ` dont retards : ${nd}`}`)
    : `Dossiers à traiter : ${nd}`;
  const part = Number.isFinite(partenaires)
    ? `${partenaires} ${pluriel(partenaires, "dossier entre les mains", "dossiers entre les mains")} d'une banque ou d'un notaire`
    : `dossiers chez une banque ou un notaire : ${nd}`;
  const cours = Number.isFinite(enCours)
    ? `${enCours} ${pluriel(enCours, "dossier Invest en cours", "dossiers Invest en cours")}`
    : `dossiers Invest en cours : ${nd}`;
  return `${traiter} · ${part} · ${cours}.`;
}

/** Nombre de dossiers dont la main est chez une banque, un notaire ou un tiers ; null si l'avancement est inconnu. */
export function dossiersChezPartenaire(suiviInvest, avancementInconnu) {
  if (avancementInconnu || !suiviInvest || !suiviInvest.balles) return null;
  const b = suiviInvest.balles;
  return (b.banque || 0) + (b.notaire || 0);
}

/**
 * Avancement par étape : nombre de dossiers par étape principale, dans l'ordre
 * des étapes. pilotages = data.pilotages. Étape inconnue -> « Étape non renseignée ».
 */
export function repartitionParEtape(pilotages) {
  const m = new Map();
  for (const p of arr(pilotages)) {
    const e = p.principale;
    const cle = e ? e.etape : "_inconnue";
    const cur = m.get(cle) || { cle, libelle: e ? e.libelle : "Étape non renseignée", numero: e ? e.numero : 999, n: 0 };
    cur.n += 1;
    m.set(cle, cur);
  }
  return [...m.values()].sort((a, b) => a.numero - b.numero);
}

/** Charge par personne : dossiers à traiter ou confiés, par responsable (toutes catégories ouvertes). */
export function chargeParPersonne(dossiers, responsables = []) {
  const m = new Map();
  for (const r of arr(responsables)) m.set(r, { nom: r, total: 0, retard: 0 });
  for (const d of sansDoublon(dossiers)) {
    const nom = d.responsable || "Non assigné";
    const cur = m.get(nom) || { nom, total: 0, retard: 0 };
    cur.total += 1;
    if (d.level === "danger") cur.retard += 1;
    m.set(nom, cur);
  }
  return [...m.values()].filter((x) => x.total > 0).sort((a, b) => b.retard - a.retard || b.total - a.total);
}
