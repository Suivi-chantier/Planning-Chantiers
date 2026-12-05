// LocalisationNotesOperation — Tableau de bord de la page Opération, partie
// « 4. Localisation et notes » (projet refonte-page-operation-fiche-chantier,
// tâche 3) :
//   • Localisation : adresse de l'opération, même carte que la fiche chantier
//     (CarteLocalisation) ; adresse absente → « Adresse non renseignée ».
//   • Notes : les « Notes du chantier » de chaque logement (table
//     chantier_notes, lecture seule, regroupées par logement). L'édition reste
//     sur la fiche chantier. Aucun nouveau stockage.
//   • Check-list / to-do : les to-do de Notes & To-do rattachées aux logements
//     de l'opération (planning_config « bloc_todos »), via le composant
//     ChecklistTodosChantiers, partagé avec la fiche chantier (tâche 7).
//     Une to-do sans chantier n'apparaît pas ici.
// Droits : rien de nouveau. Les notes ne sont montrées qu'à ceux qui ouvrent
// les fiches chantier ; les to-do qu'à ceux qui ont la page Notes & To-do.
import React, { useState, useEffect, useMemo } from "react";
import { supabase } from "../supabase";
import { FONT } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import CarteLocalisation from "./CarteLocalisation.jsx";
import { notesParLogement } from "./tableauDeBordOperation.js";
import ChecklistTodosChantiers from "./ChecklistTodosChantiers.jsx";
import { MapPin, StickyNote, ExternalLink } from "lucide-react";

const dateFR = (iso) => {
  if (!iso) return "";
  const [a, m, j] = String(iso).slice(0, 10).split("-");
  return a && m && j ? `${j}/${m}/${a}` : String(iso);
};

function TitreSection({ icone, children, T }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, fontSize: FONT.xs.size, fontWeight: 800, letterSpacing: .8, textTransform: "uppercase", color: T.textMuted, marginBottom: 8 }}>
      <Icon as={icone} size={13}/> {children}
    </div>
  );
}

export default function LocalisationNotesOperation({ T, acc, op, chantiersOp = [], onOpenChantier = null, peutVoirTodos = false, profil = null }) {
  const border = T.border, text = T.text, textSub = T.textSub, textMuted = T.textMuted;
  const carte = { background: T.surface, border: `1px solid ${border}`, borderRadius: 14, boxShadow: CARD_SHADOW, padding: "14px 16px" };
  const ids = chantiersOp.map((c) => c.id).join("|");
  const peutVoirNotes = !!onOpenChantier;

  // ── Notes des logements (lecture seule) ──
  const [notes, setNotes] = useState({ cle: "", lignes: null, erreur: null });
  useEffect(() => {
    if (!ids || !peutVoirNotes) return undefined;
    let actif = true;
    supabase.from("chantier_notes").select("chantier_id, contenu, updated_at").in("chantier_id", ids.split("|"))
      .then(({ data, error }) => {
        if (actif) setNotes({ cle: ids, lignes: error ? null : (data || []), erreur: error ? (error.message || String(error)) : null });
      }, (e) => { if (actif) setNotes({ cle: ids, lignes: null, erreur: e?.message || String(e) }); });
    return () => { actif = false; };
  }, [ids, peutVoirNotes]);
  const notesChargees = notes.cle === ids;
  const regroupees = useMemo(() => notesParLogement(chantiersOp, notes.lignes || []), [chantiersOp, notes.lignes]);

  const lienFiche = (id, libelle) => (onOpenChantier ? (
    <button type="button" onClick={() => onOpenChantier(id)} style={{
      background: "transparent", border: "none", padding: 0, color: acc.accent, cursor: "pointer",
      fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 4,
    }}><Icon as={ExternalLink} size={11}/>{libelle}</button>
  ) : null);

  return (
    <div style={{ marginBottom: 16 }}>
      <div className="pops-locnotes" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 16, marginBottom: 16 }}>
        <style>{"@media(max-width:768px) { .pops-locnotes { grid-template-columns: 1fr !important; } }"}</style>
        {/* ── Localisation ── */}
        <div style={carte}>
          <TitreSection icone={MapPin} T={T}>Localisation</TitreSection>
          {op.adresse ? (
            <>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 600, color: text }}>{op.adresse}</div>
              <CarteLocalisation T={T} acc={acc} adresse={op.adresse}/>
            </>
          ) : (
            <div style={{ fontSize: FONT.sm.size, color: "#f5a623", fontWeight: 600 }}>
              Adresse non renseignée.
              <div style={{ color: textMuted, fontWeight: 500, marginTop: 4 }}>L'adresse de l'opération se règle dans Réglages → Opérations.</div>
            </div>
          )}
        </div>

        {/* ── Notes des logements ── */}
        <div style={carte}>
          <TitreSection icone={StickyNote} T={T}>Notes des logements</TitreSection>
          {!peutVoirNotes ? (
            <div style={{ fontSize: FONT.sm.size, color: textMuted }}>Les notes se lisent sur les fiches chantier, auxquelles votre profil n'a pas accès.</div>
          ) : !notesChargees ? (
            <div style={{ fontSize: FONT.sm.size, color: textMuted, fontStyle: "italic" }}>Chargement des notes…</div>
          ) : notes.erreur ? (
            <div style={{ fontSize: FONT.sm.size, color: "#e15a5a", fontWeight: 600 }}>Notes illisibles : {notes.erreur}</div>
          ) : (
            <>
              {regroupees.avecNote.length === 0 && (
                <div style={{ fontSize: FONT.sm.size, color: textMuted }}>Aucune note sur les logements de cette opération.</div>
              )}
              {regroupees.avecNote.map((n) => (
                <div key={n.chantierId} style={{ padding: "8px 0", borderBottom: `1px solid ${border}` }}>
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8, flexWrap: "wrap", marginBottom: 4 }}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: FONT.sm.size, fontWeight: 800, color: text }}>
                      <span style={{ width: 8, height: 8, borderRadius: 3, background: n.couleur || "#888" }}/>{n.nom}
                    </span>
                    {lienFiche(n.chantierId, "Modifier sur la fiche")}
                  </div>
                  <div style={{ fontSize: FONT.sm.size, color: textSub, whiteSpace: "pre-wrap", overflowWrap: "anywhere", maxHeight: 160, overflowY: "auto" }}>{n.texte}</div>
                  {n.majLe && <div style={{ fontSize: FONT.xs.size, color: textMuted, marginTop: 3 }}>Mise à jour le {dateFR(n.majLe)}</div>}
                </div>
              ))}
              {regroupees.avecNote.length > 0 && regroupees.sansNote.length > 0 && (
                <div style={{ fontSize: FONT.xs.size + 1, color: textMuted, marginTop: 6 }}>
                  Sans note : {regroupees.sansNote.map((s) => s.nom).join(", ")}.
                </div>
              )}
              {regroupees.avecNote.length === 0 && chantiersOp.length > 0 && (
                <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: textMuted }}>
                  Les notes s'écrivent dans la section « Notes du chantier » de chaque fiche.{" "}
                  {lienFiche(chantiersOp[0].id, `Ouvrir la fiche de ${chantiersOp[0].nom}`)}
                </div>
              )}
            </>
          )}
        </div>
      </div>

      {/* ── Check-list / to-do des logements : composant partagé avec la fiche chantier ── */}
      <ChecklistTodosChantiers T={T} acc={acc} chantiers={chantiersOp} portee="operation" peutVoirTodos={peutVoirTodos} profil={profil}/>
    </div>
  );
}
