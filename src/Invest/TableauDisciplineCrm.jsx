// src/Invest/TableauDisciplineCrm.jsx — Vue « Discipline CRM » de la page Prospection
// (tâche 6 du projet docs/projets/crm-rigueur-commerciaux.md).
//
// Pour le point pipeline du lundi : par commercial et par semaine, échanges
// notés, reports, RDV obtenus, consultations d'urgence ; prospects en retard
// et sans suite pour aujourd'hui seulement. Lecture seule.
//
// Affichée seulement aux rôles de ROLES_TABLEAU_DISCIPLINE (admin) : la page
// Prospection teste le rôle avant d'afficher le bouton et la vue, comme pour
// « Ma journée ». Aucune modification des droits : l'admin lit déjà
// utilisateurs, l'historique des prospects et le journal des consultations.
// Les comptes sont faits par le module pur disciplineCrm.mjs ; « en retard »
// et « sans suite » viennent de fileMiseAJourCommercial (même liste que
// l'écran « À mettre à jour »).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../supabase";
import {
  tableauDiscipline, semainesTableau, COLONNES_DISCIPLINE, SEMAINES_TABLEAU,
} from "./disciplineCrm.mjs";
import { TABLE_CONSULTATIONS } from "./consultationUrgence.mjs";

const PAGE = 1000;

// Lit toutes les lignes (par pages de 1000) : un tableau tronqué afficherait
// des chiffres faux sans le dire.
async function lireTout(construire) {
  const lignes = [];
  for (let debut = 0; ; debut += PAGE) {
    const { data, error } = await construire().range(debut, debut + PAGE - 1);
    if (error) return { erreur: error.message || "erreur inconnue", lignes: [] };
    lignes.push(...(data || []));
    if (!data || data.length < PAGE) return { erreur: null, lignes };
  }
}

function Cellule({ mesure, fort }) {
  if (mesure.valeur === null) {
    return <td title={mesure.note || ""} style={{ padding: "6px 8px", textAlign: "center", fontSize: 11, color: "#94a3b8", fontStyle: "italic" }}>non mesurable</td>;
  }
  return (
    <td title={mesure.note || ""} style={{ padding: "6px 8px", textAlign: "center", fontWeight: fort && mesure.valeur > 0 ? 900 : 700, color: fort && mesure.valeur > 0 ? "#ef4444" : undefined }}>
      {mesure.valeur}
    </td>
  );
}

export default function TableauDisciplineCrm({ jour, prospects, chargementProspects, T }) {
  const [donnees, setDonnees] = useState({ commerciaux: [], actions: [], consultations: [], chargement: { commerciaux: "en_cours", actions: "en_cours", consultations: "en_cours" }, erreurs: {} });

  const charger = useCallback(async () => {
    setDonnees((d) => ({ ...d, chargement: { commerciaux: "en_cours", actions: "en_cours", consultations: "en_cours" }, erreurs: {} }));
    const semaines = semainesTableau(jour, SEMAINES_TABLEAU);
    const debut = semaines.length ? semaines[semaines.length - 1].debut : jour;
    // Marge d'un jour : les semaines sont en heure de Paris, la base en UTC.
    const depuis = new Date(Date.parse(`${debut}T00:00:00Z`) - 86400000).toISOString();
    const [u, a, c] = await Promise.all([
      supabase.from("utilisateurs").select("nom,email,role,actif").eq("role", "commercial").eq("actif", true).order("nom"),
      lireTout(() => supabase.from("invest_prospect_actions")
        .select("id,prospect_id,created_at,created_by,type_action,resultat,donnees")
        .gte("created_at", depuis).order("created_at", { ascending: true })),
      lireTout(() => supabase.from(TABLE_CONSULTATIONS)
        .select("id,cree_le,auteur_email")
        .gte("cree_le", depuis).order("cree_le", { ascending: true })),
    ]);
    setDonnees({
      commerciaux: u.error ? [] : (u.data || []),
      actions: a.lignes,
      consultations: c.lignes,
      chargement: { commerciaux: u.error ? "erreur" : "ok", actions: a.erreur ? "erreur" : "ok", consultations: c.erreur ? "erreur" : "ok" },
      erreurs: { commerciaux: u.error?.message, actions: a.erreur, consultations: c.erreur },
    });
  }, [jour]);

  useEffect(() => { charger(); }, [charger]);

  const tableau = useMemo(() => tableauDiscipline({
    jour,
    commerciaux: donnees.commerciaux,
    actions: donnees.actions,
    consultations: donnees.consultations,
    prospects,
    chargement: { ...donnees.chargement, prospects: chargementProspects },
  }), [jour, donnees, prospects, chargementProspects]);

  const erreurs = Object.entries(donnees.erreurs).filter(([, v]) => v);

  return (
    <div className="inv-card" style={{ padding: 0 }}>
      <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontWeight: 900 }}>Discipline CRM — par commercial et par semaine</span>
        <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={charger}>Actualiser</button>
      </div>
      <div style={{ padding: 14, display: "grid", gap: 14 }}>
        <div style={{ fontSize: 12.5, color: T?.textMuted }}>
          Pour le point pipeline du lundi. Chiffres lus dans l'historique des prospects et le journal des consultations d'urgence.
          « En retard » et « Sans suite » ne sont connus que pour aujourd'hui : la base ne garde pas l'état des prospects semaine par semaine.
        </div>

        {erreurs.length > 0 && (
          <div style={{ fontSize: 12.5, fontWeight: 800, color: "#ef4444" }}>
            Lecture incomplète : {erreurs.map(([k, v]) => `${k} (${v})`).join(" ; ")}. Les colonnes concernées affichent « non mesurable », pas 0.
          </div>
        )}

        {tableau.etat === "en_attente" && <div style={{ fontSize: 13 }}>Chargement…</div>}
        {tableau.etat === "impossible" && (
          <div style={{ fontSize: 13, fontWeight: 800, color: "#ef4444" }}>
            Tableau impossible : {tableau.raison}. Cela ne veut pas dire que le CRM est tenu.
          </div>
        )}
        {tableau.etat === "aucun_commercial" && <div style={{ fontSize: 13 }}>Aucun utilisateur actif avec le rôle « commercial ».</div>}

        {tableau.etat === "ok" && tableau.lignes.map((ligne) => (
          <div key={ligne.commercial.email || ligne.commercial.nom}>
            <div style={{ fontWeight: 900, fontSize: 14, marginBottom: 6 }}>{ligne.commercial.nom || ligne.commercial.email}</div>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 12.5 }}>
                <thead>
                  <tr>
                    <th style={{ textAlign: "left", padding: "6px 8px" }}>Semaine</th>
                    {COLONNES_DISCIPLINE.map((c) => (
                      <th key={c.id} title={c.explication} style={{ padding: "6px 8px", textAlign: "center", cursor: "help" }}>{c.titre}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {tableau.semaines.map((s, i) => {
                    const cell = ligne.semaines[i];
                    return (
                      <tr key={s.debut} style={{ borderTop: "1px solid rgba(148,163,184,.25)", background: s.enCours ? "rgba(77,184,255,.08)" : undefined }}>
                        <td style={{ padding: "6px 8px", whiteSpace: "nowrap", fontWeight: s.enCours ? 900 : 600 }}>
                          {s.libelle}{s.enCours ? " (en cours)" : ""}
                        </td>
                        <Cellule mesure={cell.echanges} />
                        <Cellule mesure={cell.reports} />
                        <Cellule mesure={cell.rdvObtenus} />
                        <Cellule mesure={cell.consultations} />
                        <Cellule mesure={cell.enRetard} fort />
                        <Cellule mesure={cell.sansSuite} fort />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ))}

        <div style={{ display: "grid", gap: 4, fontSize: 11.5, color: T?.textMuted }}>
          {COLONNES_DISCIPLINE.map((c) => (
            <div key={c.id}><b>{c.titre}</b> : {c.explication}</div>
          ))}
          <div>Un chiffre est attribué à la personne qui a écrit l'entrée dans l'historique (son compte), quel que soit le responsable du prospect.</div>
        </div>
      </div>
    </div>
  );
}
