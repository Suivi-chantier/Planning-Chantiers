// Écran « Découpes » (mode A) — rapport de préparation affiché AVANT le
// lancement (CutsInspector, section « Préparation ») : statut sans
// embellissement, points bloquants, données manquantes, incertitudes.
// Calculé par le générateur (rapportPreparation) dans le Web Worker.
import React from "react";
import { statutPreparation } from "./decoupes.js";
import { Alerte, Pastille, Repli } from "./elements.jsx";
import { traduireTexte } from "../vocabulaire.js";

export default function RapportPreparation({ T, s, preparation }) {
  const { rapport, erreur, enCours } = preparation;
  const st = statutPreparation(rapport);
  const c = rapport?.confirmed;
  return (
    <section data-plan-v2-preparation={rapport ? (rapport.launch.can_launch ? "ok" : "bloque") : "inconnu"} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <b>Préparation</b>{st && <Pastille genre={st.genre}>{st.texte}</Pastille>}
      </div>
      {enCours && <div style={s.vide}>Analyse des données du niveau…</div>}
      {erreur && <div style={s.erreur}>Rapport de préparation impossible : {erreur}. L'état des données est inconnu.</div>}
      {rapport && (
        <Repli T={T} titre="Détail des données" ouvert={!rapport.launch.can_launch}>
          {rapport.blockers.map((b) => <Alerte key={b.code} genre="bloquant" data-plan-v2-bloquant={b.code}>{traduireTexte(b.message)}</Alerte>)}
          {rapport.missing.map((m) => <Alerte key={m.code} genre="conditionnel" data-plan-v2-manquant={m.code}>{traduireTexte(m.message)}</Alerte>)}
          {rapport.uncertainties.map((u) => <Alerte key={u.code} genre="inconnu" data-plan-v2-incertitude={u.code}>{traduireTexte(u.message)}</Alerte>)}
          {c && (
            <div style={{ fontSize: 11.5, color: T.textMuted }}>
              Pièces {c.rooms_confirmed}/{c.rooms_total} confirmées · passages connus {c.known_connections} · entrées {c.entrances} · chutes EU/EV {c.soil_stacks_known}
            </div>
          )}
        </Repli>
      )}
    </section>
  );
}
