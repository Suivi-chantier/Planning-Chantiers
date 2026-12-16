// src/Invest/crm/MissionSurPlace.jsx — Une mission lue SUR PLACE : son chemin d'étapes et l'étape choisie ouverte en ligne.
//
// Partagé (projet simplification-crm) par :
//   - la ligne dépliée de la vue « Avancement » du tableau CRM (tâche 8, CrmAvancement) ;
//   - la carte de mission dépliée de la fiche client, onglet Suivi (tâche 9, FicheMissions).
// Même chemin que l'écran mission : ruban (lignes d'étapes du dossier) + cheminEtapes, étape en cours = etapeCourante
// (la même fonction que le bandeau client et la barre de l'Avancement). L'étape choisie s'ouvre avec le même contenu
// que dans la mission (CrmEtapePanneau = PanneauEtape en ligne : mêmes gestes, mêmes écritures, mêmes droits).
// Une étape sans ligne se déplie aussi, pour dire qu'elle est absente (jamais montrée comme faite).
// Aucun calcul propre, aucune lecture ici : les lignes d'étapes, tâches et utilisateurs arrivent en paramètre.
import React, { useMemo } from "react";
import { ruban } from "../dossiers/dossierVue";
import { cheminEtapes } from "../dossiers/ficheDossierVue";
import { etapeCourante, etapeSuivante } from "../dossiers/parcours";
import { CheminEtapes, EtapeDepliee } from "../dossiers/MissionUi";
import CrmEtapePanneau from "./CrmEtapePanneau";

/**
 * `dossier` = { id, reference, enCours } ; `etapes` = lignes invest_dossier_etapes (tous dossiers confondus, filtrées ici) ;
 * `etape` = clé de l'étape ouverte (null = aucune) ; `onEtape(cle)` ouvre / referme ; `onChange(message)` après une écriture.
 * `gesteInitial` (facultatif, projet crm-frise-cartes tâche 2) = { etape, geste, n } : relayé à PanneauEtape SEULEMENT pour
 * l'étape qu'il nomme (ouvrir une autre étape du chemin n'ouvre aucun formulaire par surprise). Absent : rien ne change.
 */
export default function MissionSurPlace({ T, dossier, etapes = [], utilisateurs = [], taches = [], profil = null, etape = null, onEtape, onChange, gesteInitial = null }) {
  const siennes = useMemo(() => etapes.filter((e) => e.dossier_id === dossier.id && !e.operation_id), [etapes, dossier.id]);
  const courante = useMemo(() => etapeCourante(siennes)?.etape ?? null, [siennes]);
  const parcours = useMemo(() => ruban(siennes, utilisateurs), [siennes, utilisateurs]);
  const chemin = useMemo(() => cheminEtapes(parcours, courante), [parcours, courante]);
  const ch = etape ? chemin.find((x) => x.cle === etape) : null;
  const ligneEtape = etape ? parcours.find((x) => x.cle === etape) : null;
  const ligne = { dossierId: dossier.id, reference: dossier.reference, enCours: !!dossier.enCours };
  // Étape suivante proposée quand l'étape ouverte est déclarée « Terminée » (completion-avancement, tâche 3) : lignes déjà lues.
  const suivante = useMemo(() => (etape ? etapeSuivante(siennes, etape) : null), [siennes, etape]);
  return (
    <div data-zone-chemin="oui" data-mission-sur-place={dossier.id}>
      <CheminEtapes T={T} pastilles={chemin.map((x) => ({ ...x, courante: x.courante && ligne.enCours,
        cliquable: true, sous: x.cliquable ? undefined : "Absente",
        titre: `${x.numero}. ${x.libelle} — ${x.statutLibelle}${x.balle ? ` · balle ${x.balle}` : ""}${x.aConfirmer ? " · issue de la reprise, à confirmer" : ""} · ouvrir ici` }))}
        onClic={(x) => onEtape(x.cle)} ouverte={etape} />
      {ch ? (
        <EtapeDepliee T={T} cle={ch.cle} titre={`${ch.numero}. ${ch.libelle}`} statut={ch.statutLibelle} onFermer={() => onEtape(ch.cle)}>
          {ligneEtape?.id
            ? <CrmEtapePanneau key={ligneEtape.id} T={T} ligne={ligne} cellule={{ id: ligneEtape.id, etape: ch.cle }} utilisateurs={utilisateurs} taches={taches} profil={profil}
                onFermer={() => onEtape(ch.cle)} onChange={onChange} gesteInitial={gesteInitial?.etape === ch.cle ? gesteInitial : null}
                suivante={suivante} onSuivanteDemarree={(cle) => { if (cle && cle !== etape) onEtape(cle); }} />
            : <div data-etape-absente="oui" style={{ fontSize: 12.5, color: "#b45309", fontWeight: 700 }}>Étape absente : elle n'est pas enregistrée pour ce dossier (dossier historique).</div>}
        </EtapeDepliee>
      ) : (
        <div style={{ fontSize: 12, color: T.textMuted, marginTop: 6 }}>
          {courante ? "Choisissez une étape dans le chemin pour l'ouvrir ici." : "Aucune étape en cours sur ce dossier : choisissez une étape dans le chemin pour l'ouvrir ici."}
        </div>
      )}
    </div>
  );
}
