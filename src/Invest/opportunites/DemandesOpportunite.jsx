// src/Invest/opportunites/DemandesOpportunite.jsx — section « Demandes reçues » du
// détail d'une opportunité (tâche 18). Ce sont les formulaires envoyés depuis la
// page publique : ils attendent ici. RIEN n'entre dans le CRM sans un geste :
//  - « Rapprocher » : même recherche de doublons que la tâche 14, puis rattache la
//    personne existante ou crée un prospect (source « Page opportunité ») et
//    l'intérêt (canal « page ») ;
//  - « Ignorer » : spam, rien n'est créé.
// Les règles sont dans demandePublique.mjs ; l'accès base dans demandesSupabase.js.
// Tâche 3k réseaux : suivi des deux e-mails (confirmation au prospect, conseiller
// prévenu) sous chaque demande — libellés de emailsDemande.mjs (`suiviEnvois`) ;
// une ancienne demande affiche « envoi non suivi », jamais « échec » ni « envoyé ».
// Tâche 7 réseaux : provenance de chaque demande (« Provenance : LinkedIn »), lue
// dans la colonne `canal` ; demande antérieure → « Page » ; colonne absente
// (migration non appliquée) → « Page (provenance non suivie) ».
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { RAISONS_RAPPROCHEMENT } from "../crm/rapprochement.js";
import { rechercherCandidats } from "./interetsSupabase.js";
import { chargerDemandes, rapprocherDemande, ignorerDemande } from "./demandesSupabase.js";
import { saisieDepuisDemande, LIBELLES_STATUTS_DEMANDE, provenanceDemande } from "./demandePublique.js";
import { suiviEnvois } from "./emailsDemande.js";

const ROUGE = "#dc2626", VERT = "#16a34a";
const dateHeureFr = (iso) => {
  if (!iso) return "—";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "—" : d.toLocaleString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
};

const COULEUR_SUIVI = { ok: VERT, erreur: ROUGE };
function SuiviEnvois({ d }) {
  const s = suiviEnvois(d);
  return (
    <div data-suivi-envois style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 3, fontSize: 11.5 }}>
      {[s.confirmation, s.conseiller].map((x, i) => <span key={i} style={{ color: COULEUR_SUIVI[x.ton] || "#6b7280" }}>{x.texte}</span>)}
    </div>
  );
}

export default function DemandesOpportunite({ T, opp, profil, rafraichir, surRapprochement }) {
  const [etat, setEtat] = useState({ ok: true, demandes: [], charge: false });
  const [occupe, setOccupe] = useState(false);
  const [enCours, setEnCours] = useState(null); // { demande, candidats }
  const [raisons, setRaisons] = useState([]);
  const [info, setInfo] = useState("");
  const auteur = profil?.email || profil?.nom || "Profero";
  const utilisateur = { id: profil?.id, nom: profil?.nom };

  const charger = useCallback(async () => {
    const r = await chargerDemandes(supabase, opp.id);
    setEtat({ ...r, charge: true });
  }, [opp.id]);
  useEffect(() => { charger(); }, [charger]);

  const apresTraitement = async (message) => {
    setEnCours(null); setRaisons([]); setInfo(message);
    await charger(); rafraichir?.();
  };

  const chercher = async (demande) => {
    setOccupe(true); setRaisons([]); setInfo("");
    const r = await rechercherCandidats(supabase, saisieDepuisDemande(demande));
    setOccupe(false);
    if (!r.ok) { setRaisons([`La recherche de doublons a échoué (${r.erreur}) : rien n'est créé tant qu'elle ne fonctionne pas.`]); return; }
    if (r.candidats.length === 0) { await rapprocher(demande, null); return; }
    setEnCours({ demande, candidats: r.candidats });
  };

  const rapprocher = async (demande, choix) => {
    setOccupe(true); setRaisons([]);
    const r = await rapprocherDemande(supabase, { opportunite: opp, demande, choix, utilisateur, auteur });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    surRapprochement?.();
    await apresTraitement(r.avertissement || (r.dejaInteresse ? "Cette personne était déjà intéressée : la demande est reliée à son intérêt existant."
      : r.prospectCree ? "Demande rapprochée ; nouveau prospect créé dans le CRM." : "Demande rapprochée de la personne existante."));
  };

  const ignorer = async (demande) => {
    setOccupe(true); setRaisons([]);
    const r = await ignorerDemande(supabase, { demande, utilisateur });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    await apresTraitement("Demande ignorée. Rien n'a été ajouté au CRM.");
  };

  const { demandes } = etat;
  const aTraiter = demandes.filter((d) => d.statut === "nouvelle");
  const traitees = demandes.filter((d) => d.statut !== "nouvelle");
  const Ligne = ({ d, traitee }) => (
    <div style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ color: T.text }}>
          <b>{[d.prenom, d.nom].filter(Boolean).join(" ")}</b>
          {d.email ? ` · ${d.email}` : ""}{d.telephone ? ` · ${d.telephone}` : ""}
          {d.budget_declare != null ? ` · budget ${new Intl.NumberFormat("fr-FR").format(d.budget_declare)} €` : ""}
          <span style={{ color: T.textMuted }}> · reçue le {dateHeureFr(d.created_at)}</span>
          <span data-provenance style={{ color: T.textMuted }}> · Provenance : {provenanceDemande(d)}</span>
        </span>
        {traitee
          ? <span style={{ color: T.textMuted }}>{LIBELLES_STATUTS_DEMANDE[d.statut] || d.statut} · {dateHeureFr(d.traitee_le)}</span>
          : (
            <span style={{ display: "flex", gap: 8 }}>
              <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={occupe} onClick={() => chercher(d)}>Rapprocher</button>
              <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => ignorer(d)}>Ignorer</button>
            </span>
          )}
      </div>
      {d.message && <div style={{ color: T.textMuted, marginTop: 2, whiteSpace: "pre-line" }}>{d.message}</div>}
      <SuiviEnvois d={d} />
      {enCours?.demande.id === d.id && (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 10, marginTop: 8 }}>
          <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 6 }}>Cette personne existe peut-être déjà dans le CRM</div>
          {enCours.candidats.map((c) => (
            <div key={`${c.type}-${c.id}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 0", borderTop: `1px solid ${T.border}` }}>
              <span style={{ color: T.text }}>
                <b>{[c.prenom, c.nom].filter(Boolean).join(" ")}</b> · {c.type === "client" ? "client" : "prospect"}
                {c.email ? ` · ${c.email}` : ""}{c.telephone ? ` · ${c.telephone}` : ""}
                <span style={{ color: T.textMuted }}> — {c.raisons.map((r) => RAISONS_RAPPROCHEMENT[r]).join(", ")}</span>
              </span>
              <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => rapprocher(d, { type: c.type, id: c.id })}>C'est cette personne</button>
            </div>
          ))}
          <div style={{ marginTop: 8, display: "flex", gap: 8 }}>
            <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => rapprocher(d, null)}>Nouvelle personne</button>
            <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => setEnCours(null)}>Annuler</button>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div data-section="demandes" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ fontSize: 14, fontWeight: 900, color: T.text, marginBottom: 6 }}>Demandes reçues {etat.ok && etat.charge ? `· ${aTraiter.length} à traiter` : ""}</div>
      <div style={{ fontSize: 12, color: T.textMuted, marginBottom: 8 }}>Formulaires envoyés depuis la page publique. Rien n'entre dans le CRM sans votre geste : « Rapprocher » ou « Ignorer ».</div>
      {etat.ok === false && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 6 }}>Liste illisible : {etat.erreur}. Le nombre de demandes n'est pas fiable.</div>}
      {info && <div role="status" style={{ fontSize: 12.5, color: VERT, marginBottom: 8 }}>{info}</div>}
      {raisons.length > 0 && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 8 }}>{raisons.join(" ")}</div>}
      {etat.ok && etat.charge && demandes.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Aucune demande reçue pour le moment.</div>}
      {aTraiter.map((d) => <Ligne key={d.id} d={d} traitee={false} />)}
      {traitees.length > 0 && <div style={{ fontSize: 12, fontWeight: 800, color: T.textMuted, margin: "10px 0 2px" }}>Déjà traitées</div>}
      {traitees.map((d) => <Ligne key={d.id} d={d} traitee />)}
    </div>
  );
}
