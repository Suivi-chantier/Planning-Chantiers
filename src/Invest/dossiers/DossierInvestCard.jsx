// src/Invest/dossiers/DossierInvestCard.jsx — Carte « Dossier Invest » de la
// fiche client (Chantier 1.1, Tranche 2a).
//
// Représentation principale de l'avancement d'un client : ruban des 11 étapes,
// « Maintenant », anomalies, panneau par étape avec les gestes explicites,
// tâches rangées par étape et journal.
//
// Règles tenues ici (et contrôlées par la base) :
//   - rien ne fait avancer une étape sans geste d'un collaborateur ;
//   - une étape reprise reste « à confirmer » tant que « Confirmer la reprise »
//     n'a pas été cliqué, même si son statut ou sa balle est corrigé ;
//   - le statut du client n'est jamais corrigé ici : une incohérence est signalée ;
//   - aucune écriture dans invest_clients.etape / etape_num.
// Les calculs d'affichage sont dans dossierVue.mjs et transitions.mjs (purs).
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { ETAPES_PARCOURS, STATUTS_ETAPE, STATUTS_AVEC_BALLE, etapeSuivante } from "./parcours";
import {
  gestesDisponibles, preparerGeste, preparerPoint, statutsPoint, gestesRares, ouvertureDepuisGeste,
  BALLES_AVEC_COLLABORATEUR, BALLES_AVEC_TIERS, LIBELLES_QUI_AGIT, LIBELLES_POINT,
  saisieDemarrageSuivante, preparerDemarrageSuivante, messageEchecSuivante,
} from "./transitions";
import {
  choisirDossier, listeDossiers, ruban, maintenant, anomalies, tachesParEtape,
  suggestions, journal, entete, libelleBalle, libelleEcheance, incoherenceStatutClient,
} from "./dossierVue";
import { gestesTache, preparerGesteTache, patchStatutTache, preparerTachesFaites, tachesNonCochees, GESTES_TACHE } from "../crm/tacheEtat";
import { gesteRetourRechercheDisponible, LIBELLE_GESTE_RETOUR_RECHERCHE } from "./retourRecherche";
import RetourRecherche from "./RetourRecherche";
import { gesteSignatureNotaireDisponible, LIBELLE_GESTE_SIGNATURE } from "./signatureNotaire";
import SignatureNotaire from "./SignatureNotaire";

const COULEURS_STATUT = {
  a_venir: "#94a3b8", en_cours: "#2563eb", en_attente: "#d97706", bloquee: "#dc2626",
  terminee: "#16a34a", non_applicable: "#64748b",
};
// « Faire le point » : pseudo-geste du formulaire unique (projet completion-avancement, tâche 1).
const POINT = Object.freeze({ cle: "point", libelle: "Faire le point" });
const TABLE_ABSENTE = (e) => e && (e.code === "42P01" || e.code === "PGRST205");
const aujourdhuiIso = () => new Date().toISOString().slice(0, 10);
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "");
/** Nom du collaborateur qui fait le geste (auteur de la ligne de document), sinon son e-mail. */
const libelleAuteur = (utilisateurs = [], id = "") => { const u = (utilisateurs || []).find((x) => x.id === id); return u ? (u.nom || u.email || "") : ""; };
const dateHeureFr = (ts) => {
  if (!ts) return "";
  const d = new Date(ts);
  return Number.isNaN(d.getTime()) ? String(ts) : d.toLocaleString("fr-FR", { dateStyle: "short", timeStyle: "short" });
};

function Pastille({ couleur, children, titre }) {
  return (
    <span title={titre} style={{ fontSize: 10, fontWeight: 900, color: couleur, background: `${couleur}14`,
      border: `1px solid ${couleur}40`, borderRadius: 999, padding: "2px 7px", whiteSpace: "nowrap" }}>{children}</span>
  );
}

function Encadre({ T, titre, children, style }) {
  return (
    <div style={{ border: `1px solid ${T.border}`, background: T.input, borderRadius: 12, padding: "10px 12px", minWidth: 0, ...style }}>
      {titre && <div style={{ fontSize: 10, color: T.textMuted, fontWeight: 900, textTransform: "uppercase", letterSpacing: .8, marginBottom: 6 }}>{titre}</div>}
      {children}
    </div>
  );
}

export default function DossierInvestCard({ client, T, profil, onDossierChange, version = 0 }) {
  const [etat, setEtat] = useState({ chargement: true, absent: false, erreur: "" });
  const [dossiers, setDossiers] = useState([]);
  const [idChoisi, setIdChoisi] = useState(null);
  const [etapes, setEtapes] = useState([]);
  const [evenements, setEvenements] = useState([]);
  const [controle, setControle] = useState([]);
  const [taches, setTaches] = useState([]);
  const [utilisateurs, setUtilisateurs] = useState([]);
  const [panneau, setPanneau] = useState(null); // clé d'étape ouverte dans le panneau latéral
  const [demarrage, setDemarrage] = useState(null); // formulaire « Démarrer une mission »
  const [message, setMessage] = useState("");
  const aujourdhui = aujourdhuiIso();

  const charger = useCallback(async () => {
    if (!client?.id) return;
    setEtat((e) => ({ ...e, chargement: true, erreur: "" }));
    const [{ data: ds, error: eD }, { data: us }] = await Promise.all([
      supabase.from("invest_dossiers").select("*").eq("client_id", client.id).order("created_at", { ascending: false }),
      supabase.from("utilisateurs").select("id,nom,email,actif"),
    ]);
    setUtilisateurs(us || []);
    if (eD) {
      setEtat({ chargement: false, absent: TABLE_ABSENTE(eD), erreur: TABLE_ABSENTE(eD) ? "" : eD.message });
      setDossiers([]); onDossierChange?.(null);
      return;
    }
    setDossiers(ds || []);
    const d = choisirDossier(ds || [], idChoisi);
    const [rE, rJ, rC, rT] = await Promise.all([
      d ? supabase.from("invest_dossier_etapes").select("*").eq("dossier_id", d.id).is("operation_id", null) : { data: [] },
      // Tri canonique du journal : survenu_le décroissant, puis ordre décroissant.
      d ? supabase.from("invest_dossier_evenements").select("id,ordre,survenu_le,type,resume,auteur_libelle,auteur_type,etape_id")
            .eq("dossier_id", d.id).order("survenu_le", { ascending: false }).order("ordre", { ascending: false }).limit(300) : { data: [] },
      supabase.from("invest_controle_dossiers").select("*").eq("client_id", client.id),
      supabase.from("invest_mission_actions").select("id,action_title,status,due_date,responsable,dossier_id,etape,step_key,step_label")
        .eq("client_id", client.id),
    ]);
    const erreur = [rE.error, rJ.error, rC.error, rT.error].filter(Boolean).map((e) => e.message).join(" · ");
    setEtapes(rE.data || []); setEvenements(rJ.data || []); setControle(rC.data || []); setTaches(rT.data || []);
    setEtat({ chargement: false, absent: false, erreur });
  }, [client?.id, idChoisi, version]);

  useEffect(() => { charger(); }, [charger]);
  useEffect(() => { setIdChoisi(null); setPanneau(null); setDemarrage(null); setMessage(""); }, [client?.id]);

  const dossier = useMemo(() => choisirDossier(dossiers, idChoisi), [dossiers, idChoisi]);
  const vue = useMemo(() => ({
    entete: entete(dossier, utilisateurs),
    liste: listeDossiers(dossiers, dossier),
    ruban: ruban(etapes, utilisateurs),
    maintenant: maintenant(etapes, utilisateurs, aujourdhui),
    anomalies: anomalies(controle, dossier?.id),
    taches: tachesParEtape(taches, dossier?.id),
    suggestions: suggestions(etapes, taches, dossier?.id),
    journal: journal(evenements),
    incoherence: incoherenceStatutClient(client, dossiers),
  }), [dossier, dossiers, etapes, utilisateurs, controle, taches, evenements, client, aujourdhui]);

  // La fiche (parcours mission, tâche collaborateur) a besoin du dossier EN COURS et de son étape courante.
  // Le dossier en cours reste la cible des nouvelles tâches même quand un ancien dossier est consulté.
  const dossierEnCours = useMemo(() => choisirDossier(dossiers.filter((d) => !listeDossiers([d])[0].clos)), [dossiers]);
  useEffect(() => {
    if (etat.chargement) return;
    const afficheEnCours = !!dossier && dossier.id === dossierEnCours?.id;
    onDossierChange?.(dossier ? {
      dossierId: dossier.id, dossierEnCoursId: dossierEnCours?.id ?? null, reference: dossier.reference,
      // Référence du dossier EN COURS (≠ dossier consulté dans l'historique).
      referenceEnCours: dossierEnCours?.reference ?? null,
      etapeCourante: afficheEnCours && !vue.maintenant.aucune ? vue.maintenant.etape : null,
      etapeCouranteLibelle: !vue.maintenant.aucune ? vue.maintenant.libelle : null,
    } : null);
  }, [etat.chargement, dossier?.id, dossierEnCours?.id, vue.maintenant.etape]);

  const monId = utilisateurs.find((u) => String(u.email || "").trim().toLowerCase() === String(profil?.email || "").trim().toLowerCase())?.id || "";

  // ── Rendu ────────────────────────────────────────────────────────────────
  const hd = (
    <div className="inv-card-hd" style={{ justifyContent: "space-between" }}>
      <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>Dossier Invest</span>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {vue.liste.length > 1 && (
          <select className="inv-sel" value={dossier?.id || ""} onChange={(e) => { setIdChoisi(e.target.value); setPanneau(null); }}
            style={{ fontSize: 12, padding: "4px 6px" }} aria-label="Choisir un dossier">
            {vue.liste.map((d) => <option key={d.id} value={d.id}>{d.libelle} — {d.statut}</option>)}
          </select>
        )}
        {!etat.absent && !dossierEnCours && (
          <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => setDemarrage(true)}>
            Démarrer une mission
          </button>
        )}
        <button className="inv-btn inv-btn-sm" onClick={charger} disabled={etat.chargement}>Actualiser</button>
      </div>
    </div>
  );

  if (etat.absent) {
    return <div className="inv-card">{hd}<div className="inv-card-bd" style={{ fontSize: 12, color: T.textMuted }}>
      Les Dossiers Invest ne sont pas encore installés sur cette base : l'avancement ne peut pas être affiché.</div></div>;
  }

  return (
    <div className="inv-card" id="dossier-invest">
      {hd}
      <div className="inv-card-bd" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        {etat.erreur && <div style={{ padding: "8px 10px", borderRadius: 8, background: "#fff1f2", border: "1px solid #fecdd3", color: "#be123c", fontSize: 12 }}>⚠ Lecture incomplète : {etat.erreur}</div>}
        {message && <div style={{ padding: "8px 10px", borderRadius: 8, background: T.accentBg, border: `1px solid ${T.border}`, color: T.text, fontSize: 12 }}>{message}</div>}

        {demarrage && (
          <DemarrerMission T={T} client={client} utilisateurs={utilisateurs} monId={monId} onAnnuler={() => setDemarrage(null)}
            onCree={(id) => { setDemarrage(null); setIdChoisi(id || null); setMessage("Mission démarrée : dossier et 11 étapes créés."); charger(); }} />
        )}

        {etat.chargement && !dossier && <div style={{ fontSize: 12, color: T.textMuted }}>Chargement…</div>}
        {!etat.chargement && !dossier && (
          <div style={{ fontSize: 12.5, color: T.textMuted }}>
            Aucun Dossier Invest pour ce client. L'ancienne étape reste visible dans la synthèse, à titre d'historique.
          </div>
        )}

        {vue.incoherence && <div style={{ padding: "8px 10px", borderRadius: 8, background: "#fffbeb", border: "1px solid #fde68a", color: "#92400e", fontSize: 12 }}>⚠ {vue.incoherence}</div>}
        {vue.anomalies.length > 0 && (
          <Encadre T={T} titre="Points à vérifier">
            <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
              {vue.anomalies.map((a) => (
                <div key={a.type} style={{ fontSize: 12, color: T.text }}>
                  <b>{a.libelle}</b>{a.nombre > 1 ? ` (${a.nombre})` : ""}
                  {a.details.length > 0 && <span style={{ color: T.textMuted }}> — {a.details.slice(0, 3).join(" · ")}{a.details.length > 3 ? " …" : ""}</span>}
                </div>
              ))}
            </div>
          </Encadre>
        )}

        {dossier && (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 12.5, color: T.text }}>
              <b>{vue.entete.reference}</b><span>{vue.entete.libelle}</span>
              <Pastille couleur={vue.entete.clos ? "#64748b" : "#2563eb"}>{vue.entete.statutLibelle}</Pastille>
              <span style={{ color: T.textMuted }}>Conseiller : {vue.entete.conseiller}</span>
              <span style={{ color: vue.entete.lettreAnomalie ? "#d97706" : T.textMuted }}>Lettre de mission : {vue.entete.lettre}</span>
              {vue.entete.clos && vue.entete.motifCloture && <span style={{ color: T.textMuted }}>Motif : {vue.entete.motifCloture}</span>}
            </div>

            <Ruban T={T} ruban={vue.ruban} taches={vue.taches} onOuvrir={setPanneau} />
            <Maintenant T={T} m={vue.maintenant} onOuvrir={setPanneau} />

            {vue.suggestions.length > 0 && !vue.entete.clos && (
              <Encadre T={T} titre="Suggestions (jamais appliquées automatiquement)">
                {vue.suggestions.map((s) => (
                  <div key={s.etape} style={{ fontSize: 12, color: T.text }}>
                    {ETAPES_PARCOURS.find((e) => e.cle === s.etape)?.libelle} : passer en « {STATUTS_ETAPE[s.statut_suggere]} » ? <span style={{ color: T.textMuted }}>{s.raison}</span>
                    {" "}<button className="inv-btn inv-btn-sm" style={{ padding: "1px 6px" }} onClick={() => setPanneau(s.etape)}>Ouvrir l'étape</button>
                  </div>
                ))}
              </Encadre>
            )}

            <Journal T={T} lignes={vue.journal} />
          </>
        )}
      </div>

      {panneau && dossier && (
        <PanneauEtape
          T={T} cle={panneau} dossier={dossier} clos={vue.entete.clos}
          etape={etapes.find((e) => e.etape === panneau)}
          taches={vue.taches[panneau]} utilisateurs={utilisateurs} monId={monId}
          journal={journal(evenements, etapes.find((e) => e.etape === panneau)?.id)}
          aujourdhui={aujourdhui}
          suivante={etapeSuivante(etapes, panneau)} onSuivanteDemarree={setPanneau} lignesDossier={etapes}
          onFermer={() => setPanneau(null)}
          onEnregistre={(txt) => { setMessage(txt); charger(); }}
        />
      )}
    </div>
  );
}

function Ruban({ T, ruban: r, taches, onOuvrir }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(92px,1fr))", gap: 5 }}>
      {r.map((e) => {
        const c = COULEURS_STATUT[e.statut] || "#cbd5e1";
        const ouvertes = taches[e.cle]?.ouvertes.length || 0;
        return (
          <button key={e.cle} onClick={() => e.present && onOuvrir(e.cle)} disabled={!e.present}
            title={`${e.libelle} — ${e.statutLibelle}${e.balle ? ` · balle : ${e.balle}` : ""}`}
            style={{ textAlign: "left", cursor: e.present ? "pointer" : "not-allowed", borderRadius: 10, padding: "6px 7px", minWidth: 0,
              border: `${e.active ? 2 : 1}px solid ${e.active ? c : T.border}`, background: e.active ? `${c}10` : T.input, color: T.text }}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 4, fontSize: 9.5, fontWeight: 900, color: T.textMuted }}>
              <span>#{e.numero}</span>
              {e.aConfirmer && <span style={{ color: "#d97706" }} title="Étape issue de la reprise, à confirmer">à confirmer</span>}
            </div>
            <div style={{ fontSize: 11, fontWeight: 900, lineHeight: 1.2, marginTop: 2 }}>{e.libelle}</div>
            <div style={{ fontSize: 10, fontWeight: 800, color: c, marginTop: 3 }}>{e.statutLibelle}</div>
            {ouvertes > 0 && <div style={{ fontSize: 9.5, color: T.textMuted, marginTop: 2 }}>{ouvertes} tâche{ouvertes > 1 ? "s" : ""} ouverte{ouvertes > 1 ? "s" : ""}</div>}
          </button>
        );
      })}
    </div>
  );
}

function Maintenant({ T, m, onOuvrir }) {
  if (m.aucune) {
    return <Encadre T={T} titre="Maintenant"><div style={{ fontSize: 12.5, color: T.textMuted }}>Aucune étape active : personne n'a la balle.</div></Encadre>;
  }
  return (
    <Encadre T={T} titre="Maintenant">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(170px,1fr))", gap: 8, fontSize: 12.5, color: T.text }}>
        <div><div style={{ color: T.textMuted, fontSize: 11 }}>Étape</div>
          <button className="inv-btn inv-btn-sm" onClick={() => onOuvrir(m.etape)} style={{ fontWeight: 900 }}>{m.libelle} · {m.statutLibelle}</button></div>
        <div><div style={{ color: T.textMuted, fontSize: 11 }}>Balle</div><b>{m.balle || "personne"}</b></div>
        <div><div style={{ color: T.textMuted, fontSize: 11 }}>Prochaine action</div>{m.prochaineAction || <span style={{ color: T.textMuted }}>non renseignée</span>}</div>
        <div><div style={{ color: T.textMuted, fontSize: 11 }}>Échéance</div>
          <span style={{ color: m.echeance.depassee ? "#dc2626" : T.text, fontWeight: m.echeance.depassee ? 900 : 400 }}>{m.echeance.texte}{m.echeance.depassee ? " (dépassée)" : ""}</span></div>
      </div>
      {m.blocage && (
        <div style={{ marginTop: 8, fontSize: 12, color: "#b91c1c" }}>
          Bloquée{m.blocage.depuis ? ` depuis le ${dateFr(m.blocage.depuis)}` : ""} : {m.blocage.motif || "motif non renseigné"}
        </div>
      )}
      {m.actives.length > 1 && (
        <div style={{ marginTop: 8, fontSize: 12, color: T.text }}>
          <span style={{ color: T.textMuted }}>Étapes actives ({m.actives.length}) : </span>
          {m.actives.map((a, i) => (
            <span key={a.etape}>{i > 0 && " · "}
              <a href="#dossier-invest" onClick={(ev) => { ev.preventDefault(); onOuvrir(a.etape); }} style={{ color: T.accent }}>{a.libelle}</a>
              {" "}({STATUTS_ETAPE[a.statut]}{a.balle ? `, ${a.balle}` : ""})</span>
          ))}
        </div>
      )}
    </Encadre>
  );
}

function Journal({ T, lignes, titre = "Journal du dossier", max = 12 }) {
  const [tout, setTout] = useState(false);
  const visibles = tout ? lignes : lignes.slice(0, max);
  return (
    <Encadre T={T} titre={titre}>
      {lignes.length === 0 && <div style={{ fontSize: 12, color: T.textMuted }}>Aucun événement.</div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {visibles.map((l) => (
          <div key={l.id} style={{ fontSize: 12, color: T.text, display: "flex", gap: 8 }}>
            <span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{dateHeureFr(l.quand)}</span>
            <span style={{ flex: 1, minWidth: 0 }}>{l.resume}</span>
            <span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{l.auteur}</span>
          </div>
        ))}
      </div>
      {lignes.length > max && (
        <button className="inv-btn inv-btn-sm" style={{ marginTop: 6 }} onClick={() => setTout((v) => !v)}>
          {tout ? "Réduire" : `Voir les ${lignes.length} événements`}
        </button>
      )}
    </Encadre>
  );
}

// Formulaire « Démarrer une mission » : invest_ouvrir_dossier (Tranche 1).
// Partagé par cette carte et la fiche Dossier (FicheDossier.jsx).
export function DemarrerMission({ T, client, utilisateurs = [], monId = "", onCree, onAnnuler }) {
  const [saisie, setSaisie] = useState({ libelle: `Dossier Invest ${new Date().toISOString().slice(0, 4)}`, conseiller_id: monId });
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  const creer = async () => {
    setEnCours(true); setErreur("");
    const { data, error } = await supabase.rpc("invest_ouvrir_dossier", {
      p_client_id: client.id, p_options: { libelle: saisie.libelle || "", conseiller_id: saisie.conseiller_id || null },
    });
    setEnCours(false);
    if (error) { setErreur(`Mission non démarrée : ${error.message}`); return; }
    onCree?.(data);
  };
  return (
    <Encadre T={T} titre="Démarrer une mission">
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(200px,1fr))", gap: 8 }}>
        <input className="inv-inp" value={saisie.libelle} onChange={(e) => setSaisie((p) => ({ ...p, libelle: e.target.value }))} placeholder="Libellé du dossier" />
        <select className="inv-sel" value={saisie.conseiller_id || ""} onChange={(e) => setSaisie((p) => ({ ...p, conseiller_id: e.target.value }))}>
          <option value="">Conseiller : aucun</option>
          {utilisateurs.filter((u) => u.actif).map((u) => <option key={u.id} value={u.id}>{u.nom || u.email}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 11, color: T.textMuted, marginTop: 6 }}>
        Crée le dossier et ses 11 étapes en une seule fois. « Signature » démarre avec la balle au conseiller ; les autres étapes restent « à venir ».
        {String(client?.statut || "").toLowerCase() === "prospect" && " Le client passera de « Prospect » à « Actif »."}
      </div>
      {erreur && <div style={{ fontSize: 12, color: "#be123c", marginTop: 6 }}>{erreur}</div>}
      <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={creer} disabled={enCours}>Créer le dossier</button>
        <button className="inv-btn inv-btn-sm" onClick={onAnnuler} disabled={enCours}>Annuler</button>
      </div>
    </Encadre>
  );
}

// Panneau latéral d'une étape (gestes, tâches, journal) : partagé avec la fiche Dossier.
// `extra` (facultatif) : bloc ajouté sous les faits de l'étape par l'appelant (le CRM y met l'édition des dates).
// `enLigne` (projet simplification-crm, tâche 6) : le même contenu — mêmes gestes, mêmes écritures, mêmes droits —
// affiché dans l'étape dépliée sous le chemin de la mission, sans l'enveloppe du panneau latéral (ni voile, ni titre :
// la sous-section porte déjà le nom de l'étape et son bouton « Fermer »).
// `gesteInitial` (facultatif, { geste, n }) : geste à ouvrir d'emblée, formulaire en évidence (projet simplification-crm, tâche 7 :
// « Définir la prochaine action » ouvre l'étape sur place avec son formulaire). Sans lui, rien ne change (CRM, autres entrées).
// `suivante` (projet completion-avancement, tâche 3) : résultat de etapeSuivante(lignes du dossier, cle), calculé par l'appelant
// avec les lignes qu'il a déjà (aucune lecture ici). « Terminée » propose alors, par une case décochée, de démarrer cette étape.
// `onSuivanteDemarree(cle)` (facultatif) : l'appelant ouvre l'étape suivante après un démarrage réussi.
// `lignesDossier` (facultatif, projet issue-projet-client, tâche 2) : lignes d'étapes du dossier si l'appelant les a.
// Le geste « Le projet ne se fait pas → retour à la recherche » (Autres actions des étapes après la Recherche) n'est
// alors proposé que si la Recherche existe ; sans elles, il le vérifie à l'ouverture (RetourRecherche lit le dossier).
export function PanneauEtape({ T, cle, dossier, clos, etape, taches, utilisateurs, monId, journal: lignes, aujourdhui, onFermer, onEnregistre, extra = null, enLigne = false, gesteInitial = null, suivante = null, onSuivanteDemarree = null, lignesDossier = null }) {
  const ref = ETAPES_PARCOURS.find((e) => e.cle === cle);
  // Projet completion-avancement, tâche 1 : un seul formulaire « Faire le point » (geste = POINT) ;
  // les gestes rares (Non applicable, Rouvrir, Confirmer la reprise) restent derrière « Autres actions ».
  const [geste, setGeste] = useState(null);
  const [saisie, setSaisie] = useState({});
  const [erreurs, setErreurs] = useState([]);
  const [enCours, setEnCours] = useState(false);
  const [tachesAFermer, setTachesAFermer] = useState(null); // choix explicite au moment de « Terminer »
  const [autres, setAutres] = useState(false); // « Autres actions » dépliées
  const [focus, setFocus] = useState(null); // champ mis en avant à l'ouverture (demande de la mission)
  const [ouvertures, setOuvertures] = useState(0); // remonte le formulaire à chaque ouverture (focus)
  // Tâche 2 : tâches cochables sur place. `cochees` = « Ce qui a été fait » dans « Faire le point ».
  const [cochees, setCochees] = useState([]);
  const [tacheOccupee, setTacheOccupee] = useState(null); // id de la tâche en cours d'écriture
  const [erreursTache, setErreursTache] = useState({}); // refus de la base, affiché près de la tâche
  const [alerteTaches, setAlerteTaches] = useState(""); // écriture à moitié faite (étape enregistrée, tâches non)
  // Tâche 3 : « Et ensuite ? » — démarrer l'étape suivante. Case DÉCOCHÉE par défaut : rien n'avance sans choix explicite.
  const [demarrerSuivante, setDemarrerSuivante] = useState(false);
  const [saisieSuivante, setSaisieSuivante] = useState({});
  const [alerteSuivante, setAlerteSuivante] = useState(""); // étape terminée, suivante non démarrée
  // Tâche 2 (issue-projet-client) : « Le projet ne se fait pas → retour à la recherche ».
  const [retour, setRetour] = useState(false);
  const [alerteRetour, setAlerteRetour] = useState(""); // écriture à moitié faite, dite précisément
  // Tâche 3 (issue-projet-client) : « Signature chez le notaire » (étapes d'achat).
  const [signature, setSignature] = useState(false);
  const [alerteSignature, setAlerteSignature] = useState(""); // écriture à moitié faite, dite précisément
  const saisieDepart = (statut) => ({
    statut,
    balle: etape.balle || "profero",
    balle_utilisateur_id: etape.balle_utilisateur_id || (etape.balle ? "" : monId),
    balle_tiers_libelle: etape.balle_tiers_libelle || "",
    prochaine_action: etape.prochaine_action || "", prochaine_action_id: etape.prochaine_action_id || "",
    echeance: etape.echeance ? String(etape.echeance).slice(0, 10) : "", motif: "", note: "",
  });
  const ouvrirPoint = (statut = etape.statut, champ = null) => {
    setRetour(false); setSignature(false); setErreurs([]); setGeste(POINT); setFocus(champ); setOuvertures((n) => n + 1);
    setTachesAFermer("laisser"); setSaisie(saisieDepart(statut)); setCochees([]); setAlerteTaches("");
    setDemarrerSuivante(false); setSaisieSuivante(saisieDemarrageSuivante(suivante?.ligne, monId)); setAlerteSuivante("");
  };
  // Un geste rare ouvre son formulaire ; tout autre geste (demande de la mission) ouvre « Faire le point ».
  const ouvrirGeste = (g) => {
    const o = ouvertureDepuisGeste(etape, g.cle);
    if (o?.mode === "point") { ouvrirPoint(o.statut, o.focus); return; }
    setRetour(false); setSignature(false); setErreurs([]); setGeste(g); setFocus(null); setTachesAFermer(null);
    setSaisie(saisieDepart(etape.statut));
  };
  useEffect(() => { setGeste(null); setSaisie({}); setErreurs([]); setTachesAFermer(null); setFocus(null);
    setCochees([]); setErreursTache({}); setAlerteTaches(""); setTacheOccupee(null);
    setDemarrerSuivante(false); setSaisieSuivante({}); setAlerteSuivante(""); setRetour(false); setAlerteRetour("");
    setSignature(false); setAlerteSignature("");
    setAutres(["terminee", "non_applicable"].includes(etape?.statut)); }, [cle, etape?.id]);
  // Geste demandé à l'ouverture : seulement s'il est permis pour cette étape (mêmes règles que les boutons ci-dessous).
  useEffect(() => {
    if (!etape || clos || !gesteInitial?.geste) return;
    const g = gestesDisponibles(etape).find((x) => x.cle === gesteInitial.geste);
    if (g) ouvrirGeste(g);
  }, [gesteInitial?.n, etape?.id]);
  if (!etape) return null;

  const choixStatut = clos ? [] : statutsPoint(etape);
  const rares = clos ? [] : gestesRares(etape);
  const retourPossible = gesteRetourRechercheDisponible(cle, { clos, lignes: lignesDossier });
  const signaturePossible = gesteSignatureNotaireDisponible(cle, { clos, lignes: lignesDossier });
  const maj = (k, v) => setSaisie((p) => ({ ...p, [k]: v }));
  const estPoint = geste?.cle === POINT.cle;

  // UNE seule écriture : le patch du point (preparerPoint) ou celui du geste rare (preparerGeste).
  const valider = async () => {
    let patch; let errs; let cleStatut = geste.cle;
    if (estPoint) ({ patch, erreurs: errs, geste: cleStatut } = preparerPoint(etape, saisie, aujourdhui));
    else ({ patch, erreurs: errs } = preparerGeste(etape, geste.cle, saisie, aujourdhui));
    if (errs.length) { setErreurs(errs); return; }
    // Étape suivante : préparée AVANT toute écriture (une saisie incomplète n'écrit rien du tout).
    const avecSuivante = estPoint && cleStatut === "terminer" && demarrerSuivante && !!suivante?.ligne;
    let patchSuivante = null;
    if (avecSuivante) {
      const rs = preparerDemarrageSuivante(suivante.ligne, saisieSuivante, aujourdhui);
      if (rs.erreurs.length) { setErreurs(rs.erreurs); return; }
      patchSuivante = rs.patch;
    }
    setEnCours(true);
    const { data, error } = await supabase.from("invest_dossier_etapes").update(patch).eq("id", etape.id).select("id");
    if (error || !data?.length) {
      setEnCours(false);
      setErreurs([error ? error.message : "Modification refusée (droits insuffisants ou étape introuvable)."]);
      return;
    }
    let complement = "";
    let alerte = "";
    // « Ce qui a été fait » : SECONDE écriture, après celle de l'étape (déjà enregistrée à ce stade).
    if (estPoint && cochees.length) {
      const faites = preparerTachesFaites(taches.ouvertes, cochees, new Date().toISOString());
      if (faites.erreur) alerte = `Étape enregistrée, mais les tâches cochées n'ont pas été passées « faites » : ${faites.erreur}`;
      else if (faites.ids.length) {
        const { data: dF, error: eF } = await supabase.from("invest_mission_actions").update(faites.patch).in("id", faites.ids).select("id");
        const nF = dF?.length ?? 0;
        if (eF || nF < faites.ids.length) {
          alerte = eF
            ? `Étape enregistrée, mais les ${faites.ids.length} tâche(s) cochée(s) n'ont pas pu être passées « faites » (${eF.message}).`
            : `Étape enregistrée, mais ${faites.ids.length - nF} des ${faites.ids.length} tâche(s) cochée(s) n'ont pas pu être passées « faites » (modification refusée : droits insuffisants ou tâche introuvable).`;
        } else complement += ` ${nF} tâche(s) passée(s) « faite ».`;
      }
    }
    if (cleStatut === "terminer" && tachesAFermer === "non_concerne" && taches.ouvertes.length) {
      // Seules les tâches NON cochées passent « non concerné » (même règle de dates que la mission complète).
      const ids = tachesNonCochees(taches.ouvertes, estPoint ? cochees : []).map((t) => t.id);
      if (ids.length) {
        const patchNC = patchStatutTache("a_faire", GESTES_TACHE.non_concerne.statut, new Date().toISOString());
        const { error: eT } = await supabase.from("invest_mission_actions").update(patchNC).in("id", ids);
        if (eT) alerte = `${alerte ? `${alerte} ` : ""}Étape enregistrée, mais les tâches ouvertes n'ont pas pu être passées « non concerné » (${eT.message}).`;
        else complement += ` ${ids.length} tâche(s) ouverte(s) passée(s) « non concerné ».`;
      }
    }
    if (alerte) complement += ` Attention : ${alerte}`;
    // « Et ensuite ? » : TROISIÈME écriture, distincte, sur la ligne de l'étape suivante (patch du geste « demarrer »).
    // Refus (erreur ou 0 ligne) : l'étape courante reste terminée, et c'est dit clairement.
    let echecSuivante = "";
    let suivanteDemarree = false;
    if (avecSuivante) {
      const { data: dS, error: eS } = await supabase.from("invest_dossier_etapes").update(patchSuivante).eq("id", suivante.ligne.id).select("id");
      if (eS || !dS?.length) {
        echecSuivante = messageEchecSuivante(cle, suivante.cle, eS ? eS.message : "modification refusée (droits insuffisants ou étape introuvable)");
        complement += ` Attention : ${echecSuivante}`;
      } else {
        suivanteDemarree = true;
        complement += ` Étape ${suivante.numero}. ${suivante.libelle} démarrée.`;
      }
    }
    setAlerteTaches(alerte); setAlerteSuivante(echecSuivante);
    setEnCours(false); setGeste(null); setCochees([]); setDemarrerSuivante(false);
    onEnregistre(estPoint
      ? `${ref.libelle} : point enregistré (${LIBELLES_POINT[patch.statut ?? etape.statut] ?? STATUTS_ETAPE[etape.statut]}).${complement}`
      : `${ref.libelle} : « ${geste.libelle} » enregistré.${complement}`);
    if (suivanteDemarree) onSuivanteDemarree?.(suivante.cle);
  };

  // Tâche cochée sur place : UNE écriture dans invest_mission_actions (patch de tacheEtat.mjs), jamais de suppression.
  // Refus de la base (erreur ou 0 ligne) affiché près de la tâche ; sinon rechargement par l'appelant (onEnregistre).
  const ecrireTache = async (t, cleGeste) => {
    const { patch, erreur } = preparerGesteTache(t, cleGeste, new Date().toISOString());
    if (erreur) { setErreursTache((p) => ({ ...p, [t.id]: erreur })); return; }
    setTacheOccupee(t.id); setErreursTache((p) => ({ ...p, [t.id]: "" }));
    const { data, error } = await supabase.from("invest_mission_actions").update(patch).eq("id", t.id).select("id");
    setTacheOccupee(null);
    if (error || !data?.length) {
      setErreursTache((p) => ({ ...p, [t.id]: error ? error.message : "Modification refusée (droits insuffisants ou tâche introuvable)." }));
      return;
    }
    onEnregistre(`${ref.libelle} : tâche « ${t.action_title} » ${GESTES_TACHE[cleGeste].message}.`);
  };
  const basculerCochee = (id) => setCochees((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  const exige = geste?.exige || [];
  const champBalle = exige.includes("balle");
  const champMotif = exige.includes("motif");
  const libelleMotif = geste?.cle === "non_applicable" ? "Pourquoi l'étape ne s'applique pas *"
    : geste?.cle === "rouvrir" ? "Motif de la réouverture *" : "Commentaire (facultatif)";
  // « Faire le point » : ce que le statut choisi demande.
  const cibleStatut = estPoint ? (saisie.statut || etape.statut) : null;
  const gesteCible = estPoint ? (choixStatut.find((c) => c.statut === cibleStatut)?.geste ?? null) : null;
  const quiAgit = estPoint && STATUTS_AVEC_BALLE.includes(cibleStatut);
  const libelleNote = gesteCible === "bloquer" ? "Motif du blocage *" : "Note (facultative, ajoutée au commentaire)";
  // Formulaire souligné en doré quand il a été ouvert par une demande de la mission (`gesteInitial`).
  const demande = !clos && gesteInitial?.geste ? ouvertureDepuisGeste(etape, gesteInitial.geste) : null;
  const surligne = !!demande && (demande.mode === "point" ? estPoint : geste?.cle === demande.cle);

  const echeance = libelleEcheance(etape.echeance, aujourdhui);
  // Même composant « Qui doit agir ? » pour l'étape et pour l'étape suivante (`s` = saisie, `m` = mise à jour).
  const quiAgitPour = (s, m, avecFocus = true) => (
    <>
      <select className="inv-sel" value={s.balle} onChange={(e) => m("balle", e.target.value)} aria-label="Qui doit agir ?" autoFocus={avecFocus && focus === "balle"}>
        {Object.entries(LIBELLES_QUI_AGIT).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
      {BALLES_AVEC_COLLABORATEUR.includes(s.balle) && (
        <select className="inv-sel" value={s.balle_utilisateur_id || ""} onChange={(e) => m("balle_utilisateur_id", e.target.value)} aria-label="Collaborateur">
          <option value="">Collaborateur : non précisé</option>
          {utilisateurs.filter((u) => u.actif || u.id === s.balle_utilisateur_id).map((u) => <option key={u.id} value={u.id}>{u.nom || u.email}</option>)}
        </select>
      )}
      {BALLES_AVEC_TIERS.includes(s.balle) && (
        <input className="inv-inp" value={s.balle_tiers_libelle} onChange={(e) => m("balle_tiers_libelle", e.target.value)} placeholder="Nom (banque, étude, interlocuteur…)" />
      )}
    </>
  );
  const blocQuiAgit = quiAgitPour(saisie, maj);
  const majSuivante = (k, v) => setSaisieSuivante((p) => ({ ...p, [k]: v }));
  const restantes = tachesNonCochees(taches.ouvertes, estPoint ? cochees : []);
  const choixTaches = restantes.length > 0 && (
    <div style={{ fontSize: 12, border: "1px solid #fde68a", background: "#fffbeb", borderRadius: 8, padding: 8 }}>
      <div style={{ fontWeight: 800, marginBottom: 4 }}>{restantes.length} tâche(s) encore ouverte(s) dans cette étape{cochees.length ? " (non cochée(s) ci-dessus)" : ""} :</div>
      <ul style={{ margin: "0 0 6px 16px", padding: 0 }}>{restantes.slice(0, 8).map((t) => <li key={t.id}>{t.action_title}</li>)}</ul>
      <label style={{ display: "block" }}><input type="radio" checked={tachesAFermer === "laisser"} onChange={() => setTachesAFermer("laisser")} /> Les laisser ouvertes</label>
      <label style={{ display: "block" }}><input type="radio" checked={tachesAFermer === "non_concerne"} onChange={() => setTachesAFermer("non_concerne")} /> Les passer « non concerné » (aucune suppression)</label>
    </div>
  );
  const etiquette = (txt) => <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{txt}</div>;
  // « Et ensuite ? » : seulement quand l'étape est déclarée « Terminée » et que l'appelant a fourni la suivante.
  const etEnsuite = gesteCible === "terminer" && suivante && (
    <div data-et-ensuite="oui" style={{ fontSize: 12.5, border: `1px solid ${T.border}`, background: T.input, borderRadius: 8, padding: 8, display: "flex", flexDirection: "column", gap: 6 }}>
      {etiquette("Et ensuite ?")}
      {suivante.ligne ? (
        <>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="checkbox" data-demarrer-suivante="oui" checked={demarrerSuivante} onChange={(e) => setDemarrerSuivante(e.target.checked)} disabled={enCours} />
            Démarrer l'étape suivante : {suivante.numero}. {suivante.libelle}
          </label>
          {demarrerSuivante && (
            <>
              {etiquette(`Qui doit agir sur « ${suivante.libelle} » ?`)}
              {quiAgitPour(saisieSuivante, majSuivante, false)}
              {etiquette("Prochaine action")}
              <input className="inv-inp" value={saisieSuivante.prochaine_action || ""} onChange={(e) => majSuivante("prochaine_action", e.target.value)} placeholder="Prochaine action (vide = aucune)" aria-label={`Prochaine action de « ${suivante.libelle} »`} />
              {etiquette("Pour quand ?")}
              <input className="inv-inp" type="date" value={saisieSuivante.echeance || ""} onChange={(e) => majSuivante("echeance", e.target.value)} aria-label={`Pour quand ? « ${suivante.libelle} » (vide = aucune échéance)`} />
              <div style={{ fontSize: 11, color: T.textMuted }}>Enregistrée après l'étape terminée et les tâches, par une écriture séparée.</div>
            </>
          )}
        </>
      ) : <div data-sans-suivante="oui" style={{ color: T.textMuted }}>{suivante.raison} Aucune étape suivante à démarrer.</div>}
    </div>
  );
  const piedFormulaire = (
    <>
      {erreurs.length > 0 && <div style={{ fontSize: 12, color: "#be123c" }}>{erreurs.join(" ")}</div>}
      <div style={{ display: "flex", gap: 6 }}>
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={valider} disabled={enCours}>Enregistrer</button>
        <button className="inv-btn inv-btn-sm" onClick={() => setGeste(null)} disabled={enCours}>Annuler</button>
      </div>
    </>
  );
  const contenu = (
      <>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <Pastille couleur={COULEURS_STATUT[etape.statut]}>{STATUTS_ETAPE[etape.statut]}</Pastille>
          {etape.reprise_a_confirmer && <Pastille couleur="#d97706" titre="Statut et « qui doit agir » viennent de la reprise des anciennes données">Reprise à confirmer</Pastille>}
          {clos && <Pastille couleur="#64748b">Dossier clos : lecture seule</Pastille>}
        </div>

        <Encadre T={T}>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 6, fontSize: 12.5, overflowWrap: "anywhere" }}>
            <div><span style={{ color: T.textMuted }}>Qui doit agir : </span><b>{libelleBalle(etape, utilisateurs) || "personne"}</b></div>
            <div><span style={{ color: T.textMuted }}>Échéance : </span><span style={echeance.depassee ? { color: "#b91c1c", fontWeight: 800 } : undefined}>{echeance.texte}{echeance.depassee ? " · en retard" : ""}</span></div>
            <div style={{ gridColumn: "1 / -1" }}><span style={{ color: T.textMuted }}>Prochaine action : </span>{etape.prochaine_action || "non renseignée"}</div>
            <div><span style={{ color: T.textMuted }}>Début : </span>{dateFr(etape.date_debut) || "non renseigné"}</div>
            <div><span style={{ color: T.textMuted }}>Fin : </span>{dateFr(etape.date_fin) || "—"}</div>
            {etape.statut === "bloquee" && <div style={{ gridColumn: "1 / -1", color: "#b91c1c" }}>Blocage : {etape.blocage_motif}{etape.bloquee_depuis ? ` (depuis le ${dateFr(etape.bloquee_depuis)})` : ""}</div>}
            {etape.commentaire && <div style={{ gridColumn: "1 / -1", whiteSpace: "pre-wrap", color: T.textMuted }}>{etape.commentaire}</div>}
          </div>
        </Encadre>

        {extra}

        {(choixStatut.length > 0 || rares.length > 0 || retourPossible || signaturePossible) && (
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap", alignItems: "center" }}>
            {choixStatut.length > 0 && <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => ouvrirPoint()} disabled={enCours}>Faire le point</button>}
            {(rares.length > 0 || retourPossible || signaturePossible) && <button className="inv-btn inv-btn-sm" style={{ fontSize: 11 }} aria-expanded={autres} onClick={() => setAutres((v) => !v)} disabled={enCours}>Autres actions {autres ? "▴" : "▾"}</button>}
            {autres && rares.map((g) => (
              <button key={g.cle} className={`inv-btn inv-btn-sm${geste?.cle === g.cle ? " inv-btn-blue" : ""}`} onClick={() => ouvrirGeste(g)} disabled={enCours}>{g.libelle}</button>
            ))}
            {autres && retourPossible && (
              <button data-geste-retour-recherche="oui" className="inv-btn inv-btn-sm" style={{ color: "#b91c1c", maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }}
                onClick={() => { setGeste(null); setErreurs([]); setAlerteRetour(""); setSignature(false); setRetour(true); }} disabled={enCours || retour}>{LIBELLE_GESTE_RETOUR_RECHERCHE}</button>
            )}
            {autres && signaturePossible && (
              <button data-geste-signature-notaire="oui" className="inv-btn inv-btn-sm" style={{ color: "#15803d", maxWidth: "100%", whiteSpace: "normal", textAlign: "left" }}
                onClick={() => { setGeste(null); setErreurs([]); setAlerteSignature(""); setRetour(false); setSignature(true); }} disabled={enCours || signature}>{LIBELLE_GESTE_SIGNATURE}</button>
            )}
          </div>
        )}

        {alerteRetour && <div data-alerte-retour="oui" role="alert" style={{ fontSize: 12.5, color: "#be123c", fontWeight: 700, border: "1px solid #fecdd3", background: "#fff1f2", borderRadius: 8, padding: "8px 10px", overflowWrap: "anywhere" }}>{alerteRetour}</div>}
        {retour && retourPossible && (
          <RetourRecherche T={T} dossierId={etape.dossier_id || dossier.id} monId={monId} aujourdhui={aujourdhui}
            onAnnuler={() => setRetour(false)}
            onTermine={({ ok, message: txt }) => { setRetour(false); setAlerteRetour(ok ? "" : txt); onEnregistre(txt); }} />
        )}

        {alerteSignature && <div data-alerte-signature="oui" role="alert" style={{ fontSize: 12.5, color: "#be123c", fontWeight: 700, border: "1px solid #fecdd3", background: "#fff1f2", borderRadius: 8, padding: "8px 10px", overflowWrap: "anywhere" }}>{alerteSignature}</div>}
        {signature && signaturePossible && (
          <SignatureNotaire T={T} dossierId={etape.dossier_id || dossier.id} monId={monId} auteur={libelleAuteur(utilisateurs, monId)} aujourdhui={aujourdhui}
            onAnnuler={() => setSignature(false)}
            onTermine={({ ok, message: txt }) => { setSignature(false); setAlerteSignature(ok ? "" : txt); onEnregistre(txt); }} />
        )}

        {alerteSuivante && <div data-alerte-suivante="oui" role="alert" style={{ fontSize: 12.5, color: "#be123c", fontWeight: 700, border: "1px solid #fecdd3", background: "#fff1f2", borderRadius: 8, padding: "8px 10px" }}>{alerteSuivante}</div>}

        {estPoint && (
          <Encadre key={`point-${ouvertures}`} T={T} titre="Faire le point" style={surligne ? { border: "2px solid #d6a84c" } : undefined}>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {etiquette("Où en est l'étape ?")}
              <div role="radiogroup" aria-label="Où en est l'étape ?" style={{ display: "flex", gap: 10, flexWrap: "wrap", fontSize: 12.5 }}>
                {choixStatut.map((c) => (
                  <label key={c.statut} style={{ display: "flex", gap: 4, alignItems: "center" }}>
                    <input type="radio" name={`point-statut-${etape.id}`} checked={cibleStatut === c.statut} onChange={() => maj("statut", c.statut)} />
                    {c.libelle}{c.statut === etape.statut ? " (actuel)" : ""}
                  </label>
                ))}
              </div>
              {quiAgit && <>{etiquette("Qui doit agir ?")}{blocQuiAgit}</>}
              {etiquette("Prochaine action")}
              <input className="inv-inp" value={saisie.prochaine_action} onChange={(e) => maj("prochaine_action", e.target.value)} placeholder="Prochaine action (vide = aucune)" autoFocus={focus === "prochaine_action"} />
              {taches.ouvertes.length > 0 && (
                <select className="inv-sel" value={saisie.prochaine_action_id} onChange={(e) => {
                  const t = taches.ouvertes.find((x) => x.id === e.target.value);
                  setSaisie((p) => ({ ...p, prochaine_action_id: e.target.value, prochaine_action: t ? t.action_title : p.prochaine_action }));
                }}>
                  <option value="">Lier à une tâche de l'étape : aucune</option>
                  {taches.ouvertes.map((t) => <option key={t.id} value={t.id}>{t.action_title}</option>)}
                </select>
              )}
              {etiquette("Pour quand ?")}
              <input className="inv-inp" type="date" value={saisie.echeance} onChange={(e) => maj("echeance", e.target.value)} aria-label="Pour quand ? (vide = aucune échéance)" autoFocus={focus === "echeance"} />
              {etiquette(gesteCible === "bloquer" ? "Motif du blocage" : "Note")}
              <textarea className="inv-textarea" rows={2} value={saisie.note} onChange={(e) => maj("note", e.target.value)} placeholder={libelleNote} aria-label={libelleNote} autoFocus={focus === "note"} />
              {taches.ouvertes.length > 0 && (
                <div data-point-taches="oui">
                  {etiquette("Ce qui a été fait")}
                  {taches.ouvertes.map((t) => (
                    <label key={t.id} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12.5 }}>
                      <input type="checkbox" checked={cochees.includes(t.id)} onChange={() => basculerCochee(t.id)} disabled={enCours} />
                      {t.action_title}
                    </label>
                  ))}
                  <div style={{ fontSize: 11, color: T.textMuted }}>Les tâches cochées passent « faites » à l'enregistrement, après l'étape.</div>
                </div>
              )}
              {gesteCible === "terminer" && choixTaches}
              {etEnsuite}
              {piedFormulaire}
            </div>
          </Encadre>
        )}

        {geste && !estPoint && (
          <Encadre T={T} titre={geste.libelle} style={surligne ? { border: "2px solid #d6a84c" } : undefined}>
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {geste.cle === "confirmer_reprise" && (
                <div style={{ fontSize: 12 }}>Je confirme que le statut « {STATUTS_ETAPE[etape.statut]} »{etape.balle ? ` et « qui doit agir » (${libelleBalle(etape, utilisateurs)})` : ""} de cette étape sont justes. Seul ce geste retire la mention « à confirmer ».</div>
              )}
              {champBalle && <>{etiquette("Qui doit agir ?")}{blocQuiAgit}</>}
              {champMotif && (
                <textarea className="inv-textarea" rows={2} value={saisie.motif} onChange={(e) => maj("motif", e.target.value)} placeholder={libelleMotif} aria-label={libelleMotif} />
              )}
              {piedFormulaire}
            </div>
          </Encadre>
        )}

        <Encadre T={T} titre={`Tâches de l'étape (${taches.ouvertes.length} ouverte${taches.ouvertes.length > 1 ? "s" : ""})`}>
          {alerteTaches && <div data-alerte-taches="oui" style={{ fontSize: 12, color: "#be123c", fontWeight: 700, marginBottom: 6 }}>{alerteTaches}</div>}
          {taches.ouvertes.length + taches.faites.length + taches.autres.length === 0 && <div style={{ fontSize: 12, color: T.textMuted }}>Aucune tâche rangée dans cette étape.</div>}
          {[["ouvertes", "À faire"], ["faites", "Faites"], ["autres", "Autres (non concerné…)"]].map(([k, titre]) => taches[k].length > 0 && (
            <div key={k} style={{ marginBottom: 6 }}>
              <div style={{ fontSize: 11, color: T.textMuted, fontWeight: 800 }}>{titre}</div>
              {taches[k].map((t) => {
                // Dossier clos : lecture seule, aucune case ni bouton.
                const gestes = clos ? [] : gestesTache(t);
                const occupee = tacheOccupee === t.id;
                const caseFaite = gestes.find((g) => g.cle === "faite") || (t.status === "fait" && gestes.find((g) => g.cle === "rouvrir"));
                return (
                  <div key={t.id} data-tache={t.id} style={{ fontSize: 12, padding: "2px 0" }}>
                    <div style={{ display: "flex", gap: 6, justifyContent: "space-between", alignItems: "center" }}>
                      {caseFaite ? (
                        <label style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
                          <input type="checkbox" checked={t.status === "fait"} disabled={occupee || tacheOccupee !== null}
                            aria-label={t.status === "fait" ? `Rouvrir « ${t.action_title} »` : `Marquer « ${t.action_title} » faite`}
                            onChange={() => ecrireTache(t, caseFaite.cle)} />
                          <span style={t.status === "fait" ? { textDecoration: "line-through", color: T.textMuted } : undefined}>{t.action_title}</span>
                        </label>
                      ) : <span>{t.action_title}</span>}
                      <span style={{ display: "flex", gap: 6, alignItems: "center", color: T.textMuted, whiteSpace: "nowrap" }}>
                        {t.responsable || "—"}{t.due_date ? ` · ${dateFr(t.due_date)}` : ""}
                        {gestes.some((g) => g.cle === "non_concerne") && (
                          <button className="inv-btn inv-btn-sm" style={{ fontSize: 10.5, padding: "2px 6px" }} disabled={tacheOccupee !== null} onClick={() => ecrireTache(t, "non_concerne")}>Non concerné</button>
                        )}
                        {t.status === "non_concerne" && gestes.some((g) => g.cle === "rouvrir") && (
                          <button className="inv-btn inv-btn-sm" style={{ fontSize: 10.5, padding: "2px 6px" }} disabled={tacheOccupee !== null} onClick={() => ecrireTache(t, "rouvrir")}>Rouvrir</button>
                        )}
                      </span>
                    </div>
                    {erreursTache[t.id] && <div style={{ fontSize: 11.5, color: "#be123c" }}>{erreursTache[t.id]}</div>}
                  </div>
                );
              })}
            </div>
          ))}
        </Encadre>

        <Journal T={T} lignes={lignes} titre="Journal de l'étape" max={enLigne ? 5 : 20} />
      </>
  );
  if (enLigne) return <div data-etape-en-ligne={cle} style={{ display: "flex", flexDirection: "column", gap: 10, minWidth: 0 }}>{contenu}</div>;
  return (
    <div className="inv-fenetre-fond inv-fenetre-sur-barre" role="dialog" aria-label={`Étape ${ref.libelle}`} style={{ position: "fixed", inset: 0, zIndex: 60, display: "flex", justifyContent: "flex-end", background: "rgba(15,23,42,.25)" }} onClick={onFermer}>
      <div className="inv-fenetre" onClick={(e) => e.stopPropagation()} style={{ width: "min(520px,100%)", height: "100%", overflowY: "auto", background: T.surface || "#fff", color: T.text,
        borderLeft: `1px solid ${T.border}`, padding: 16, display: "flex", flexDirection: "column", gap: 10, boxShadow: "-12px 0 32px rgba(15,23,42,.15)" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <div style={{ fontSize: 16, fontWeight: 900 }}>#{ref.numero} {ref.libelle}</div>
          <button className="inv-btn inv-btn-sm" onClick={onFermer}>Fermer</button>
        </div>
        {contenu}
      </div>
    </div>
  );
}

