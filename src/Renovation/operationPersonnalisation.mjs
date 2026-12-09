// operationPersonnalisation — quels chantiers d'une opération s'écartent de
// l'opération pour le client ou le chargé d'affaires (projet
// refonte-page-operation-fiche-chantier, tâche 1).
//
// Un chantier « suit l'opération » quand il n'a NI client propre NI chargé
// d'affaires propre (les deux sur « Comme l'opération »). Il est
// « personnalisé » dès qu'il porte sa propre valeur pour l'un des deux, même
// si cette valeur est identique à celle de l'opération : c'est un choix
// enregistré sur le chantier, il doit rester visible.
//
// Règle de lecture : la même que clientEffectif / chargeAffairesEffectif
// (valeurHeritee, statutsChantier.mjs) — une valeur vide ou faite d'espaces
// vaut « Comme l'opération ».
//
// Module pur : aucun accès Supabase, aucune horloge, aucun effet de bord.
import { valeurHeritee } from "./statutsChantier.mjs";

const propre = (chantier, champ) => valeurHeritee(chantier, null, champ).source === "chantier";

/** { client, chargeAffaires, personnalise } pour un chantier. */
export function personnalisationChantier(chantier) {
  const client = !!chantier && typeof chantier === "object" && propre(chantier, "client_id");
  const chargeAffaires = !!chantier && typeof chantier === "object" && propre(chantier, "charge_affaires_id");
  return { client, chargeAffaires, personnalise: client || chargeAffaires };
}

export function chantierPersonnalise(chantier) {
  return personnalisationChantier(chantier).personnalise;
}

/**
 * Répartit les chantiers d'une opération, dans leur ordre d'origine.
 * → { personnalises: [...], suivantOperation: [...] }
 */
export function repartirPersonnalisation(chantiersOp) {
  const personnalises = [];
  const suivantOperation = [];
  (Array.isArray(chantiersOp) ? chantiersOp : []).forEach((c) => {
    if (!c || typeof c !== "object") return;
    (chantierPersonnalise(c) ? personnalises : suivantOperation).push(c);
  });
  return { personnalises, suivantOperation };
}
