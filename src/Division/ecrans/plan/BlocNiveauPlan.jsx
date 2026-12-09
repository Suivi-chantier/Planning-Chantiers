// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — sous le plan d'un niveau (tâche 7) : niveau actif
// (altitude, HSP), vérification des contours et validation de la géométrie,
// sortie paramétrique. Lit et écrit par src/Division/donnees/ seulement :
//   - statut du niveau : niveauxDonnees.lireStatutNiveau ;
//   - « Valider la géométrie » : niveauxDonnees.validerGeometrieNiveau
//     (division_validations_niveau, ajout seul) ;
//   - altitude / HSP / plancher : etudesDonnees.modifierNiveau (division_niveaux).
// `client` : le client Supabase de l'application (un client simulé sur la page
// de démonstration et dans les contrôles).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useState } from "react";
import { lireStatutNiveau, validerGeometrieNiveau } from "../../donnees/niveauxDonnees.js";
import { modifierNiveau } from "../../donnees/etudesDonnees.js";
import FicheNiveau from "./FicheNiveau.jsx";
import ValidationGeometrie from "./ValidationGeometrie.jsx";
import SortieParametrique from "./SortieParametrique.jsx";

export default function BlocNiveauPlan({ T, s, client, etude, niveau, version, analyse, rapport, mesure, contours = [], localiser = null, lectureSeule = false, onNiveauModifie, onStatut, onRecharger }) {
  const [statut, setStatut] = useState({ charge: false, valeur: null, erreur: null });
  const lire = useCallback(async () => {
    const r = await lireStatutNiveau(client, niveau.id);
    setStatut({ charge: true, valeur: r.statut, erreur: r.erreur });
    if (!r.erreur) onStatut?.(niveau.id, r.statut);
  }, [client, niveau.id, version]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { lire(); }, [lire]);

  const valider = async ({ echelleConfirmee, reference }) => {
    const r = await validerGeometrieNiveau(client, { etudeId: etude.id, niveauId: niveau.id, versionBase: version, echelleConfirmee, reference });
    await lire();
    return r;
  };
  const enregistrerNiveau = async (valeurs) => {
    const r = await modifierNiveau(client, niveau.id, valeurs);
    if (!r.erreur && r.niveau) onNiveauModifie?.(r.niveau);
    return r.erreur;
  };
  const carte = { border: `1px solid ${T.border}`, borderRadius: 12, padding: "10px 12px", flex: "1 1 260px", minWidth: 240 };
  return (
    <div data-plan-v2-bloc-niveau={niveau.id} style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-start", marginTop: 14 }}>
      <div style={carte}><FicheNiveau T={T} s={s} niveau={niveau} lectureSeule={lectureSeule} onEnregistrer={enregistrerNiveau}/></div>
      <div style={carte}>
        <ValidationGeometrie T={T} s={s} statut={statut.valeur} erreurStatut={statut.erreur} analyse={analyse} rapport={rapport} mesure={mesure} contours={contours} localiser={localiser}
          lectureSeule={lectureSeule} onValider={valider} onRecharger={onRecharger}/>
      </div>
      <div style={carte}><SortieParametrique T={T} s={s} parametrique={analyse?.parametrique} libelleNiveau={niveau.libelle}/></div>
    </div>
  );
}
