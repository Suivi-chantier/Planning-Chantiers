// ─────────────────────────────────────────────────────────────────────────────
// Profero Plan — contenu de l'onglet ouvert d'une étude (projet
// design-profero-plan, tâche 3). Un seul contenu monté à la fois :
//   - Niveaux : visite terrain du bien (BlocRepriseVisite), bâtiments et
//     niveaux (BlocBatiments ; hauteurs mesurées à la visite proposées dans
//     le formulaire de niveau) ;
//   - Plan : plan et import, contraintes (PanneauPlan, deux sous-onglets) ;
//   - Relevé technique : PanneauReleve ;
//   - Découpes, Usages, Exports : PanneauPlan sur la vue correspondante.
// Les blocs sont ceux d'avant, déplacés tels quels. Les onglets qui dépendent
// d'un niveau commencent par le sélecteur de niveau ; sans niveau ou sans
// plan, ils disent quoi faire d'abord (aideAFaire, AFaire).
// Le panneau du plan garde la même place pour Plan, Découpes, Usages et
// Exports : passer de l'un à l'autre ne relit pas le plan.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useState } from "react";
import BlocBatiments from "../BlocBatiments.jsx";
import BlocRepriseVisite from "../BlocRepriseVisite.jsx";
import PanneauPlan from "../plan/PanneauPlan.jsx";
import PanneauReleve from "../releve/PanneauReleve.jsx";
import { SelecteurNiveau, AFaire } from "./NiveauCourant.jsx";
import { aideAFaire, ongletEtude, VUES_ONGLET_PLAN } from "./ongletsEtude.js";
import { demanderDefilementHauteurs } from "../contraintes/BlocHauteursPieces.jsx";

export default function ContenuOngletEtude(p) {
  const { T, acc, s, onglet, etude, archivee, plans, statuts, niveauxEtude, niveauOuvert, onAller } = p;
  // Niveaux de la visite terrain du bien (hauteur mesurée) : proposés dans le formulaire de niveau.
  const [niveauxVisite, setNiveauxVisite] = useState([]);
  // Formulaire de niveau → bloc « Hauteurs par pièce » (onglet Plan › Contraintes du niveau).
  const versHauteurs = (n) => { p.onChoisirNiveau(n); p.onVuePlan("contraintes"); demanderDefilementHauteurs(); onAller("plan"); };
  if (onglet === "niveaux") {
    return (
      <div data-plan-etude-contenu="niveaux">
        <BlocRepriseVisite T={T} s={s} etude={etude} lectureSeule={archivee} revision={`${p.rafraichir}:${Object.keys(plans.parNiveau).length}`}
          onRepris={p.onRepris} onImporterPlan={p.onImporterPlan} onNiveauxVisite={setNiveauxVisite}/>
        <BlocBatiments T={T} acc={acc} etudeId={etude.id} lectureSeule={archivee} plans={plans} statuts={statuts} rafraichir={p.rafraichir}
          niveauOuvertId={niveauOuvert?.id || null} onOuvrirPlan={p.onOuvrirPlan} onNiveauxCharges={p.onNiveauxCharges}
          niveauxVisite={niveauxVisite} onHauteursPieces={versHauteurs}/>
        {plans.erreur && <div style={{ ...s.card, ...s.erreur }}>Versions des plans illisibles ({plans.erreur}) : l'état des plans par niveau est inconnu.</div>}
      </div>
    );
  }

  const o = ongletEtude(onglet);
  const plan = niveauOuvert && plans.charge && !plans.erreur ? !!plans.parNiveau[niveauOuvert.id] : null;
  const aide = aideAFaire(onglet, { niveaux: { charge: niveauxEtude.charge, nombre: niveauxEtude.liste.length, erreur: niveauxEtude.erreur }, niveauChoisi: !!niveauOuvert, plan });
  const sansPlan = aideAFaire(onglet, { niveaux: { charge: true, nombre: 1, erreur: null }, niveauChoisi: true, plan: false });
  let corps;
  if (!niveauxEtude.charge) corps = <div style={s.vide}>Chargement des niveaux…</div>;
  else if (niveauxEtude.erreur) corps = <div style={{ ...s.card, ...s.erreur }}>Niveaux illisibles ({niveauxEtude.erreur}) : cet onglet ne peut pas être affiché.</div>;
  else if (aide) corps = <AFaire T={T} s={s} aide={aide} onAller={onAller}/>;
  else if (onglet === "releve") {
    corps = (
      <div style={s.contenuOnglet} data-plan-v2-releve={niveauOuvert.id}>
        <PanneauReleve key={niveauOuvert.id} T={T} s={s} etude={etude} niveau={niveauOuvert} lectureSeule={archivee} onVersionPlan={p.onVersionReleve}
          revision={JSON.stringify(statuts.parNiveau[niveauOuvert.id] ?? null)}/>
      </div>
    );
  } else {
    corps = (
      <div style={s.contenuOnglet} data-plan-v2-plan-ouvert={niveauOuvert.id}>
        <PanneauPlan key={`${niveauOuvert.id}:${p.revisionPlan}:${p.appliquees}`} T={T} s={s} etude={etude} niveau={niveauOuvert} lectureSeule={archivee}
          vue={onglet === "plan" ? p.vuePlan : o.vue} onVue={p.onVuePlan} onglets={onglet === "plan" ? VUES_ONGLET_PLAN : [o.vue]}
          messageSansPlan={sansPlan && <AFaire T={T} s={s} aide={sansPlan} onAller={onAller}/>}
          onVersion={p.onVersion} onNiveauModifie={p.onNiveauModifie} onStatut={p.onStatut}
          fichierPropose={p.fichierPropose?.niveauId === niveauOuvert.id ? p.fichierPropose.fichier : null}
          pdfPropose={p.fichierPropose?.niveauId === niveauOuvert.id ? p.fichierPropose.pdf ?? null : null}
          demande={p.demande?.niveauId === niveauOuvert.id ? p.demande : null}/>
      </div>
    );
  }
  return (
    <div data-plan-etude-contenu={onglet}>
      {niveauxEtude.charge && !niveauxEtude.erreur && niveauxEtude.liste.length > 0 && (
        <SelecteurNiveau T={T} s={s} niveaux={niveauxEtude.liste} batiments={niveauxEtude.batiments} plans={plans} niveauId={niveauOuvert?.id ?? null} onChoisir={p.onChoisirNiveau}/>
      )}
      {corps}
    </div>
  );
}
