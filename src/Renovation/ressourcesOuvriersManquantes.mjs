// Module pur : quels prénoms de la liste « ouvriers » (planning_config) n'ont
// pas de ressource planning active ? Aucun accès Supabase, aucune horloge.
// Même clé de comparaison que la base : minuscules, sans espaces en trop
// (index planning_resources_nom_planning_uq = lower(trim(nom_planning))).

export const cleNomPlanning = (nom) => String(nom ?? "").trim().toLocaleLowerCase("fr-FR");

// ouvriers   : liste de prénoms (planning_config.ouvriers)
// ressources : lignes de planning_resources ({ nom_planning, actif })
// → [{ prenom, etat }] où etat vaut
//     "sans_ressource"     : aucune ressource ne porte ce prénom ;
//     "ressource_inactive" : une ressource existe mais est inactive.
export function ouvriersSansRessourceActive(ouvriers, ressources) {
  const parCle = new Map();
  for (const r of Array.isArray(ressources) ? ressources : []) {
    const cle = cleNomPlanning(r?.nom_planning);
    if (!cle) continue;
    // Une ressource active l'emporte sur une inactive du même nom.
    if (!parCle.has(cle) || r?.actif !== false) parCle.set(cle, r);
  }
  const vus = new Set();
  const manquants = [];
  for (const o of Array.isArray(ouvriers) ? ouvriers : []) {
    if (typeof o !== "string") continue;
    const cle = cleNomPlanning(o);
    if (!cle || vus.has(cle)) continue;
    vus.add(cle);
    const r = parCle.get(cle);
    if (!r) manquants.push({ prenom: o.trim(), etat: "sans_ressource" });
    else if (r.actif === false) manquants.push({ prenom: o.trim(), etat: "ressource_inactive" });
  }
  return manquants;
}
