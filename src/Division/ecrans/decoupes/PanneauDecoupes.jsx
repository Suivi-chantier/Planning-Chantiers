// Page « Plan v2 » — écran « Découpe », regroupement de pièces (repris de
// spaces/CutsSpace.tsx de Profero Plan) : plan Konva avec le scénario affiché
// par-dessus, onglets « Paramètres » (préparation, paramètres, lancement) et
// « Résultats » (cartes, comparateur, sélection). Le générateur tourne dans un
// Web Worker (lancerGenerateur.js) ; enregistrement par donnees/scenariosDonnees.js
// (refus compris) ; le plan source n'est jamais modifié. Formulaire : réglages de
// la dernière recherche du niveau, sinon « Exploration » (projet design, tâche 7).
// Redécoupage (../modeB/) : « Modifier la distribution » et « Lancer le
// redécoupage » créent des variantes, ouvertes dans EditeurVariante.
// Barre d'avancement (correctif du 18/12/2026) : « Lancer la recherche » ouvre
// l'onglet Paramètres, « Retenir un scénario » l'onglet Résultats (cibles
// d'action, etude/ciblesAction.mjs).
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../../supabase";
import { listerValidations } from "../../donnees/planDonnees.js";
import { lireReglagesGammes } from "../../donnees/reglagesDonnees.js";
import { enregistrerGeneration, listerGenerations, lireScenarios, lireSelection, selectionnerScenario } from "../../donnees/scenariosDonnees.js";
import {
  SAISIE_NOUVELLE_RECHERCHE, argumentsGenerateur, depuisEnregistrement, generationAffichable, messageRefus, parametresDepuisSaisie,
  saisieDepuisParametres, saisieInitiale, superpositionScenario, versEnregistrement,
} from "./decoupes.js";
import { lancerGenerateur } from "./lancerGenerateur.js";
import PlanKonva from "../plan/PlanKonva.jsx";
import RapportPreparation from "./RapportPreparation.jsx";
import ParametresGeneration from "./ParametresGeneration.jsx";
import ResultatsGeneration from "./ResultatsGeneration.jsx";
import ComparateurScenarios from "./ComparateurScenarios.jsx";
import { Alerte } from "./elements.jsx";
import { useContexteModeB } from "../modeB/useContexteModeB.js";
import { useModeB } from "../modeB/useModeB.js";
import EditeurVariante from "../modeB/EditeurVariante.jsx";
import { InfoRedecoupage, ReglagesGabarits, ResultatsLot, VariantesEnregistrees } from "../modeB/BlocModeB.jsx";
import { CIBLES_ACTION } from "../etude/ciblesAction.js";
import { useOuvrirSiCible } from "../etude/atteindreCible.js";

/** Génération relue en base (scénarios et lots compris) → { run, erreur }. */
async function relireGeneration(ligne) {
  const l = await lireScenarios(supabase, ligne.id);
  return l.erreur ? { run: null, erreur: l.erreur } : { run: depuisEnregistrement(ligne, l.scenarios), erreur: null };
}

function Onglets({ s, onglet, onChange, nb }) {
  const o = (cle, libelle) => (
    <button key={cle} type="button" role="tab" aria-selected={onglet === cle} onClick={() => onChange(cle)} data-plan-v2-onglet-decoupes={cle}
      style={{ ...s.onglet(onglet === cle), flex: 1, justifyContent: "center" }}>{libelle}</button>
  );
  return <div role="tablist" style={{ ...s.barreOnglets, flexWrap: "nowrap", marginBottom: 0 }}>{o("params", "Paramètres")}{o("results", `Résultats${nb != null ? ` (${nb})` : ""}`)}</div>;
}

export default function PanneauDecoupes({ T, s, etude, niveau, version, lectureSeule = false }) {
  const [ctx, setCtx] = useState({ charge: false, validations: [], configGammes: null, erreur: null });
  const [preparation, setPreparation] = useState({ enCours: false, rapport: null, erreur: null });
  const [saisie, setSaisie] = useState(SAISIE_NOUVELLE_RECHERCHE); // relue de la dernière recherche du niveau s'il y en a une
  const [onglet, setOnglet] = useState("params");
  const [run, setRun] = useState(null);
  const [enCours, setEnCours] = useState(false);
  const [message, setMessage] = useState(null); // { genre, texte }
  const [affiche, setAffiche] = useState(null);
  const [comparaison, setComparaison] = useState([]);
  const [comparateur, setComparateur] = useState(false);
  const [selection, setSelection] = useState(null);
  const [genMode, setGenMode] = useState("A");
  const [varianteOuverte, setVarianteOuverte] = useState(null);
  const contexteB = useContexteModeB({ etude, niveau, version });
  const b = useModeB({ etude, niveau, contexte: contexteB });
  const actif = useRef(true);
  useOuvrirSiCible([CIBLES_ACTION.lancerRecherche], () => { setVarianteOuverte(null); setOnglet("params"); });
  useOuvrirSiCible([CIBLES_ACTION.retenirScenario, CIBLES_ACTION.resultatsRecherche], () => { setVarianteOuverte(null); setOnglet("results"); });
  useEffect(() => () => { actif.current = false; }, []);

  const etat = version.etat;
  const charger = useCallback(async () => {
    const [v, g, gen, sel] = await Promise.all([listerValidations(supabase, niveau.id), lireReglagesGammes(supabase, etude.id),
      listerGenerations(supabase, niveau.id), lireSelection(supabase, niveau.id)]);
    if (!actif.current) return;
    const erreur = v.erreur ? `validations du niveau illisibles (${v.erreur})` : g.erreur ? `réglages des gammes illisibles (${g.erreur})` : null;
    const c = { charge: true, validations: v.validations, configGammes: g.ligne?.config || null, erreur };
    setCtx(c);
    setSelection(sel.selection);
    if (gen.generations.length) setSaisie(saisieInitiale(gen.generations));
    if (gen.erreur || sel.erreur) setMessage({ genre: "bloquant", texte: `Recherches précédentes illisibles : ${gen.erreur || sel.erreur}.` });
    const derniere = generationAffichable(gen.generations);
    if (derniere) {
      const r = await relireGeneration(derniere);
      if (!actif.current) return;
      if (r.erreur) setMessage({ genre: "bloquant", texte: `Scénarios de la dernière recherche illisibles : ${r.erreur}.` });
      else { setRun(r.run); setAffiche(r.run.scenarios[0]?.rank ?? null); }
    }
    if (erreur) return;
    setPreparation({ enCours: true, rapport: null, erreur: null });
    const p = await lancerGenerateur("preparation", argumentsGenerateur("preparation", { etat, niveau, version, validations: c.validations, configGammes: c.configGammes }));
    if (actif.current) setPreparation({ enCours: false, rapport: p.ok ? p.resultat : null, erreur: p.ok ? null : p.erreur });
  }, [etude.id, niveau, version, etat]);
  useEffect(() => { charger(); }, [charger]);

  const lancer = async (saisieLancee = saisie) => {
    setMessage(null);
    setEnCours(true);
    const params = parametresDepuisSaisie(saisieLancee);
    const r = await lancerGenerateur("generer", argumentsGenerateur("generer", { etat, niveau, version, validations: ctx.validations, configGammes: ctx.configGammes, params }));
    if (!actif.current) return;
    if (!r.ok) { setEnCours(false); setMessage({ genre: "bloquant", texte: `Paramètres refusés : ${r.erreur}` }); return; }
    const res = r.resultat;
    const { generation, scenarios } = versEnregistrement(res, { etudeId: etude.id, niveauId: niveau.id, dureeMs: r.dureeMs });
    const e = await enregistrerGeneration(supabase, generation, scenarios);
    if (!actif.current) return;
    setEnCours(false);
    const nonEnregistre = e.erreur ? ` Enregistrement impossible (${e.erreur}).` : "";
    if (res.status === "REFUSED") { setMessage({ genre: "bloquant", texte: `${messageRefus(res)}${nonEnregistre}` }); return; }
    let affichee = null;
    if (!e.erreur) {
      const l = await relireGeneration({ ...generation, id: e.generationId, created_at: null });
      if (!actif.current) return;
      affichee = l.run;
      if (l.erreur) setMessage({ genre: "bloquant", texte: `Recherche enregistrée mais relecture impossible (${l.erreur}) : sélection indisponible.` });
    } else {
      setMessage({ genre: "bloquant", texte: `Résultats affichés mais non enregistrés : ${e.erreur}. Aucun scénario ne peut être retenu.` });
    }
    if (!affichee) affichee = depuisEnregistrement({ ...generation, id: null, created_at: null }, scenarios.map((sc) => ({ ...sc, id: null, generation_id: null, niveau_id: niveau.id })));
    setRun(affichee);
    setAffiche(affichee.scenarios[0]?.rank ?? null);
    setComparaison([]);
    setOnglet("results");
  };

  // « Relancer en exploration » (recherche sans scénario) : mêmes réglages que la recherche affichée, en exploration.
  const relancerExploration = () => {
    const s2 = { ...(saisieDepuisParametres(run?.params) || saisie), mode: "auto" };
    setSaisie(s2);
    lancer(s2);
  };

  const retenir = async (sc) => {
    const r = await selectionnerScenario(supabase, { etudeId: etude.id, niveauId: niveau.id, scenarioId: sc.id });
    if (!actif.current) return;
    if (r.erreur) setMessage({ genre: "bloquant", texte: `Sélection impossible : ${r.erreur}` });
    else setSelection(r.selection);
  };

  const objetsListe = useMemo(() => Object.entries(etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [etat]);
  const scAffiche = run?.scenarios.find((x) => x.rank === affiche) || null;
  const superposition = useMemo(() => (scAffiche ? superpositionScenario(scAffiche, etat.objects) : null), [scAffiche, etat]);
  const listeComparee = (run?.scenarios || []).filter((x) => comparaison.includes(x.rank));
  const bandeau = scAffiche && (
    <div data-plan-v2-bandeau-scenario={scAffiche.rank}
      style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", fontSize: 13, padding: "8px 8px", marginBottom: 8, borderRadius: 8, background: s.accent.fond10, border: `1px solid ${s.accent.bord}` }}>
      <span><b>{scAffiche.label}</b> · {scAffiche.n_units} lots — proposition indépendante, plan d’origine inchangé.</span>
      <button type="button" onClick={() => setAffiche(null)} style={s.boutonDiscret}>Masquer</button>
    </div>
  );
  const peutLancer = ctx.charge && !ctx.erreur && preparation.rapport?.launch.can_launch === true;
  const baseB = scAffiche || run?.scenarios[0] || null;
  const lancerB = async () => {
    const r = await b.redecouper(parametresDepuisSaisie(saisie), baseB, run);
    if (r && actif.current) setOnglet("results");
  };
  const modifier = async (sc) => {
    setAffiche(sc.rank);
    const id = await b.creerDepuis(sc, run);
    if (id && actif.current) setVarianteOuverte(id);
  };
  const modeB = contexteB.charge && !contexteB.erreur ? {
    info: <InfoRedecoupage scenario={baseB}/>, gabarits: <ReglagesGabarits T={T} s={s} saisieB={b.saisieB} onSaisieB={b.setSaisieB}/>,
    peutLancer: peutLancer && b.saisieB.cellules.length > 0, enCours: b.enCours, onLancer: lancerB,
  } : null;

  if (varianteOuverte) {
    return (
      <EditeurVariante T={T} s={s} etude={etude} niveau={niveau} version={version} contexte={contexteB} varianteId={varianteOuverte} run={run}
        lectureSeule={lectureSeule} onFermer={() => setVarianteOuverte(null)}/>
    );
  }

  return (
    <div data-plan-v2-decoupes={niveau.id} style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div style={{ flex: "3 1 420px", minWidth: 0 }}>
        <PlanKonva T={T} objets={objetsListe} cleCadrage={`decoupes:${niveau.id}:${version.version}`} superposition={superposition} bandeau={bandeau}/>
      </div>
      <div style={{ flex: "2 1 300px", minWidth: 280, display: "flex", flexDirection: "column", gap: 8 }}>
        <Onglets s={s} onglet={onglet} onChange={setOnglet} nb={run ? run.scenarios.length : null}/>
        {!ctx.charge && <div style={s.vide}>Chargement…</div>}
        {ctx.erreur && <div style={s.erreur}>Recherche impossible : {ctx.erreur}.</div>}
        {message && <Alerte genre={message.genre} data-plan-v2-message-decoupes="">{message.texte}</Alerte>}
        {contexteB.erreur && <Alerte genre="bloquant">Redécoupage indisponible : {contexteB.erreur}.</Alerte>}
        {b.message && <Alerte genre={b.message.genre} data-plan-v2-message-mode-b="">{b.message.texte}</Alerte>}
        {onglet === "params" && (<>
          <RapportPreparation T={T} s={s} preparation={preparation}/>
          <ParametresGeneration T={T} s={s} saisie={saisie} onSaisie={setSaisie} peutLancer={peutLancer} enCours={enCours} lectureSeule={lectureSeule} onLancer={lancer}
            genMode={genMode} onGenMode={setGenMode} modeB={modeB}/>
        </>)}
        {onglet === "results" && (
          <ResultatsGeneration T={T} s={s} run={run} objets={etat.objects} versionPlan={version.version} affiche={affiche} onAfficher={setAffiche}
            comparaison={comparaison} onComparaison={setComparaison} onComparer={() => setComparateur(true)}
            selection={selection} onRetenir={retenir} lectureSeule={lectureSeule}
            onRelancerExploration={peutLancer && !lectureSeule ? relancerExploration : null} relanceEnCours={enCours}
            onModifier={contexteB.charge && !contexteB.erreur ? modifier : null} modifierOccupe={b.enCours}
            avant={<>
              <ResultatsLot key={b.lot?.lotId ?? "lot"} T={T} s={s} lot={b.lot} onOuvrir={setVarianteOuverte}/>
              <VariantesEnregistrees T={T} s={s} liste={b.enregistrees} onAfficher={b.chargerEnregistrees} onOuvrir={setVarianteOuverte} occupe={b.enCours}/>
            </>}/>
        )}
      </div>
      {comparateur && listeComparee.length >= 2 && (
        <ComparateurScenarios T={T} s={s} liste={listeComparee} objets={etat.objects} onFermer={() => setComparateur(false)}/>
      )}
    </div>
  );
}
