// src/Invest/crm/CrmV2.jsx — CRM V2 (Chantier V2-01, refonte UX du 01/10/2026).
//
// Outil de PILOTAGE du portefeuille, pas une fiche : trois vues compactes, mêmes données.
//   Synthèse            une ligne par client (vue par défaut) : budget, besoin, étape, dernier échange, prochaine action
//   Avancement          une ligne par dossier, les 11 étapes en colonnes ; un clic sur une étape ouvre son panneau
//   Actions & planning  qui fait quoi, quand (en retard, aujourd'hui, 7 j, 30 j, sans échéance)
// Un clic ouvre la page Client (FicheClientV2) ou la mission (Fiche Dossier).
//
// Une information = un emplacement : l'alerte dit POURQUOI, l'échéance dit QUAND, la balle dit
// QUI. Couleurs : rouge = retard ou blocage, orange = à faire bientôt, violet = attente client.
// Calculs : crmV2Vue.mjs et avancementVue.mjs (qui lisent pilotage.mjs). Aucune écriture ici : l'édition d'une
// étape se fait dans CrmEtapePanneau (même panneau que la fiche Dossier).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { readNavTarget } from "../_shared";
import FicheClientV2 from "./FicheClientV2";
import { VUES_CRM, planningActions, nomClient } from "./crmV2Vue";
import { lignesAvancement, syntheseClients, SEUIL_INACTIVITE_DEFAUT } from "./avancementVue";
import CrmSynthese from "./CrmSynthese";
import CrmAvancement from "./CrmAvancement";
import CrmEtapePanneau from "./CrmEtapePanneau";
import { estUtilisateurCourant } from "../annuaire.mjs";
import { Onglets, Discret, Vide, dateFr, aujourdhuiIso, ROUGE, ORANGE, GRIS } from "./ui";

const VIOLET = "#7c3aed";
const TON = { rouge: ROUGE, orange: ORANGE, violet: VIOLET, neutre: GRIS };
const COULEUR_COMPTEUR = { enRetard: ROUGE, bloquees: ROUGE, aujourdhui: ORANGE, attenteClient: VIOLET };
const CSS = `
  .crm-v2{padding:14px 20px 40px;max-width:1760px;margin:0 auto}
  .crm-lig{display:grid;gap:12px;align-items:center;padding:7px 12px;border-bottom:1px solid var(--crm-bord);font-size:13px;min-width:0}
  .crm-lig:hover{background:var(--crm-survol)}
  .crm-ent{display:grid;gap:12px;padding:0 12px 6px;font-size:10.5px;font-weight:800;letter-spacing:.06em;text-transform:uppercase;color:var(--crm-doux)}
  .crm-cel{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
  .crm-clic{cursor:pointer}
  @media (max-width:1100px){.crm-ent{display:none}.crm-lig{grid-template-columns:1fr !important;gap:2px;padding:10px 12px}.crm-cel{white-space:normal}.crm-v2{padding:12px 12px 40px}}
`;
const Alerte = ({ ton, children, titre }) => (
  <span title={titre} style={{ fontSize: 11.5, fontWeight: 800, color: TON[ton], background: `${TON[ton]}14`, borderRadius: 6, padding: "2px 7px", whiteSpace: "nowrap" }}>{children}</span>
);

export default function CrmV2({ profil, T, initialFilter, onAncienneVue, onOpenStructuration, onOpenBien, renderNouveauClient, renderModifierClient, peutOpportunites = false }) {
  const [donnees, setDonnees] = useState(null);
  const [erreurs, setErreurs] = useState({});
  const [chargement, setChargement] = useState(true);
  const [vue, setVue] = useState("synthese");
  const [seuil, setSeuil] = useState(SEUIL_INACTIVITE_DEFAUT);   // jours sans activité avant l'alerte « sans activité récente »
  const [etapeOuverte, setEtapeOuverte] = useState(null);       // { ligne, cellule } : panneau d'une étape
  const [message, setMessage] = useState("");
  const [ecran, setEcran] = useState({ type: "crm" });
  const [nouveauClient, setNouveauClient] = useState(false);
  const aujourdhui = aujourdhuiIso();

  const charger = useCallback(async () => {
    setChargement(true);
    const [rc, rd, re, rt, ru, rn] = await Promise.all([
      supabase.from("invest_clients").select("id,nom,prenom,email,telephone,statut,conseiller,created_at,sujet_structuration,budget,strategie_data").order("nom"),
      supabase.from("invest_dossiers").select("id,client_id,reference,libelle,statut,type_mission,conseiller_id,date_ouverture,date_cloture,motif_cloture,created_at"),
      supabase.from("invest_dossier_etapes").select("id,dossier_id,operation_id,etape,statut,balle,balle_utilisateur_id,balle_tiers_libelle,prochaine_action,echeance,date_debut,date_fin,commentaire,modifie_par_id,blocage_motif,bloquee_depuis,reprise_a_confirmer,updated_at").is("operation_id", null).limit(10000),
      supabase.from("invest_mission_actions").select("id,client_id,dossier_id,etape,action_title,status,due_date,responsable").limit(10000),
      supabase.from("utilisateurs").select("id,nom,email,actif"),
      supabase.from("invest_notes").select("id,client_id,type,date,created_at,contenu,auteur").order("created_at", { ascending: false }).limit(10000),
    ]);
    setErreurs({ clients: rc.error?.message, pilotage: (rd.error || re.error)?.message, actions: rt.error?.message, notes: rn.error?.message });
    setDonnees({ clients: rc.data || [], dossiers: rd.data || [], etapes: re.data || [], taches: rt.data || [], utilisateurs: ru.data || [], notes: rn.data || [],
      pilotageLisible: !rd.error && !re.error && !rt.error });
    setChargement(false);
  }, []);
  useEffect(() => { charger(); }, [charger]);

  // Cibles de navigation (Dashboard, notifications ; PageInvest traduit aussi le lien direct ?crm_client=).
  useEffect(() => {
    const cible = readNavTarget(initialFilter);
    if ((cible.action === "open" || cible.action === "actions") && cible.id) setEcran({ type: "client", clientId: cible.id, onglet: initialFilter?.onglet });
    else if (cible.action === "filter" && cible.key === "statut") { setVue("synthese"); setEcran({ type: "crm" }); }
  }, [initialFilter]);

  const estMoi = useCallback((nom) => estUtilisateurCourant(nom, profil), [profil]);
  // Une seule lecture, un seul calcul : la Synthèse et l'Avancement partent des mêmes lignes de dossier.
  const lignes = useMemo(() => donnees ? lignesAvancement({ ...donnees, aujourdhui, seuilInactivite: seuil }) : [], [donnees, aujourdhui, seuil]);
  const synthese = useMemo(() => donnees ? syntheseClients({ clients: donnees.clients, lignes, notes: donnees.notes, aujourdhui, seuilInactivite: seuil, pilotageLisible: donnees.pilotageLisible }) : [], [donnees, lignes, aujourdhui, seuil]);

  const retourCrm = () => { setEcran({ type: "crm" }); charger(); };
  const ouvrirClient = (clientId, onglet) => setEcran({ type: "client", clientId, onglet });
  // La mission s'ouvre dans l'onglet Missions de la fiche client (plus de page séparée).
  const ouvrirMission = (clientId, dossierId) => setEcran({ type: "client", clientId, missionInitiale: dossierId });

  const cadre = (contenu) => (
    <div className="crm-v2" style={{ "--crm-bord": T.rowBorder || T.border, "--crm-survol": T.cardHover || "rgba(127,127,127,.06)", "--crm-doux": T.textMuted }}>
      <style>{CSS}</style>
      {contenu}
    </div>
  );

  if (ecran.type === "client") {
    return cadre(<FicheClientV2 key={ecran.clientId + (ecran.missionInitiale || "")} clientId={ecran.clientId} ongletInitial={ecran.onglet} missionInitiale={ecran.missionInitiale || null} profil={profil} T={T}
      onRetour={retourCrm} renderModifierClient={renderModifierClient} onOpenBien={onOpenBien} peutOpportunites={peutOpportunites} />);
  }
  return cadre(
    <>
      <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <h1 style={{ margin: 0, fontSize: 20, fontWeight: 900, color: T.text, letterSpacing: -0.3 }}>CRM</h1>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="inv-btn inv-btn-sm" onClick={charger} disabled={chargement}>{chargement ? "Chargement…" : "Actualiser"}</button>
          <button className="inv-btn inv-btn-sm" onClick={onAncienneVue} title="L'ancienne interface reste disponible pendant la transition">Ancienne vue CRM</button>
          {renderNouveauClient && <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={() => setNouveauClient(true)}>＋ Nouveau client</button>}
        </div>
      </header>
      <Onglets T={T} compact onglets={VUES_CRM} actif={vue} onChange={setVue} />
      {message && <div role="status" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: T.accentBg, color: T.text, margin: "0 0 10px" }}>{message}</div>}

      {(erreurs.notes || erreurs.actions) && donnees && (
        <div role="alert" style={{ fontSize: 12.5, padding: "8px 12px", borderRadius: 10, background: "#dc262614", border: "1px solid #dc262655", color: "#dc2626", margin: "0 0 10px", display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span><b>Lecture incomplète</b> : {[erreurs.notes && "notes (dernier échange, commentaires, « sans nouvelle »)", erreurs.actions && "actions"].filter(Boolean).join(" et ")} indisponible{erreurs.notes && erreurs.actions ? "s" : ""}. Ce qui s'affiche comme « aucun » ne l'est peut-être pas.</span>
          <button className="inv-btn inv-btn-sm" onClick={charger} disabled={chargement}>Réessayer</button>
        </div>
      )}

      {!donnees ? <Discret T={T}>Chargement du portefeuille…</Discret> : (
        <>
          {vue === "synthese" && <CrmSynthese T={T} lignes={synthese} erreur={erreurs.clients} notesIllisibles={!!erreurs.notes} estMoi={estMoi} aujourdhui={aujourdhui} seuil={seuil} setSeuil={setSeuil} onClient={ouvrirClient} />}
          {vue === "avancement" && <CrmAvancement T={T} donnees={donnees} aujourdhui={aujourdhui} seuil={seuil} estMoi={estMoi} erreur={erreurs.pilotage || erreurs.actions}
            onClient={ouvrirMission} onCellule={(ligne, cellule) => setEtapeOuverte({ ligne, cellule })} />}
          {vue === "planning" && <Planning T={T} donnees={donnees} erreur={erreurs.actions} aujourdhui={aujourdhui} onMission={ouvrirMission} onClient={ouvrirClient} />}
        </>
      )}
      {etapeOuverte && (
        <CrmEtapePanneau T={T} ligne={etapeOuverte.ligne} cellule={etapeOuverte.cellule} utilisateurs={donnees.utilisateurs} taches={donnees.taches} profil={profil}
          onFermer={() => setEtapeOuverte(null)} onChange={(texte) => { setMessage(texte); charger(); }} />
      )}
      {nouveauClient && renderNouveauClient({ onFerme: () => setNouveauClient(false), onCree: () => { setNouveauClient(false); charger(); } })}
    </>
  );
}

// ── Actions & planning ───────────────────────────────────────────────────────
const COL_PLANNING = "76px minmax(0,1.1fr) minmax(0,.7fr) minmax(0,.8fr) minmax(0,2fr) minmax(0,.9fr) 78px";

function Planning({ T, donnees, erreur, aujourdhui, onMission, onClient }) {
  const [filtres, setFiltres] = useState({ conseiller: "", dossierId: "", clientId: "" });
  const [voirSans, setVoirSans] = useState(false);
  const p = useMemo(() => planningActions({ ...donnees, aujourdhui, filtres }), [donnees, aujourdhui, filtres]);
  if (erreur) return <Vide T={T} titre="Actions illisibles" texte={`Le planning ne peut pas être affiché (${erreur}).`} />;
  const ouvertes = donnees.dossiers.filter((d) => ["ouvert", "actif", "suspendu"].includes(d.statut)).sort((a, b) => String(a.reference).localeCompare(String(b.reference)));
  const clientsAvecActions = donnees.clients.filter((c) => donnees.taches.some((t) => t.client_id === c.id)).sort((a, b) => nomClient(a).localeCompare(nomClient(b), "fr"));
  const maj = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));
  const groupes = [["enRetard", "En retard", ROUGE, p.enRetard], ["aujourdhui", "Aujourd'hui", ORANGE, p.aujourdhui], ["semaine", "7 prochains jours", T.textSub, p.semaine], ["mois", "30 prochains jours", T.textSub, p.mois]];
  const ligne = (a, rouge) => (
    <div key={a.id} className="crm-lig crm-clic" role="button" tabIndex={0} style={{ gridTemplateColumns: COL_PLANNING }}
      onClick={() => (a.dossierId ? onMission(a.clientId, a.dossierId) : onClient(a.clientId))} onKeyDown={(e) => { if (e.key === "Enter") (a.dossierId ? onMission(a.clientId, a.dossierId) : onClient(a.clientId)); }}>
      <div className="crm-cel" style={{ fontWeight: 800, color: rouge ? ROUGE : T.textSub }}>{a.echeance ? dateFr(a.echeance).slice(0, 5) : "—"}</div>
      <div className="crm-cel" style={{ fontWeight: 800, color: T.text }}>{a.client}</div>
      <div className="crm-cel" style={{ color: T.textMuted }}>{a.mission}</div>
      <div className="crm-cel" style={{ color: T.textSub }}>{a.etape}</div>
      <div className="crm-cel" style={{ fontWeight: 700, color: T.text }} title={a.titre}>{a.titre}</div>
      <div className="crm-cel" style={{ color: T.textSub }}>{a.responsable || "—"}</div>
      <div className="crm-cel" style={{ color: a.statut === "Bloquée" ? ROUGE : T.textMuted, fontWeight: a.statut === "Bloquée" ? 800 : 500 }}>{a.statut}</div>
    </div>
  );
  const titreGroupe = (titre, couleur, n) => (
    <div style={{ display: "flex", alignItems: "baseline", gap: 8, padding: "14px 12px 6px", borderBottom: `1px solid ${T.border}` }}>
      <span style={{ fontSize: 12, fontWeight: 900, letterSpacing: ".06em", textTransform: "uppercase", color: couleur }}>{titre}</span>
      <span style={{ fontSize: 12, fontWeight: 800, color: T.textMuted }}>{n}</span>
    </div>
  );
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "2px 0 4px" }}>
        <select className="inv-sel" value={filtres.conseiller} onChange={maj("conseiller")} aria-label="Collaborateur"><option value="">Tous les collaborateurs</option>{p.options.conseillers.map((c) => <option key={c}>{c}</option>)}</select>
        <select className="inv-sel" value={filtres.dossierId} onChange={maj("dossierId")} aria-label="Mission"><option value="">Toutes les missions</option>{ouvertes.map((d) => <option key={d.id} value={d.id}>{d.reference}</option>)}<option value="sans">Hors mission</option></select>
        <select className="inv-sel" value={filtres.clientId} onChange={maj("clientId")} aria-label="Client"><option value="">Tous les clients</option>{clientsAvecActions.map((c) => <option key={c.id} value={c.id}>{nomClient(c)}</option>)}</select>
      </div>
      <div className="crm-ent" style={{ gridTemplateColumns: COL_PLANNING, marginTop: 10 }}>
        <span>Date</span><span>Client</span><span>Mission</span><span>Étape</span><span>Action</span><span>Responsable</span><span>Statut</span>
      </div>
      {groupes.map(([cle, titre, couleur, items]) => (
        <section key={cle}>
          {titreGroupe(titre, couleur, items.length)}
          {items.length === 0 ? <Discret T={T} style={{ padding: "8px 12px" }}>Aucune action.</Discret> : items.map((a) => ligne(a, cle === "enRetard"))}
        </section>
      ))}
      <section>
        {titreGroupe("Sans échéance", T.textSub, p.sansEcheance)}
        {p.sansEcheance === 0 ? <Discret T={T} style={{ padding: "8px 12px" }}>Aucune action.</Discret>
          : voirSans ? p.sansEcheanceListe.map((a) => ligne(a, false))
          : <div style={{ padding: "8px 12px" }}><button className="inv-btn inv-btn-sm" onClick={() => setVoirSans(true)}>Afficher les {p.sansEcheance} actions sans échéance</button></div>}
      </section>
      {p.auDela > 0 && <Discret T={T} style={{ marginTop: 14, padding: "0 12px" }}>{p.auDela} autre{p.auDela > 1 ? "s" : ""} action{p.auDela > 1 ? "s" : ""} au-delà de 30 jours.</Discret>}
    </>
  );
}
