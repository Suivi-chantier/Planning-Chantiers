// src/Invest/validationUnClic.mjs — « Qu'est-ce qui a été fait ? » : les six
// réponses du volet de décision et le pré-remplissage de la suite
// (projet refonte-invest-audit, tâche 3).
//
// Module pur : aucun accès base, aucune horloge (le jour arrive en paramètre).
// Ce qui est enregistré en base ne change pas : mêmes colonnes (decision,
// responsable, next_action, due_date, comment). Seuls le remplissage et
// l'obligation changent : la note n'est obligatoire que pour « Abandonner ».

export const VERDICTS = [
  { cle: "fait",     label: "Fait",                aide: "L'action est faite. Indiquez la suite.",             delaiJours: 2 },
  { cle: "relance",  label: "Relancé, j'attends",  aide: "Relance envoyée, on attend la réponse.",             delaiJours: 3 },
  { cle: "reporte",  label: "Reporter",            aide: "On fait la même chose, plus tard.",                  delaiJours: 7 },
  { cle: "confie",   label: "Confié à quelqu'un",  aide: "Quelqu'un d'autre s'en occupe : choisissez qui.",    delaiJours: 2 },
  { cle: "bloque",   label: "Bloqué",              aide: "Quelque chose empêche d'avancer.",                   delaiJours: 7 },
  { cle: "abandon",  label: "Abandonner",          aide: "On arrête ce dossier. Dites pourquoi.",              delaiJours: 0 },
];

// Valeur écrite dans la colonne « decision ». « Abandonner » reprend les mots
// déjà utilisés (ils déclenchent le passage du prospect en Perdu, du bien en Archivé).
const ABANDON_PAR_TYPE = { prospect: "Passer perdu", client: "Clôturer", bien: "Archiver", team: "Clôturer" };
export function decisionEnregistree(type, cle) {
  if (cle === "abandon") return ABANDON_PAR_TYPE[type] || "Clôturer";
  return VERDICTS.find((v) => v.cle === cle)?.label || "";
}
// Relit un choix déjà enregistré (dossier traité plus tôt dans la journée).
export function verdictDepuisDecision(type, decision) {
  const d = String(decision || "").trim();
  if (!d) return null;
  if (d === ABANDON_PAR_TYPE[type]) return "abandon";
  return VERDICTS.find((v) => v.label === d)?.cle || null;
}

export function ajouterJours(jour, n) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(jour || ""));
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3] + n));
  return d.toISOString().slice(0, 10);
}

// La note de la personne est conservée quand elle change de réponse.
// actionPrecise : texte d'action du dossier ("" si le dossier n'en a pas de pertinente).
export function preparerDecision(item = {}, cle, { jour, note = "" } = {}) {
  const v = VERDICTS.find((x) => x.cle === cle);
  if (!v) return { verdict: null, decision: "", responsable: item.responsable || "", next_action: "", due_date: "", comment: note, create_task: true };
  const action = item.meta?.actionPertinente === false ? "" : String(item.next_action || "");
  const base = { verdict: cle, decision: decisionEnregistree(item.type, cle), comment: note, create_task: true, force_reason: "" };
  if (cle === "abandon") {
    // Pas de suite : le dossier s'arrête. Aucune tâche n'est créée.
    return { ...base, responsable: item.responsable || "", next_action: action || "Dossier abandonné", due_date: item.due_date || jour || "", create_task: false };
  }
  const echeance = ajouterJours(jour, v.delaiJours);
  const suite = cle === "relance" ? "Relancer à nouveau si pas de réponse" : action;
  return { ...base, responsable: cle === "confie" ? "" : (item.responsable || ""), next_action: suite, due_date: echeance };
}

// Ce qu'il manque pour valider. La note n'est exigée que pour « Abandonner ».
export function champsManquants(d = {}) {
  const manque = [];
  if (!d.verdict && !String(d.decision || "").trim()) return ["la réponse (Fait, Relancé, Reporter…)"];
  const abandon = d.verdict === "abandon";
  if (abandon) {
    if (!String(d.comment || "").trim()) manque.push("la raison de l'abandon");
    return manque;
  }
  if (!String(d.responsable || "").trim()) manque.push("qui s'en occupe");
  if (!String(d.next_action || "").trim()) manque.push("la prochaine action");
  if (!String(d.due_date || "").trim()) manque.push("pour quand");
  return manque;
}

// Texte écrit dans la colonne « comment » : la note si elle existe, sinon la
// réponse choisie (la colonne n'est jamais laissée vide).
export function commentAEnregistrer(d = {}) {
  const note = String(d.comment || "").trim();
  return note || String(d.decision || "").trim();
}
