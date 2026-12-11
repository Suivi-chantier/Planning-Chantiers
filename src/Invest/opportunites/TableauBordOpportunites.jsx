// src/Invest/opportunites/TableauBordOpportunites.jsx — onglet « Tableau de bord » de la
// page Opportunités (tâche 19). Affichage seulement : tous les chiffres viennent du module
// pur tableauBordOpportunites.mjs, à partir des mêmes lectures que la liste.
import React, { useEffect, useMemo, useState, useCallback } from "react";
import { KPICard } from "../_shared";
import { Carte, Discret, Vide } from "../crm/ui";
import AnalysesOpportunites from "./AnalysesOpportunites.jsx";
import { chargerSourcesTableauBord } from "./tableauBordSupabase.js";
import { PERIODES, PERIODE_PAR_DEFAUT, calculerTableauBord, texteIndicateur } from "./tableauBordOpportunites.js";

const OR = "#d6a84c", BLEU = "#4db8ff", VERT = "#22c55e", VIOLET = "#7c5cd6";
const COULEURS = {
  commercialisables: OR, nouvelles: BLEU, supports: BLEU, diffusions: BLEU, demandes: VIOLET, interesses: VIOLET, qualifies: VIOLET,
  rendezVous: VIOLET, reservations: VIOLET, nouveauxClients: VERT, tauxConversion: VERT, caPotentiel: OR, caReel: VERT,
};
const GROUPES = [
  ["Offre", ["commercialisables", "nouvelles", "supports", "diffusions"]],
  ["Prospects et conversion", ["demandes", "interesses", "qualifies", "rendezVous", "reservations", "nouveauxClients", "tauxConversion"]],
  ["Chiffre d'affaires (honoraires Profero Invest)", ["caPotentiel", "caReel"]],
];

const aujourdhuiLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export default function TableauBordOpportunites({ T }) {
  const [sources, setSources] = useState(null);
  const [periode, setPeriode] = useState(PERIODE_PAR_DEFAUT);
  const aujourdhui = useMemo(aujourdhuiLocal, []);

  const charger = useCallback(async () => { setSources(null); setSources(await chargerSourcesTableauBord()); }, []);
  useEffect(() => { charger(); }, [charger]);

  const tb = useMemo(() => (sources ? calculerTableauBord({ ...sources, periode, aujourdhui }) : null), [sources, periode, aujourdhui]);

  const bouton = (actif) => ({ border: `1px solid ${actif ? T.accent : T.border}`, background: actif ? T.accentBg : "transparent", color: actif ? T.accent : T.textSub, borderRadius: 8, padding: "7px 14px", fontWeight: 800, fontSize: 13, cursor: "pointer" });

  if (!sources) return <Discret T={T}>Chargement du tableau de bord…</Discret>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <div role="group" aria-label="Période" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          {Object.entries(PERIODES).map(([k, p]) => (
            <button key={k} style={bouton(periode === k)} aria-pressed={periode === k} onClick={() => setPeriode(k)}>{p.libelle}</button>
          ))}
        </div>
        <button style={{ ...bouton(false), marginLeft: "auto" }} onClick={charger}>Actualiser</button>
      </div>

      {sources.erreurs.length > 0 && (
        <div role="alert" style={{ color: "#e5484d", fontWeight: 700, fontSize: 13.5 }}>
          Certaines données n'ont pas pu être lues ({sources.erreurs.join(" ; ")}). Les chiffres concernés affichent « — » : ce n'est pas un zéro.
        </div>
      )}

      {GROUPES.map(([titre, cles]) => (
        <section key={titre}>
          <div style={{ fontSize: 13, fontWeight: 800, color: T.textSub, marginBottom: 8 }}>{titre}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(230px, 1fr))", gap: 12 }}>
            {cles.map((c) => {
              const i = tb.indicateurs[c];
              return (
                <div key={c} title={i.explication}>
                  <KPICard label={i.libelle} value={texteIndicateur(i)} color={COULEURS[c]} sub={i.detail || (i.valeur === null && i.raison === "sans_interesse" ? "Aucun intéressé sur la période" : null)} />
                </div>
              );
            })}
          </div>
        </section>
      ))}

      <AnalysesOpportunites T={T} sources={sources} periode={periode} aujourdhui={aujourdhui} />

      <Carte T={T}>
        <Discret T={T}>
          Période : {tb.libellePeriode}. Les chiffres « état actuel » (commercialisables, chiffre d'affaires) ne dépendent pas de la période ; les autres comptent ce qui s'est passé pendant la période.
          Les étapes (qualifiés, rendez-vous, réservations) comptent les intéressés ayant atteint au moins cette étape d'après leur statut actuel ; un intéressé « perdu » n'est compté dans aucune étape.
          Un « — » signifie que la donnée n'a pas pu être lue ou calculée : ce n'est jamais un zéro. Les honoraires viennent des versions validées ; une opportunité sans honoraires confirmés n'est pas comptée et le montant est alors indiqué « à confirmer » ou signalé.
          Survolez un chiffre pour voir son explication.
        </Discret>
      </Carte>
      {!sources.lignes && <Vide T={T} titre="Opportunités illisibles" texte="Les chiffres qui en dépendent affichent « — »." compact />}
    </div>
  );
}
