// ─────────────────────────────────────────────────────────────────────────────
// Division de bâtiments — enregistrement d'un import de relevé (tâche 6).
// S'appuie sur planDonnees.js (fichier source, import) et sur
// editionPlanDonnees.js (version IMPORT : chemin unique, tâche 7).
// Tables : division_imports, division_fichiers_sources,
// division_versions_plan. Aucune autre écriture.
//
// Ordre (écran BlocImport) :
//   1. enregistrerFichierSource (planDonnees) : DXF déposé sous
//      division/<chantier>/<étude>/, empreinte sha256 ; le même fichier
//      redéposé sur le niveau renvoie la ligne existante ;
//   2. enregistrerTentativeImport : une ligne par (fichier, options), réussie
//      ou en échec avec son erreur ; déjà enregistrée → renvoyée telle quelle ;
//   3. enregistrerVersionImport : version n+1 origine IMPORT avec l'état
//      produit par le moteur (etatDepuisImport) ; si la version courante du
//      niveau vient déjà de cet import, rien n'est réécrit. L'écriture passe
//      par editionPlanDonnees.enregistrerVersionImport (chemin unique).
// ─────────────────────────────────────────────────────────────────────────────
import { executer } from "./commun.js";
import { trouverImport, enregistrerImport } from "./planDonnees.js";
import { enregistrerVersionImport as enregistrerVersionImportPlan } from "./editionPlanDonnees.js";

const COLS_IMPORT = "id, etude_id, fichier_source_id, cle_options, statut, unites_origine, facteur_echelle, transformation, statut_lecture, erreur, rapport, created_at";
const COLS_FICHIER = "id, etude_id, niveau_id, type, nom_origine, sha256, taille_octets, bucket, chemin, cree_par, created_at";

/**
 * Enregistre le résultat d'un import (executerImport) → { import, deja, erreur }.
 * `resultat` : { ok, import, erreur }. Échec → statut FAILED avec l'erreur du moteur.
 */
export async function enregistrerTentativeImport(client, { etudeId, fichierSourceId, cleOptions, resultat }) {
  const existant = await trouverImport(client, fichierSourceId, cleOptions);
  if (existant.erreur) return { import: null, deja: false, erreur: existant.erreur };
  if (existant.import) return { import: existant.import, deja: true, erreur: null };
  const imp = resultat?.ok ? resultat.import : null;
  const r = await enregistrerImport(client, {
    etudeId, fichierSourceId, cleOptions,
    statut: imp ? "SUCCEEDED" : "FAILED",
    unitesOrigine: imp?.unites_origine ?? null,
    facteurEchelle: imp?.facteur_vers_m ?? null,
    transformation: imp?.transformation ?? null,
    statutLecture: imp?.statut_lecture ?? null,
    erreur: imp ? null : (resultat?.erreur || { code: "IMPORT_INTERNAL_ERROR", message: "Erreur inconnue." }),
    rapport: imp?.rapport ?? null,
  });
  if (r.erreur) {
    // Enregistrée entre-temps par un autre onglet (unicité fichier + options) : on relit.
    const relu = await trouverImport(client, fichierSourceId, cleOptions);
    if (relu.import) return { import: relu.import, deja: true, erreur: null };
  }
  return { import: r.import, deja: false, erreur: r.erreur };
}

/**
 * Crée la version IMPORT d'un niveau → { version, deja, conflit, erreur }.
 * `versionCourante` : ligne de la version courante (null = aucun plan) ;
 * la nouvelle version porte le numéro suivant (1 pour un premier import).
 *
 * Un seul chemin d'écriture (tâche 7) : ici, on ne garde que les règles propres à
 * l'écran d'import (import en échec → aucune version ; relevé déjà courant → rien
 * n'est réécrit) ; la version elle-même est préparée et écrite par
 * editionPlanDonnees.enregistrerVersionImport (calcul pur preparerImport de
 * src/Division/etat/, comme Profero Plan : état parent renseigné, donc un import
 * peut être annulé vers le plan précédent), avec le même verrou : si une autre
 * version a été enregistrée depuis `versionCourante`, rien n'est écrit.
 */
export async function enregistrerVersionImport(client, { etudeId, niveauId, importLigne, etat, versionCourante, resume = null }) {
  if (!importLigne?.id || importLigne.statut !== "SUCCEEDED") return { version: null, deja: false, conflit: false, erreur: "Import en échec : aucune version de plan créée." };
  if (versionCourante && versionCourante.origine === "IMPORT" && versionCourante.import_id === importLigne.id) {
    return { version: versionCourante, deja: true, conflit: false, erreur: null };
  }
  const r = await enregistrerVersionImportPlan(client, {
    etudeId, niveauId, etat, importId: importLigne.id, resume, versionBase: versionCourante?.version ?? 0,
  });
  return { version: r.version, deja: false, conflit: r.conflit, erreur: r.erreur };
}

/** Version courante de chaque niveau d'une étude, sans les états (léger) → { parNiveau, erreur }. */
export async function versionsCourantesEtude(client, etudeId) {
  const { data, erreur } = await executer(client.from("division_versions_plan")
    .select("niveau_id, version, version_etat, origine, import_id, created_at").eq("etude_id", etudeId).order("version", { ascending: false }));
  const parNiveau = {};
  for (const v of data || []) if (!parNiveau[v.niveau_id]) parNiveau[v.niveau_id] = v;
  return { parNiveau, erreur };
}

/** Un import et son fichier source (rapport affiché sous le plan) → { import, fichier, erreur }. */
export async function lireImportEtFichier(client, importId) {
  const i = await executer(client.from("division_imports").select(COLS_IMPORT).eq("id", importId).maybeSingle());
  if (i.erreur || !i.data) return { import: i.data || null, fichier: null, erreur: i.erreur || "Import introuvable." };
  const f = await executer(client.from("division_fichiers_sources").select(COLS_FICHIER).eq("id", i.data.fichier_source_id).maybeSingle());
  return { import: i.data, fichier: f.data || null, erreur: f.erreur };
}
