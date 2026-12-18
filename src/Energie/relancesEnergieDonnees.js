// ─────────────────────────────────────────────────────────────────────────────
// relancesEnergieDonnees — lecture (seule) des sources du tableau « À faire »
// de l'espace Énergie (projet Pôle Énergie, tâche 4.3).
//
// Réutilise les fonctions de lecture existantes de chaque page ; aucune
// écriture. Une source n'est lue que si l'utilisateur peut déjà ouvrir la
// page correspondante (`pageAutorisee`) : sinon elle reste absente
// (undefined) et le tableau n'en parle pas. Une lecture en échec donne null
// + le message dans `erreurs` (relance « lecture impossible », jamais vide).
// Le parc et les interventions sont lus par la page Parc elle-même.
// Règles : relancesEnergie.mjs.
// ─────────────────────────────────────────────────────────────────────────────
import { chargerContrats } from "./contratsEntretienDonnees.js";
import { chargerRessources, chargerHabilitations } from "./habilitationsDonnees.js";
import { chargerDocuments } from "./coffreEntrepriseDonnees.js";
import { chargerOutillageFluides } from "./controlesMiseEnServiceDonnees.js";
import { chargerEnvoisAttestations } from "./attestationEntretienDonnees.js";
import { PAGE_INTERVENTIONS, PAGE_CONTRATS, PAGE_HABILITATIONS, PAGE_COFFRE, PAGE_OUTILLAGE } from "./relancesEnergie.js";

/**
 * → { sources: { attestations?, contrats?, liaisons?, habilitations?, ressources?, outillage?, documents? }, erreurs }
 */
export async function chargerSourcesRelances(pageAutorisee) {
  const peut = (p) => typeof pageAutorisee === "function" && !!pageAutorisee(p);
  const sources = {}; const erreurs = {};
  const taches = [];
  if (peut(PAGE_INTERVENTIONS)) {
    taches.push(chargerEnvoisAttestations().then((r) => { sources.attestations = r.liste; if (r.erreur) erreurs.attestations = r.erreur; }));
  }
  if (peut(PAGE_CONTRATS)) {
    taches.push(chargerContrats().then((r) => { sources.contrats = r.contrats; sources.liaisons = r.liaisons; if (r.erreur) erreurs.contrats = r.erreur; }));
  }
  if (peut(PAGE_HABILITATIONS)) {
    taches.push(Promise.all([chargerHabilitations(), chargerRessources()]).then(([h, r]) => {
      sources.habilitations = h.liste; if (h.erreur) erreurs.habilitations = h.erreur;
      sources.ressources = r.liste || [];
    }));
  }
  if (peut(PAGE_COFFRE)) {
    taches.push(chargerDocuments().then((r) => { sources.documents = r.liste; if (r.erreur) erreurs.documents = r.erreur; }));
  }
  if (peut(PAGE_OUTILLAGE)) {
    taches.push(chargerOutillageFluides().then((r) => { sources.outillage = r.liste; if (r.erreur) erreurs.outillage = r.erreur; }));
  }
  await Promise.all(taches);
  return { sources, erreurs };
}
