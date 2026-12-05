// Vérifie l'attribution automatique des ouvriers à une tâche ajoutée depuis
// le phasage (exemples issus des tests, données fictives).
import { readFileSync } from "node:fs";
import { ouvriersPourTacheAjoutee } from "../src/Renovation/ouvriersTacheAjoutee.mjs";

let ko = 0;
const eq = (nom, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  console.log(`${ok ? "OK " : "KO "} ${nom}${ok ? "" : ` — obtenu ${JSON.stringify(a)}, attendu ${JSON.stringify(b)}`}`);
  if (!ok) ko++;
};
const connus = ["Ouvrier A", "Ouvrier B", "Ouvrier C"];

eq("2 ouvriers sur la journée → attribués", ouvriersPourTacheAjoutee({ ouvriersConnus: connus, ouvriersJour: ["Ouvrier A", "Ouvrier B"] }), ["Ouvrier A", "Ouvrier B"]);
eq("1 ouvrier sur la journée → attribué", ouvriersPourTacheAjoutee({ ouvriersConnus: connus, ouvriersJour: ["Ouvrier A"] }), ["Ouvrier A"]);
eq("3 ouvriers → aucun attribué (visible par tous)", ouvriersPourTacheAjoutee({ ouvriersConnus: connus, ouvriersJour: connus }), []);
eq("aucun ouvrier → vide", ouvriersPourTacheAjoutee({ ouvriersConnus: connus, ouvriersJour: [] }), []);
eq("tâche avec ses propres ouvriers → conservés", ouvriersPourTacheAjoutee({ ouvriersTache: ["Ouvrier C"], ouvriersConnus: connus, ouvriersJour: ["Ouvrier A", "Ouvrier B"] }), ["Ouvrier C"]);
eq("ouvriers de tâche inconnus ignorés → repli journée", ouvriersPourTacheAjoutee({ ouvriersTache: ["Inconnu"], ouvriersConnus: connus, ouvriersJour: ["Ouvrier B"] }), ["Ouvrier B"]);
eq("doublons de la journée dédoublonnés", ouvriersPourTacheAjoutee({ ouvriersConnus: connus, ouvriersJour: ["Ouvrier A", "Ouvrier A"] }), ["Ouvrier A"]);

const cm = readFileSync(new URL("../src/Renovation/CellModal.jsx", import.meta.url), "utf8");
eq("CellModal utilise ouvriersPourTacheAjoutee", /ouvriersPourTacheAjoutee\(/.test(cm), true);

if (ko) { console.error(`${ko} vérification(s) en échec`); process.exit(1); }
console.log("Toutes les vérifications passent.");
