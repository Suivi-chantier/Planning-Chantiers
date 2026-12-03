// Prospection : explique en une phrase pourquoi un prospect est chaud, tiède ou froid.
// Module pur (aucun accès base, aucune horloge). Le score et la température ne changent pas :
// on lit seulement les raisons déjà calculées par la fonction de score de Prospection.jsx.

// Plafond de chaque famille de points (identique à la fiche prospect).
export const FAMILLES = {
  intention: { nom: "l'intention (RDV, intérêt)", max: 35 },
  avancement: { nom: "l'étape du dossier", max: 25 },
  qualification: { nom: "les informations renseignées", max: 25 },
  suivi: { nom: "le suivi (RDV, prochaine action)", max: 15 },
};

// Raison calculée (texte exact de Prospection.jsx) -> famille + formulation courte.
export const RAISONS = {
  "RDV identifié ou déjà calé.": ["intention", "RDV pris"],
  "Signal d’intérêt positif détecté.": ["intention", "intérêt exprimé"],
  "Besoin ou réponse exploitable identifié.": ["intention", "besoin identifié"],
  "Conversation engagée mais intention encore faible.": ["intention", "conversation engagée, intérêt encore faible"],
  "Proposition envoyée.": ["avancement", "proposition envoyée"],
  "Prospect passé en étape RDV.": ["avancement", "étape RDV atteinte"],
  "Premier contact engagé.": ["avancement", "premier contact fait"],
  "Prospect en 1re relance.": ["avancement", "en 1re relance"],
  "Prospect en 2e relance.": ["avancement", "en 2e relance"],
  "Prospect en 3e relance : probabilité plus faible.": ["avancement", "en 3e relance"],
  "Lead entrant à traiter.": ["avancement", "nouveau contact à traiter"],
  "Coordonnées exploitables.": ["qualification", "coordonnées connues"],
  "Objectif ou ICP renseigné.": ["qualification", "objectif renseigné"],
  "Budget renseigné.": ["qualification", "budget renseigné"],
  "Zone géographique renseignée.": ["qualification", "zone renseignée"],
  "Profil investisseur / ICP Fluidify disponible.": ["qualification", "profil investisseur connu"],
  "RDV prévu prochainement.": ["suivi", "RDV dans les 14 jours"],
  "RDV renseigné.": ["suivi", "RDV renseigné"],
  "Prochaine action planifiée.": ["suivi", "prochaine action planifiée"],
};

export const POINTS_VIGILANCE = {
  "Aucun téléphone ou email renseigné.": "aucun moyen de contact",
  "Action de relance en retard.": "relance en retard",
  "Aucune prochaine action planifiée.": "aucune prochaine action planifiée",
  "3e relance sans RDV : probabilité de transformation réduite.": "3e relance sans RDV",
  "Prospect difficilement joignable.": null, // doublon de « aucun moyen de contact »
};

const ORDRE = ["intention", "avancement", "qualification", "suivi"];

function unique(liste) {
  return [...new Set(liste)];
}

// detail = { score, label, reasons, penalties, breakdown } tel que calculé par Prospection.jsx.
// Retourne { phrase, pesePlus } : la phrase courte (cartes, liste) et la mention du poids dominant (fiche).
export function expliquerScore(detail) {
  const d = detail || {};
  const label = d.label || "";
  if (label === "Perdu") return { phrase: "Perdu : prospect classé perdu.", pesePlus: "" };
  if (label === "Signé") return { phrase: "Signé : devenu client.", pesePlus: "" };

  const b = d.breakdown || {};
  const reasons = d.reasons || [];
  const vigilances = unique((d.penalties || []).map((p) => (p in POINTS_VIGILANCE ? POINTS_VIGILANCE[p] : null)).filter(Boolean));

  // Familles triées par poids décroissant (égalité : ordre du score).
  const classees = ORDRE.map((k, i) => ({ k, pts: Number(b[k] || 0), i }))
    .filter((f) => f.pts > 0)
    .sort((a, c) => c.pts - a.pts || a.i - c.i);

  const fragmentsDe = (k) => unique(reasons.filter((r) => RAISONS[r] && RAISONS[r][0] === k).map((r) => RAISONS[r][1]));

  let positifs = [];
  if (classees[0]) {
    positifs = fragmentsDe(classees[0].k).slice(0, 2);
    if (classees[1]) positifs = positifs.concat(fragmentsDe(classees[1].k).slice(0, 1));
    positifs = positifs.slice(0, 3);
  }

  const pesePlus = classees[0]
    ? `Ce qui pèse le plus : ${FAMILLES[classees[0].k].nom}, ${classees[0].pts} points sur ${FAMILLES[classees[0].k].max}.`
    : "Aucun point marquant pour le moment.";

  const liste = (a) => (a.length > 1 ? `${a.slice(0, -1).join(", ")} et ${a[a.length - 1]}` : a[0]);
  let corps;
  if (label === "Froid") {
    // Froid : on dit d'abord ce qui manque, puis ce qui existe.
    const manque = vigilances.slice(0, 2);
    if (manque.length) corps = liste(manque) + (positifs.length ? ` ; acquis : ${liste(positifs.slice(0, 1))}` : "");
    else corps = positifs.length ? `peu de signaux (${liste(positifs.slice(0, 2))})` : "aucun signal commercial pour l'instant";
  } else {
    corps = positifs.length ? liste(positifs) : "peu de signaux détaillés";
    if (vigilances.length) corps += ` ; à surveiller : ${vigilances[0]}`;
  }
  return { phrase: `${label} : ${corps}`, pesePlus };
}
