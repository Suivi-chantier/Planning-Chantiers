// Classement automatique des frais de facture (cahier §6 cas 7, tâche 4).
// Module pur : aucune base, aucune horloge. Les règles du fournisseur arrivent
// en paramètre (fournisseurs.regles_numero.regles_frais).
//
// Règle métier :
//   - frais liés au compte ou à la facture (P.F.A. Rexel, « Frais facturation »
//     Partedis, FFVDF Zolpan, relance, pénalité, escompte…) → frais généraux ;
//   - frais causés par une livraison (port, livraison, transport, emballage)
//     → chantier du BL, seulement s'il est unique ;
//   - sinon → à affecter par l'utilisateur.

export const CLASSES_FRAIS = ["frais_generaux", "chantier_bl", "a_affecter"];

// Début de toute justification écrite automatiquement : sert à l'écran pour
// signaler « affecté automatiquement ».
export const PREFIXE_AUTO = "Affecté automatiquement";

// Majuscules, sans accents, sans points ; ponctuation → espaces.
// « P.F.A. » → « PFA », « Pénalité » → « PENALITE ».
export function normaliserLibelleFrais(value) {
  return String(value ?? "")
    .normalize("NFD").replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/\./g, "")
    .replace(/[^A-Z0-9]+/g, " ")
    .trim();
}

// La clé est cherchée comme suite de mots entiers : « PORT » trouve
// « PARTICIPATION FRAIS DE PORT » mais pas « TRANSPORTEUR ».
const contient = (libelle, cle) => !!cle && ` ${libelle} `.includes(` ${cle} `);

const GENERIQUES_FG = [
  [/FACTUR/, "frais de facturation"],
  [/\bPFA\b/, "participation forfaitaire aux frais"],
  [/\bPARTICIPATION FORFAITAIRE\b/, "participation forfaitaire aux frais"],
  [/\bFRAIS DE DOSSIER\b/, "frais de dossier"],
  [/\bRELANCES?\b/, "frais de relance"],
  [/\bPENALITES?\b/, "pénalité"],
  [/\bESCOMPTES?\b/, "escompte"],
  [/\bFFVDF\b/, "frais de facturation"],
];
const GENERIQUES_LIVRAISON = [
  [/\bPORTS?\b/, "frais de port"],
  [/\bLIVRAISONS?\b/, "frais de livraison"],
  [/\bTRANSPORTS?\b/, "frais de transport"],
  [/\bEMBALLAGES?\b/, "emballage"],
];

/**
 * Classement détaillé d'un frais.
 * @param {string} libelle
 * @param {object} reglesFrais  ex. { "P.F.A.": "frais_generaux", "PORT": "chantier_bl" }
 * @returns {{ classe: string, source: "fournisseur"|"generique"|null, cle: string|null, motif: string|null }}
 */
export function classerFraisDetail(libelle, reglesFrais = {}) {
  const lib = normaliserLibelleFrais(libelle);
  if (!lib) return { classe: "a_affecter", source: null, cle: null, motif: null };
  // 1. Règle du fournisseur : la clé la plus longue qui correspond l'emporte.
  const regles = reglesFrais && typeof reglesFrais === "object" && !Array.isArray(reglesFrais) ? reglesFrais : {};
  const candidates = Object.entries(regles)
    .filter(([, v]) => v === "frais_generaux" || v === "chantier_bl")
    .map(([cle, v]) => ({ cle, norm: normaliserLibelleFrais(cle), classe: v }))
    .filter(r => r.norm && (lib.startsWith(r.norm) || contient(lib, r.norm)))
    .sort((a, b) => b.norm.length - a.norm.length);
  if (candidates.length) {
    const r = candidates[0];
    return { classe: r.classe, source: "fournisseur", cle: r.cle, motif: null };
  }
  // 2. Repli générique. Un libellé qui mélange les deux familles
  // (« port et facturation ») n'est pas tranché : à affecter.
  const fg = GENERIQUES_FG.find(([re]) => re.test(lib));
  const liv = GENERIQUES_LIVRAISON.find(([re]) => re.test(lib));
  if (fg && !liv) return { classe: "frais_generaux", source: "generique", cle: null, motif: fg[1] };
  if (liv && !fg) return { classe: "chantier_bl", source: "generique", cle: null, motif: liv[1] };
  return { classe: "a_affecter", source: null, cle: null, motif: null };
}

export const classerFrais = (libelle, reglesFrais) => classerFraisDetail(libelle, reglesFrais).classe;

export const estAffectationAuto = justification =>
  String(justification ?? "").trim().startsWith(PREFIXE_AUTO);

/**
 * Affectations automatiques à faire pour des frais enregistrés.
 * @param {Array<{id, libelle, justification?}>} frais
 * @param {object} reglesFrais        fournisseurs.regles_numero.regles_frais
 * @param {string} fournisseurNom
 * @param {string[]} chantiersBl      chantiers des achats rattachés à la facture
 * @returns {Array<{ id, action: "frais_generaux"|"chantier", chantier?: string, justification: string }>}
 *   Les frais déjà justifiés et ceux « à affecter » ne figurent pas dans la liste.
 */
export function planAffectationFrais({ frais = [], reglesFrais = {}, fournisseurNom = "", chantiersBl = [] }) {
  const chantiers = [...new Set((chantiersBl || []).filter(Boolean).map(String))];
  const plan = [];
  for (const f of frais) {
    if (!f?.id || String(f.justification ?? "").trim()) continue;
    const d = classerFraisDetail(f.libelle, reglesFrais);
    const origine = d.source === "fournisseur"
      ? `règle fournisseur ${fournisseurNom || ""} « ${d.cle} »`.replace(/\s+/g, " ")
      : d.motif;
    if (d.classe === "frais_generaux") {
      plan.push({ id: f.id, action: "frais_generaux",
        justification: `${PREFIXE_AUTO} : frais du compte ou de la facture (${origine})` });
    } else if (d.classe === "chantier_bl" && chantiers.length === 1) {
      plan.push({ id: f.id, action: "chantier", chantier: chantiers[0],
        justification: `${PREFIXE_AUTO} : frais de livraison, chantier unique des BL (${origine})` });
    }
  }
  return plan;
}
