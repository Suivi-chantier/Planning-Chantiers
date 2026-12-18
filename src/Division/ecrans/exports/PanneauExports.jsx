// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — onglet « Exports » d'un niveau (tâche 18), repris de
// l'espace Exports de Profero Plan (spaces/ExportsSpace.tsx) : cartes PDF et
// DXF non disponibles (comme l'original), données du scénario, modèle
// paramétrique du niveau (préparation 3D), rapport d'import ; chaque fichier
// est téléchargé tel que le module pur exports/ le produit (mêmes noms, même
// contenu que l'original).
// Lectures seules : plan et import déjà lus par PanneauPlan (donnees/),
// scénarios par chargementExports.js. Rien n'est écrit en base.
// `client` : le client Supabase de l'application (simulé sur la page de démonstration).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { Download } from "lucide-react";
import { Icon } from "../../../ui";
import { cartesExports, scenarioParDefaut } from "../../exports/exports.js";
import { sortieParametrique } from "../../import/importDxf.js";
import { niveauMoteur } from "../plan/importPlan.js";
import { chargerScenariosExport } from "./chargementExports.js";
import { VAR } from "../couleursPlan.js";
import { traduireTexte } from "../vocabulaire.js";

function telecharger({ nom, contenu }) {
  const url = URL.createObjectURL(new Blob([contenu], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = nom;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function Carte({ T, s, carte }) {
  const pastille = carte.disponible ? { texte: "Disponible", couleur: VAR.etat.succes.texte } : { texte: "Non disponible", couleur: T.textSub };
  return (
    <article data-plan-v2-export={carte.cle} data-disponible={carte.disponible ? "oui" : "non"}
      style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "8px 12px", display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline" }}>
        <b style={{ fontSize: 14 }}>{carte.titre}</b>
        <span style={{ fontSize: 12, fontWeight: 700, color: pastille.couleur, whiteSpace: "nowrap" }}>{pastille.texte}</span>
      </div>
      <div style={{ fontSize: 13, color: T.textSub }}>{traduireTexte(carte.texte)}</div>
      {carte.fichier && <div style={{ fontSize: 12, color: T.textSub }}>Fichier : {carte.fichier.nom}</div>}
      <div>
        <button type="button" disabled={!carte.fichier} onClick={() => carte.fichier && telecharger(carte.fichier)}
          style={s.bouton(!!carte.fichier)} data-plan-v2-telecharger={carte.cle}>
          <Icon as={Download} size={14}/> Télécharger
        </button>
      </div>
    </article>
  );
}

export default function PanneauExports({ T, s, client, niveau, version, importLigne = null, erreurImport = null }) {
  const [donnees, setDonnees] = useState({ charge: false, run: null, selection: null, erreur: null });
  const [rang, setRang] = useState(null);
  useEffect(() => {
    let actif = true;
    chargerScenariosExport(client, niveau.id).then((r) => {
      if (!actif) return;
      setDonnees({ charge: true, ...r });
      setRang(scenarioParDefaut(r.run, r.selection)?.rank ?? null);
    });
    return () => { actif = false; };
  }, [client, niveau.id]);
  const parametrique = useMemo(() => {
    try { return sortieParametrique(version.etat, niveauMoteur(niveau, version.version)); } catch (e) { return null; }
  }, [version, niveau]);
  const scenarios = donnees.run?.scenarios || [];
  const scenario = scenarios.find((x) => x.rank === rang) || null;
  const cartes = cartesExports({ scenario, parametrique, importLigne, libelleNiveau: niveau.libelle });
  return (
    <div data-plan-v2-exports={niveau.id}>
      <div style={{ ...s.titre, marginBottom: 2 }}>Export</div>
      <div style={{ fontSize: 13, color: T.textSub, marginBottom: 8 }}>
        Seules les données réellement produites par l'application sont exportables (version {version.version} du plan).
      </div>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8, fontSize: 13 }}>
        <span style={{ color: T.textSub }}>Scénario à exporter :</span>
        {!donnees.charge ? <span style={s.vide}>Chargement des scénarios…</span>
          : donnees.erreur ? <span style={s.erreur}>Scénarios illisibles ({donnees.erreur}).</span>
          : !scenarios.length ? <span style={s.vide}>{donnees.run ? "aucun scénario dans la dernière recherche (aucune solution)" : "aucune recherche de scénarios pour ce niveau"}</span>
          : (
            <select value={rang ?? ""} onChange={(e) => setRang(Number(e.target.value))} style={{ ...s.input, width: "auto" }} data-plan-v2-choix-scenario="">
              {scenarios.map((x) => (
                <option key={x.rank} value={x.rank}>{x.label}{donnees.selection?.scenario_id === x.id ? " (retenu pour édition)" : ""}</option>
              ))}
            </select>
          )}
      </div>
      {erreurImport && <div style={{ ...s.erreur, marginBottom: 8 }}>Rapport d'import illisible ({erreurImport}).</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }} data-plan-cible-action="exporter">
        {cartes.map((c) => <Carte key={c.cle} T={T} s={s} carte={c}/>)}
      </div>
    </div>
  );
}
