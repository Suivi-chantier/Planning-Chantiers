// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — relevé technique d'un niveau (tâche 11b), repris du
// panneau « Relevé technique » de Profero Plan (features/survey/SurveyPanel.tsx
// et spaces/ConstraintsSpace.tsx) :
//   - fiche du niveau versionnée (annuler / rétablir) et fiches A–F ;
//   - bilan de préparation (aptitude des découpes : rapport de préparation 3A
//     réel ; redécoupage « non calculable » sans variante ; affectations
//     d'usages calculées par le bilan, écran « Usages » de la tâche 16) ;
//   - équipements posés sur le plan (bibliothèque, accrochage aux parois) ;
//   - rattachement des niveaux ; comparaison aux métrés d'iMapper.
// Écritures : division_fiches_releve (releveDonnees.js) et versions du plan
// (executerActionPlan). Aucune autre table.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Undo2, Redo2 } from "lucide-react";
import { Icon } from "../../../ui";
import { supabase } from "../../../supabase";
import { annulerRetablirFiche, enregistrerFiche, lireEntreesBilan, lireFichesNiveaux } from "../../donnees/releveDonnees.js";
import { listerNiveaux } from "../../donnees/etudesDonnees.js";
import { lireVersionCourante } from "../../donnees/planDonnees.js";
import { executerActionPlan } from "../../donnees/editionPlanDonnees.js";
import { calculerBilan, repartirBrouillon } from "./ecranReleve.js";
import BilanReleve from "./BilanReleve.jsx";
import FicheRubriques from "./FicheRubriques.jsx";
import EquipementsPlan from "./EquipementsPlan.jsx";
import ComparaisonMetres from "./ComparaisonMetres.jsx";

const ONGLETS = [["fiches", "Fiches A–F"], ["equipements", "Équipements sur le plan"], ["metres", "Comparaison aux métrés"]];

/**
 * `client` : client Supabase (par défaut celui de l'application ; la page de démonstration en passe un en mémoire).
 * `revision` : change quand le statut du niveau change ailleurs (validation de la géométrie, tâche 7) → le bilan est relu.
 */
export default function PanneauReleve({ T, s, etude, niveau, lectureSeule = false, onVersionPlan, client = supabase, lecturesMetres = null, revision = "" }) {
  const [entrees, setEntrees] = useState({ charge: false, erreur: null });
  const [niveaux, setNiveaux] = useState([]);
  const [fichesNiveaux, setFichesNiveaux] = useState({});
  const [erreur, setErreur] = useState(null);
  const [info, setInfo] = useState(null);
  const [onglet, setOnglet] = useState("fiches");

  const charger = useCallback(async () => {
    const [e, n, f] = await Promise.all([
      lireEntreesBilan(client, { etudeId: etude.id, niveauId: niveau.id, batimentId: niveau.batiment_id }),
      listerNiveaux(client, etude.id),
      lireFichesNiveaux(client, etude.id),
    ]);
    setEntrees({ ...e, charge: true, erreur: e.erreur || n.erreur || f.erreur });
    setNiveaux(n.niveaux || []);
    setFichesNiveaux(f.parNiveau || {});
  }, [client, etude.id, niveau.id, niveau.batiment_id]);
  useEffect(() => { setErreur(null); setInfo(null); charger(); }, [charger, revision]);

  const calcul = useMemo(() => (entrees.charge && !entrees.erreur
    ? calculerBilan({ niveau, nbNiveaux: niveaux.length || 1, fiches: entrees.fiches, version: entrees.version, validations: entrees.validations, configGammes: entrees.configGammes,
      modeB: entrees.modeB, niveaux, fichesNiveaux })
    : null), [entrees, niveau, niveaux, fichesNiveaux]);

  const desactive = lectureSeule;
  const portees = { niveauxEtude: niveaux.map((n) => n.id), batimentsEtude: null };
  const signaler = (r) => { setErreur(r.erreur ? `${r.erreur}${r.code && r.code !== "VERSION_CONFLICT" ? ` [${r.code}]` : ""}` : null); return !r.erreur; };

  // Enregistrement d'une rubrique (et / ou du rattachement) : fiche du bâtiment puis fiche du niveau, comme l'original.
  const enregistrer = async (brouillon, rattachement) => {
    setErreur(null); setInfo(null);
    const parFiche = repartirBrouillon(brouillon);
    const { fiches } = entrees;
    let ok = true;
    if (Object.keys(parFiche.BUILDING).length) {
      ok = signaler(await enregistrerFiche(client, { etudeId: etude.id, portee: "BUILDING", cibleId: niveau.batiment_id,
        versionBase: fiches.batiment.version, data: parFiche.BUILDING, ...portees }));
    }
    if (ok && (Object.keys(parFiche.LEVEL).length || rattachement)) {
      ok = signaler(await enregistrerFiche(client, { etudeId: etude.id, portee: "LEVEL", cibleId: niveau.id,
        versionBase: fiches.niveau.version, data: parFiche.LEVEL, alignment: rattachement, ...portees }));
    }
    await charger();
    return ok;
  };
  const annulerRetablir = async (redo) => {
    setErreur(null); setInfo(null);
    signaler(await annulerRetablirFiche(client, { etudeId: etude.id, portee: "LEVEL", cibleId: niveau.id,
      versionBase: entrees.fiches.niveau.version, redo, ...portees }));
    await charger();
  };
  const action = async (operation) => {
    setErreur(null); setInfo(null);
    const v = entrees.version;
    const r = await executerActionPlan(client, { etudeId: etude.id, niveauId: niveau.id, versionBase: v.version, action: "edition", operations: [operation] });
    const ok = signaler(r);
    if (ok) { setInfo(`Élément enregistré : version ${r.version.version} du plan (annulable comme toute modification du plan).`); onVersionPlan?.(niveau.id, r.version); }
    await charger();
    return ok;
  };
  const lirePlanNiveau = useCallback((id) => lireVersionCourante(client, id), [client]);

  if (!entrees.charge) return <div style={s.vide}>Chargement du relevé technique…</div>;
  if (entrees.erreur) {
    return (<div style={s.erreur}>Relevé technique illisible ({entrees.erreur}) : il ne peut pas être affiché.
      <button onClick={charger} style={{ ...s.bouton(), marginLeft: 8 }}>Réessayer</button></div>);
  }
  const fn = entrees.fiches.niveau;
  return (
    <div data-releve-panneau={niveau.id} data-releve-version-fiche={fn.version}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12.5 }}>
        <span>Fiche du niveau v{fn.version} · fiche du bâtiment v{entrees.fiches.batiment.version}</span>
        <span style={{ display: "flex", gap: 6 }}>
          <button type="button" title="Annuler (fiche du niveau)" aria-label="Annuler (fiche du niveau)" disabled={!fn.can_undo || desactive}
            onClick={() => annulerRetablir(false)} style={s.bouton(fn.can_undo && !desactive)}><Icon as={Undo2} size={14}/> Annuler</button>
          <button type="button" title="Rétablir (fiche du niveau)" aria-label="Rétablir (fiche du niveau)" disabled={!fn.can_redo || desactive}
            onClick={() => annulerRetablir(true)} style={s.bouton(fn.can_redo && !desactive)}><Icon as={Redo2} size={14}/> Rétablir</button>
        </span>
      </div>
      {erreur && <div role="alert" style={{ ...s.erreur, marginTop: 6 }}>{erreur}</div>}
      {info && <div role="status" style={{ marginTop: 6, fontSize: 12.5, color: "#15803d", fontWeight: 700 }}>{info}</div>}
      {lectureSeule && <div style={{ fontSize: 12.5, color: T.textSub, marginTop: 6 }}>Étude archivée : consultation seule.</div>}
      <div role="tablist" style={{ display: "flex", gap: 6, margin: "10px 0 8px", flexWrap: "wrap" }}>
        {ONGLETS.map(([k, l]) => <button key={k} role="tab" type="button" aria-selected={onglet === k} data-releve-onglet={k}
          onClick={() => setOnglet(k)} style={s.bouton(onglet === k)}>{l}</button>)}
      </div>
      {onglet !== "fiches" && !entrees.version && <div style={s.vide}>Aucun plan pour ce niveau : importez d'abord le relevé iMapper (DXF).</div>}
      {onglet === "equipements" && entrees.version && (
        <EquipementsPlan T={T} s={s} etat={entrees.version.etat} niveau={niveau} niveaux={niveaux} fichesNiveaux={fichesNiveaux}
          lirePlanNiveau={lirePlanNiveau} onAction={action} desactive={desactive} cleCadrage={niveau.id}/>)}
      {onglet === "metres" && entrees.version && <ComparaisonMetres T={T} s={s} etat={entrees.version.etat} lecturesInitiales={lecturesMetres}/>}
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start", marginTop: 10 }}>
        <div style={{ flex: "1 1 280px", minWidth: 260, padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: 12 }}>
          <BilanReleve T={T} bilan={calcul.bilan} erreurPreparation={calcul.erreurPreparation} erreurRegles={calcul.erreurRegles} aVariante={calcul.aVariante}/>
        </div>
        {onglet === "fiches" && (
          <div style={{ flex: "2 1 420px", minWidth: 0 }}>
            <FicheRubriques T={T} s={s} fiches={entrees.fiches} bilan={calcul.bilan} niveau={niveau} niveaux={niveaux}
              onEnregistrer={enregistrer} desactive={desactive}/>
          </div>)}
      </div>
    </div>
  );
}
