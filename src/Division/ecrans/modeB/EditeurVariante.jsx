// ─────────────────────────────────────────────────────────────────────────────
// Écran mode B — éditeur d'une variante redécoupée (VariantEditor.tsx +
// useVariantStage de Profero Plan) : plan Konva avec les outils, bandeau
// (révision, enregistrée ou non, base, relevé de référence, affichage plan
// source / scénario initial / variante), et à côté : en-tête (annuler,
// rétablir, nom, enregistrer), relevé modifié, puis le parcours guidé ou
// tous les outils. Toute géométrie et toute surface viennent du moteur
// (aperçu, opération, évaluation) ; l'écran désigne, prévisualise, valide.
// Téléphone (écran étroit, tâche 10a) : les outils qui tracent une ligne
// (cloison, porte) ou une zone (circulation) ne sont pas proposés ; une
// indication dit que ce tracé se fait sur ordinateur.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useEffect, useMemo, useState } from "react";
import { Alerte, Pastille, Repli } from "../decoupes/elements.jsx";
import {
  choisirElement, etapesParcours, natureSaisie, operationDepuisDessin, outilsDuMode, sommetsEspaces, statutVariante, superpositionApercu,
  superpositionScenarioInitial, superpositionVariante, texteBandeau,
} from "./modeB.js";
import { useVariante } from "./useVariante.js";
import PlanVariante from "./PlanVariante.jsx";
import ReglesPro from "./ReglesPro.jsx";
import { Alertes, Apercu, Circulations, Deplacement, Historique, Lots, Reaffectation, Scission, Surfaces } from "./PanneauxEdition.jsx";
import { AffectationsAValider, AvisReleveModifie } from "./ActualisationVariante.jsx";
import { DESSIN } from "../couleursPlan.js";
import AvisOrdinateur from "../AvisOrdinateur.jsx";
import { useEcranEtroit } from "../useEcranEtroit.js";

const TRACES = ["ligne2", "polygone"]; // outils de tracé : ordinateur seulement

function EnTete({ T, s, vue, act, lectureSeule }) {
  const [nom, setNom] = useState(vue.label);
  useEffect(() => setNom(vue.label), [vue.id, vue.label]);
  const st = statutVariante(vue.evaluation.status);
  const e = act.erreur;
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-entete-variante={vue.id}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center" }}><b>{vue.label}</b><Pastille genre={st.genre}>{st.texte}</Pastille></div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: T.textSub }}>
        <span>{vue.origin === "GENERATED" ? `Redécoupage automatique n° ${vue.rank}` : "Copie de travail"} · révision {vue.current_revision}/{vue.head_revision}</span>
        <span data-plan-v2-variante-enregistree={String(!vue.dirty)}>{vue.dirty ? "● non enregistrée" : "✓ enregistrée"}</span>
      </div>
      {!lectureSeule && (
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          <button type="button" title="Annuler l’opération (Ctrl/Cmd+Z)" aria-label="Annuler l’opération (variante)" disabled={!vue.can_undo || act.occupe} onClick={act.annuler} style={s.boutonDiscret} data-plan-v2-annuler-variante="">↶</button>
          <button type="button" title="Rétablir l’opération (Ctrl/Cmd+Maj+Z)" aria-label="Rétablir l’opération (variante)" disabled={!vue.can_redo || act.occupe} onClick={act.retablir} style={s.boutonDiscret} data-plan-v2-retablir-variante="">↷</button>
          <input aria-label="Nom de la variante" value={nom} onChange={(ev) => setNom(ev.target.value)} style={{ ...s.input, flex: 1, minWidth: 0, padding: "8px 8px" }}/>
          <button type="button" disabled={act.occupe || (!vue.dirty && nom === vue.label)} onClick={() => act.enregistrer(nom)} style={s.boutonPrincipal(!act.occupe && (vue.dirty || nom !== vue.label))} data-plan-v2-enregistrer-variante="">Enregistrer</button>
        </div>
      )}
      {e && (
        <Alerte genre={e.code === "VERSION_CONFLICT" ? "conditionnel" : "bloquant"} data-plan-v2-erreur-variante={e.code}>
          {e.texte} [{e.code}]
          <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
            {e.code === "VERSION_CONFLICT" && <button type="button" onClick={act.recharger} style={s.boutonDiscret}>Recharger</button>}
            <button type="button" onClick={() => act.setErreur(null)} style={s.boutonDiscret}>Fermer</button>
          </div>
        </Alerte>
      )}
    </section>
  );
}

function Etape({ T, n, titre, fait, ouvert = true, children }) {
  return (
    <li style={{ listStyle: "none" }} data-plan-v2-etape={n} data-fait={String(!!fait)}>
      <Repli T={T} ouvert={ouvert} titre={`${fait ? "✓" : `${n}.`} ${titre}`}>{children}</Repli>
    </li>
  );
}

/** Parcours guidé (mode « étude ») : 6 étapes, de la copie de travail à l'enregistrement. */
function ParcoursGuide({ T, s, vue, act, choix, scenario, onChoisir, lectureSeule }) {
  const espace = choix?.genre === "space" ? choix.id : null;
  const ev = vue.evaluation;
  const [e1, e2, e3, e4, e5, e6] = etapesParcours(vue, espace);
  const affecte = espace ? ev.units.flatMap((u) => u.space_ids).includes(espace) : false;
  return (
    <ol style={{ margin: 0, padding: 0, display: "flex", flexDirection: "column", gap: 4 }} data-plan-v2-parcours="">
      <Etape T={T} {...e1} ouvert={false}><div style={{ fontSize: 13 }}>{scenario?.label ?? (vue.source_scenario_id ? "Scénario de regroupement" : "Plan source")}</div></Etape>
      <Etape T={T} {...e2} ouvert={false}><div style={{ fontSize: 13 }}>Copie de travail créée ; le scénario et le plan source restent inchangés.</div></Etape>
      <Etape T={T} {...e3}>
        <div style={{ fontSize: 13, color: T.textSub }}>{espace ? `Espace choisi${affecte ? " (affecté à un lot)" : ""}.` : "Outil « Choisir un espace », puis cliquez sur le plan."}</div>
        {!espace && !lectureSeule && <button type="button" onClick={onChoisir} style={s.bouton()}>Choisir sur le plan</button>}
      </Etape>
      <Etape T={T} {...e4}>
        <Apercu s={s} apercu={act.apercu} ev={ev} occupe={act.occupe} onValider={() => act.appliquer(act.apercu.op)} onAnnuler={() => act.setApercu(null)}/>
        {!act.apercu && !lectureSeule && <Scission s={s} T={T} st={vue.state} choix={choix} guide onApercu={act.previsualiser}/>}
      </Etape>
      <Etape T={T} {...e5}>
        <Surfaces T={T} ev={ev}/><Lots s={s} ev={ev}/><Alertes T={T} ev={ev}/>
        <Repli T={T} titre="Règles architecturales Profero"><ReglesPro T={T} vue={vue} evaluerRegles={act.evaluerRegles}/></Repli>
      </Etape>
      <Etape T={T} {...e6}>
        <div style={{ fontSize: 12, color: T.textSub }}>{vue.dirty ? "Le nom se modifie en haut du panneau. Annuler / rétablir restent disponibles après l’enregistrement." : "Variante enregistrée."}</div>
        {!lectureSeule && <button type="button" disabled={!vue.dirty || act.occupe} onClick={() => act.enregistrer()} style={s.boutonPrincipal(vue.dirty && !act.occupe)} data-plan-v2-enregistrer-parcours="">Enregistrer cette variante</button>}
      </Etape>
    </ol>
  );
}

function TousLesOutils({ T, s, vue, act, outil, choix, lot, onLot }) {
  const ev = vue.evaluation;
  const libre = !act.apercu;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-tous-outils="">
      <Apercu s={s} apercu={act.apercu} ev={ev} occupe={act.occupe} onValider={() => act.appliquer(act.apercu.op)} onAnnuler={() => act.setApercu(null)}/>
      {libre && outil === "rd_move" && <Deplacement s={s} st={vue.state} choix={choix} onApercu={act.previsualiser}/>}
      {libre && outil === "rd_split" && <Scission s={s} T={T} st={vue.state} choix={choix} onApercu={act.previsualiser}/>}
      {libre && outil === "rd_assign" && <Reaffectation s={s} ev={ev} lot={lot} onLot={onLot}/>}
      {libre && outil === "rd_merge" && <div style={s.vide}>{choix?.genre === "space" ? "Cliquez le second espace." : "Cliquez le premier espace."}</div>}
      {libre && !outil.startsWith("rd_") && <div style={s.vide}>Outils de redécoupage dans la barre du plan (Cloison, Déplacer, Supprimer, Scinder, Fusionner, Circulation, Porte, Réaffecter).</div>}
      <Alertes T={T} ev={ev}/>
      <Repli T={T} titre="Surfaces (moteur)" ouvert><Surfaces T={T} ev={ev}/></Repli>
      <Repli T={T} titre={`Lots (${ev.n_units})`} ouvert><Lots s={s} ev={ev}/></Repli>
      <Repli T={T} titre="Circulations"><Circulations ev={ev}/></Repli>
      <Repli T={T} titre="Règles architecturales Profero" ouvert><ReglesPro T={T} vue={vue} evaluerRegles={act.evaluerRegles}/></Repli>
      <Repli T={T} titre="Historique de la variante"><Historique v={vue}/></Repli>
    </div>
  );
}

export default function EditeurVariante({ T, s, etude, niveau, version, contexte, varianteId, run, lectureSeule = false, onFermer }) {
  const act = useVariante({ etude, niveau, contexte, varianteId });
  const [mode, setMode] = useState("etude");
  const [outil, setOutil] = useState("selection");
  const [affichage, setAffichage] = useState("variant");
  const [choix, setChoix] = useState(null);
  const [lot, setLot] = useState("A");
  const etroit = useEcranEtroit();
  const vue = act.vue;
  const objets = useMemo(() => Object.entries(version.etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [version]);
  const scenario = vue ? run?.scenarios.find((x) => x.id === vue.source_scenario_id) ?? null : null;
  const apercuAccepte = act.apercu?.resultat.accepted ? act.apercu.resultat : null;
  const superposition = useMemo(() => {
    if (!vue || affichage === "source") return null;
    if (affichage === "scenario") return scenario ? superpositionScenarioInitial(scenario) : null;
    if (apercuAccepte) return superpositionApercu(apercuAccepte);
    return superpositionVariante(vue.state, vue.evaluation, { surligne: choix?.genre === "partition" ? choix.id : null });
  }, [vue, affichage, scenario, apercuAccepte, choix]);
  const sommets = useMemo(() => (vue ? sommetsEspaces(vue.state) : []), [vue]);
  useEffect(() => {
    const touche = (e) => {
      if (!(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== "z" || e.target?.closest?.("input,textarea,select") || lectureSeule || !vue) return;
      e.preventDefault();
      if (e.shiftKey) { if (vue.can_redo) act.retablir(); } else if (vue.can_undo) act.annuler();
    };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  });

  if (!vue) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }} data-plan-v2-editeur-variante="chargement">
        {act.erreur ? <Alerte genre="bloquant">{act.erreur.texte}</Alerte> : <div style={s.vide}>Ouverture de la variante…</div>}
        <button type="button" onClick={onFermer} style={s.boutonDiscret}>Fermer</button>
      </div>
    );
  }
  const changerMode = (m) => { setMode(m); setOutil("selection"); setChoix(null); };
  const surDessin = (g) => { const d = operationDepuisDessin(outil, g); if (d) act.previsualiser(d.op, d.titre); };
  const surPoint = (p, tol) => {
    if (act.apercu) return; // un aperçu est en attente : valider ou annuler d'abord
    const hit = choisirElement(vue.state, p, tol);
    if (outil === "rd_pick" || outil === "rd_split") { if (hit?.genre === "space") setChoix(hit); }
    else if (outil === "rd_move") { if (hit?.genre === "partition") setChoix(hit); }
    else if (outil === "rd_erase") {
      if (hit?.genre === "partition") act.previsualiser({ op: "delete_partition", partition_id: hit.id }, "Suppression de cloison");
      else if (hit?.genre === "door") act.previsualiser({ op: "delete_door", door_id: hit.id }, "Suppression de porte projetée");
    } else if (outil === "rd_merge" && hit?.genre === "space") {
      const premier = choix?.genre === "space" ? choix.id : null;
      if (premier && premier !== hit.id) { act.previsualiser({ op: "merge_spaces", space_ids: [premier, hit.id] }, "Fusion de deux espaces"); setChoix(null); }
      else setChoix(hit);
    } else if (outil === "rd_assign" && hit?.genre === "space") act.appliquer({ op: "assign", space_id: hit.id, lot: lot || null });
  };
  const bandeau = (
    <div data-plan-v2-bandeau-variante={vue.id} style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 8, alignItems: "center", fontSize: 13, padding: "8px 8px", marginBottom: 8, borderRadius: 8, background: DESSIN.cloisonFond }}>
      <span><b>{vue.label}</b> · <span data-plan-v2-etat-enregistrement="">{texteBandeau(vue, scenario, !!act.apercu)}</span></span>
      <span style={{ display: "flex", gap: 4 }} role="group" aria-label="Affichage de la variante">
        {[["source", "Plan source", false], ["scenario", "Scénario initial", !scenario], ["variant", "Variante", false]].map(([v, l, off]) => (
          <button key={v} type="button" disabled={off} aria-pressed={affichage === v} onClick={() => setAffichage(v)} style={s.choixDiscret(affichage === v)} data-plan-v2-affichage={v}>{l}</button>
        ))}
        <button type="button" onClick={onFermer} style={s.boutonDiscret} data-plan-v2-fermer-variante="">Fermer</button>
      </span>
    </div>
  );
  return (
    <div data-plan-v2-editeur-variante={vue.id} style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
      <div style={{ flex: "3 1 420px", minWidth: 0 }}>
        {etroit && mode === "expert" && !lectureSeule && <AvisOrdinateur T={T} complement="Cloisons, portes et circulations : sur ordinateur."/>}
        <PlanVariante T={T} objets={objets} superposition={superposition}
          outils={outilsDuMode(lectureSeule ? "etude" : mode).filter((o) => (!lectureSeule || !o.startsWith("rd_")) && !(etroit && TRACES.includes(natureSaisie(o))))}
          outil={outil} onOutil={(o) => { setOutil(o); if (o !== "rd_split" && o !== "rd_pick") setChoix(null); }} onDessin={surDessin} onPoint={surPoint}
          sommets={sommets} bandeau={bandeau} cleCadrage={`variante:${niveau.id}`} inactif={act.occupe || lectureSeule}/>
      </div>
      <div style={{ flex: "2 1 300px", minWidth: 280, display: "flex", flexDirection: "column", gap: 8 }}>
        <div role="group" aria-label="Mode d'édition" style={{ display: "flex", gap: 4 }}>
          {[["etude", "Parcours guidé"], ["expert", "Tous les outils"]].map(([m, l]) => (
            <button key={m} type="button" aria-pressed={mode === m} onClick={() => changerMode(m)} style={{ ...s.choixDiscret(mode === m), flex: 1 }} data-plan-v2-mode-edition={m}>{l}</button>
          ))}
        </div>
        <EnTete T={T} s={s} vue={vue} act={act} lectureSeule={lectureSeule}/>
        {act.occupe && <div style={{ fontSize: 12, color: T.textSub }} data-plan-v2-calcul-variante="">Calcul en cours (en arrière-plan)…</div>}
        <AvisReleveModifie T={T} s={s} vue={vue} comparerReleve={act.comparerReleve} actualiser={act.actualiser}/>
        <AffectationsAValider s={s} vue={vue} occupe={act.occupe} onValider={() => act.appliquer({ op: "review_uses" })}/>
        {mode === "etude"
          ? <ParcoursGuide T={T} s={s} vue={vue} act={act} choix={choix} scenario={scenario} onChoisir={() => setOutil("rd_pick")} lectureSeule={lectureSeule}/>
          : <TousLesOutils T={T} s={s} vue={vue} act={act} outil={outil} choix={choix} lot={lot} onLot={setLot}/>}
      </div>
    </div>
  );
}
