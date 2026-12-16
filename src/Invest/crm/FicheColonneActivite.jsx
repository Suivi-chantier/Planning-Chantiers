// src/Invest/crm/FicheColonneActivite.jsx — colonne de droite permanente « À faire & activité » de la fiche client
// (projet simplification-crm, tâche 3 ; équivalent du panneau activité de Salesforce).
//
// De haut en bas : SAISIE RAPIDE (note, appel, rendez-vous… : même écriture que l'onglet Activité, SaisieNote) ·
// PROCHAINE ACTION · À FAIRE MAINTENANT (actions déjà calculées par actionsAFaire, ficheOffres.mjs : rien n'est recalculé) ·
// ACTIVITÉ RÉCENTE (« Tout voir » déplie sur place ; l'onglet Activité garde l'historique complet et ses filtres).
// Visible à côté des onglets Suivi et Patrimoine & documents ; sous ~1100 px elle passe sous le contenu (FicheClientV2).
// Aucune donnée n'est créée ici en dehors de la note saisie (invest_notes, via SaisieNote) et des gestes d'action
// existants (LigneAction : « C'est fait », « Reporter »).
import React, { useState } from "react";
import { BlocCarte } from "../styleRenovation.jsx";
import { LigneAction, COULEUR_PRIORITE } from "./FicheEnsemble";
import { ListeActivite, SaisieNote } from "./FicheActivite";
import { SectionBloc, Vide, BLEU } from "./ui";

/** La prochaine action du client (la plus prioritaire), en évidence, avec « C'est fait » et « Reporter » quand c'est une tâche. */
function ProchaineAction({ T, actions, illisible, ...rest }) {
  const a = illisible ? null : actions.tout[0] || null;
  if (!a) return null;
  const couleur = COULEUR_PRIORITE[a.priorite] || BLEU;
  return (
    <div style={{ marginBottom: 16, border: `2px solid ${couleur}`, borderRadius: 16, overflow: "hidden" }}>
      <BlocCarte T={T} titre="Prochaine action" ton={a.priorite === "Urgente" ? "rouge" : a.priorite === "Haute" ? "orange" : "bleu"} padding="12px 16px">
        <ol style={{ listStyle: "none", margin: 0, padding: 0 }}><LigneAction T={T} a={a} enEvidence empile {...rest} /></ol>
      </BlocCarte>
    </div>
  );
}

function AFaireMaintenant({ T, actions, illisible, ...rest }) {
  const [tout, setTout] = useState(false);
  const liste = (tout ? actions.tout : actions.visibles).slice(illisible ? 0 : 1);
  return (
    <SectionBloc T={T} compact titre={illisible || actions.total <= 1 ? `À faire maintenant${actions.total ? ` · ${actions.total}` : ""}` : `Autres actions · ${actions.total - 1}`}
      action={actions.total > actions.visibles.length && <button className="inv-btn inv-btn-sm" onClick={() => setTout((v) => !v)}>{tout ? "Réduire" : "Voir toutes les actions"}</button>}>
      {illisible ? <Vide T={T} compact titre="Actions indisponibles" texte="les missions du client n'ont pas pu être lues" />
        : liste.length === 0 ? (actions.total === 0 ? <Vide T={T} compact titre="Rien à faire pour le moment" texte="aucune action ouverte, aucune pièce à demander" />
          : <Vide T={T} compact titre="Pas d'autre action" texte="la prochaine action est affichée ci-dessus" />)
        : <ol style={{ listStyle: "none", margin: 0, padding: 0 }}>{liste.map((a) => <LigneAction key={a.id} T={T} a={a} empile {...rest} />)}</ol>}
    </SectionBloc>
  );
}

const RECENTS = 5, PAR_PAGE = 20;

/** Fil d'activité récent : 5 derniers éléments ; « Tout voir » déplie sur place, par paquets de 20. */
function ActiviteRecente({ T, activite, onHistorique }) {
  const [limite, setLimite] = useState(RECENTS);
  const deplie = limite > RECENTS;
  return (
    <SectionBloc T={T} compact titre={`Activité récente${activite.length ? ` · ${activite.length}` : ""}`}
      action={activite.length > RECENTS && <button className="inv-btn inv-btn-sm" onClick={() => setLimite(deplie ? RECENTS : RECENTS + PAR_PAGE)}>{deplie ? "Réduire" : "Tout voir"}</button>}>
      {activite.length === 0 ? <Vide T={T} compact titre="Aucune activité enregistrée" /> : <ListeActivite T={T} items={activite.slice(0, limite)} />}
      {deplie && activite.length > limite && (
        <button className="inv-btn inv-btn-sm" style={{ marginTop: 10 }} onClick={() => setLimite((l) => l + PAR_PAGE)}>Afficher plus ({activite.length - limite} restants)</button>
      )}
      {onHistorique && (
        <div style={{ marginTop: 10 }}>
          <button className="inv-btn inv-btn-sm" onClick={onHistorique} title="Onglet Activité : historique complet, filtres (notes, appels, e-mails…) et journal système">Historique complet et filtres</button>
        </div>
      )}
    </SectionBloc>
  );
}

export default function FicheColonneActivite({ T, client, profil, actions, illisible, activite, signalNote, typeNote = null, onAjoute, onOuvrirMission, onOuvrirEtude, onPanneau, onChange, onHistorique }) {
  const gestes = { onOuvrirMission, onOuvrirEtude, onPanneau, onChange };
  return (
    <>
      <SectionBloc T={T} compact titre="Saisie rapide">
        <SaisieNote T={T} client={client} profil={profil} onAjoute={onAjoute} signalNote={signalNote} typeInitial={typeNote} rapide />
      </SectionBloc>
      <ProchaineAction T={T} actions={actions} illisible={illisible} {...gestes} />
      <AFaireMaintenant T={T} actions={actions} illisible={illisible} {...gestes} />
      <ActiviteRecente T={T} activite={activite} onHistorique={onHistorique} />
    </>
  );
}
