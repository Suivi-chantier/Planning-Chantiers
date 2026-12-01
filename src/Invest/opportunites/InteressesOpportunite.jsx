// src/Invest/opportunites/InteressesOpportunite.jsx — section « Investisseurs
// intéressés » du détail d'une opportunité (tâche 14). Les règles sont dans
// interets.mjs et ../crm/rapprochement.mjs ; ici, affichage et appels à la base.
// Recherche de doublons AVANT toute création : on ne crée une nouvelle personne
// que si l'utilisateur le choisit après avoir vu les candidats.
import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../../supabase";
import { aujourdhui } from "./detailOpportunite.js";
import { RAISONS_RAPPROCHEMENT } from "../crm/rapprochement.js";
import {
  CANAUX_SAISIE, LIBELLES_CANAUX_INTERET, FINANCEMENTS, LIBELLES_FINANCEMENTS, STATUTS_COMMERCIAUX, LIBELLES_STATUTS_COMMERCIAUX,
  validerSaisieInteret, nomPersonne, typePersonne,
} from "./interets.js";
import { chargerRegistre } from "./registreSupabase.js";
import { rechercherCandidats, chargerInteressesOpportunite, ajouterInteresse, modifierInteret } from "./interetsSupabase.js";

const ROUGE = "#dc2626", VERT = "#16a34a";
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const VIDE = { nom: "", prenom: "", email: "", telephone: "", canal: "whatsapp", diffusion_id: "", budget: "", financement: "", commentaire: "" };

export default function InteressesOpportunite({ T, opp, profil, nomDe, rafraichir }) {
  const [donnees, setDonnees] = useState({ ok: true, interets: [], prospects: new Map(), clients: new Map() });
  const [diffusions, setDiffusions] = useState([]);
  const [ouvert, setOuvert] = useState(false);
  const [saisie, setSaisie] = useState(VIDE);
  const [candidats, setCandidats] = useState(null); // null = pas encore cherché
  const [saisieValidee, setSaisieValidee] = useState(null);
  const [occupe, setOccupe] = useState(false);
  const [raisons, setRaisons] = useState([]);
  const [info, setInfo] = useState("");
  const jour = aujourdhui();
  const auteur = profil?.email || profil?.nom || "Profero";

  const charger = useCallback(async () => {
    const [i, r] = await Promise.all([chargerInteressesOpportunite(supabase, opp.id), chargerRegistre(supabase, opp.id)]);
    setDonnees(i); setDiffusions(r.diffusions || []);
  }, [opp.id]);
  useEffect(() => { charger(); }, [charger]);

  const champ = { width: "100%", padding: "8px 10px", borderRadius: 8, border: `1px solid ${T.border}`, background: T.input, color: T.text, fontSize: 13, boxSizing: "border-box" };
  const lab = { fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 };
  const maj = (k) => (e) => { setSaisie((s) => ({ ...s, [k]: e.target.value })); setCandidats(null); };
  const libDiffusion = (d) => `${d.cible} · ${dateFr(d.diffuse_le)}`;

  const fermer = () => { setOuvert(false); setSaisie(VIDE); setCandidats(null); setSaisieValidee(null); setRaisons([]); };

  const chercher = async () => {
    const v = validerSaisieInteret(saisie, diffusions);
    if (!v.ok) { setRaisons(v.raisons); return; }
    setOccupe(true); setRaisons([]); setInfo("");
    const r = await rechercherCandidats(supabase, v.saisie);
    setOccupe(false);
    if (!r.ok) { setRaisons([`La recherche de doublons a échoué (${r.erreur}) : rien n'est créé tant qu'elle ne fonctionne pas.`]); return; }
    setSaisieValidee(v.saisie);
    if (r.candidats.length === 0) { await creer(v.saisie, null); return; }
    setCandidats(r.candidats);
  };

  const creer = async (s, choix) => {
    setOccupe(true); setRaisons([]);
    const r = await ajouterInteresse(supabase, { opportunite: opp, saisie: s, choix, utilisateur: { id: profil?.id, nom: profil?.nom }, auteur, aujourdhui: jour });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    fermer();
    setInfo(r.avertissement || (r.prospectCree ? "Intéressé ajouté ; nouveau prospect créé dans le CRM." : "Intéressé rattaché à la personne existante."));
    await charger(); rafraichir?.();
  };

  const modifier = async (interet, patch) => {
    setOccupe(true); setInfo("");
    const r = await modifierInteret(supabase, { opportunite: opp, interet, patch, auteur });
    setOccupe(false);
    if (!r.ok) { setRaisons([r.erreur]); return; }
    setRaisons([]); if (r.avertissement) setInfo(r.avertissement);
    await charger(); rafraichir?.();
  };

  const { interets, prospects, clients } = donnees;
  return (
    <div data-section="interesses" style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 900, color: T.text }}>Investisseurs intéressés {donnees.ok ? `· ${interets.length}` : ""}</div>
        <button className="inv-btn inv-btn-gold inv-btn-sm" disabled={occupe} onClick={() => (ouvert ? fermer() : setOuvert(true))}>{ouvert ? "Annuler" : "Ajouter un intéressé"}</button>
      </div>
      {donnees.ok === false && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 6 }}>Liste illisible : {donnees.erreur}. Le nombre d'intéressés n'est pas fiable.</div>}
      {info && <div role="status" style={{ fontSize: 12.5, color: VERT, marginBottom: 8 }}>{info}</div>}
      {raisons.length > 0 && <div style={{ fontSize: 12.5, color: ROUGE, marginBottom: 8 }}>{raisons.join(" ")}</div>}

      {ouvert && (
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 10, padding: 12, marginBottom: 10, display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))" }}>
          <div><label style={lab}>Nom</label><input className="inv-inp" style={champ} value={saisie.nom} onChange={maj("nom")} /></div>
          <div><label style={lab}>Prénom</label><input className="inv-inp" style={champ} value={saisie.prenom} onChange={maj("prenom")} /></div>
          <div><label style={lab}>E-mail</label><input className="inv-inp" type="email" style={champ} value={saisie.email} onChange={maj("email")} /></div>
          <div><label style={lab}>Téléphone</label><input className="inv-inp" style={champ} value={saisie.telephone} onChange={maj("telephone")} /></div>
          <div><label style={lab}>Canal</label>
            <select className="inv-inp" style={champ} value={saisie.canal} onChange={maj("canal")}>
              {CANAUX_SAISIE.map((c) => <option key={c} value={c}>{LIBELLES_CANAUX_INTERET[c]}</option>)}
            </select></div>
          <div><label style={lab}>Diffusion liée (facultatif)</label>
            <select className="inv-inp" style={champ} value={saisie.diffusion_id} onChange={maj("diffusion_id")}>
              <option value="">Aucune</option>
              {diffusions.map((d) => <option key={d.id} value={d.id}>{libDiffusion(d)}</option>)}
            </select></div>
          <div><label style={lab}>Budget (€, facultatif)</label><input className="inv-inp" inputMode="decimal" style={champ} value={saisie.budget} onChange={maj("budget")} /></div>
          <div><label style={lab}>Financement</label>
            <select className="inv-inp" style={champ} value={saisie.financement} onChange={maj("financement")}>
              <option value="">Non renseigné</option>
              {FINANCEMENTS.map((f) => <option key={f} value={f}>{LIBELLES_FINANCEMENTS[f]}</option>)}
            </select></div>
          <div style={{ gridColumn: "1 / -1" }}><label style={lab}>Commentaire (facultatif)</label>
            <textarea className="inv-inp" rows={2} style={{ ...champ, resize: "vertical" }} value={saisie.commentaire} onChange={maj("commentaire")} /></div>

          {candidats && (
            <div style={{ gridColumn: "1 / -1", border: `1px solid ${T.border}`, borderRadius: 10, padding: 10 }}>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text, marginBottom: 6 }}>Cette personne existe peut-être déjà dans le CRM</div>
              {candidats.map((c) => (
                <div key={`${c.type}-${c.id}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "6px 0", borderTop: `1px solid ${T.border}`, fontSize: 12.5 }}>
                  <span style={{ color: T.text }}>
                    <b>{[c.prenom, c.nom].filter(Boolean).join(" ")}</b> · {c.type === "client" ? "client" : "prospect"}
                    {c.email ? ` · ${c.email}` : ""}{c.telephone ? ` · ${c.telephone}` : ""}
                    <span style={{ color: T.textMuted }}> — {c.raisons.map((r) => RAISONS_RAPPROCHEMENT[r]).join(", ")}</span>
                  </span>
                  <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => creer(saisieValidee, { type: c.type, id: c.id })}>C'est cette personne</button>
                </div>
              ))}
              <div style={{ marginTop: 8 }}>
                <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe} onClick={() => creer(saisieValidee, null)}>Nouvelle personne</button>
              </div>
            </div>
          )}
          {!candidats && <div style={{ gridColumn: "1 / -1" }}><button className="inv-btn inv-btn-gold" disabled={occupe} onClick={chercher}>{occupe ? "Recherche…" : "Vérifier les doublons et enregistrer"}</button></div>}
        </div>
      )}

      {donnees.ok && interets.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Aucun investisseur intéressé pour le moment.</div>}
      {interets.map((i) => (
        <LigneInteret key={i.id} T={T} i={i} nom={nomPersonne(i, prospects, clients)} type={typePersonne(i)} nomDe={nomDe} occupe={occupe} champ={champ} modifier={modifier} />
      ))}
    </div>
  );
}

// `titre` (facultatif) remplace « nom · type » : la carte des fiches prospect et
// client (tâche 15) y met la référence de l'opportunité, la logique d'édition
// (statut, prochaine action, historique) restant la même.
export function LigneInteret({ T, i, nom, type, titre = null, nomDe, occupe, champ, modifier }) {
  const [action, setAction] = useState(i.prochaine_action || "");
  const [quand, setQuand] = useState(i.date_prochaine_action ? String(i.date_prochaine_action).slice(0, 10) : "");
  useEffect(() => { setAction(i.prochaine_action || ""); setQuand(i.date_prochaine_action ? String(i.date_prochaine_action).slice(0, 10) : ""); }, [i.prochaine_action, i.date_prochaine_action]);
  const change = (action || "") !== (i.prochaine_action || "") || (quand || "") !== (i.date_prochaine_action ? String(i.date_prochaine_action).slice(0, 10) : "");
  return (
    <div style={{ padding: "8px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <span style={{ color: T.text }}>{titre || <><b>{nom}</b> · {type === "client" ? "client" : "prospect"}</>} · {LIBELLES_CANAUX_INTERET[i.canal] || i.canal} · {dateFr(i.date_interet)}
          {i.budget != null ? ` · budget ${new Intl.NumberFormat("fr-FR").format(i.budget)} €` : ""}{i.financement ? ` · ${LIBELLES_FINANCEMENTS[i.financement]}` : ""}
          {i.consultant_id && nomDe(i.consultant_id) ? ` · ${nomDe(i.consultant_id)}` : ""}</span>
        <select className="inv-inp" aria-label="Statut commercial" style={{ ...champ, width: "auto" }} disabled={occupe} value={i.statut_commercial} onChange={(e) => modifier(i, { statut_commercial: e.target.value })}>
          {STATUTS_COMMERCIAUX.map((s) => <option key={s} value={s}>{LIBELLES_STATUTS_COMMERCIAUX[s]}</option>)}
        </select>
      </div>
      {i.commentaire && <div style={{ color: T.textMuted, marginTop: 2 }}>{i.commentaire}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
        <input className="inv-inp" aria-label="Prochaine action" placeholder="Prochaine action" style={{ ...champ, flex: "1 1 220px", width: "auto" }} value={action} onChange={(e) => setAction(e.target.value)} />
        <input className="inv-inp" aria-label="Date de la prochaine action" type="date" style={{ ...champ, width: "auto" }} value={quand} onChange={(e) => setQuand(e.target.value)} />
        <button className="inv-btn inv-btn-out inv-btn-sm" disabled={occupe || !change} onClick={() => modifier(i, { prochaine_action: action.trim(), date_prochaine_action: quand || null })}>Enregistrer</button>
      </div>
    </div>
  );
}
