// src/Invest/crm/FicheActivite.jsx — historique de la fiche client et écriture des notes.
// Projet fiche-client-salesforce, tâche 4 : l'ancien onglet « Activité » des onglets du bas est absorbé par la colonne
// de droite (FicheColonneActivite : saisie d'un échange, À venir, Passé) et son onglet « Historique » (HistoriqueFiche,
// ci-dessous). Rien n'est perdu : mêmes filtres (Tout, Notes, Appels, Emails, RDV, Missions), même « Journal système »
// (événements techniques masqués par défaut, affichés par « ••• → Journal système »), même « Afficher plus » ; en plus,
// les jalons atteints de chaque mission (historiqueFiche, ficheClientVue.mjs).
import React, { useState } from "react";
import { supabase } from "../../supabase";
import { FILTRES_ACTIVITE, categorieActivite, filtrerActivite } from "./ficheOffres";
import { LECTURE_IMPOSSIBLE } from "./ficheClientVue";
import { Discret, dateCourte, ROUGE, VERT, BLEU, GRIS } from "./ui";

const COULEUR = { notes: VERT, appels: VERT, rdv: VERT, emails: BLEU, missions: BLEU, technique: GRIS };

export function ListeActivite({ T, items }) {
  return (
    <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexDirection: "column" }}>
      {items.map((h) => (
        <li key={h.id} style={{ display: "grid", gridTemplateColumns: "78px minmax(0,1fr)", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
          <span style={{ fontSize: 12, color: T.textMuted }}>{dateCourte(h.quand) || "Date inconnue"}</span>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: 11.5, fontWeight: 800, color: COULEUR[categorieActivite(h)] || BLEU }}>{h.type}{h.mission ? ` · ${h.mission}` : ""}</div>
            <div style={{ fontSize: 13, color: T.text, marginTop: 1, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{h.texte || "—"}{h.auteur && <span style={{ fontSize: 11.5, color: T.textMuted }}> · {h.auteur}</span>}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}

/**
 * Écriture d'une note (appel, rendez-vous, relance, note interne…) : la SEULE écriture de note de la fiche client
 * (invest_notes : client, auteur, type, contenu). Ligne préparée par preparerEchange (ficheClientVue.mjs).
 * @returns message d'erreur ou null
 */
export async function ecrireNote(ligne) {
  const { error } = await supabase.from("invest_notes").insert(ligne);
  return error ? `Note non enregistrée : ${error.message}` : null;
}

/** Onglet « Historique » de la colonne de droite : tout l'historique du client, du plus récent au plus ancien. */
export default function HistoriqueFiche({ T, historique, notesIllisibles = false, journal, onJournal }) {
  const [filtre, setFiltre] = useState("tout");
  const [limite, setLimite] = useState(30);
  const items = filtrerActivite(historique.items, { filtre, technique: journal });
  return (
    <div id="fiche-historique" style={{ scrollMarginTop: 12 }}>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 8 }} role="group" aria-label="Filtrer l'historique">
        {FILTRES_ACTIVITE.map((f) => (
          <button key={f.cle} onClick={() => { setFiltre(f.cle); setLimite(30); }} className="inv-btn inv-btn-sm" aria-pressed={filtre === f.cle}
            style={filtre === f.cle ? { background: T.accentBg, color: T.accent } : undefined}>{f.libelle}</button>
        ))}
      </div>
      {notesIllisibles && <Discret T={T} style={{ color: ROUGE, marginBottom: 6 }}>Notes du client : {LECTURE_IMPOSSIBLE} (l'historique ci-dessous est incomplet).</Discret>}
      {historique.jalonsEtat === "illisible" && <Discret T={T} style={{ color: ROUGE, marginBottom: 6 }}>Jalons des missions : {LECTURE_IMPOSSIBLE}.</Discret>}
      {historique.jalonsEtat === "chargement" && <Discret T={T} style={{ marginBottom: 6 }}>Jalons des missions : lecture en cours…</Discret>}
      {journal && (
        <Discret T={T} style={{ marginBottom: 8 }}>
          Journal système affiché : les événements techniques des missions sont inclus. <button className="inv-btn inv-btn-sm" onClick={() => onJournal(false)}>Masquer</button>
        </Discret>
      )}
      <Discret T={T} style={{ marginBottom: 4 }}>{items.length} élément{items.length > 1 ? "s" : ""}, du plus récent au plus ancien</Discret>
      {items.length === 0 ? <Discret T={T}>Aucun élément pour ce filtre.</Discret> : <ListeActivite T={T} items={items.slice(0, limite)} />}
      {items.length > limite && <button className="inv-btn inv-btn-sm" style={{ marginTop: 12 }} onClick={() => setLimite((l) => l + 30)}>Afficher plus ({items.length - limite} restants)</button>}
    </div>
  );
}
