// Écran mode B — actualisation contrôlée d'une variante sur le dernier relevé
// (RebasePanel.tsx de Profero Plan) : comparer (rien n'est écrit) → conflits
// et correspondances → réévaluation présentée → confirmation explicite →
// nouvelle révision (annulable). Tant qu'un conflit n'est pas résolu,
// l'actualisation est impossible. Affectations à valider après actualisation.
import React, { useEffect, useState } from "react";
import { Alerte, Pastille, Repli } from "../decoupes/elements.jsx";
import { IMPACTS, RESOLUTIONS, USAGES, n1, reglesChangees } from "./modeB.js";

/** Bandeau « Relevé modifié » : comparer, actualiser, ou conserver la version actuelle. */
export function AvisReleveModifie({ T, s, vue, comparerReleve, actualiser }) {
  const [conserve, setConserve] = useState({});
  const [ouvert, setOuvert] = useState(false);
  if (!vue.survey_outdated) return null;
  const dialogue = ouvert && <DialogueActualisation T={T} s={s} vue={vue} comparerReleve={comparerReleve} actualiser={actualiser} onFermer={() => setOuvert(false)}/>;
  if (conserve[vue.id]) {
    return (<>
      <div style={{ fontSize: 12, color: T.textMuted }} data-plan-v2-releve-conserve="">Version actuelle conservée (relevé plus récent disponible).{" "}
        <button type="button" onClick={() => setOuvert(true)} style={{ border: "none", background: "none", color: "#2563eb", cursor: "pointer", padding: 0 }}>Comparer les versions</button></div>
      {dialogue}
    </>);
  }
  return (<>
    <Alerte genre="conditionnel" titre="Relevé modifié" data-plan-v2-releve-modifie="">
      <div>Le relevé technique a été modifié depuis la création de cette variante.</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
        <button type="button" onClick={() => setOuvert(true)} style={s.boutonDiscret}>Comparer les versions</button>
        <button type="button" onClick={() => setOuvert(true)} style={s.bouton()} data-plan-v2-actualiser="">Actualiser la variante</button>
        <button type="button" onClick={() => setConserve({ ...conserve, [vue.id]: true })} style={s.boutonDiscret}>Conserver la version actuelle</button>
      </div>
    </Alerte>
    {dialogue}
  </>);
}

function DialogueActualisation({ T, s, vue, comparerReleve, actualiser, onFermer }) {
  const [p, setP] = useState(null);
  const [res, setRes] = useState({});
  const [err, setErr] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const charger = async (r) => {
    setOccupe(true); setErr(null);
    const x = await comparerReleve(r);
    setOccupe(false);
    if (x.erreur) setErr(x.erreur); else setP(x.plan);
  };
  useEffect(() => { charger({}); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const appliquer = async () => {
    // Confirmation explicite, comme l'original (window.confirm).
    if (!p || !window.confirm("Actualiser la variante sur le dernier relevé ? Une nouvelle révision sera créée (annulable) ; les affectations signalées devront être validées.")) return;
    setOccupe(true); setErr(null);
    const r = await actualiser(p.token, res);
    setOccupe(false);
    if (r.erreur) { setErr(r.erreur); setP(null); } else onFermer();
  };
  const par = (k) => p?.changes.filter((c) => c.impact === k) ?? [];
  const regles = reglesChangees(p);
  const kv = { display: "grid", gridTemplateColumns: "max-content 1fr", gap: "3px 10px", fontSize: 12.5 };
  return (
    <div role="dialog" aria-modal="true" aria-label="Comparer avec le dernier relevé" data-plan-v2-dialogue-actualisation=""
      style={{ position: "fixed", inset: 0, background: "rgba(15,23,42,0.45)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: 24, overflowY: "auto" }}
      onClick={(e) => { if (e.target === e.currentTarget) onFermer(); }}>
      <div style={{ background: T.surface, color: T.text, borderRadius: 14, padding: 16, maxWidth: 860, width: "100%", display: "flex", flexDirection: "column", gap: 8 }}>
        <div style={s.titre}>Comparer avec le dernier relevé</div>
        {err && <Alerte genre="bloquant"><span data-plan-v2-erreur-actualisation="">{err}</span></Alerte>}
        {!p ? (!err && <div style={s.vide}>Comparaison en cours…</div>) : (<>
          <div style={{ fontSize: 12.5 }}>Relevé de référence : plan v{p.from.plan_version} → relevé courant : plan v{p.to.plan_version}.{" "}
            <b>{p.counts.GEOMETRY}</b> changement(s) de géométrie, <b>{p.counts.VALIDITY}</b> pouvant changer l’évaluation, <b>{p.counts.INFO}</b> informatif(s).</div>
          {p.unknown.map((u) => <Alerte key={u} genre="inconnu">{u}</Alerte>)}
          {p.conflicts.length > 0 && (
            <Repli T={T} titre={`Conflits (${p.conflicts.length}) — ${p.unresolved.length} non résolu(s)`} ouvert>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12.5 }} data-plan-v2-conflits={p.unresolved.length}>{p.conflicts.map((c) => (
                <li key={c.id}><Pastille genre={p.unresolved.includes(c.id) ? "bloquant" : "valide"}>{c.code}</Pastille> {c.message}
                  <span style={{ fontSize: 11, opacity: 0.7 }}> (objets : {c.refs.length})</span>
                  {c.resolvable && (
                    <select aria-label={`Résolution ${c.id}`} value={res[c.id] ?? ""} style={{ ...s.input, width: "auto", padding: "3px 6px", marginLeft: 6 }}
                      onChange={(e) => { const r = { ...res, [c.id]: e.target.value }; if (!e.target.value) delete r[c.id]; setRes(r); setP(null); charger(r); }}>
                      <option value="">Non résolu</option>{c.resolutions.map((x) => <option key={x} value={x}>{RESOLUTIONS[x] ?? x}</option>)}
                    </select>
                  )}
                </li>))}</ul>
              {p.unresolved.length > 0 && <Alerte genre="bloquant">Actualisation impossible tant qu’un conflit n’est pas résolu : aucune cloison ni aucun équipement n’est repositionné par approximation. Relancez une génération sur le nouveau relevé.</Alerte>}
            </Repli>
          )}
          {["GEOMETRY", "VALIDITY", "INFO"].map((k) => par(k).length > 0 && (
            <Repli key={k} T={T} titre={`${IMPACTS[k][0]} (${par(k).length})`} ouvert={k !== "INFO"}>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }} data-plan-v2-changements={k}>{par(k).map((c) => <li key={c.id}>{c.group_label} — {c.label}</li>)}</ul>
            </Repli>
          ))}
          <Repli T={T} titre="Correspondances vérifiables">
            <div style={{ fontSize: 12 }}>{Object.keys(p.references.rooms).length} pièce(s) source → {Object.values(p.references.rooms).flat().length} espace(s) de la variante ;{" "}
              {Object.keys(p.references.walls).length} mur(s) ouvert(s) ou supprimé(s) par la variante.</div>
          </Repli>
          {p.diff && (
            <Repli T={T} titre="Réévaluation sur le relevé courant" ouvert>
              <div style={kv} data-plan-v2-reevaluation="">
                <span>Statut</span><span>{p.diff.status[0]} → <b>{p.diff.status[1]}</b></span>
                <span>Score géométrique</span><span>{n1(p.diff.score_total[0])} → <b>{n1(p.diff.score_total[1])}</b> <i style={{ fontSize: 11 }}>(la révision actuelle conserve son score)</i></span>
                <span>Note architecturale</span><span>{n1(p.architecture?.[0].note)} → <b>{n1(p.architecture?.[1].note)}</b> (provisoire)</span>
                <span>Bloquants</span><span>{p.diff.blocking_added.length ? `+ ${p.diff.blocking_added.join(", ")}` : "aucun nouveau"}{p.diff.blocking_removed.length ? ` ; levés : ${p.diff.blocking_removed.join(", ")}` : ""}</span>
                <span>Réserves</span><span>{p.diff.reserves_added.length ? `+ ${p.diff.reserves_added.join(", ")}` : "aucune nouvelle"}{p.diff.reserves_removed.length ? ` ; levées : ${p.diff.reserves_removed.join(", ")}` : ""}</span>
              </div>
              {regles.length > 0 && <ul style={{ margin: "4px 0 0", paddingLeft: 16, fontSize: 12 }}>{regles.map(([id, r]) => (
                <li key={id}>{id} : {r.before[0]} ({n1(r.before[1])}) → <b>{r.after[0]} ({n1(r.after[1])})</b></li>))}</ul>}
            </Repli>
          )}
          {(p.uses_to_review?.length ?? 0) > 0 && (
            <Repli T={T} titre={`Affectations à valider (${p.uses_to_review.length})`} ouvert>
              <ul style={{ margin: 0, paddingLeft: 16, fontSize: 12 }}>{p.uses_to_review.map((u) => (
                <li key={u.space_id}><b>{USAGES[u.use ?? ""] ?? u.use}</b>{u.locked ? " (verrouillé : conservé)" : " (repassera « proposé »)"} — {u.reasons.join(" ; ")}</li>))}</ul>
            </Repli>
          )}
          {!p.outdated && <div style={{ fontSize: 12.5 }}>La variante repose déjà sur le dernier relevé.</div>}
          <div style={{ fontSize: 11.5, color: T.textMuted }}>Conservés : scénario initial, cloisons, portes, usages ({(vue.state.use_locked ?? []).length} verrouillé(s), intacts), historique des révisions.</div>
        </>)}
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
          <button type="button" onClick={onFermer} style={s.boutonDiscret}>Conserver la version actuelle</button>
          <button type="button" disabled={!p?.can_apply || occupe} onClick={appliquer} style={s.bouton(!!p?.can_apply && !occupe)} data-plan-v2-appliquer-actualisation="">✓ Actualiser la variante</button>
        </div>
      </div>
    </div>
  );
}

/** Affectations à valider après actualisation (UseReviewNotice). */
export function AffectationsAValider({ s, vue, occupe, onValider }) {
  const items = Object.entries(vue.state.use_review ?? {});
  if (!items.length) return null;
  return (
    <Alerte genre="conditionnel" titre={`Affectations à valider après actualisation (${items.length})`}>
      <ul style={{ margin: 0, paddingLeft: 16 }}>{items.map(([k, r]) => <li key={k}><b>{USAGES[vue.state.uses[k] ?? ""] ?? vue.state.uses[k]}</b> — {r.join(" ; ")}</li>)}</ul>
      <button type="button" disabled={occupe} onClick={onValider} style={{ ...s.boutonDiscret, marginTop: 4 }}>Valider ces affectations (les conserver)</button>
      <div style={{ fontSize: 11 }}>Ou modifiez l’usage de la pièce : le signalement est alors levé.</div>
    </Alerte>
  );
}
