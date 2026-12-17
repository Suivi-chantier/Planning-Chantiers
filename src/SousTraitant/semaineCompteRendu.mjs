// ─────────────────────────────────────────────────────────────────────────────
// semaineCompteRendu — compte rendu HEBDOMADAIRE du sous-traitant
// (projet « Espace sous-traitant, suite », tâche 2 ; docs/projets/espace-sous-traitant-suite.md).
//
// François (17/12/2026) : « Je ne demanderai pas un compte rendu par jour pour les
// sous-traitants, mais 1 par semaine, en fin de semaine. »
//
// STOCKAGE (aucune modification de la base) : un compte rendu de la semaine est
// enregistré par la fonction existante sous_traitant_envoyer_compte_rendu avec
// date_jour = LUNDI de la semaine choisie. La fonction accepte une date entre
// aujourd'hui − 31 jours et aujourd'hui (heure de Paris) : le lundi de la
// semaine en cours (aujourd'hui − 0 à 6 jours) et celui de la semaine
// précédente (aujourd'hui − 7 à 13 jours) sont toujours dans ces bornes.
//
// ANCIEN OU NOUVEAU (critère honnête, documenté) : un compte rendu est présenté
// « Semaine du … au … » seulement si sa date est un LUNDI postérieur ou égal au
// 07/12/2026 (DEBUT_HEBDO : le plus ancien lundi que l'écran hebdomadaire
// propose le jour de sa mise en ligne, le 17/12/2026). Tout autre compte rendu
// reste « Journée du … ». Au 17/12/2026 à 7 h, la base ne contenait AUCUN
// compte rendu (requête en lecture seule) : aucun ancien compte rendu
// journalier ne peut donc être présenté à tort comme hebdomadaire.
// Le sous-traitant ne reçoit pas la date de création de ses comptes rendus
// (sous_traitant_mes_envois ne la renvoie pas) : le critère ne repose donc que
// sur date_jour, pour que le bureau et le sous-traitant lisent le même libellé.
//
// Module PUR : aucun accès Supabase, aucune horloge (« aujourd'hui » arrive en
// paramètre, AAAA-MM-JJ heure de Paris), aucun effet de bord.
// Façade front : semaineCompteRendu.js.
// ─────────────────────────────────────────────────────────────────────────────

/** Plus ancien lundi qu'un compte rendu hebdomadaire peut porter (voir en tête). */
export const DEBUT_HEBDO = "2026-12-07";

const txt = (v) => (v == null ? "" : String(v));
const ISO = /^(\d{4})-(\d{2})-(\d{2})$/;

const enDate = (iso) => {
  const m = ISO.exec(txt(iso).slice(0, 10));
  if (!m) return null;
  const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
  // Rejette les dates impossibles (2026-02-30).
  return d.toISOString().slice(0, 10) === txt(iso).slice(0, 10) ? d : null;
};
const versIso = (d) => d.toISOString().slice(0, 10);
const plusJours = (d, n) => new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() + n));
const jjmm = (d) => `${String(d.getUTCDate()).padStart(2, "0")}/${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
const jjmmaaaa = (d) => `${jjmm(d)}/${d.getUTCFullYear()}`;

/** Jour de la semaine ISO (1 = lundi … 7 = dimanche), null si date illisible. */
export function jourSemaine(iso) {
  const d = enDate(iso);
  return d ? ((d.getUTCDay() + 6) % 7) + 1 : null;
}

/** Lundi de la semaine qui contient cette date (AAAA-MM-JJ), null si illisible. */
export function lundiDe(iso) {
  const d = enDate(iso);
  return d ? versIso(plusJours(d, -(jourSemaine(iso) - 1))) : null;
}

/** « Semaine du lun. 14/12 au ven. 18/12/2026 » pour le lundi donné. */
export function libelleSemaine(lundi) {
  const d = enDate(lundi);
  if (!d) return "Semaine inconnue";
  return `Semaine du lun. ${jjmm(d)} au ven. ${jjmmaaaa(plusJours(d, 4))}`;
}

/**
 * Les deux semaines que le sous-traitant peut choisir : en cours, puis précédente.
 * @param {string} aujourdhui AAAA-MM-JJ (heure de Paris)
 * @returns {{ cle: "courante"|"precedente", lundi: string, titre: string, libelle: string }[]}
 */
export function semainesProposees(aujourdhui) {
  const lundi = lundiDe(aujourdhui);
  if (!lundi) return [];
  const precedent = versIso(plusJours(enDate(lundi), -7));
  return [
    { cle: "courante", lundi, titre: "Cette semaine", libelle: libelleSemaine(lundi) },
    { cle: "precedente", lundi: precedent, titre: "Semaine dernière", libelle: libelleSemaine(precedent) },
  ];
}

/** Ce compte rendu est-il un compte rendu de la semaine ? (critère en tête du fichier) */
export function estCompteRenduHebdo(dateJour) {
  const iso = txt(dateJour).slice(0, 10);
  return jourSemaine(iso) === 1 && iso >= DEBUT_HEBDO;
}

/** Libellé d'un compte rendu : « Semaine du … au … » ou, pour un ancien, « Journée du JJ/MM/AAAA ». */
export function libelleCompteRendu(dateJour) {
  const iso = txt(dateJour).slice(0, 10);
  const d = enDate(iso);
  if (!d) return "Date inconnue";
  return estCompteRenduHebdo(iso) ? libelleSemaine(iso) : `Journée du ${jjmmaaaa(d)}`;
}

/** Nombre de comptes rendus de la semaine déjà envoyés pour ce lundi (dates brutes date_jour). */
export function nbDejaEnvoyes(datesJour, lundi) {
  if (!lundi || !Array.isArray(datesJour)) return 0;
  return datesJour.filter((x) => txt(x).slice(0, 10) === lundi && estCompteRenduHebdo(x)).length;
}

/** Message affiché quand la semaine choisie a déjà un compte rendu (l'envoi d'un complément reste possible). */
export function messageDejaEnvoye(nb) {
  if (!nb) return null;
  return nb === 1
    ? "Vous avez déjà envoyé un compte rendu pour cette semaine. Vous pouvez en envoyer un autre en complément."
    : `Vous avez déjà envoyé ${nb} comptes rendus pour cette semaine. Vous pouvez en envoyer un autre en complément.`;
}
