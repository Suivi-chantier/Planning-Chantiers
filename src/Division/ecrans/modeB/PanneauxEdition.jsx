// Écran mode B — panneaux de l'éditeur de variante (VariantEditor.tsx) :
// aperçu à valider, déplacement d'une cloison, scission, réaffectation,
// surfaces, lots, alertes (blocages toujours visibles), circulations,
// historique des révisions. Chiffres : évaluation du moteur, jamais recalculés.
import React, { useState } from "react";
import { Alerte, Pastille, Repli } from "../decoupes/elements.jsx";
import { deltasApercu, descriptionCloison, fmtNombre, historiqueRevisions, lignesCirculations, lignesLots, lireDecalage, lotsReaffectation, mesuresVariante,
  syntheseAlertes } from "./modeB.js";
import { DESSIN } from "../couleursPlan.js";

const ligne = { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" };

export function Mesures({ T, liste, ...reste }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 6 }} {...reste}>
      {liste.map(([k, v]) => (
        <div key={k} style={{ fontSize: 11, color: T.textMuted }}>{k}<div style={{ fontSize: 13, fontWeight: 800, color: T.text }} data-plan-v2-mesure-variante={k}>{v}</div></div>
      ))}
    </div>
  );
}

export function Surfaces({ T, ev }) {
  return <Mesures T={T} liste={mesuresVariante(ev)} data-plan-v2-surfaces-variante=""/>;
}

export function Lots({ s, ev }) {
  const cel = { ...s.td, fontSize: 12, padding: "5px 6px" };
  return (
    <table style={{ borderCollapse: "collapse", width: "100%" }} data-plan-v2-lots-variante="">
      <thead><tr>{["Lot", "Typo.", "Surface", "Accès"].map((h) => <th key={h} style={{ ...s.th, padding: "5px 6px" }}>{h}</th>)}</tr></thead>
      <tbody>{lignesLots(ev).map((u) => (
        <tr key={u.lot}><td style={cel}>{u.libelle}</td><td style={cel}>{u.typologie}</td><td style={cel}>{u.surface}</td>
          <td style={cel}>{u.acces === "aucun" ? <Pastille genre="bloquant">aucun</Pastille> : u.acces}</td></tr>
      ))}</tbody>
    </table>
  );
}

function Constats({ liste, genre }) {
  return liste.map((i, k) => (
    <div key={k} style={{ fontSize: 12 }}><Pastille genre={genre}>{i.rule_id ?? i.code}</Pastille> {i.message}
      {i.required_validation && <span style={{ fontSize: 11, opacity: 0.8 }}> — {i.required_validation}</span>}</div>
  ));
}

/** Synthèse des alertes : une ligne de comptes ; blocages TOUJOURS visibles ; le reste dépliable. */
export function Alertes({ T, ev }) {
  const a = syntheseAlertes(ev);
  return (
    <section style={{ display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-alertes-variante={a.bloquants.length}>
      <div style={ligne}>{a.comptes.map(([g, t]) => <Pastille key={g} genre={g === "bloquant" && !a.bloquants.length ? "valide" : g}>{t}</Pastille>)}</div>
      {a.bloquants.map((b, i) => <Alerte key={i} genre="bloquant">{b.message}</Alerte>)}
      {(ev.reserves.length > 0 || ev.optimizable.length > 0) && (
        <Repli T={T} titre="Détail des réserves et optimisations">
          <Constats liste={a.conditionnelles} genre="conditionnel"/><Constats liste={a.inconnues} genre="inconnu"/><Constats liste={a.optimisables} genre="info"/>
        </Repli>
      )}
    </section>
  );
}

export function Circulations({ ev }) {
  const l = lignesCirculations(ev);
  return l.length ? l.map((t, i) => <div key={i} style={{ fontSize: 12 }}>{t}</div>) : <div style={{ fontSize: 12, fontStyle: "italic" }}>Aucune circulation.</div>;
}

export function Historique({ v }) {
  return (
    <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12 }} data-plan-v2-historique={v.head_revision}>
      {historiqueRevisions(v).map((r) => <li key={r.revision} style={{ fontWeight: r.courante ? 800 : 400 }}>{r.texte}</li>)}
    </ol>
  );
}

/** Aperçu en attente (PendingPanel) : refus expliqué, ou écarts + Valider / Annuler. */
export function Apercu({ s, apercu, ev, occupe, onValider, onAnnuler }) {
  if (!apercu) return null;
  const r = apercu.resultat;
  if (!r.accepted) {
    return (
      <Alerte genre="bloquant" titre={`${apercu.titre} : refusé`} data-plan-v2-apercu="refuse">
        {String(r.error?.message ?? "")} [{String(r.error?.code ?? "")}] — rien n’a été modifié.
        <div><button type="button" onClick={onAnnuler} style={{ ...s.boutonDiscret, marginTop: 4 }}>Fermer l’aperçu</button></div>
      </Alerte>
    );
  }
  const d = deltasApercu(ev, r.evaluation);
  return (
    <section style={{ border: `2px dashed ${DESSIN.selection}`, borderRadius: 10, padding: 8, display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-apercu="accepte">
      <b style={{ fontSize: 13 }}>Aperçu : {apercu.titre}</b>
      <div style={{ fontSize: 11.5, opacity: 0.8 }}>Non enregistré. Contours pointillés roses : éléments créés.</div>
      <div style={ligne}>{d.ecarts.map(([k, v]) => <span key={k} style={{ fontSize: 12 }}>{k} <b>{v}</b></span>)}</div>
      {r.issues.map((i, k) => <Alerte key={k} genre={i.severity === "CONDITIONAL" ? "conditionnel" : i.severity === "UNKNOWN" ? "inconnu" : "info"}>{i.message}</Alerte>)}
      {d.nouveauxBlocages && <Alerte genre="bloquant">{d.nouveauxBlocages}</Alerte>}
      <div style={ligne}>
        <button type="button" disabled={occupe} onClick={onValider} style={s.boutonPrincipal(!occupe)} data-plan-v2-valider-apercu="">✓ Valider</button>
        <button type="button" onClick={onAnnuler} style={s.boutonDiscret}>Annuler</button>
      </div>
    </section>
  );
}

/** Déplacement d'une cloison créée (MovePanel) : décalage en mètres, aperçu. */
export function Deplacement({ s, st, choix, onApercu }) {
  const [dec, setDec] = useState("0,50");
  const pid = choix?.genre === "partition" ? choix.id : null;
  if (!pid || !st.partitions[pid]) return <div style={s.vide}>Cliquez une cloison créée sur le plan.</div>;
  const c = descriptionCloison(st.partitions[pid]);
  const n = lireDecalage(dec);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-deplacement={pid}>
      <span style={{ fontSize: 12.5 }}>{c.texte}</span>
      {!c.deplacable ? <div style={s.vide}>Cloison de circulation : annulez la circulation pour la modifier.</div> : (<>
        <label style={{ fontSize: 12 }}>Décalage (m, positif vers {c.sens})
          <span style={ligne}>
            <input aria-label="Décalage de la cloison" value={dec} onChange={(e) => setDec(e.target.value)} style={{ ...s.input, width: 90, padding: "5px 8px" }}/>
            <button type="button" onClick={() => setDec(fmtNombre(n - 0.1))} style={s.boutonDiscret} aria-label="−0,10 m">−0,10</button>
            <button type="button" onClick={() => setDec(fmtNombre(n + 0.1))} style={s.boutonDiscret} aria-label="+0,10 m">+0,10</button>
          </span>
        </label>
        <button type="button" disabled={!Number.isFinite(n) || n === 0} onClick={() => onApercu({ op: "move_partition", partition_id: pid, offset_m: n }, `Déplacement de ${fmtNombre(n)} m`)}
          style={s.bouton(Number.isFinite(n) && n !== 0)}>Prévisualiser le déplacement</button>
      </>)}
    </div>
  );
}

/** Scission (SplitPanel) : parts égales (tous les outils) ou transformations guidées (parcours). */
export function Scission({ s, T, st, choix, guide, onApercu }) {
  const [orient, setOrient] = useState("auto");
  const sid = choix?.genre === "space" ? choix.id : null;
  if (!sid || !st.spaces[sid]) return <div style={s.vide}>Cliquez un espace sur le plan.</div>;
  if (guide) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-scission="guide">
        <button type="button" style={s.bouton()} onClick={() => onApercu({ op: "split_with_door", space_id: sid }, "Diviser en deux pièces (avec porte)")} data-plan-v2-transformation="split_with_door">Diviser en deux pièces (avec porte)</button>
        {[2, 3].map((k) => (
          <button key={k} type="button" style={s.bouton()} onClick={() => onApercu({ op: "corridor_cells", space_id: sid, parts: k }, `Couloir + ${k} logements`)} data-plan-v2-transformation={`corridor_cells_${k}`}>Créer un couloir et {k} logements</button>
        ))}
        <div style={{ fontSize: 11.5, color: T.textMuted }}>Le côté du couloir est choisi par le moteur (accès à l’entrée). Chaque logement reçoit une porte projetée.</div>
      </div>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6 }} data-plan-v2-scission="parts">
      <div style={ligne} role="group" aria-label="Orientation de la découpe">
        {[["auto", "Auto"], ["x", "Le long de x"], ["y", "Le long de y"]].map(([v, l]) => (
          <button key={v} type="button" aria-pressed={orient === v} onClick={() => setOrient(v)} style={s.choixDiscret(orient === v)}>{l}</button>
        ))}
      </div>
      <div style={ligne}>{[2, 3, 4].map((k) => (
        <button key={k} type="button" style={s.bouton()} onClick={() => onApercu({ op: "split_even", space_id: sid, parts: k, orientation: orient }, `Scinder en ${k} parts égales`)}>{k} parts</button>
      ))}</div>
    </div>
  );
}

/** Réaffectation (AssignPanel) : lot choisi, puis clic sur les espaces. */
export function Reaffectation({ s, ev, lot, onLot }) {
  return (
    <label style={{ fontSize: 12 }}>Lot à affecter (puis cliquez les espaces)
      <select aria-label="Lot à affecter" value={lot} onChange={(e) => onLot(e.target.value)} style={{ ...s.input, padding: "6px 8px" }}>
        {lotsReaffectation(ev).map((o) => <option key={o.valeur || "aucun"} value={o.valeur}>{o.libelle}</option>)}
      </select>
    </label>
  );
}
