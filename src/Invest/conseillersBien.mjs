// src/Invest/conseillersBien.mjs — liste déroulante « Conseiller Profero » d'un
// bien (formulaire « Modifier le bien », onglet Visite terrain).
//
// Module pur : la liste des utilisateurs arrive en paramètre.
//
// Pourquoi une liste : le champ était saisi à la main, d'où « Matthieu »,
// « Matthieu Fumoleau » et « TOM » pour deux personnes. Le menu propose le nom
// complet des comptes actifs « admin » et « commercial ».
//
// Une ancienne saisie qui ne correspond à aucun nom de la liste n'est jamais
// remplacée en silence : elle reste sélectionnée, marquée « ancienne saisie,
// à remplacer », jusqu'à ce que quelqu'un choisisse un nom dans la liste.

export const ROLES_CONSEILLERS = ["admin", "commercial"];
export const SUFFIXE_ANCIENNE_SAISIE = " — ancienne saisie, à remplacer";

/**
 * Options du menu.
 * Entrée : utilisateurs (lignes nom, role, actif) ou null si la liste n'a pas pu
 * être chargée ; valeurActuelle (texte enregistré sur le bien).
 * Sortie : { options: [{ valeur, libelle }], ancienneSaisie: bool, indisponible: bool }.
 * La première option est toujours { valeur: "", libelle: "Choisir un conseiller" }.
 */
export function optionsConseillers(utilisateurs, valeurActuelle = "") {
  const actuelle = String(valeurActuelle ?? "").trim();
  const indisponible = !Array.isArray(utilisateurs);
  const noms = [];
  for (const u of indisponible ? [] : utilisateurs) {
    if (!u || u.actif === false) continue;
    if (!ROLES_CONSEILLERS.includes(String(u.role || "").toLowerCase())) continue;
    const nom = String(u.nom || "").trim();
    if (nom && !noms.includes(nom)) noms.push(nom);
  }
  noms.sort((a, b) => a.localeCompare(b, "fr"));
  const options = [{ valeur: "", libelle: "Choisir un conseiller" }, ...noms.map((n) => ({ valeur: n, libelle: n }))];
  const ancienneSaisie = !!actuelle && !noms.includes(actuelle);
  if (ancienneSaisie) {
    options.push({ valeur: actuelle, libelle: indisponible ? actuelle : actuelle + SUFFIXE_ANCIENNE_SAISIE });
  }
  return { options, ancienneSaisie: ancienneSaisie && !indisponible, indisponible };
}
