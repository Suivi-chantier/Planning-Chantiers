// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — vue d'un plan : dessin (PlanKonva) et résumé à côté
// (ResumePlan). Analyse par le moteur (analyserPlan) sur l'état du plan ;
// aucun accès à la base : utilisable avec un état enregistré ou fraîchement
// importé. `panneau({ analyse, mesure })` (facultatif) : ce qui s'affiche sous
// le plan avec la même analyse et la dernière mesure (BlocNiveauPlan), plus les
// contours invalides à corriger et `localiser(id)` (sélection + zoom sur le plan).
// ─────────────────────────────────────────────────────────────────────────────
import React, { useMemo, useState } from "react";
import { analyserPlan } from "../../import/importDxf.js";
import { niveauMoteur } from "./importPlan.js";
import { resumePlan } from "./affichagePlan.js";
import PlanKonva from "./PlanKonva.jsx";
import ResumePlan from "./ResumePlan.jsx";
import { contoursInvalides } from "../../niveaux/niveaux.js";

/** Vue du plan (affichage + résumé) : utilisable hors base (page de démonstration, tests). */
export default function VuePlan({ T, s, etat, niveau, version = 1, cleCadrage = "", panneau = null }) {
  const [mesure, setMesure] = useState(null);
  const [focus, setFocus] = useState(null);
  const analyse = useMemo(() => {
    try { return analyserPlan(etat, niveauMoteur(niveau, version)); } catch (e) { return null; }
  }, [etat, niveau, version]);
  const resume = useMemo(() => resumePlan(etat, analyse), [etat, analyse]);
  const contours = useMemo(() => contoursInvalides(etat), [etat]);
  const localiser = (id) => setFocus({ id, n: Date.now() });
  const objets = useMemo(() => Object.entries(etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [etat]);
  return (
    <>
      <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-start" }}>
        <div style={{ flex: "3 1 420px", minWidth: 0 }}><PlanKonva T={T} objets={objets} cleCadrage={cleCadrage} onMesure={setMesure} focus={focus}/></div>
        <div style={{ flex: "1 1 240px", minWidth: 220 }}><ResumePlan T={T} s={s} resume={resume} niveau={niveau}/></div>
      </div>
      {panneau?.({ analyse, mesure, contours, localiser })}
    </>
  );
}

