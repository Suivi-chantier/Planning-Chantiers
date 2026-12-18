// ─────────────────────────────────────────────────────────────────────────────
// Page « Plan v2 » — écran « Usages » (étape 7), repris de l'onglet Usages de
// Profero Plan (features/usages/UsagePanel.tsx) : choix de la découpe
// (variante), saisie et statuts de l'usage de chaque pièce, générateur
// d'affectations (Web Worker), propositions enregistrées comme variantes.
//
// Calcul : modules purs src/Division/usages/ et redecoupage/ ; lectures et
// écritures par donnees/ (tables division_variantes et division_revisions,
// existantes). Le plan source et la découpe de départ ne sont jamais modifiés.
// ─────────────────────────────────────────────────────────────────────────────
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { appliquerRevision, construireEnvironnement } from "../../redecoupage/redecoupage.js";
import PlanKonva from "../plan/PlanKonva.jsx";
import { Alerte } from "../decoupes/elements.jsx";
import { chargerNiveau, chargerVariante, enregistrerRevision, enregistrerVariante, lirePlan, marquerEnregistree, relireVariantes, trouverScenario } from "./chargementUsages.js";
import { contexteCalcul, copieDeTravail, libellesVariantes, superpositionUsages } from "./usagesEcran.js";
import { lancerUsages } from "./lancerUsages.js";
import SaisieUsages from "./SaisieUsages.jsx";
import PropositionsUsages from "./PropositionsUsages.jsx";

const uuid = () => (globalThis.crypto?.randomUUID ? globalThis.crypto.randomUUID() : null);

export default function PanneauUsages({ T, s, etude, niveau, lectureSeule = false }) {
  const [ctx, setCtx] = useState(null);
  const [choisie, setChoisie] = useState(null);
  const [courant, setCourant] = useState(null); // { variante, versionPlan, erreur }
  const [piece, setPiece] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState(null);
  const [typos, setTypos] = useState(["T1", "T2", "T3"]);
  const [lot, setLot] = useState(null); // { resultat, ids, erreur, dureeMs }
  const [enCours, setEnCours] = useState(false);
  const actif = useRef(true);
  useEffect(() => () => { actif.current = false; }, []);

  const charger = useCallback(async (garder = null) => {
    const c = await chargerNiveau(etude, niveau);
    if (!actif.current) return;
    setCtx(c);
    setChoisie((x) => garder ?? x ?? c.variantes.find((v) => v.origine !== "USAGES")?.id ?? c.variantes[0]?.id ?? null);
  }, [etude, niveau]);
  useEffect(() => { charger(); }, [charger]);

  const ligne = ctx?.variantes.find((v) => v.id === choisie) ?? null;
  useEffect(() => {
    if (!ligne) { setCourant(null); return; }
    let vivant = true;
    setCourant(null);
    chargerVariante(ligne).then((r) => { if (vivant && actif.current) setCourant(r); });
    return () => { vivant = false; };
  }, [ligne?.id, ligne?.version]); // eslint-disable-line react-hooks/exhaustive-deps

  const calc = useMemo(() => {
    if (!ctx || !courant?.variante) return null;
    try {
      const c = contexteCalcul({ ...ctx, versionPlan: courant.versionPlan, niveau, params: courant.variante.params });
      return { ...c, env: construireEnvironnement(...c.argsEnv), erreur: null };
    } catch (e) {
      return { erreur: String(e?.message ?? e) };
    }
  }, [ctx, courant, niveau]);

  const v = courant?.variante ?? null;
  const appliquer = async (op) => {
    if (!v || !calc?.env) return;
    setMessage(null);
    let nv;
    try {
      nv = appliquerRevision(v, op, v.version, calc.env, calc.poids, calc.base);
    } catch (e) {
      setMessage({ genre: "bloquant", texte: `${e.message}${e.code ? ` [${e.code}]` : ""}` });
      return;
    }
    setOccupe(true);
    const r = await enregistrerRevision(v, nv);
    if (!actif.current) return;
    setOccupe(false);
    if (r.erreur) { setMessage({ genre: "bloquant", texte: `Saisie non enregistrée : ${r.erreur}` }); return; }
    await charger(v.id);
  };

  const enregistrer = async () => {
    setOccupe(true);
    const r = await marquerEnregistree(v);
    if (!actif.current) return;
    setOccupe(false);
    if (r.erreur) setMessage({ genre: "bloquant", texte: r.erreur });
    else await charger(v.id);
  };

  const generer = async () => {
    setEnCours(true);
    setLot(null);
    const batchId = uuid();
    const options = { poids: calc.poids, reglagesPro: calc.reglagesPro, parametres: { typologies: typos }, base: calc.base,
      versionPlan: { version: courant.versionPlan.version, state_version: courant.versionPlan.version_etat ?? courant.versionPlan.version },
      batchId, ids: [] };
    const r = await lancerUsages([...calc.argsEnv, v, options]);
    if (!actif.current) return;
    if (!r.ok) { setEnCours(false); setLot({ erreur: `Génération impossible : ${r.erreur}` }); return; }
    const ids = [];
    let erreur = null;
    for (const p of r.resultat.variants) {
      const e = await enregistrerVariante(p, etude.id);
      if (e.erreur) { erreur = `Propositions affichées mais non enregistrées : ${e.erreur}`; break; }
      ids.push(e.varianteId);
    }
    if (!actif.current) return;
    setEnCours(false);
    setLot({ resultat: r.resultat, ids, erreur, dureeMs: r.dureeMs });
    const l = await relireVariantes(niveau.id);
    if (actif.current && !l.erreur) setCtx((c) => ({ ...c, variantes: l.variantes }));
  };

  const creerCopie = async () => {
    setOccupe(true);
    setMessage(null);
    const t = await trouverScenario(niveau.id, ctx.selection.scenario_id);
    const pv = t.erreur ? null : await lirePlan(niveau.id, t.generation.version_plan);
    let erreur = t.erreur || pv.erreur;
    if (!erreur) {
      try {
        const c = contexteCalcul({ ...ctx, versionPlan: pv.version, niveau, params: { generation: t.generation.parametres } });
        const env = construireEnvironnement(...c.argsEnv);
        const copie = copieDeTravail({ env, poids: c.poids, base: c.base, scenario: t.scenario, generation: t.generation, niveauId: niveau.id });
        const e = await enregistrerVariante(copie, etude.id);
        erreur = e.erreur;
        if (!erreur) await charger(e.varianteId);
      } catch (e) {
        erreur = String(e?.message ?? e);
      }
    }
    if (!actif.current) return;
    setOccupe(false);
    if (erreur) setMessage({ genre: "bloquant", texte: `Copie de travail impossible : ${erreur}` });
  };

  const superposition = useMemo(() => (v ? superpositionUsages(v.revisions[0].state, piece) : null), [v, piece]);
  const objets = useMemo(() => Object.entries(courant?.versionPlan?.etat?.objects || {}).map(([id, o]) => ({ id, ...o })), [courant]);
  const libelles = useMemo(() => libellesVariantes(ctx?.variantes), [ctx?.variantes]);

  if (!ctx) return <div style={s.vide}>Chargement des usages…</div>;
  if (ctx.erreur) return <div style={s.erreur}>Usages indisponibles : {ctx.erreur}.</div>;
  return (
    <div data-plan-v2-usages={niveau.id} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
        <span style={{ fontWeight: 700 }}>Découpe :</span>
        {ctx.variantes.length ? (
          <select aria-label="Découpe" value={choisie ?? ""} onChange={(e) => { setChoisie(e.target.value); setLot(null); setPiece(null); }}
            style={{ ...s.input, width: "auto", padding: "4px 8px" }}>
            {ctx.variantes.map((l) => <option key={l.id} value={l.id}>{libelles[l.id]}</option>)}
          </select>
        ) : <span style={s.vide}>aucune variante pour ce niveau</span>}
        {ctx.selection && !lectureSeule && (
          <button type="button" data-plan-v2-copie-travail="" data-plan-cible-action="copie-travail" disabled={occupe} onClick={creerCopie} style={s.boutonDiscret}>
            Nouvelle copie de travail du scénario retenu</button>)}
      </div>
      {!ctx.variantes.length && !ctx.selection && (
        <Alerte genre="info">Retenez d’abord un scénario dans l’onglet « Découpe » : les usages se saisissent sur une copie de travail.</Alerte>)}
      {message && <Alerte genre={message.genre} data-plan-v2-message-usages="">{message.texte}</Alerte>}
      {ligne && !courant && <div style={s.vide}>Chargement de la variante…</div>}
      {courant?.erreur && <div style={s.erreur}>Variante illisible : {courant.erreur}.</div>}
      {calc?.erreur && <div style={s.erreur}>Calcul impossible sur cette variante : {calc.erreur}.</div>}
      {v && calc?.env && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "3 1 420px", minWidth: 0 }}>
            <PlanKonva T={T} objets={objets} cleCadrage={`usages:${v.id}`} superposition={superposition}
              bandeau={<div style={{ fontSize: 13, marginBottom: 8 }}><b>{v.label}</b> · version {v.version} · affectation d’usages : aucune géométrie modifiée.</div>}/>
          </div>
          <div style={{ flex: "2 1 320px", minWidth: 300, display: "flex", flexDirection: "column", gap: 12 }} data-plan-cible-action="affecter-usages">
            <div style={{ ...s.titre, fontSize: 14, marginBottom: 0 }}>Usages des pièces</div>
            <SaisieUsages T={T} s={s} variante={v} choisie={piece} occupe={occupe} lectureSeule={lectureSeule} onChoisir={setPiece}
              onOp={appliquer} onEnregistrer={enregistrer}/>
            <div style={{ ...s.titre, fontSize: 14, marginBottom: 0 }}>Générer des affectations</div>
            <PropositionsUsages T={T} s={s} typos={typos} onTypos={setTypos} lot={lot} enCours={enCours} occupe={occupe} lectureSeule={lectureSeule}
              estProposition={v.template?.kind === "USAGES"} onGenerer={generer} onOuvrir={(id) => { setChoisie(id); setPiece(null); }}/>
          </div>
        </div>
      )}
    </div>
  );
}
