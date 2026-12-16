import React, { useState, useEffect, useRef, useCallback, useImperativeHandle, useMemo } from "react";
import { supabase } from "../supabase";
import { loadDraft, saveDraft, clearDraft, useIsMobile } from "../hooks";
import { FONT, RADIUS, SPACING, SEMANTIC, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import AdresseInput from "../AdresseAutocomplete";
import { loadAccessConfig, canAccess as canAccessInvest, ROLE_PAGES_DEFAULT_INVEST, PAGES_INVEST } from "../access";
import { OngletAcces } from "../Renovation/Admin";
import {
  LayoutDashboard, Users, Building2, BarChart3, Settings, Plus, Trash2,
  Pencil, ChevronRight, ChevronLeft, Search, RefreshCw, Save, Download,
  X, Check, Phone, Calendar, MessageSquare, FileText, Mail, Home,
  TrendingUp, Wallet, Euro, MapPin, ExternalLink, Filter, ArrowLeft,
  Lock, AlertTriangle, ChevronDown, ChevronUp, Eye, Image as ImageIcon,
  Upload, Copy, Sparkles, Sun, Moon, LogOut, LayoutGrid, Send, Phone as PhoneIcon,
  Handshake, Bell, Briefcase, Hammer, Landmark, ClipboardList,
  Archive, ArchiveRestore, Camera,
} from "lucide-react";

import {
  INVEST_ACC, LOT_TYPES, NIVEAUX, GESTION_PRICES, DEFAULT_LOTS, BUDGET_SECTIONS, COMP_FISCA, pmt, fmt, fmtPct, fmtMois, actLots, initBudgetState, openFicheClientInvestisseurPDF, THEMES_INV, SU, WA, DA, IN, getCSS, CSS, NumInput, ETAPES_CLIENT, TYPES_PLANNING_INVEST, isoDate, getWeekRange, isActionLateOrThisWeek, normTxt, compareValues, SortableHeader, KPICard, DASH_STAGE_COLORS, fmtDashboardEur, fmtDashboardPct, safeDate, daysBetween, isFilledDash, getClientName, getBienLabel, getBienScore, isBienFicheComplete, hasSimulateurBien, isGeolocBien, CLIENT_STRATEGIES_INVEST, CLIENT_TRAVAUX_ACCEPTES, CLIENT_URGENCE_INVEST, CLIENT_FISCALITES_INVEST, OFFRE_STATUTS_INVEST, CLIENT_DOCUMENT_CHECKLIST, BIEN_DOCUMENT_CHECKLIST, emptyClientStrategy, clientStrategy, checklistPct, getNumberLoose, bienTotalCost, bienLotsCount, computeAutoBienScore, computeClientBienMatch, DashboardPanel, DashboardAlertList, FILE_ICONS, DOCUMENT_CATEGORIES_BIEN, GOOGLE_DRIVE_API_KEY, GOOGLE_DRIVE_CLIENT_ID, GOOGLE_DRIVE_APP_ID, GOOGLE_DRIVE_SCOPE, GOOGLE_DRIVE_LINKS_TABLE, getGoogleDriveConfig, GOOGLE_DRIVE_SCRIPT_PROMISES, loadExternalScriptOnce, GOOGLE_DRIVE_FOLDER_MIME, GOOGLE_DRIVE_SHORTCUT_MIME, isGoogleDriveFolderMime, isGoogleDriveShortcutMime, getDriveEffectiveId, getDriveEffectiveMimeType, isGoogleDriveFolderItem, isGoogleDriveShortcutItem, getDriveUrlForDoc, normalizeDriveDoc, getFileIcon, fmtSize, GoogleDriveLinksSection, DocumentsSection, MISSION_COLLABORATEURS, HONORAIRE_BASE_CONTRAT_HT, HONORAIRE_CONSEIL_MOYEN_HT, STATUTS_PROP, CompletionBar,
  readNavTarget
} from "./_shared";
import Simulateur from "./Simulateur";
import { champsChiffresAEcrire } from "./calcul/ecritureChiffresBien";
import { listerEDLDuBien } from "./edlStore";
import CommercialiserBien from "./opportunites/CommercialiserBien";
import { ficheClientDepuisSimulation } from "./donneesFicheClient.js";
import OpportunitesDuBien from "./opportunites/OpportunitesDuBien";
// Passerelles Invest ↔ Rénovation, lot 2 : « Transmettre à la Rénovation » (rien d'affiché si l'interrupteur est coupé).
import TransmissionBienRenovation from "../Passerelles/TransmissionBienRenovation.jsx";
// Passerelles, lot 3 : « Travaux Profero Rénovation » (bien transmis seulement, interrupteur ouvert).
import TravauxRenovationBien from "../Passerelles/TravauxRenovationInvest.jsx";
import { BudgetDevisCoutBien } from "../Passerelles/BudgetDevisCoutInvest.jsx";
import { CLE_GOOGLE_MAPS_INVEST } from "./cleGoogleMaps.js";
import { optionsConseillers } from "./conseillersBien.js";
import { cheminPhotoVisite, cheminDuBien, normaliserPhotosVisite, photosDuPoint, comptePhotosParPoint, placesRestantes, ajouterPhotos, retirerPhoto, POINT_GENERAL, photosOrphelines, fusionnerPhotosVisite, POINTS_PHOTO_TECHNIQUES, libellePointTechnique } from "./visiteTerrainPhotos.js";
import { redimensionnerEnJpeg } from "./opportunites/photosSupabase.js";
import { champsArchivageBien } from "./decisionBien.js";
import { clientFinalDuBien } from "./clientFinalBien.js";
import { enregistrerBien, formulaireDepuisBien } from "./bienEnregistrement.js";
import { SECTIONS as SECTIONS_RELEVE, STATUT_LIBELLE as STATUT_RELEVE, ETATS as ETATS_RELEVE, NIVEAU_TOUS, libelleOption as libelleOptionReleve, saisirValeur as saisirValeurReleve, lireNombre as lireNombreReleve, normaliserReleveTechnique, majChamp, champReleve, progressionReleve, progressionRubrique, texteProgression, rappelsChecklist, suggestionNombreLogements, entreeSuggestion } from "./releveTechniqueVisite.js";
import { normaliserReleveLaser, nouveauNiveau, ajouterNiveau, majNiveau, retirerNiveau, lireHsp, saisieHsp, texteHsp, cheminReleveVisite, cheminReleveDuBien, cheminsFichiersNiveau, extensionFichier, analyserDxfNiveau, alertesNiveau, totauxReleveLaser, texteSurface, fusionnerReleveLaser, TYPES_PIECE as TYPES_PIECE_RELEVE, HSP_MESUREE } from "./releveLaserVisite.js";
import { pretPourPlanDecoupe } from "./pretPlanDecoupe.js";
import { aAccesProferoPlan, demanderPlanPourBien, EVT_OUVRIR_PLAN_BIEN } from "../espacesPortail.mjs";
import { COULEURS_AVIS, AVIS_PAR_DEFAUT, AVANCEMENTS_BIEN, avisDuBien, avancementBien, offreDepuisAncienStatut, statutOffreDuBien } from "./statutBien.js";

function AutoScoreBienCard({ bien, T=THEMES_INV.dark }) {
  const score = computeAutoBienScore(bien);
  const v = bien.visite_data || {};
  const rendement = getNumberLoose(bien.rendement_brut || v.finance?.rendement_brut_calcule || v.finance?.rendement_brut);
  const cash = getNumberLoose(bien.cashflow_estime || v.finance?.cashflow_mensuel || v.finance?.cashflow_mensuel_estime);
  const docs = checklistPct(v.documents_checklist || {}, BIEN_DOCUMENT_CHECKLIST);
  return (
    <div className="inv-card">
      <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Sparkles} size={13}/>Score Profero automatique</span></div>
      <div className="inv-card-bd">
        <div style={{display:"flex",alignItems:"center",gap:16,marginBottom:12}}>
          <div style={{width:72,height:72,borderRadius:"50%",border:`5px solid ${score>=75?SU:score>=50?WA:DA}`,display:"flex",alignItems:"center",justifyContent:"center",fontFamily:"'DM Mono',monospace",fontWeight:900,color:score>=75?SU:score>=50?WA:DA,fontSize:18}}>{score}</div>
          <div style={{flex:1}}>
            <div style={{fontSize:FONT.md.size,fontWeight:900,color:T.text}}>{score>=75?"Très intéressant":score>=50?"À approfondir":"Risque / à challenger"}</div>
            <div style={{fontSize:FONT.sm.size,color:T.textMuted,marginTop:3}}>Score basé sur rentabilité, cash-flow, conclusion, complétude et risques renseignés</div>
          </div>
        </div>
        <CompletionBar label="Rendement" value={Math.min(100, rendement*8)} color={SU} T={T}/>
        <CompletionBar label="Cash-flow" value={cash>0?Math.min(100, cash/4):20} color={cash>0?SU:WA} T={T}/>
        <CompletionBar label="Documents" value={docs} color={T.accent} T={T}/>
      </div>
    </div>
  );
}

function MatchingClientsBienCard({ bien, clients=[], propositions=[], T=THEMES_INV.dark, onAssociate }) {
  const associated = new Set((propositions||[]).map(p => p.client_id).filter(Boolean));
  const ranked = clients.map(c => ({ c, ...computeClientBienMatch(c, bien) })).sort((a,b)=>b.score-a.score).slice(0,8);
  return (
    <div className="inv-card">
      <div className="inv-card-hd mid"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Handshake} size={13}/>Matching clients ↔ bien</span></div>
      <div className="inv-card-bd">
        {ranked.length===0 ? <div style={{fontSize:13,color:T.textMuted,fontStyle:"italic",textAlign:"center",padding:"16px 0"}}>Aucun client à matcher</div> : ranked.map(({c, score, reasons}) => (
          <div key={c.id} style={{padding:"9px 0",borderBottom:`1px solid ${T.border}`}}>
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}>
              <div style={{fontSize:FONT.sm.size+1,fontWeight:900,color:T.text}}>{getClientName(c)}</div>
              <span style={{fontFamily:"'DM Mono',monospace",fontWeight:900,color:score>=75?SU:score>=55?WA:DA}}>{score}%</span>
            </div>
            <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:3}}>{fmtDashboardEur(c.budget || c.strategie_data?.budget_max)} · {c.strategie_data?.strategie || "stratégie à compléter"} · {reasons.slice(0,2).join(" · ") || "compatibilité générale"}</div>
            {onAssociate && !associated.has(c.id) && <button className="inv-btn inv-btn-blue inv-btn-sm" style={{marginTop:7}} onClick={()=>onAssociate(c.id)}>Associer / proposer</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

function OffreAchatBienCard({ bien, T=THEMES_INV.dark, onSaved }) {
  const initial = bien?.visite_data?.offre_achat || {};
  const [data, setData] = useState({ prix_recommande:bien.montant_offre || initial.prix_recommande || "", marge_negociation:initial.marge_negociation || "", statut:initial.statut || offreDepuisAncienStatut(bien?.statut) || "À préparer", arguments:initial.arguments || "", conditions:initial.conditions || "", date_relance:initial.date_relance || bien.date_relance || "" });
  const [msg, setMsg] = useState("");
  useEffect(()=>{ const i=bien?.visite_data?.offre_achat || {}; setData({ prix_recommande:bien.montant_offre || i.prix_recommande || "", marge_negociation:i.marge_negociation || "", statut:i.statut || offreDepuisAncienStatut(bien?.statut) || "À préparer", arguments:i.arguments || "", conditions:i.conditions || "", date_relance:i.date_relance || bien.date_relance || "" }); }, [bien?.id]);
  const upd = (k,v)=>setData(prev=>({...prev,[k]:v}));
  const save = async () => {
    const visite_data = { ...(bien.visite_data || {}), offre_achat:data };
    const payload = { visite_data, montant_offre:getNumberLoose(data.prix_recommande) || null, date_relance:data.date_relance || null };
    const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
    if (error) setMsg(`Erreur : ${error.message}`); else { setMsg("Offre sauvegardée"); onSaved?.(); setTimeout(()=>setMsg(""),2200); }
  };
  const genMail = () => {
    const body = `Bonjour,\n\nSuite à l’analyse du bien situé ${[bien.adresse,bien.code_postal,bien.ville].filter(Boolean).join(" ")}, nous souhaiterions transmettre une offre à ${fmtDashboardEur(data.prix_recommande)}.\n\nArguments principaux :\n${data.arguments || "- À compléter"}\n\nConditions souhaitées :\n${data.conditions || "- À compléter"}\n\nBien cordialement,\nProfero Invest`;
    navigator.clipboard?.writeText(body); setMsg("Texte d’offre copié"); setTimeout(()=>setMsg(""),2200);
  };
  return (
    <div className="inv-card">
      <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Send} size={13}/>Module offre d’achat</span></div>
      <div className="inv-card-bd">
        {msg && <div style={{fontSize:FONT.xs.size+1,color:msg.startsWith("Erreur")?DA:SU,fontWeight:800,marginBottom:8}}>{msg}</div>}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <div><label className="inv-kpi-lbl">Prix d’offre recommandé</label><input className="inv-inp" type="number" value={data.prix_recommande} onChange={e=>upd("prix_recommande",e.target.value)} style={{width:"100%"}}/></div>
          <div><label className="inv-kpi-lbl">Marge de négociation</label><input className="inv-inp" value={data.marge_negociation} onChange={e=>upd("marge_negociation",e.target.value)} style={{width:"100%",textAlign:"left"}}/></div>
          <div><label className="inv-kpi-lbl">Statut offre</label><select className="inv-sel" value={data.statut} onChange={e=>upd("statut",e.target.value)} style={{width:"100%"}}>{OFFRE_STATUTS_INVEST.map(o=><option key={o}>{o}</option>)}</select></div>
          <div><label className="inv-kpi-lbl">Date de relance</label><input className="inv-inp" type="date" value={data.date_relance} onChange={e=>upd("date_relance",e.target.value)} style={{width:"100%"}}/></div>
        </div>
        <div style={{marginTop:10}}><label className="inv-kpi-lbl">Arguments de négociation</label><textarea className="inv-textarea" rows={3} value={data.arguments} onChange={e=>upd("arguments",e.target.value)} /></div>
        <div style={{marginTop:10}}><label className="inv-kpi-lbl">Conditions suspensives à prévoir</label><textarea className="inv-textarea" rows={2} value={data.conditions} onChange={e=>upd("conditions",e.target.value)} /></div>
        <div style={{display:"flex",justifyContent:"flex-end",gap:8,marginTop:10}}><button className="inv-btn inv-btn-out inv-btn-sm" onClick={genMail}>Copier texte offre</button><button className="inv-btn inv-btn-gold inv-btn-sm" onClick={save}><Icon as={Save} size={12}/> Enregistrer offre</button></div>
      </div>
    </div>
  );
}

function ChecklistDocumentsBienCard({ bien, T=THEMES_INV.dark, onSaved }) {
  const [checklist, setChecklist] = useState(() => bien?.visite_data?.documents_checklist || {});
  useEffect(()=>setChecklist(bien?.visite_data?.documents_checklist || {}), [bien?.id]);
  const setStatus = async (key, status) => {
    const next = { ...checklist, [key]:status };
    setChecklist(next);
    const visite_data = { ...(bien.visite_data || {}), documents_checklist:next };
    const { error } = await supabase.from("invest_biens").update({ visite_data }).eq("id", bien.id);
    if (!error) onSaved?.();
  };
  const pct = checklistPct(checklist, BIEN_DOCUMENT_CHECKLIST);
  return (
    <div className="inv-card">
      <div className="inv-card-hd"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={FileText} size={13}/>Checklist documents du bien</span><span style={{fontFamily:"'DM Mono',monospace",color:T.accent}}>{pct}%</span></div>
      <div className="inv-card-bd">
        <CompletionBar label="Documents reçus" value={pct} color={pct>=80?SU:WA} T={T}/>
        {BIEN_DOCUMENT_CHECKLIST.map(([k,label]) => (
          <div key={k} className="inv-row"><span className="inv-lbl">{label}</span><select className="inv-sel" value={checklist?.[k] || ""} onChange={e=>setStatus(k,e.target.value)}><option value="">À demander</option><option value="recu">Reçu</option><option value="na">Non applicable</option><option value="verifier">À vérifier</option></select></div>
        ))}
      </div>
    </div>
  );
}

function HistoriqueBienCard({ bien, propositions=[], T=THEMES_INV.dark }) {
  const events = [];
  if (bien.created_at) events.push([bien.created_at, "Création du bien", bien.created_by || "Stock de biens"]);
  if (bien.updated_at) events.push([bien.updated_at, "Dernière mise à jour", bien.statut ? avisDuBien(bien.statut) : "Fiche bien"]);
  if (bien.date_visite) events.push([bien.date_visite, "Visite du bien", bien.conseiller_profero || "Conseiller"]);
  if (bien.visite_data?.simulateur_updated_at) events.push([bien.visite_data.simulateur_updated_at, "Simulation mise à jour", "Simulateur intégré"]);
  propositions.forEach(p => events.push([p.created_at || p.date_proposition, `Bien proposé à ${p.client?.prenom || ""} ${p.client?.nom || ""}`.trim(), p.statut || "proposé"]));
  events.sort((a,b)=>new Date(b[0])-new Date(a[0]));
  return (
    <div className="inv-card">
      <div className="inv-card-hd"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={MessageSquare} size={13}/>Historique activité</span></div>
      <div className="inv-card-bd">
        {events.length===0 ? <div style={{fontSize:13,color:T.textMuted,fontStyle:"italic",textAlign:"center",padding:"14px 0"}}>Aucun historique</div> : events.slice(0,8).map((e,i)=>(
          <div key={i} style={{display:"grid",gridTemplateColumns:"86px 1fr",gap:10,padding:"8px 0",borderBottom:`1px solid ${T.border}`}}>
            <div style={{fontSize:FONT.xs.size,color:T.textMuted}}>{safeDate(e[0])}</div><div><div style={{fontWeight:800,color:T.text,fontSize:FONT.sm.size+1}}>{e[1]}</div><div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:2}}>{e[2]}</div></div>
          </div>
        ))}
      </div>
    </div>
  );
}



function buildQuickBienAnalysis(bien = {}) {
  const v = bien.visite_data || {};
  const surface = getNumberLoose(v.general?.surface_totale || bien.surface || v.finance?.surface_totale);
  const prix = getNumberLoose(bien.prix_vente || v.general?.prix_affiche);
  const travaux = getNumberLoose(bien.prix_travaux || v.finance?.budget_travaux_ttc);
  const offre = getNumberLoose(bien.montant_offre || v.conclusion?.prix_offre_recommande || v.finance?.prix_acquisition_negocie);
  const total = getNumberLoose(bien.cout_total) || (offre || prix) + travaux;
  const loyers = getNumberLoose(v.configuration?.total_loyers_mensuels || v.finance?.loyers_bruts_mensuels);
  const rendement = getNumberLoose(bien.rendement_brut) || (total > 0 && loyers > 0 ? (loyers*12/total)*100 : 0);
  const cash = getNumberLoose(bien.cashflow_estime || v.finance?.cashflow_mensuel_estime);
  const prixM2 = surface > 0 && prix > 0 ? prix / surface : 0;
  const totalM2 = surface > 0 && total > 0 ? total / surface : 0;
  const score = computeAutoBienScore(bien);
  const recommendation = score >= 75 || rendement >= 10 ? "À prioriser" : score >= 50 || rendement >= 8 ? "À approfondir" : "À challenger";
  const alerts = [];
  if (!surface) alerts.push("surface manquante");
  if (!loyers) alerts.push("loyers cibles manquants");
  if (!travaux) alerts.push("travaux à estimer");
  if (!offre) alerts.push("offre à définir");
  return { surface, prix, travaux, offre, total, loyers, rendement, cash, prixM2, totalM2, score, recommendation, alerts };
}

function AnalyseRapideBienCard({ bien, T=THEMES_INV.dark, onSaved }) {
  const a = buildQuickBienAnalysis(bien);
  const [msg, setMsg] = useState("");
  const save = async () => {
    const visite_data = { ...(bien.visite_data || {}), analyse_rapide:{ ...a, saved_at:new Date().toISOString() } };
    // Les chiffres agrégés du bien ne sont écrits que pour un bien sans
    // simulation : sinon c'est le Simulateur qui fait foi (tâche 4).
    const valeurs = {};
    if (a.total > 0) valeurs.cout_total = Math.round(a.total);
    if (a.rendement > 0) valeurs.rendement_brut = Number(a.rendement.toFixed(2));
    if (Number.isFinite(a.cash) && a.cash !== 0) valeurs.cashflow_estime = Math.round(a.cash);
    const payload = { visite_data, ...champsChiffresAEcrire({ source: "analyse_rapide", bien, valeurs }) };
    const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
    if (error) setMsg(`Erreur : ${error.message}`); else { setMsg("Analyse rapide sauvegardée"); onSaved?.(); setTimeout(()=>setMsg(""),2200); }
  };
  return (
    <div className="inv-card">
      <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={TrendingUp} size={13}/>Analyse rapide du bien</span></div>
      <div className="inv-card-bd">
        {msg && <div style={{fontSize:FONT.xs.size+1,color:msg.startsWith("Erreur")?DA:SU,fontWeight:800,marginBottom:8}}>{msg}</div>}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8}}>
          {[["Prix / m²", a.prixM2 ? `${Math.round(a.prixM2).toLocaleString("fr-FR")} €/m²` : "—"],["Coût total / m²", a.totalM2 ? `${Math.round(a.totalM2).toLocaleString("fr-FR")} €/m²` : "—"],["Coût total", fmtDashboardEur(a.total)],["Loyers mensuels", fmtDashboardEur(a.loyers)],["Rendement brut", a.rendement ? fmtDashboardPct(a.rendement) : "—"],["Cash-flow", a.cash ? `${fmtDashboardEur(a.cash)}/mois` : "—"]].map(([l,v])=>(
            <div key={l} style={{background:T.input,border:`1px solid ${T.border}`,borderRadius:RADIUS.md,padding:"9px 10px"}}>
              <div style={{fontSize:FONT.xs.size,color:T.textMuted,textTransform:"uppercase",fontWeight:800,letterSpacing:.7}}>{l}</div>
              <div style={{fontFamily:"'DM Mono',monospace",fontSize:FONT.sm.size+1,fontWeight:900,color:T.text,marginTop:3}}>{v}</div>
            </div>
          ))}
        </div>
        <div style={{marginTop:10,padding:"10px 12px",borderRadius:RADIUS.md,background:a.recommendation==="À prioriser"?SEMANTIC.success.bg:a.recommendation==="À approfondir"?SEMANTIC.warning.bg:SEMANTIC.danger.bg,border:`1px solid ${a.recommendation==="À prioriser"?SEMANTIC.success.border:a.recommendation==="À approfondir"?SEMANTIC.warning.border:SEMANTIC.danger.border}`,color:a.recommendation==="À prioriser"?SU:a.recommendation==="À approfondir"?WA:DA,fontWeight:900,fontSize:FONT.sm.size+1}}>
          Décision rapide : {a.recommendation}
        </div>
        {a.alerts.length > 0 && <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:8}}>À compléter : {a.alerts.join(" · ")}</div>}
        <div style={{display:"flex",justifyContent:"flex-end",marginTop:10}}><button className="inv-btn inv-btn-gold inv-btn-sm" onClick={save}><Icon as={Save} size={12}/> Sauvegarder l’analyse</button></div>
      </div>
    </div>
  );
}

const MODE_VISITE_TERRAIN_OPTIONS = ["", "OK", "À vérifier", "Problème", "Non vu"];
const MODE_VISITE_CONCLUSIONS = ["", "À creuser", "Offre possible", "Contre-visite", "Abandonner"];
function ModeVisiteTerrainCard({ bien, T=THEMES_INV.dark, onSaved }) {
  const initial = bien?.visite_data?.mode_visite_terrain || {};
  const [data, setData] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  useEffect(()=>setData(bien?.visite_data?.mode_visite_terrain || {}), [bien?.id]);
  const upd = (k,v)=>setData(prev=>({...prev,[k]:v}));
  const save = async () => {
    setSaving(true); setMsg("");
    const visite_data = { ...(bien.visite_data || {}), mode_visite_terrain:{ ...data, updated_at:new Date().toISOString(), conseiller:data.conseiller || bien.conseiller_profero || "" } };
    const payload = { visite_data };
    if (data.date_visite) payload.date_visite = data.date_visite;
    if (data.prochaine_action_date) payload.date_relance = data.prochaine_action_date;
    const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
    setSaving(false);
    if (error) setMsg(`Erreur : ${error.message}`); else { setMsg("Mode visite sauvegardé"); onSaved?.(); setTimeout(()=>setMsg(""),2200); }
  };
  const quickField = (label, key) => (
    <div>
      <label className="inv-kpi-lbl">{label}</label>
      <select className="inv-sel" value={data[key] || ""} onChange={e=>upd(key,e.target.value)} style={{width:"100%"}}>{MODE_VISITE_TERRAIN_OPTIONS.map(o=><option key={o} value={o}>{o || "—"}</option>)}</select>
    </div>
  );
  return (
    <div className="inv-card">
      <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={PhoneIcon} size={13}/>Mode visite terrain</span></div>
      <div className="inv-card-bd">
        {msg && <div style={{fontSize:FONT.xs.size+1,color:msg.startsWith("Erreur")?DA:SU,fontWeight:800,marginBottom:8}}>{msg}</div>}
        <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
          <div><label className="inv-kpi-lbl">Date de visite</label><input className="inv-inp" type="date" value={data.date_visite || bien.date_visite || ""} onChange={e=>upd("date_visite",e.target.value)} style={{width:"100%"}}/></div>
          <div><label className="inv-kpi-lbl">Conclusion rapide</label><select className="inv-sel" value={data.conclusion || ""} onChange={e=>upd("conclusion",e.target.value)} style={{width:"100%"}}>{MODE_VISITE_CONCLUSIONS.map(o=><option key={o} value={o}>{o || "—"}</option>)}</select></div>
          {quickField("État général", "etat_general")}
          {quickField("Toiture / façade", "toiture_facade")}
          {quickField("Humidité", "humidite")}
          {quickField("Électricité", "electricite")}
          {quickField("Plomberie", "plomberie")}
          {quickField("Découpe possible", "decoupe")}
        </div>
        <div style={{marginTop:10}}><label className="inv-kpi-lbl">Risques immédiats / notes terrain</label><textarea className="inv-textarea" rows={3} value={data.commentaire || ""} onChange={e=>upd("commentaire", e.target.value)} placeholder="Dictée vocale possible sur mobile : toiture, humidité, réseaux, accès, potentiel…"/></div>
        <div style={{display:"grid",gridTemplateColumns:"1fr 140px",gap:10,marginTop:10}}>
          <div><label className="inv-kpi-lbl">Prochaine action</label><input className="inv-inp" value={data.prochaine_action || ""} onChange={e=>upd("prochaine_action", e.target.value)} style={{width:"100%",textAlign:"left"}} placeholder="Ex : demander DDT, rappeler agent, faire offre…"/></div>
          <div><label className="inv-kpi-lbl">Date relance</label><input className="inv-inp" type="date" value={data.prochaine_action_date || bien.date_relance || ""} onChange={e=>upd("prochaine_action_date", e.target.value)} style={{width:"100%"}}/></div>
        </div>
        <div style={{display:"flex",justifyContent:"flex-end",marginTop:10}}><button className="inv-btn inv-btn-blue inv-btn-sm" onClick={save} disabled={saving}><Icon as={Save} size={12}/> {saving?"Sync…":"Enregistrer visite"}</button></div>
      </div>
    </div>
  );
}



const VISITE_TERRAIN_STATUS_OPTIONS = ["", "OK", "À vérifier", "Problème", "Non vu", "Non applicable"];
const VISITE_TERRAIN_DECISIONS = ["À creuser", "Offre possible", "Contre-visite", "Abandonner"];
const VISITE_TERRAIN_INTERETS = ["Très intéressant", "Intéressant", "Moyen", "Faible", "Non pertinent"];
const VISITE_TERRAIN_POTENTIELS = ["Oui", "Non", "À vérifier"];
const VISITE_TERRAIN_TEMPS = ["15 min", "30 min", "45 min", "1 h", "+1 h"];
const VISITE_TERRAIN_ACTIONS_RAPIDES = ["Faire offre", "Demander DDT", "Faire devis travaux", "Contacter urbanisme", "Programmer contre-visite", "Abandonner"];
const VISITE_TERRAIN_STATUS_META = {
  "OK": { label:"OK", short:"OK", color:SU, bg:SEMANTIC.success.bg, border:SEMANTIC.success.border },
  "À vérifier": { label:"À vérifier", short:"?", color:WA, bg:SEMANTIC.warning.bg, border:SEMANTIC.warning.border },
  "Problème": { label:"Problème", short:"!", color:DA, bg:SEMANTIC.danger.bg, border:SEMANTIC.danger.border },
  "Non vu": { label:"Non vu", short:"—", color:"#8b93a7", bg:"rgba(139,147,167,.12)", border:"rgba(139,147,167,.28)" },
  "Non applicable": { label:"N/A", short:"N/A", color:"#8b93a7", bg:"rgba(139,147,167,.08)", border:"rgba(139,147,167,.22)" },
};
const VISITE_TERRAIN_POINTS = [
  { group:"Extérieur & structure", hint:"Ce qui peut bloquer ou coûter cher", items:[
    ["toiture", "Toiture"], ["charpente", "Charpente"], ["facade", "Façade"], ["fissures", "Fissures"], ["humidite", "Humidité"],
  ]},
  { group:"Réseaux & équipements", hint:"État des réseaux et individualisation possible", items:[
    ["electricite", "Électricité"], ["plomberie", "Plomberie"], ["chauffage", "Chauffage"], ["vmc", "VMC"], ["compteurs", "Compteurs"],
  ]},
  { group:"Découpe & exploitation", hint:"Potentiel de création de lots et facilité d’exploitation", items:[
    ["acces", "Accès indépendants"], ["escaliers", "Circulation / escaliers"], ["stationnement", "Stationnement"], ["configuration", "Configuration lots"], ["marche_locatif", "Marché locatif"],
  ]},
  { group:"Réglementaire", hint:"Points à valider avant offre ou travaux", items:[
    ["copro", "Copropriété"], ["urbanisme", "Urbanisme / division"], ["dpe", "DPE / énergie"], ["documents", "Documents disponibles"],
  ]},
];
const VISITE_TERRAIN_DOCS = [
  ["photos", "Photos prises"], ["diagnostics", "Diagnostics / DDT"], ["plans", "Plans"], ["taxe_fonciere", "Taxe foncière"], ["devis", "Devis travaux"], ["copro", "Docs copropriété"], ["baux", "Baux existants"],
];

function normaliseModeVisiteTerrain(bien = {}) {
  const raw = bien?.visite_data?.mode_visite_terrain || {};
  const points = { ...(raw.points || {}) };
  VISITE_TERRAIN_POINTS.flatMap(g => g.items).forEach(([key]) => {
    points[key] = { statut:"", commentaire:"", ...(points[key] || {}) };
  });
  const docs = { ...(raw.docs || {}) };
  VISITE_TERRAIN_DOCS.forEach(([key]) => { if (docs[key] === undefined) docs[key] = false; });
  return {
    date_visite: raw.date_visite || bien.date_visite || new Date().toISOString().slice(0,10),
    conseiller: raw.conseiller || bien.conseiller_profero || "",
    temps_visite: raw.temps_visite || "",
    interet: raw.interet || "",
    conclusion: raw.conclusion || "",
    potentiel_decoupe: raw.potentiel_decoupe || "",
    offre_possible: raw.offre_possible || "",
    nombre_lots_possible: raw.nombre_lots_possible || "",
    budget_travaux_ressenti: raw.budget_travaux_ressenti || "",
    points,
    docs,
    photos_commentaire: raw.photos_commentaire || "",
    photos: normaliserPhotosVisite(raw.photos),
    points_forts: raw.points_forts || "",
    points_blocants: raw.points_blocants || "",
    questions_agent: raw.questions_agent || "",
    prochaine_action: raw.prochaine_action || "",
    prochaine_action_date: raw.prochaine_action_date || bien.date_relance || "",
    commentaire: raw.commentaire || "",
    // Relevé technique A–F (mêmes questions que Profero Plan) : absent des
    // anciennes visites → relevé vide, tout « inconnu ».
    releve_technique: normaliserReleveTechnique(raw.releve_technique),
    // Relevé laser iMapper par niveau (tâche 2) : absent des anciennes
    // visites → aucun niveau.
    releve_laser: normaliserReleveLaser(raw.releve_laser),
    updated_at: raw.updated_at || null,
  };
}

// QuickInput et QuickTextarea vivent au niveau MODULE.
//
// Elles étaient déclarées dans ModeVisiteTerrainOnglet, donc recréées à chaque
// rendu. React voyait un type de composant différent et remontait le champ à
// neuf : le focus était perdu à chaque frappe, et il fallait recliquer entre
// chaque lettre. Même bug que celui signalé sur les pièces d'urbanisme.
function QuickInput({ label, value, onChange, placeholder = "", type = "text" }) {
  return (
    <div>
      <label className="inv-kpi-lbl">{label}</label>
      <input className="inv-inp" type={type} value={value || ""} onChange={e => onChange(e.target.value)}
        style={{ width:"100%", textAlign: type === "number" ? "right" : "left" }} placeholder={placeholder}/>
    </div>
  );
}

function QuickTextarea({ label, value, onChange, placeholder = "", rows = 2 }) {
  return (
    <div>
      <label className="inv-kpi-lbl">{label}</label>
      <textarea className="inv-textarea" rows={rows} value={value || ""}
        onChange={e => onChange(e.target.value)} placeholder={placeholder}/>
    </div>
  );
}

// ─── Relevé technique du bâtiment (rubriques A à F de Profero Plan) ─────────
// Questions, choix, libellés et états viennent de Profero Plan
// (releveTechniqueVisite.mjs → src/Division/releve/catalogue.mjs) : aucune
// liste propre à la visite. Un champ jamais renseigné reste « Inconnu ».
// Composants au niveau MODULE (même raison que QuickInput : garder le focus).
const majuscule = (t) => t ? t.charAt(0).toUpperCase() + t.slice(1) : t;

function PuceReleve({ actif, onClick, children, T, tone = "blue", disabled = false, title }) {
  const couleur = tone === "warning" ? WA : tone === "muted" ? T.textMuted : T.accent;
  const fond = tone === "warning" ? SEMANTIC.warning.bg : tone === "muted" ? T.input : T.accentBg;
  const bord = tone === "warning" ? SEMANTIC.warning.border : tone === "muted" ? T.textMuted : T.accentBorder;
  return (
    <button type="button" onClick={onClick} disabled={disabled} title={title} aria-pressed={actif}
      style={{ borderRadius:RADIUS.md, fontFamily:"inherit", cursor:disabled ? "default" : "pointer", fontWeight:800,
        fontSize:FONT.xs.size+1, padding:"7px 9px", minHeight:34, opacity:disabled ? .45 : 1,
        border:`1px solid ${actif ? bord : T.border}`, background:actif ? fond : T.card, color:actif ? couleur : T.textSub }}>
      {children}
    </button>
  );
}

// Nombre : le texte tapé est gardé tel quel (« 2,5 » en cours de frappe) ;
// un texte illisible n'est pas enregistré et c'est dit.
function SaisieNombreReleve({ f, d, onSaisie, T }) {
  const [texte, setTexte] = useState(null);
  const lu = texte === null ? null : lireNombreReleve(texte);
  const affiche = texte !== null && (Object.is(lu, d.value) || Number.isNaN(lu)) ? texte : d.value == null ? "" : String(d.value).replace(".", ",");
  return (
    <div>
      <input className="inv-inp" inputMode="decimal" aria-label={f.label} placeholder="inconnu" value={affiche}
        onChange={e => { const t = e.target.value; setTexte(t); const n = lireNombreReleve(t); if (!Number.isNaN(n)) onSaisie(saisirValeurReleve(d, n)); }}
        style={{ width:"100%", maxWidth:160, textAlign:"right" }}/>
      {Number.isNaN(lu) && <div style={{ fontSize:FONT.xs.size, color:DA, marginTop:3 }}>Nombre illisible : non enregistré.</div>}
    </div>
  );
}

function ChampReleveVisite({ f, d, rappels = [], suggestion = null, onSaisie, T }) {
  const set = (v) => onSaisie(saisirValeurReleve(d, v));
  let saisie;
  if (f.kind === "bool") {
    saisie = (
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {[[true, "Oui"], [false, "Non"]].map(([v, l]) => (
          <PuceReleve key={l} T={T} actif={d.value === v} onClick={() => set(d.value === v ? null : v)}>{l}</PuceReleve>))}
      </div>);
  } else if (f.kind === "enum") {
    saisie = (
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {f.options.map(o => (
          <PuceReleve key={o} T={T} actif={d.value === o} onClick={() => set(d.value === o ? null : o)}>{majuscule(libelleOptionReleve(o))}</PuceReleve>))}
      </div>);
  } else if (f.kind === "multi") {
    const cur = Array.isArray(d.value) ? d.value : [];
    saisie = (
      <div style={{ display:"flex", gap:6, flexWrap:"wrap" }}>
        {f.options.map(o => {
          const actif = cur.includes(o);
          return <PuceReleve key={o} T={T} actif={actif} onClick={() => { const n = actif ? cur.filter(x => x !== o) : [...cur, o]; set(n.length ? n : null); }}>{o}</PuceReleve>;
        })}
      </div>);
  } else if (f.kind === "number") {
    saisie = <SaisieNombreReleve f={f} d={d} onSaisie={onSaisie} T={T}/>;
  } else {
    saisie = (
      <input className="inv-inp" aria-label={f.label} placeholder="inconnu" value={d.value == null ? "" : String(d.value)}
        onChange={e => set(e.target.value === "" ? null : e.target.value)} style={{ width:"100%", textAlign:"left" }}/>);
  }
  const couleurEtat = d.status === "KNOWN" ? SU : d.status === "TO_CONFIRM" ? WA : T.textMuted;
  return (
    <div data-releve-visite-champ={f.key} style={{ border:`1px solid ${T.border}`, borderRadius:RADIUS.md, background:T.input, padding:10 }}>
      <div style={{ display:"flex", justifyContent:"space-between", gap:8, alignItems:"baseline", marginBottom:6 }}>
        <div style={{ fontSize:FONT.sm.size, fontWeight:900, color:T.text }}>{f.label}{f.unit ? ` (${f.unit})` : ""}</div>
        <span style={{ fontSize:FONT.xs.size, fontWeight:900, color:couleurEtat, whiteSpace:"nowrap" }}>{STATUT_RELEVE[d.status]}</span>
      </div>
      {saisie}
      <div style={{ display:"flex", gap:5, flexWrap:"wrap", marginTop:8, alignItems:"center" }}>
        <span style={{ fontSize:FONT.xs.size, color:T.textMuted }}>État :</span>
        {ETATS_RELEVE.map(st => (
          <PuceReleve key={st} T={T} actif={d.status === st} tone={st === "TO_CONFIRM" ? "warning" : st === "UNKNOWN" ? "muted" : "blue"}
            disabled={st === "KNOWN" && d.value === null}
            title={st === "KNOWN" && d.value === null ? "Saisissez d'abord une réponse" : st === "UNKNOWN" ? "Efface la réponse" : undefined}
            onClick={() => onSaisie(st === "UNKNOWN" ? { value:null, status:"UNKNOWN" } : { value:d.value, status:st })}>{STATUT_RELEVE[st]}</PuceReleve>))}
      </div>
      {suggestion !== null && (
        <button type="button" className="inv-btn inv-btn-out inv-btn-sm" style={{ marginTop:8 }}
          onClick={() => onSaisie(entreeSuggestion(suggestion))}>Reprendre « {suggestion} » des lots possibles (à confirmer)</button>)}
      {rappels.map(r => <div key={r} style={{ fontSize:FONT.xs.size, color:T.textMuted, marginTop:5 }}>↳ {r}</div>)}
      {f.help && <div style={{ fontSize:FONT.xs.size, color:T.textMuted, marginTop:4 }}>{f.help}</div>}
    </div>
  );
}

function ReleveTechniqueVisiteCard({ releve, modeVisite, onChange, libellesPoints, T=THEMES_INV.dark }) {
  const [ouverte, setOuverte] = useState(null);
  const progression = progressionReleve(releve);
  const rappels = rappelsChecklist(modeVisite, libellesPoints);
  const suggestion = suggestionNombreLogements(modeVisite, releve);
  const saisir = (f, entree) => onChange(r => majChamp(r, f.scope, f.key, entree, NIVEAU_TOUS));
  return (
    <div className="inv-card" data-releve-technique-visite="">
      <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={ClipboardList} size={13}/>Relevé technique du bâtiment</span></div>
      <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:8}}>
        <div style={{fontSize:FONT.xs.size+1,color:T.textSub,lineHeight:1.45}}>
          Les mêmes questions que la fiche de relevé de Profero Plan. Rien n'est obligatoire : une question sans réponse reste « Inconnu ».
          Les questions par niveau sont répondues ici une fois pour tout le bien.
        </div>
        <div data-releve-progression="" style={{fontSize:FONT.xs.size+1,fontWeight:800,color:progression.essentielsInconnus.length ? WA : SU}}>
          {texteProgression(progression)}
        </div>
        {SECTIONS_RELEVE.map(sec => {
          const ouvert = ouverte === sec.key;
          const c = progressionRubrique(releve, sec.key);
          return (
            <div key={sec.key} style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.lg,background:T.card,overflow:"hidden"}}>
              <button type="button" onClick={() => setOuverte(ouvert ? null : sec.key)} aria-expanded={ouvert}
                style={{display:"flex",alignItems:"center",gap:8,width:"100%",padding:"10px 12px",background:T.sectionHd,border:"none",cursor:"pointer",fontFamily:"inherit",color:T.text,textAlign:"left",minHeight:44}}>
                <span style={{fontWeight:900,color:T.accent,width:18}}>{sec.key}</span>
                <span style={{flex:1,fontWeight:800,fontSize:FONT.sm.size}}>{sec.title}</span>
                <span style={{fontSize:FONT.xs.size,color:T.textMuted,whiteSpace:"nowrap"}}>{c.connus}/{c.total}{c.aConfirmer ? ` · ${c.aConfirmer} à conf.` : ""}</span>
                <Icon as={ouvert ? ChevronUp : ChevronDown} size={14}/>
              </button>
              {ouvert && (
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:8,padding:10}}>
                  {sec.fields.map(f => (
                    <ChampReleveVisite key={f.key} f={f} d={champReleve(releve, f.key, NIVEAU_TOUS)} T={T}
                      rappels={rappels[f.key] || []} suggestion={f.key === "target_units" ? suggestion : null}
                      onSaisie={entree => saisir(f, entree)}/>))}
                </div>)}
            </div>);
        })}
      </div>
    </div>
  );
}

// ── Relevé laser iMapper, par niveau (règles : releveLaserVisite.mjs) ───────
// Composants au niveau MODULE (état conservé d'un rendu à l'autre).
const LIBELLE_TYPE_PIECE = Object.fromEntries(TYPES_PIECE_RELEVE.map(t => [t.id, t.label]));
function BoutonFichierReleve({ accept, libelle, disabled, onFichier, T }) {
  return (
    <label style={{display:"inline-flex",alignItems:"center",gap:6,minHeight:40,padding:"8px 12px",borderRadius:RADIUS.md,border:`1px solid ${T.border}`,background:T.input,color:T.text,fontSize:FONT.xs.size+1,fontWeight:700,cursor:disabled ? "default" : "pointer",opacity:disabled ? .55 : 1}}>
      <Icon as={Upload} size={13}/>{libelle}
      <input type="file" accept={accept} disabled={disabled} style={{display:"none"}}
        onChange={e => { const f = e.target.files?.[0]; e.target.value = ""; if (f) onFichier(f); }}/>
    </label>
  );
}

function NiveauReleveLaser({ niveau, etat = {}, T, onMaj, onFichier, onVersion, onOuvrir, onSupprimer }) {
  const [hspSaisie, setHspSaisie] = useState(() => saisieHsp(niveau));
  const [erreurHsp, setErreurHsp] = useState("");
  useEffect(() => { setHspSaisie(saisieHsp(niveau)); setErreurHsp(""); }, [niveau.hsp_m, niveau.hsp_statut]); // eslint-disable-line react-hooks/exhaustive-deps
  const validerHsp = () => {
    const r = lireHsp(hspSaisie);
    if (!r.ok) { setErreurHsp(r.erreur); return; }
    setErreurHsp("");
    if (r.hsp_m !== niveau.hsp_m || r.hsp_statut !== niveau.hsp_statut) onMaj({ hsp_m:r.hsp_m, hsp_statut:r.hsp_statut });
  };
  const occupe = !!etat.enCours;
  const s = niveau.synthese;
  const alertes = alertesNiveau(niveau);
  const mesuree = niveau.hsp_statut === HSP_MESUREE;
  return (
    <div data-releve-laser-niveau={niveau.id} style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.lg,background:T.card,padding:10,display:"flex",flexDirection:"column",gap:8}}>
      <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"flex-end"}}>
        <label style={{display:"flex",flexDirection:"column",gap:3,flex:"1 1 140px",fontSize:FONT.xs.size,color:T.textMuted,fontWeight:700}}>
          Niveau
          <input className="inv-inp" value={niveau.libelle} onChange={e => onMaj({ libelle:e.target.value })} placeholder="RDC, R+1, Logement 2…" style={{width:"100%",textAlign:"left"}}/>
        </label>
        <label style={{display:"flex",flexDirection:"column",gap:3,flex:"0 1 150px",fontSize:FONT.xs.size,color:T.textMuted,fontWeight:700}}>
          Hauteur sous plafond (m)
          <input className="inv-inp" inputMode="decimal" value={hspSaisie} onChange={e => setHspSaisie(e.target.value)} onBlur={validerHsp}
            placeholder="non mesurée" style={{width:"100%",textAlign:"left"}}/>
        </label>
        <button type="button" onClick={onSupprimer} disabled={occupe} title="Supprimer ce niveau et ses fichiers"
          style={{minHeight:40,padding:"8px 10px",borderRadius:RADIUS.md,border:`1px solid ${T.border}`,background:"transparent",color:DA,cursor:"pointer",fontFamily:"inherit"}}>
          <Icon as={Trash2} size={14}/>
        </button>
      </div>
      <div data-releve-laser-hsp={mesuree ? "mesuree" : "inconnue"} style={{fontSize:FONT.xs.size+1,fontWeight:700,color:mesuree ? SU : WA}}>
        Hauteur sous plafond : {texteHsp(niveau)}
      </div>
      {erreurHsp && <div style={{fontSize:FONT.xs.size+1,color:DA,fontWeight:700}}>{erreurHsp}</div>}

      <div style={{display:"flex",flexWrap:"wrap",gap:8,alignItems:"center"}}>
        <BoutonFichierReleve accept=".dxf" T={T} disabled={occupe} onFichier={f => onFichier("dxf", f)}
          libelle={niveau.fichiers.dxf ? "Remplacer le DXF" : "Choisir le DXF (plan éditable)"}/>
        <BoutonFichierReleve accept=".pdf" T={T} disabled={occupe} onFichier={f => onFichier("pdf", f)}
          libelle={niveau.fichiers.pdf ? "Remplacer le PDF" : "Choisir le PDF (pour les devis)"}/>
      </div>
      {(niveau.fichiers.dxf || niveau.fichiers.pdf) && (
        <div style={{display:"flex",flexWrap:"wrap",gap:10,fontSize:FONT.xs.size+1}}>
          {["dxf", "pdf"].filter(k => niveau.fichiers[k]).map(k => (
            <button key={k} type="button" onClick={() => onOuvrir(niveau.fichiers[k].chemin)}
              style={{border:"none",background:"none",padding:0,color:T.accent,cursor:"pointer",fontFamily:"inherit",textDecoration:"underline",textAlign:"left"}}>
              {k.toUpperCase()} : {niveau.fichiers[k].nom}
            </button>))}
        </div>)}
      {etat.enCours && <div style={{fontSize:FONT.xs.size+1,color:T.textSub,fontWeight:700}}>{etat.enCours}</div>}
      {etat.erreur && <div data-releve-laser-erreur="" style={{fontSize:FONT.xs.size+1,color:DA,fontWeight:700}}>Erreur : {etat.erreur}</div>}
      {etat.choix && (
        <div style={{display:"flex",flexDirection:"column",gap:6,padding:8,borderRadius:RADIUS.md,border:`1px solid ${WA}`}}>
          <div style={{fontSize:FONT.xs.size+1,fontWeight:700,color:T.text}}>
            Ce DXF contient {etat.choix.length} versions du plan superposées (plan automatique lancé plusieurs fois sur iMapper). Laquelle importer ?
          </div>
          {etat.choix.map(v => (
            <button key={v.index} type="button" onClick={() => onVersion(v.index)}
              style={{minHeight:40,padding:"8px 12px",borderRadius:RADIUS.md,border:`1px solid ${T.border}`,background:T.input,color:T.text,cursor:"pointer",fontFamily:"inherit",textAlign:"left",fontSize:FONT.xs.size+1}}>
              Version {v.index} : {v.nb} pièce{v.nb > 1 ? "s" : ""}, {texteSurface(Math.round(v.aire * 100) / 100)}{v.noms?.length ? ` — ${v.noms.join(", ")}` : ""}
            </button>))}
        </div>)}

      {s ? (
        <div data-releve-laser-synthese="" style={{display:"flex",flexDirection:"column",gap:4}}>
          <table style={{width:"100%",borderCollapse:"collapse",fontSize:FONT.xs.size+1}}>
            <thead><tr style={{color:T.textMuted,textAlign:"left"}}>
              <th style={{padding:"4px 6px"}}>Pièce</th><th style={{padding:"4px 6px"}}>Type</th><th style={{padding:"4px 6px",textAlign:"right"}}>Surface</th>
            </tr></thead>
            <tbody>
              {s.pieces.map((p, i) => (
                <tr key={i} style={{borderTop:`1px solid ${T.border}`}}>
                  <td style={{padding:"4px 6px",color:T.text}}>{p.nom}</td>
                  <td style={{padding:"4px 6px",color:T.textSub}}>{LIBELLE_TYPE_PIECE[p.type] || "Autre"}</td>
                  <td style={{padding:"4px 6px",textAlign:"right",whiteSpace:"nowrap"}}>{texteSurface(p.surface_m2)}</td>
                </tr>))}
              <tr style={{borderTop:`2px solid ${T.border}`,fontWeight:800}}>
                <td style={{padding:"4px 6px"}} colSpan={2}>Total {niveau.libelle || "niveau"} — {s.nb_pieces} pièce{s.nb_pieces > 1 ? "s" : ""}</td>
                <td style={{padding:"4px 6px",textAlign:"right",whiteSpace:"nowrap"}}>{texteSurface(s.surface_totale_m2)}</td>
              </tr>
            </tbody>
          </table>
          <div style={{fontSize:FONT.xs.size,color:T.textMuted}}>
            Surfaces au sol calculées sur la géométrie du DXF{s.version_plan ? ` (version ${s.version_plan} du plan)` : ""}{niveau.importe_le ? ` — importé le ${new Date(niveau.importe_le).toLocaleDateString("fr-FR")}${niveau.importe_par ? ` par ${niveau.importe_par}` : ""}` : ""}.
          </div>
        </div>
      ) : (!etat.enCours && <div style={{fontSize:FONT.xs.size+1,color:T.textMuted}}>Pas encore de DXF : aucune surface tant que le plan iMapper n'est pas déposé.</div>)}
      {alertes.length > 0 && (
        <div data-releve-laser-alertes="" style={{display:"flex",flexDirection:"column",gap:3}}>
          {alertes.map((a, i) => (
            <div key={i} style={{display:"flex",gap:6,alignItems:"flex-start",fontSize:FONT.xs.size+1,color:WA,lineHeight:1.4}}>
              <Icon as={AlertTriangle} size={12}/><span>{a.texte}</span>
            </div>))}
        </div>)}
    </div>
  );
}

function ReleveLaserVisiteCard({ releve, etats = {}, T=THEMES_INV.dark, onAjouter, onMaj, onFichier, onVersion, onOuvrir, onSupprimer }) {
  const totaux = totauxReleveLaser(releve);
  return (
    <div className="inv-card" data-releve-laser-visite="">
      <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={LayoutGrid} size={13}/>Relevé laser (iMapper)</span></div>
      <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:10}}>
        <div style={{fontSize:FONT.xs.size+1,color:T.textSub,lineHeight:1.45}}>
          Un niveau par plan iMapper. Dans iMapper, lancez le plan automatique, puis exportez « pour AutoCAD (plan éditable) » (DXF) et le PDF « pour les devis », et déposez-les ici.
          Les surfaces sont lues dans le DXF ; la hauteur sous plafond est à saisir si vous l'avez mesurée.
        </div>
        {releve.niveaux.map(n => (
          <NiveauReleveLaser key={n.id} niveau={n} etat={etats[n.id]} T={T}
            onMaj={patch => onMaj(n.id, patch)} onFichier={(type, f) => onFichier(n.id, type, f)}
            onVersion={v => onVersion(n.id, v)} onOuvrir={onOuvrir} onSupprimer={() => onSupprimer(n.id)}/>))}
        {totaux.nb_niveaux > 0 && (
          <div data-releve-laser-total="" style={{fontSize:FONT.sm.size,fontWeight:800,color:T.text}}>
            Total relevé : {texteSurface(totaux.surface_totale_m2)} — {totaux.nb_pieces} pièce{totaux.nb_pieces > 1 ? "s" : ""}, {totaux.nb_niveaux_importes}/{totaux.nb_niveaux} niveau{totaux.nb_niveaux > 1 ? "x" : ""} importé{totaux.nb_niveaux_importes > 1 ? "s" : ""}
            {!totaux.complet && <span style={{color:WA}}> (partiel : niveau sans DXF)</span>}
          </div>)}
        <button type="button" onClick={onAjouter}
          style={{alignSelf:"flex-start",display:"inline-flex",alignItems:"center",gap:6,minHeight:40,padding:"8px 14px",borderRadius:RADIUS.md,border:`1px dashed ${T.border}`,background:"transparent",color:T.accent,fontWeight:800,cursor:"pointer",fontFamily:"inherit"}}>
          <Icon as={Plus} size={14}/>Ajouter un niveau
        </button>
      </div>
    </div>
  );
}

// Photos des éléments techniques (liste : POINTS_PHOTO_TECHNIQUES de
// visiteTerrainPhotos.mjs). Points photo seulement : pas de statut, aucun
// effet sur l'avancement de la visite. Envoi et vignettes : ceux de la visite.
function PhotosTechniquesVisiteCard({ photos, T=THEMES_INV.dark, envoiEnCours, onPhoto, rendreVignettes }) {
  const compte = comptePhotosParPoint(photos);
  const faits = POINTS_PHOTO_TECHNIQUES.filter(p => compte[p.cle] > 0).length;
  return (
    <div className="inv-card">
      <div className="inv-card-hd blue">
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Camera} size={13}/>Photos des éléments techniques</span>
        <span style={{fontFamily:"'DM Mono',monospace",color:T.accent}}>{faits}/{POINTS_PHOTO_TECHNIQUES.length}</span>
      </div>
      <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:8}}>
        <div style={{fontSize:FONT.xs.size,color:T.textMuted}}>Les éléments dont dépendent les plans et la découpe. Une photo par élément suffit ; un élément sans photo reste « pas de photo ».</div>
        {POINTS_PHOTO_TECHNIQUES.map(p => {
          const n = compte[p.cle] || 0;
          return (
            <div key={p.cle} style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.md,background:T.input,padding:"8px 10px",display:"flex",flexDirection:"column",gap:6}}>
              <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,flexWrap:"wrap"}}>
                <div style={{minWidth:0,flex:"1 1 180px"}}>
                  <div style={{fontSize:FONT.sm.size,fontWeight:800,color:T.text}}>{p.libelle}</div>
                  <div style={{fontSize:FONT.xs.size,color:T.textMuted}}>{p.aide}</div>
                </div>
                <div style={{display:"flex",alignItems:"center",gap:8}}>
                  <span style={{fontSize:FONT.xs.size,fontWeight:800,color:n ? T.accent : T.textMuted}}>{n ? `${n} photo${n > 1 ? "s" : ""}` : "pas de photo"}</span>
                  <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => onPhoto(p.cle)} disabled={!!envoiEnCours} title={`Ajouter une photo « ${p.libelle} »`}>
                    <Icon as={Camera} size={12}/> Photo
                  </button>
                </div>
              </div>
              {n > 0 && rendreVignettes(p.cle)}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// Indicateur « Prêt pour Plan et Découpe » (calcul : pretPlanDecoupe.mjs,
// mêmes critères que le bilan de préparation de Profero Plan). Affichage
// seulement, recalculé à chaque changement de la visite ; rien n'est
// enregistré. Listes repliables en <details> : aucun état React ici.
const TON_PRET = {
  pas_pret: SEMANTIC.danger,
  partiel: SEMANTIC.warning,
  pret_avec_reserves: SEMANTIC.info,
  pret: SEMANTIC.success,
};
function LignePretPlan({ m, T }) {
  return (
    <div style={{fontSize:FONT.xs.size+1,color:T.textSub,padding:"4px 0",borderBottom:`1px solid ${T.rowBorder}`,lineHeight:1.4}}>
      • <span style={{fontWeight:800,color:T.text}}>{m.texte}</span>
      {m.ou && <div style={{fontSize:FONT.xs.size,color:T.textMuted,paddingLeft:10}}>→ {m.ou}</div>}
    </div>
  );
}
function PretPlanDecoupeCard({ etat, T=THEMES_INV.dark }) {
  const ton = TON_PRET[etat.niveau] || SEMANTIC.warning;
  const repli = (titre, n, contenu, attr) => n > 0 && (
    <details {...attr} style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.md,background:T.input,padding:"6px 10px"}}>
      <summary style={{cursor:"pointer",fontSize:FONT.xs.size+1,fontWeight:800,color:T.text}}>{titre} ({n})</summary>
      <div style={{marginTop:6}}>{contenu}</div>
    </details>
  );
  return (
    <div className="inv-card" data-pret-plan-decoupe={etat.niveau}>
      <div className="inv-card-hd blue">
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={ClipboardList} size={13}/>Prêt pour Plan et Découpe</span>
        <span style={{padding:"3px 10px",borderRadius:RADIUS.pill,background:ton.bg,border:`1px solid ${ton.border}`,color:ton.color,fontWeight:900,fontSize:FONT.xs.size+1}}>{etat.libelle}</span>
      </div>
      <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:8}}>
        <div style={{fontSize:FONT.sm.size,color:T.text,fontWeight:700,lineHeight:1.45}}>{etat.phrase}</div>
        <div style={{fontSize:FONT.xs.size,color:T.textMuted}}>Mêmes critères que le bilan de préparation de Profero Plan. Rien n'est obligatoire pour enregistrer la visite.</div>
        {etat.manques.length > 0 && (
          <div data-pret-manques="">
            <div className="inv-kpi-lbl" style={{color:ton.color}}>Ce qui manque encore ({etat.manques.length})</div>
            {etat.manques.map(m => <LignePretPlan key={m.code} m={m} T={T}/>)}
          </div>)}
        {repli("À confirmer", etat.reserves.length, etat.reserves.map(m => <LignePretPlan key={m.code} m={m} T={T}/>), { "data-pret-reserves": "" })}
        {repli("À faire dans Profero Plan", etat.a_faire_plan.length, etat.a_faire_plan.map(m => <LignePretPlan key={m.code} m={m} T={T}/>), { "data-pret-a-faire-plan": "" })}
        {repli("Déjà recueilli", etat.acquis.length, etat.acquis.map(m => <LignePretPlan key={m.code} m={m} T={T}/>), { "data-pret-acquis": "" })}
      </div>
    </div>
  );
}

function ModeVisiteTerrainOnglet({ bien, profil, T=THEMES_INV.dark, onSaved, photoDirecte=null, onPhotoDirectePrise=null }) {
  // Téléphone (projet invest-mobile, lot 3) : une seule colonne, saisie d'abord.
  const tel = useIsMobile();
  const [data, setData] = useState(() => normaliseModeVisiteTerrain(bien));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [msg, setMsg] = useState("");
  const autoSaveRef = useRef(null);
  const bootRef = useRef(true);
  const latestRef = useRef(data);
  const utilisateursConseillers = useUtilisateursConseillers();

  // ── Photos de visite (règles : visiteTerrainPhotos.mjs) ──────────────────
  // Fichiers dans invest-documents/biens/{id}/photos/ (dossier Photos du bien),
  // liste dans visite_data.mode_visite_terrain.photos.
  const inputPhotoRef = useRef(null);
  const pointPhotoRef = useRef(POINT_GENERAL);
  const [envoiPhotos, setEnvoiPhotos] = useState("");
  // Chemins supprimés depuis cet écran : jamais réintroduits par la fusion.
  const photosSupprimeesRef = useRef(new Set());
  // Change la liste de photos ET l'écrit tout de suite (sans attendre la
  // sauvegarde automatique) : une photo envoyée est enregistrée même si
  // l'écran est quitté ou rechargé juste après.
  const appliquerPhotos = async (transformer) => {
    const prev = latestRef.current;
    const next = transformer(prev);
    latestRef.current = next;
    setData(next);
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    await save({ silent:true });
  };
  const [urlsPhotos, setUrlsPhotos] = useState({});
  const cheminsPhotos = (data.photos || []).map(p => p.chemin).join("|");
  useEffect(() => {
    const chemins = cheminsPhotos ? cheminsPhotos.split("|") : [];
    const manquants = chemins.filter(c => !urlsPhotos[c]);
    if (!manquants.length) return;
    let annule = false;
    supabase.storage.from("invest-documents").createSignedUrls(manquants, 3600).then(({ data: liens }) => {
      if (annule || !liens) return;
      setUrlsPhotos(prev => ({ ...prev, ...Object.fromEntries(liens.filter(l => l.signedUrl && l.path).map(l => [l.path, l.signedUrl])) }));
    });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cheminsPhotos]);

  const ouvrirAjoutPhoto = (point = POINT_GENERAL) => {
    pointPhotoRef.current = point;
    if (inputPhotoRef.current) { inputPhotoRef.current.value = ""; inputPhotoRef.current.click(); }
  };
  const envoyerPhotos = async (fichiers) => {
    const liste = Array.from(fichiers || []).filter(f => String(f.type || "").startsWith("image/"));
    if (!liste.length || !bien?.id) return;
    const places = placesRestantes(latestRef.current.photos);
    if (places === 0) { setMsg("Erreur : nombre maximal de photos atteint pour cette visite."); return; }
    const point = pointPhotoRef.current;
    const entrees = [];
    const erreurs = [];
    const debut = Date.now();
    for (const [i, f] of liste.slice(0, places).entries()) {
      setEnvoiPhotos(`Envoi photo ${i + 1}/${Math.min(liste.length, places)}…`);
      try {
        const chemin = cheminPhotoVisite(bien.id, point, debut + i);
        if (!chemin) throw new Error("bien non reconnu");
        const jpeg = await redimensionnerEnJpeg(f);
        const { error } = await supabase.storage.from("invest-documents").upload(chemin, jpeg, { contentType:"image/jpeg", upsert:false });
        if (error) throw error;
        entrees.push({ chemin, point, ajoute_le:new Date().toISOString(), ajoute_par:profil?.nom || "" });
      } catch (e) { erreurs.push(`${f.name || "photo"} : ${e?.message || "erreur inconnue"}`); }
    }
    setEnvoiPhotos("");
    if (entrees.length) {
      await appliquerPhotos(prev => ({ ...prev, photos:ajouterPhotos(prev.photos, entrees), docs:{ ...prev.docs, photos:true } }));
    }
    if (erreurs.length) setMsg(`Erreur : ${erreurs.length} photo(s) non envoyée(s) — ${erreurs[0]}`);
    else if (liste.length > places) setMsg(`Erreur : ${liste.length - places} photo(s) non ajoutée(s), maximum atteint.`);
    else setMsg(`${entrees.length} photo${entrees.length > 1 ? "s" : ""} ajoutée${entrees.length > 1 ? "s" : ""}`);
    setTimeout(() => setMsg(""), 3500);
  };
  const supprimerPhoto = async (chemin) => {
    if (!window.confirm("Supprimer cette photo de la visite ?\n\nLe fichier est aussi retiré du dossier Photos du bien.")) return;
    photosSupprimeesRef.current.add(chemin);
    if (cheminDuBien(bien?.id, chemin)) await supabase.storage.from("invest-documents").remove([chemin]);
    await appliquerPhotos(prev => ({ ...prev, photos:retirerPhoto(prev.photos, chemin) }));
  };
  // Photo prise par le bouton « Photo » de l'en-tête de la fiche (téléphone) :
  // elle suit le MÊME chemin que « Ajouter des photos » (envoyerPhotos), sans
  // point de contrôle particulier. Traitée une seule fois.
  const photoDirecteTraitee = useRef(0);
  useEffect(() => {
    if (!photoDirecte?.ts || photoDirecteTraitee.current === photoDirecte.ts) return;
    photoDirecteTraitee.current = photoDirecte.ts;
    onPhotoDirectePrise?.();
    pointPhotoRef.current = POINT_GENERAL;
    envoyerPhotos(photoDirecte.fichiers);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [photoDirecte?.ts]);
  // ── Relevé laser iMapper (règles : releveLaserVisite.mjs) ─────────────────
  // Fichiers d'origine dans invest-documents/biens/{id}/releve/, liste dans
  // visite_data.mode_visite_terrain.releve_laser. Même garde-fous que les
  // photos : écriture immédiate après un import ou une suppression, fusion
  // avec la base à chaque sauvegarde, niveaux supprimés jamais réintroduits.
  const niveauxSupprimesRef = useRef(new Set());
  const dxfEnAttenteRef = useRef({});
  const [etatsReleve, setEtatsReleve] = useState({});
  const etatReleve = (id, e) => setEtatsReleve(prev => ({ ...prev, [id]: e }));
  const appliquerReleveLaser = async (transformer) => {
    const prev = latestRef.current;
    const next = { ...prev, releve_laser:transformer(prev.releve_laser) };
    latestRef.current = next;
    setData(next);
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    return save({ silent:true });
  };
  const ajouterNiveauReleve = () => {
    const n = nouveauNiveau(latestRef.current.releve_laser, Date.now());
    if (!n) { setMsg("Erreur : nombre maximal de niveaux atteint."); return; }
    appliquerReleveLaser(r => ajouterNiveau(r, n));
  };
  // Libellé et hauteur : sauvegarde automatique, comme les autres champs.
  const majNiveauReleve = (id, patch) => {
    setData(prev => {
      const next = { ...prev, releve_laser:majNiveau(prev.releve_laser, id, patch) };
      latestRef.current = next;
      return next;
    });
  };
  const deposerFichierReleve = async (id, type, fichier, version = null) => {
    if (!bien?.id || !fichier) return;
    if (extensionFichier(fichier.name) !== type) { etatReleve(id, { erreur:`choisissez un fichier .${type}` }); return; }
    let synthese = null;
    if (type === "dxf") {
      etatReleve(id, { enCours:"Lecture…" });
      let texteDxf;
      // DXF R12 d'iMapper : page de code ANSI 1252 (comme releveImapperImport.js).
      try { texteDxf = new TextDecoder("windows-1252").decode(await fichier.arrayBuffer()); }
      catch { etatReleve(id, { erreur:"fichier illisible." }); return; }
      const res = analyserDxfNiveau(texteDxf, { version });
      if (res.choix === "version") { dxfEnAttenteRef.current[id] = fichier; etatReleve(id, { choix:res.versions }); return; }
      if (!res.ok) { etatReleve(id, { erreur:res.erreur }); return; }
      synthese = res.synthese;
    }
    etatReleve(id, { enCours:"Envoi…" });
    const chemin = cheminReleveVisite(bien.id, id, Date.now(), type);
    if (!chemin) { etatReleve(id, { erreur:"bien ou niveau non reconnu." }); return; }
    // Fichier d'origine envoyé tel quel (Profero Plan pourra le réimporter).
    const { error } = await supabase.storage.from("invest-documents").upload(chemin, fichier, { contentType:type === "pdf" ? "application/pdf" : (fichier.type || "application/dxf"), upsert:false });
    if (error) { etatReleve(id, { erreur:`envoi impossible — ${error.message}` }); return; }
    const avant = (latestRef.current.releve_laser?.niveaux || []).find(n => n.id === id);
    if (!avant || niveauxSupprimesRef.current.has(id)) { await supabase.storage.from("invest-documents").remove([chemin]); etatReleve(id, {}); return; }
    const ancien = avant.fichiers?.[type]?.chemin;
    const ok = await appliquerReleveLaser(r => majNiveau(r, id, n => ({
      fichiers:{ ...n.fichiers, [type]:{ chemin, nom:fichier.name } },
      ...(type === "dxf" ? { synthese, importe_le:new Date().toISOString(), importe_par:profil?.nom || "" } : {}),
    })));
    // Ancien fichier remplacé : retiré seulement une fois la liste enregistrée.
    if (ok && ancien && ancien !== chemin && cheminReleveDuBien(bien.id, ancien)) await supabase.storage.from("invest-documents").remove([ancien]);
    delete dxfEnAttenteRef.current[id];
    etatReleve(id, ok ? {} : { erreur:"fichier envoyé mais visite non enregistrée, réessayez." });
  };
  const choisirVersionReleve = (id, version) => {
    const f = dxfEnAttenteRef.current[id];
    if (f) deposerFichierReleve(id, "dxf", f, version);
  };
  const supprimerNiveauReleve = async (id) => {
    const n = (latestRef.current.releve_laser?.niveaux || []).find(x => x.id === id);
    if (!n) return;
    if (!window.confirm(`Supprimer le niveau « ${n.libelle || "sans nom"} » du relevé laser ?\n\nSes fichiers DXF et PDF sont aussi supprimés.`)) return;
    niveauxSupprimesRef.current.add(id);
    const chemins = cheminsFichiersNiveau(bien?.id, n);
    if (chemins.length) await supabase.storage.from("invest-documents").remove(chemins);
    await appliquerReleveLaser(r => retirerNiveau(r, id));
    etatReleve(id, undefined);
  };
  const ouvrirFichierReleve = async (chemin) => {
    if (!cheminReleveDuBien(bien?.id, chemin)) return;
    const fenetre = window.open("", "_blank");
    const { data: lien, error } = await supabase.storage.from("invest-documents").createSignedUrl(chemin, 600);
    if (error || !lien?.signedUrl) { fenetre?.close(); setMsg(`Erreur : fichier introuvable — ${error?.message || ""}`); return; }
    if (fenetre) fenetre.location.href = lien.signedUrl; else window.location.href = lien.signedUrl;
  };

  const libellePoint = (point) => point === POINT_GENERAL ? "Général" : (VISITE_TERRAIN_POINTS.flatMap(g => g.items).find(([k]) => k === point)?.[1] || libellePointTechnique(point) || point);
  const comptePhotos = comptePhotosParPoint(data.photos);
  const Vignettes = ({ liste, taille = 56, avecLibelle = false }) => (
    <div style={{display:"flex",flexWrap:"wrap",gap:6}}>
      {liste.map(p => (
        <div key={p.chemin} style={{position:"relative",width:taille,display:"flex",flexDirection:"column",gap:2}}>
          <a href={urlsPhotos[p.chemin] || undefined} target="_blank" rel="noreferrer" title={`${libellePoint(p.point)}${p.ajoute_par ? " — " + p.ajoute_par : ""}${p.ajoute_le ? " — " + new Date(p.ajoute_le).toLocaleString("fr-FR") : ""}`}
            style={{display:"block",width:taille,height:taille,borderRadius:RADIUS.md,overflow:"hidden",border:`1px solid ${T.border}`,background:T.input}}>
            {urlsPhotos[p.chemin]
              ? <img src={urlsPhotos[p.chemin]} alt={libellePoint(p.point)} style={{width:"100%",height:"100%",objectFit:"cover"}}/>
              : <span style={{display:"flex",alignItems:"center",justifyContent:"center",height:"100%",fontSize:FONT.xs.size,color:T.textMuted}}>…</span>}
          </a>
          <button type="button" onClick={() => supprimerPhoto(p.chemin)} title="Supprimer la photo"
            style={{position:"absolute",top:2,right:2,width:18,height:18,borderRadius:9,border:"none",background:"rgba(0,0,0,.6)",color:"white",fontSize:11,lineHeight:"18px",padding:0,cursor:"pointer"}}>×</button>
          {avecLibelle && <span style={{fontSize:FONT.xs.size-1,color:T.textMuted,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{libellePoint(p.point)}</span>}
        </div>
      ))}
    </div>
  );

  useEffect(() => {
    const next = normaliseModeVisiteTerrain(bien);
    setData(next);
    latestRef.current = next;
    bootRef.current = true;
    photosSupprimeesRef.current = new Set();
    niveauxSupprimesRef.current = new Set();
    dxfEnAttenteRef.current = {};
    setEtatsReleve({});
    // Rattrapage : photos déposées dans le dossier du bien mais absentes de la
    // liste de la visite (voir visiteTerrainPhotos.mjs).
    if (!bien?.id) return;
    let annule = false;
    supabase.storage.from("invest-documents").list(`biens/${bien.id}/photos`, { limit:1000 }).then(({ data: fichiers, error }) => {
      if (annule || error || !Array.isArray(fichiers)) return;
      const orphelines = photosOrphelines(bien.id, latestRef.current.photos, fichiers.map(f => f.name))
        .filter(e => !photosSupprimeesRef.current.has(e.chemin));
      if (!orphelines.length) return;
      appliquerPhotos(prev => ({ ...prev, photos:ajouterPhotos(prev.photos, orphelines), docs:{ ...prev.docs, photos:true } }));
      setMsg(`${orphelines.length} photo${orphelines.length > 1 ? "s" : ""} retrouvée${orphelines.length > 1 ? "s" : ""} et rattachée${orphelines.length > 1 ? "s" : ""} à la visite`);
      setTimeout(() => setMsg(""), 4000);
    });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bien?.id]);

  const updateData = (patch) => {
    setData(prev => {
      const next = { ...prev, ...patch };
      latestRef.current = next;
      return next;
    });
  };
  const updatePoint = (key, patch) => {
    setData(prev => {
      const next = { ...prev, points:{ ...prev.points, [key]:{ ...(prev.points?.[key] || {}), ...patch } } };
      latestRef.current = next;
      return next;
    });
  };
  // Relevé technique : même chemin que le reste (état → sauvegarde automatique).
  const updateReleve = (transformer) => {
    setData(prev => {
      const next = { ...prev, releve_technique:transformer(prev.releve_technique) };
      latestRef.current = next;
      return next;
    });
  };
  const updateDoc = (key, value) => {
    setData(prev => {
      const next = { ...prev, docs:{ ...prev.docs, [key]: value } };
      latestRef.current = next;
      return next;
    });
  };
  const setGroupStatus = (items, statut) => {
    setData(prev => {
      const nextPoints = { ...prev.points };
      items.forEach(([key]) => { nextPoints[key] = { ...(nextPoints[key] || {}), statut }; });
      const next = { ...prev, points:nextPoints };
      latestRef.current = next;
      return next;
    });
  };

  const pointLabels = VISITE_TERRAIN_POINTS.flatMap(g => g.items);
  const statusDone = pointLabels.filter(([key]) => !!latestRef.current.points?.[key]?.statut).length;
  const decisionDone = ["date_visite", "interet", "conclusion", "potentiel_decoupe", "prochaine_action"].filter(k => String(latestRef.current[k] || "").trim()).length;
  const docsDone = VISITE_TERRAIN_DOCS.filter(([key]) => !!latestRef.current.docs?.[key]).length;
  const total = pointLabels.length + 5 + VISITE_TERRAIN_DOCS.length;
  const done = statusDone + decisionDone + docsDone;
  const pct = Math.min(100, Math.round((done / Math.max(total, 1)) * 100));
  const missing = [
    ...(!data.date_visite ? ["Date de visite"] : []),
    ...(!data.interet ? ["Intérêt du bien"] : []),
    ...(!data.conclusion ? ["Décision rapide"] : []),
    ...(!data.potentiel_decoupe ? ["Potentiel de découpe"] : []),
    ...(!data.prochaine_action ? ["Prochaine action"] : []),
    ...pointLabels.filter(([key]) => !data.points?.[key]?.statut).map(([,label]) => label),
    ...VISITE_TERRAIN_DOCS.filter(([key]) => !data.docs?.[key]).map(([,label]) => label),
  ];
  const problemes = pointLabels.filter(([key]) => data.points?.[key]?.statut === "Problème").map(([,label]) => label);
  const aVerifier = pointLabels.filter(([key]) => data.points?.[key]?.statut === "À vérifier").map(([,label]) => label);
  const docsChecked = VISITE_TERRAIN_DOCS.filter(([key]) => !!data.docs?.[key]).length;
  // « Prêt pour Plan et Découpe » : recalculé depuis l'état de l'écran à chaque changement (rien d'enregistré).
  const pretPlan = useMemo(() => pretPourPlanDecoupe(data), [data]);

  const save = async ({ silent=false } = {}) => {
    if (!bien?.id) return;
    const d = latestRef.current;
    setSaving(true);
    setMsg("");
    // On repart de la fiche telle qu'elle est en base (et non de celle chargée
    // à l'ouverture) : une autre sauvegarde a pu passer entre-temps.
    const { data: frais } = await supabase.from("invest_biens").select("visite_data").eq("id", bien.id).maybeSingle();
    const baseVisite = frais?.visite_data || bien.visite_data || {};
    const photosEcrites = fusionnerPhotosVisite(d.photos, baseVisite.mode_visite_terrain?.photos, [...photosSupprimeesRef.current]);
    const releveLaserEcrit = fusionnerReleveLaser(d.releve_laser, baseVisite.mode_visite_terrain?.releve_laser, [...niveauxSupprimesRef.current]);
    const mode_visite_terrain = {
      ...d,
      photos: photosEcrites,
      releve_technique: normaliserReleveTechnique(d.releve_technique),
      releve_laser: releveLaserEcrit,
      docs: { ...(d.docs || {}), ...(photosEcrites.length ? { photos:true } : {}) },
      conseiller: d.conseiller || profil?.nom || bien.conseiller_profero || "",
      completion_pct: pct,
      updated_at: new Date().toISOString(),
    };
    const visite_data = {
      ...baseVisite,
      mode_visite_terrain,
      conclusion: {
        ...(baseVisite.conclusion || {}),
        recommandation: d.conclusion === "Offre possible" ? "Passer à l'offre" : d.conclusion === "Abandonner" ? "Abandonner" : (baseVisite.conclusion?.recommandation || ""),
        prochaine_etape: d.prochaine_action || baseVisite.conclusion?.prochaine_etape || "",
        commentaire_conseiller: d.commentaire || baseVisite.conclusion?.commentaire_conseiller || "",
      },
    };
    const payload = {
      visite_data,
      date_visite: d.date_visite || bien.date_visite || null,
      date_relance: d.prochaine_action_date || bien.date_relance || null,
      // Le statut du bien (avis du conseiller) n'est PAS écrit ici : la visite
      // ne change jamais l'avis (projet statuts-biens-avis). Elle alimente
      // l'avancement (« Visité ») par sa date.
      statut_relance: d.prochaine_action || bien.statut_relance || null,
    };
    const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
    setSaving(false);
    if (error) {
      setMsg(`Erreur sauvegarde : ${error.message}`);
      if (!silent) alert("Erreur sauvegarde visite terrain : " + error.message);
      return false;
    }
    // Photos enregistrées par ailleurs et inconnues de l'écran : on les affiche.
    if (photosEcrites.length !== (latestRef.current.photos || []).length) {
      const next = { ...latestRef.current, photos:fusionnerPhotosVisite(latestRef.current.photos, photosEcrites, [...photosSupprimeesRef.current]) };
      latestRef.current = next;
      setData(next);
    }
    // Niveaux ou fichiers du relevé laser enregistrés par ailleurs et inconnus de l'écran : on les affiche.
    const cleFichiers = n => `${n.id}|${n.fichiers?.dxf?.chemin || ""}|${n.fichiers?.pdf?.chemin || ""}`;
    const clesEcran = new Set((latestRef.current.releve_laser?.niveaux || []).map(cleFichiers));
    if (releveLaserEcrit.niveaux.some(n => !clesEcran.has(cleFichiers(n)))) {
      const next = { ...latestRef.current, releve_laser:fusionnerReleveLaser(latestRef.current.releve_laser, releveLaserEcrit, [...niveauxSupprimesRef.current]) };
      latestRef.current = next;
      setData(next);
    }
    setSaved(true);
    if (!silent) setMsg("Visite terrain sauvegardée");
    setTimeout(() => { setSaved(false); if (!silent) setMsg(""); }, 2200);
    onSaved?.();
    return true;
  };

  useEffect(() => {
    if (bootRef.current) { bootRef.current = false; return; }
    if (autoSaveRef.current) clearTimeout(autoSaveRef.current);
    autoSaveRef.current = setTimeout(() => save({ silent:true }), 700);
    return () => { if (autoSaveRef.current) clearTimeout(autoSaveRef.current); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  const getStatusMeta = (st) => VISITE_TERRAIN_STATUS_META[st] || { color:T.textMuted, bg:T.input, border:T.border, label:st || "—", short:"—" };
  const quickBtnBase = {
    borderRadius:RADIUS.md,
    fontFamily:"inherit",
    cursor:"pointer",
    transition:"all .12s",
    fontWeight:900,
    border:`1px solid ${T.border}`,
    background:T.input,
    color:T.textSub,
  };

  const ChoiceButton = ({ value, activeValue, onClick, tone="blue", children, style }) => {
    const active = activeValue === value;
    const isDanger = value === "Abandonner" || tone === "danger";
    const isSuccess = value === "Offre possible" || value === "Oui" || tone === "success";
    const activeColor = isDanger ? DA : isSuccess ? SU : tone === "warning" ? WA : T.accent;
    const activeBg = isDanger ? SEMANTIC.danger.bg : isSuccess ? SEMANTIC.success.bg : tone === "warning" ? SEMANTIC.warning.bg : T.accentBg;
    const activeBorder = isDanger ? SEMANTIC.danger.border : isSuccess ? SEMANTIC.success.border : tone === "warning" ? SEMANTIC.warning.border : T.accentBorder;
    return (
      <button
        type="button"
        onClick={onClick}
        style={{
          ...quickBtnBase,
          background:active ? activeBg : T.input,
          border:`1px solid ${active ? activeBorder : T.border}`,
          color:active ? activeColor : T.textSub,
          padding:"9px 10px",
          minHeight:38,
          ...style,
        }}
      >{children || value}</button>
    );
  };

  const StatusButtons = ({ itemKey, row }) => (
    <div style={{display:"grid",gridTemplateColumns:"repeat(4,1fr)",gap:5}}>
      {["OK", "À vérifier", "Problème", "Non vu"].map(st => {
        const meta = getStatusMeta(st);
        const active = row.statut === st;
        return (
          <button
            key={st}
            type="button"
            onClick={() => updatePoint(itemKey, { statut:st })}
            title={meta.label}
            style={{
              ...quickBtnBase,
              padding:"7px 5px",
              minHeight:34,
              fontSize:FONT.xs.size+1,
              background:active ? meta.bg : T.card,
              border:`1px solid ${active ? meta.border : T.border}`,
              color:active ? meta.color : T.textMuted,
            }}
          >{st === "À vérifier" ? "À vérif." : st}</button>
        );
      })}
    </div>
  );

  const DocTile = ({ itemKey, label }) => {
    const active = !!data.docs?.[itemKey];
    return (
      <button
        type="button"
        onClick={() => updateDoc(itemKey, !active)}
        style={{
          display:"flex",
          alignItems:"center",
          gap:8,
          textAlign:"left",
          fontFamily:"inherit",
          cursor:"pointer",
          borderRadius:RADIUS.md,
          padding:"9px 10px",
          border:`1px solid ${active ? SEMANTIC.success.border : T.border}`,
          background:active ? SEMANTIC.success.bg : T.input,
          color:active ? SU : T.textSub,
          fontWeight:800,
        }}
      >
        <span style={{width:20,height:20,borderRadius:6,border:`1px solid ${active ? SU : T.border}`,display:"flex",alignItems:"center",justifyContent:"center",background:active ? SU : T.card,color:active ? "white" : T.textMuted,fontSize:12,fontWeight:900}}>{active ? "✓" : ""}</span>
        <span>{label}</span>
      </button>
    );
  };

  return (
    <div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"300px 1fr",gap:16,alignItems:"start"}}>
      <input ref={inputPhotoRef} type="file" accept="image/*" multiple style={{display:"none"}} onChange={e => envoyerPhotos(e.target.files)}/>
      <div className="inv-visite-resume" style={{position:"sticky",top:14,display:"flex",flexDirection:"column",gap:12}}>
        <div className="inv-card">
          <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={PhoneIcon} size={13}/>Visite terrain rapide</span></div>
          <div className="inv-card-bd">
            {msg && <div style={{fontSize:FONT.xs.size+1,color:msg.startsWith("Erreur")?DA:SU,fontWeight:800,marginBottom:8}}>{msg}</div>}
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:8}}>
              <div>
                <div className="inv-kpi-lbl">Complétion terrain</div>
                <div style={{fontSize:FONT.h2.size,fontWeight:900,color:T.text,lineHeight:1}}>{pct}%</div>
              </div>
              <div style={{fontSize:FONT.xs.size,color:T.textMuted,textAlign:"right"}}>{done}/{total}<br/>réponses</div>
            </div>
            <div style={{height:8,borderRadius:RADIUS.pill,background:T.input,overflow:"hidden",border:`1px solid ${T.border}`}}>
              <div style={{height:"100%",width:`${pct}%`,background:pct>=80?SU:pct>=45?WA:DA,transition:"width .2s"}}/>
            </div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginTop:12}}>
              <div style={{padding:8,borderRadius:RADIUS.md,background:SEMANTIC.danger.bg,border:`1px solid ${SEMANTIC.danger.border}`,color:DA,fontWeight:800,fontSize:FONT.sm.size}}>⚠ {problemes.length} problème{problemes.length>1?"s":""}</div>
              <div style={{padding:8,borderRadius:RADIUS.md,background:SEMANTIC.warning.bg,border:`1px solid ${SEMANTIC.warning.border}`,color:WA,fontWeight:800,fontSize:FONT.sm.size}}>⏳ {aVerifier.length} à vérifier</div>
            </div>
            <div style={{marginTop:10,padding:10,borderRadius:RADIUS.md,background:T.input,border:`1px solid ${T.border}`}}>
              <div className="inv-kpi-lbl">Décision actuelle</div>
              <div style={{fontSize:FONT.md.size,fontWeight:900,color:data.conclusion === "Abandonner" ? DA : data.conclusion === "Offre possible" ? SU : T.accent,marginTop:3}}>{data.conclusion || "À choisir"}</div>
              <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:3}}>Action : {data.prochaine_action || "à compléter"}</div>
            </div>
            <button className="inv-btn inv-btn-blue" onClick={() => save({ silent:false })} disabled={saving} style={{width:"100%",justifyContent:"center",marginTop:12}}>
              <Icon as={saving ? RefreshCw : Save} size={13} style={saving ? {animation:"spin 1s linear infinite"} : undefined}/>
              {saving ? "Sauvegarde…" : saved ? "Sauvegardé" : "Enregistrer la visite"}
            </button>
            <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:8,lineHeight:1.45}}>Autosave actif. Les boutons sont pensés pour une saisie rapide sur téléphone ou tablette.</div>
          </div>
        </div>

        <div className="inv-card">
          <div className="inv-card-hd"><span>À compléter</span></div>
          <div className="inv-card-bd" style={{maxHeight:270,overflowY:"auto"}}>
            {missing.length === 0 ? (
              <div style={{fontSize:FONT.sm.size,color:SU,fontWeight:800}}>Toutes les réponses terrain sont complétées.</div>
            ) : missing.slice(0,18).map(m => (
              <div key={m} style={{fontSize:FONT.xs.size+1,color:T.textSub,padding:"4px 0",borderBottom:`1px solid ${T.rowBorder}`}}>• {m}</div>
            ))}
            {missing.length > 18 && <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:6}}>+ {missing.length-18} autres éléments</div>}
          </div>
        </div>
      </div>

      <div className="inv-visite-saisie" style={{display:"flex",flexDirection:"column",gap:16}}>
        {tel && (
          <div data-visite-barre-tel="oui" style={{display:"grid",gap:8}}>
            {(envoiPhotos || msg) && (
              <div role="status" style={{fontSize:14,fontWeight:800,color:envoiPhotos ? T.accent : msg.startsWith("Erreur") ? DA : SU,overflowWrap:"anywhere"}}>{envoiPhotos || msg}</div>
            )}
            <div style={{display:"grid",gridTemplateColumns:"minmax(0,1.3fr) minmax(0,1fr)",gap:8}}>
              <button type="button" className="inv-btn inv-btn-blue" style={{minHeight:46,justifyContent:"center",whiteSpace:"normal"}} onClick={() => ouvrirAjoutPhoto(POINT_GENERAL)} disabled={!!envoiPhotos}>
                <Icon as={Camera} size={15}/> Ajouter des photos ({(data.photos || []).length})
              </button>
              <button type="button" className="inv-btn inv-btn-out" style={{minHeight:46,justifyContent:"center",whiteSpace:"normal"}} onClick={() => save({ silent:false })} disabled={saving}>
                <Icon as={saving ? RefreshCw : Save} size={15}/> {saving ? "Sauvegarde…" : saved ? "Sauvegardé" : "Enregistrer la visite"}
              </button>
            </div>
          </div>
        )}
        <div className="inv-card">
          <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Sparkles} size={13}/>Décision en 30 secondes</span></div>
          <div className="inv-card-bd">
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))",gap:8,marginBottom:14}}>
              {VISITE_TERRAIN_DECISIONS.map(v => <ChoiceButton key={v} value={v} activeValue={data.conclusion} onClick={() => updateData({ conclusion:v })}>{v}</ChoiceButton>)}
            </div>
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))",gap:12}}>
              <div>
                <label className="inv-kpi-lbl">Intérêt du bien</label>
                <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:6}}>{VISITE_TERRAIN_INTERETS.map(v => <ChoiceButton key={v} value={v} activeValue={data.interet} onClick={() => updateData({ interet:v })} style={{fontSize:FONT.xs.size+1}}>{v}</ChoiceButton>)}</div>
              </div>
              <div>
                <label className="inv-kpi-lbl">Potentiel découpe</label>
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:6}}>{VISITE_TERRAIN_POTENTIELS.map(v => <ChoiceButton key={v} value={v} activeValue={data.potentiel_decoupe} onClick={() => updateData({ potentiel_decoupe:v })} style={{fontSize:FONT.xs.size+1}}>{v}</ChoiceButton>)}</div>
              </div>
              <div>
                <label className="inv-kpi-lbl">Offre possible</label>
                <div style={{display:"grid",gridTemplateColumns:"repeat(3,1fr)",gap:6}}>{VISITE_TERRAIN_POTENTIELS.map(v => <ChoiceButton key={v} value={v} activeValue={data.offre_possible} onClick={() => updateData({ offre_possible:v })} style={{fontSize:FONT.xs.size+1}}>{v}</ChoiceButton>)}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="inv-card">
          <div className="inv-card-hd"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Calendar} size={13}/>Infos de visite</span></div>
          <div className="inv-card-bd">
            <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))",gap:10}}>
              <QuickInput label="Date visite" type="date" value={data.date_visite} onChange={v=>updateData({date_visite:v})}/>
              <div>
                <label className="inv-kpi-lbl">Conseiller</label>
                <SelectConseiller value={data.conseiller} onChange={v=>updateData({conseiller:v})} utilisateurs={utilisateursConseillers} T={T}/>
              </div>
              <div>
                <label className="inv-kpi-lbl">Temps de visite</label>
                <div style={{display:"grid",gridTemplateColumns:"repeat(5,1fr)",gap:5}}>{VISITE_TERRAIN_TEMPS.map(v => <ChoiceButton key={v} value={v} activeValue={data.temps_visite} onClick={() => updateData({ temps_visite:v })} style={{padding:"7px 4px",fontSize:FONT.xs.size}}>{v}</ChoiceButton>)}</div>
              </div>
            </div>
          </div>
        </div>

        <div className="inv-card">
          <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Check} size={13}/>Checklist terrain à cocher</span></div>
          <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:14}}>
            {VISITE_TERRAIN_POINTS.map(group => (
              <div key={group.group} style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.lg,background:T.card,overflow:"hidden"}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,padding:"10px 12px",background:T.sectionHd,borderBottom:`1px solid ${T.border}`}}>
                  <div>
                    <div style={{fontSize:FONT.xs.size,fontWeight:900,color:T.accent,textTransform:"uppercase",letterSpacing:1.2}}>{group.group}</div>
                    <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:2}}>{group.hint}</div>
                  </div>
                  <div style={{display:"flex",gap:6,flexWrap:"wrap",justifyContent:"flex-end"}}>
                    <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setGroupStatus(group.items, "OK")}>Tout OK</button>
                    <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setGroupStatus(group.items, "Non vu")}>Non vu</button>
                  </div>
                </div>
                <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(260px,1fr))",gap:8,padding:10}}>
                  {group.items.map(([key,label]) => {
                    const row = data.points?.[key] || {};
                    const meta = getStatusMeta(row.statut);
                    const needsComment = row.statut === "À vérifier" || row.statut === "Problème";
                    return (
                      <div key={key} style={{border:`1px solid ${row.statut ? meta.border : T.border}`,borderRadius:RADIUS.md,background:row.statut ? meta.bg : T.input,padding:10}}>
                        <div style={{display:"flex",justifyContent:"space-between",gap:8,alignItems:"center",marginBottom:8}}>
                          <div style={{fontSize:FONT.sm.size+1,fontWeight:900,color:T.text}}>{label}</div>
                          <span style={{fontSize:FONT.xs.size,fontWeight:900,color:row.statut ? meta.color : T.textMuted}}>{row.statut || "À cocher"}</span>
                        </div>
                        <StatusButtons itemKey={key} row={row}/>
                        <div style={{display:"flex",alignItems:"center",gap:8,marginTop:8,flexWrap:"wrap"}}>
                          <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => ouvrirAjoutPhoto(key)} disabled={!!envoiPhotos} title={`Ajouter une photo « ${label} »`}>
                            <Icon as={Camera} size={12}/> Photo{comptePhotos[key] ? ` (${comptePhotos[key]})` : ""}
                          </button>
                          {comptePhotos[key] > 0 && <Vignettes liste={photosDuPoint(data.photos, key)} taille={40}/>}
                        </div>
                        {(needsComment || row.commentaire) && (
                          <input className="inv-inp" value={row.commentaire || ""} onChange={e=>updatePoint(key,{commentaire:e.target.value})} style={{width:"100%",textAlign:"left",fontSize:FONT.xs.size+1,marginTop:8}} placeholder={needsComment ? "Pourquoi ? détail rapide…" : "Commentaire rapide…"}/>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </div>

        <PretPlanDecoupeCard etat={pretPlan} T={T}/>

        {/* Étude de découpe avant l'achat (tâche 5) : seulement pour les rôles qui ouvrent Profero Plan. */}
        {aAccesProferoPlan(profil) && (
          <button type="button" className="inv-btn inv-btn-blue" data-etudier-decoupe-plan=""
            style={{width:"100%",justifyContent:"center"}}
            onClick={async () => {
              // La visite est d'abord enregistrée : Profero Plan reprend la visite telle qu'elle est en base.
              if (await save({ silent:true }) === false) return;
              let stockage = null;
              try { stockage = window.sessionStorage; } catch { /* stockage indisponible */ }
              if (!demanderPlanPourBien(stockage, bien.id)) { alert("Ouverture de Profero Plan impossible sur ce navigateur."); return; }
              window.dispatchEvent(new CustomEvent(EVT_OUVRIR_PLAN_BIEN, { detail:{ bienId:bien.id } }));
            }}>
            <Icon as={ClipboardList} size={13}/> Étudier la découpe dans Profero Plan
          </button>
        )}

        <ReleveTechniqueVisiteCard releve={data.releve_technique} modeVisite={data} onChange={updateReleve} T={T}
          libellesPoints={Object.fromEntries(VISITE_TERRAIN_POINTS.flatMap(g => g.items))}/>

        <ReleveLaserVisiteCard releve={data.releve_laser} etats={etatsReleve} T={T}
          onAjouter={ajouterNiveauReleve} onMaj={majNiveauReleve} onFichier={deposerFichierReleve}
          onVersion={choisirVersionReleve} onOuvrir={ouvrirFichierReleve} onSupprimer={supprimerNiveauReleve}/>

        <PhotosTechniquesVisiteCard photos={data.photos} T={T} envoiEnCours={envoiPhotos}
          onPhoto={point => ouvrirAjoutPhoto(point)}
          rendreVignettes={point => <Vignettes liste={photosDuPoint(data.photos, point)} taille={40}/>}/>

        <div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:16}}>
          <div className="inv-card">
            <div className="inv-card-hd mid"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Building2} size={13}/>Potentiel & chiffres à chaud</span></div>
            <div className="inv-card-bd">
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginBottom:10}}>
                <QuickInput label="Lots possibles" value={data.nombre_lots_possible} onChange={v=>updateData({nombre_lots_possible:v})} placeholder="Ex : 4"/>
                <QuickInput label="Travaux ressentis" value={data.budget_travaux_ressenti} onChange={v=>updateData({budget_travaux_ressenti:v})} placeholder="Ex : 140 000"/>
              </div>
              <QuickTextarea label="Points forts" rows={2} value={data.points_forts} onChange={v=>updateData({points_forts:v})} placeholder="Emplacement, volumes, accès, luminosité…"/>
              <div style={{height:10}}/>
              <QuickTextarea label="Points bloquants" rows={2} value={data.points_blocants} onChange={v=>updateData({points_blocants:v})} placeholder="Structure, humidité, copropriété, DPE…"/>
            </div>
          </div>

          <div className="inv-card">
            <div className="inv-card-hd"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={FileText} size={13}/>Documents & photos</span><span style={{fontFamily:"'DM Mono',monospace",color:T.accent}}>{docsChecked}/{VISITE_TERRAIN_DOCS.length}</span></div>
            <div className="inv-card-bd">
              <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginBottom:10}}>
                {VISITE_TERRAIN_DOCS.map(([key,label]) => <DocTile key={key} itemKey={key} label={label}/>) }
              </div>
              <div style={{border:`1px solid ${T.border}`,borderRadius:RADIUS.md,padding:10,marginBottom:10,background:T.card}}>
                <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8,marginBottom:8}}>
                  <span className="inv-kpi-lbl" style={{margin:0}}>Photos de la visite ({(data.photos || []).length})</span>
                  <button type="button" className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => ouvrirAjoutPhoto(POINT_GENERAL)} disabled={!!envoiPhotos}>
                    <Icon as={Camera} size={12}/> {envoiPhotos || "Ajouter des photos"}
                  </button>
                </div>
                {(data.photos || []).length === 0
                  ? <div style={{fontSize:FONT.xs.size+1,color:T.textMuted}}>Aucune photo. Utilisez le bouton « Photo » d'un point de la checklist (ex. Toiture) pour rattacher la photo au point vérifié.</div>
                  : <Vignettes liste={data.photos} taille={64} avecLibelle/>}
                <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:8}}>Les photos sont aussi rangées dans le dossier Photos des Documents du bien.</div>
              </div>
              <QuickTextarea label="Note documents / photos" rows={3} value={data.photos_commentaire} onChange={v=>updateData({photos_commentaire:v})} placeholder="Photos manquantes, documents à demander, pièces bloquantes…"/>
            </div>
          </div>
        </div>

        <div className="inv-card">
          <div className="inv-card-hd danger"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={AlertTriangle} size={13}/>Suite à donner</span></div>
          <div className="inv-card-bd">
            <div style={{marginBottom:10}}>
              <label className="inv-kpi-lbl">Action rapide</label>
              <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:7}}>
                {VISITE_TERRAIN_ACTIONS_RAPIDES.map(v => <ChoiceButton key={v} value={v} activeValue={data.prochaine_action} onClick={() => updateData({prochaine_action:v})} tone={v === "Abandonner" ? "danger" : v === "Faire offre" ? "success" : "blue"} style={{fontSize:FONT.xs.size+1}}>{v}</ChoiceButton>)}
              </div>
            </div>
            <div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 160px",gap:10,marginBottom:10}}>
              <QuickInput label="Prochaine action personnalisée" value={data.prochaine_action} onChange={v=>updateData({prochaine_action:v})} placeholder="Ex : rappeler agent, demander plans…"/>
              <QuickInput label="Date relance" type="date" value={data.prochaine_action_date} onChange={v=>updateData({prochaine_action_date:v})}/>
            </div>
            <QuickTextarea label="Questions à poser / notes libres" rows={3} value={data.questions_agent} onChange={v=>updateData({questions_agent:v})} placeholder="Questions à l’agent, mairie, Profero Rénovation…"/>
            <div style={{height:10}}/>
            <QuickTextarea label="Commentaire final terrain" rows={3} value={data.commentaire} onChange={v=>updateData({commentaire:v})} placeholder="Conclusion terrain rapide : pourquoi on poursuit ou pourquoi on abandonne…"/>
          </div>
        </div>
      </div>
    </div>
  );
}


// Statut d'un bien = l'AVIS du conseiller (projet statuts-biens-avis) : il le
// choisit, l'application ne le change jamais seule. Un bien pas encore repris
// (ancien statut d'étape) affiche la traduction de son ancien statut
// (avisDuBien). L'avancement est calculé à côté (avancementBien).
const STATUTS_BIEN = ["À qualifier","Intéressant","À négocier","Pas intéressant"];
const STATUT_BIEN_COLORS = COULEURS_AVIS;
const couleurBien = (b) => STATUT_BIEN_COLORS[avisDuBien(b?.statut)];


const GOOGLE_MAPS_API_KEY = CLE_GOOGLE_MAPS_INVEST;
const GOOGLE_MAPS_SCRIPT_ID = "google-maps-js-api-profero-invest";

function getGoogleMapsApiKey() {
  return (GOOGLE_MAPS_API_KEY || "").trim();
}

function getBienGoogleAddress(b) {
  return [b.adresse, b.code_postal, b.ville].filter(Boolean).join(", ").trim();
}

function googleMapsSearchUrl(address) {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;
}

function getBienMapQuery(bien = {}) {
  const lat = parseFloat(bien.latitude ?? bien.visite_data?.identification?.latitude);
  const lng = parseFloat(bien.longitude ?? bien.visite_data?.identification?.longitude);

  if (isValidLatLng(lat, lng)) return `${lat},${lng}`;

  return getBienGoogleAddress(bien);
}

function googleMapsEmbedUrl(query) {
  const clean = String(query || "").trim();
  if (!clean) return "";
  return `https://www.google.com/maps?q=${encodeURIComponent(clean)}&output=embed`;
}

function googleMapsEmbedUrlForBien(bien = {}) {
  return googleMapsEmbedUrl(getBienMapQuery(bien));
}

function getBienFullAddress(bien = {}) {
  return [bien.adresse, bien.code_postal, bien.ville].filter(Boolean).join(" ").trim();
}

function isValidLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
  }[c]));
}

function loadGoogleMapsApi(apiKey) {
  if (typeof window === "undefined") return Promise.reject(new Error("Google Maps doit être chargé côté navigateur."));
  if (window.google?.maps) return Promise.resolve(window.google.maps);
  if (!apiKey || apiKey === "REMPLACER_PAR_VOTRE_CLE_API_GOOGLE_MAPS") {
    return Promise.reject(new Error("Clé API Google Maps manquante."));
  }
  if (window.__proferoGoogleMapsPromise) return window.__proferoGoogleMapsPromise;

  window.__proferoGoogleMapsPromise = new Promise((resolve, reject) => {
    const existing = document.getElementById(GOOGLE_MAPS_SCRIPT_ID);
    if (existing) {
      existing.addEventListener("load", () => resolve(window.google.maps), { once:true });
      existing.addEventListener("error", () => reject(new Error("Chargement Google Maps impossible.")), { once:true });
      return;
    }
    const script = document.createElement("script");
    script.id = GOOGLE_MAPS_SCRIPT_ID;
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}&v=weekly&language=fr&region=FR`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve(window.google.maps);
    script.onerror = () => reject(new Error("Chargement Google Maps impossible. Vérifiez la clé API et les restrictions de domaine."));
    document.head.appendChild(script);
  });
  return window.__proferoGoogleMapsPromise;
}

function readGeocodeCache() {
  try { return JSON.parse(localStorage.getItem("profero_invest_geocode_cache_v1") || "{}"); }
  catch { return {}; }
}

function writeGeocodeCache(cache) {
  try { localStorage.setItem("profero_invest_geocode_cache_v1", JSON.stringify(cache || {})); }
  catch {}
}

async function geocodeAddressWithApiAdresse(address) {
  const cleanAddress = String(address || "").trim();
  if (!cleanAddress) return { error:"Adresse manquante" };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6500);
    const url = `https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(cleanAddress)}&limit=1`;
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);

    if (!response.ok) return { error:`API Adresse indisponible (${response.status})` };

    const json = await response.json();
    const feature = json?.features?.[0];
    const coords = feature?.geometry?.coordinates;
    if (!Array.isArray(coords) || coords.length < 2) return { error:"Adresse introuvable" };

    const lng = parseFloat(coords[0]);
    const lat = parseFloat(coords[1]);
    if (!isValidLatLng(lat, lng)) return { error:"Coordonnées invalides" };

    return {
      lat,
      lng,
      formatted_address: feature?.properties?.label || cleanAddress,
      status:"OK",
      source:"api-adresse",
    };
  } catch (e) {
    return { error: e?.name === "AbortError" ? "API Adresse trop lente" : (e?.message || "Géocodage API Adresse impossible") };
  }
}

function geocodeAddress(geocoder, address) {
  return new Promise(resolve => {
    geocoder.geocode({ address, region:"FR" }, async (results, status) => {
      if (status === "OK" && results?.[0]?.geometry?.location) {
        const loc = results[0].geometry.location;
        resolve({
          lat: loc.lat(),
          lng: loc.lng(),
          formatted_address: results[0].formatted_address || address,
          status,
          source:"google",
        });
        return;
      }

      // Fallback France : si Google refuse le géocodage (REQUEST_DENIED) ou ne trouve pas,
      // on utilise l'API Adresse nationale pour créer latitude/longitude à partir de l'adresse.
      const fallback = await geocodeAddressWithApiAdresse(address);
      if (fallback?.lat && fallback?.lng && isValidLatLng(fallback.lat, fallback.lng)) {
        resolve({ ...fallback, google_status: status || "UNKNOWN_ERROR" });
      } else {
        resolve({ error: status || fallback?.error || "UNKNOWN_ERROR" });
      }
    });
  });
}

async function saveBienCoordinatesIfPossible(bienId, lat, lng) {
  try {
    await supabase.from("invest_biens").update({ latitude: lat, longitude: lng }).eq("id", bienId);
  } catch (e) {
    // La carte continue à fonctionner même si les colonnes ou les droits d'écriture ne sont pas disponibles.
  }
}

async function getCoordinatesFromAddress(address) {
  const cleanAddress = String(address || "").trim();
  if (!cleanAddress) return { lat:null, lng:null, error:"Adresse manquante" };

  const cache = readGeocodeCache();
  if (cache[cleanAddress] && isValidLatLng(cache[cleanAddress].lat, cache[cleanAddress].lng)) {
    return { ...cache[cleanAddress], source:"cache" };
  }

  // 1) Priorité à l'adresse française : génère latitude/longitude sans dépendre
  // du statut REQUEST_DENIED de Google Geocoding.
  const adresseNationale = await geocodeAddressWithApiAdresse(cleanAddress);
  if (adresseNationale?.lat && adresseNationale?.lng && isValidLatLng(adresseNationale.lat, adresseNationale.lng)) {
    const coords = {
      lat: adresseNationale.lat,
      lng: adresseNationale.lng,
      formatted_address: adresseNationale.formatted_address || cleanAddress,
      source:"api-adresse",
    };
    cache[cleanAddress] = coords;
    writeGeocodeCache(cache);
    return coords;
  }

  // 2) Fallback Google si l'adresse n'est pas reconnue par l'API Adresse.
  try {
    const maps = await loadGoogleMapsApi(getGoogleMapsApiKey());
    const geocoder = new maps.Geocoder();
    const geo = await geocodeAddress(geocoder, cleanAddress);

    if (geo?.lat && geo?.lng && isValidLatLng(geo.lat, geo.lng)) {
      const coords = {
        lat: geo.lat,
        lng: geo.lng,
        formatted_address: geo.formatted_address || cleanAddress,
        source: geo.source || "google",
      };
      cache[cleanAddress] = coords;
      writeGeocodeCache(cache);
      return coords;
    }

    return { lat:null, lng:null, error: geo?.error || adresseNationale?.error || "Adresse introuvable" };
  } catch (e) {
    return { lat:null, lng:null, error: adresseNationale?.error || e?.message || "Géocodage impossible" };
  }
}

function resolveCoordinatesFromGeocode(geocoded, fallbackBien, address, previousAddress) {
  if (geocoded && isValidLatLng(parseFloat(geocoded.lat), parseFloat(geocoded.lng))) {
    return { lat: parseFloat(geocoded.lat), lng: parseFloat(geocoded.lng) };
  }

  const oldLat = parseFloat(fallbackBien?.latitude);
  const oldLng = parseFloat(fallbackBien?.longitude);
  const sameAddress = String(address || "").trim() === String(previousAddress || "").trim();
  if (sameAddress && isValidLatLng(oldLat, oldLng)) {
    return { lat: oldLat, lng: oldLng };
  }

  return { lat:null, lng:null };
}

// Outils de géocodage passés à l'enregistrement commun d'un bien
// (bienEnregistrement.js) : les mêmes pour le formulaire, pour le statut changé
// depuis une carte sur téléphone et pour « Bien repéré » du bouton « + ».
const GEOCODAGE_BIEN = {
  adresseDuBien: getBienGoogleAddress,
  coordonneesDepuisAdresse: getCoordinatesFromAddress,
  resoudreCoordonnees: resolveCoordinatesFromGeocode,
};

function CarteBiens({ biens, T=THEMES_INV.dark, onOpenBien }) {
  const [selectedId, setSelectedId] = useState(null);
  const [points, setPoints] = useState([]);
  const [loadingMap, setLoadingMap] = useState(false);
  const [mapError, setMapError] = useState("");
  const mapElRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const markersRef = useRef([]);
  const infoWindowRef = useRef(null);
  const geocodeCacheRef = useRef(readGeocodeCache());

  const biensAvecAdresse = biens.filter(b => getBienGoogleAddress(b));
  const addressKey = biensAvecAdresse.map(b => `${b.id}:${getBienGoogleAddress(b)}:${b.latitude||""}:${b.longitude||""}`).join("|");
  const fmtEur  = v => v > 0 ? new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(v)+" €" : "—";
  const apiKey = getGoogleMapsApiKey();

  useEffect(() => {
    if (biensAvecAdresse.length === 0) {
      setSelectedId(null);
      setPoints([]);
      return;
    }
    if (!selectedId || !biensAvecAdresse.some(b => b.id === selectedId)) {
      setSelectedId(biensAvecAdresse[0].id);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressKey, selectedId]);

  useEffect(() => {
    let cancelled = false;
    const init = async () => {
      setMapError("");
      if (biensAvecAdresse.length === 0) { setPoints([]); return; }
      setLoadingMap(true);
      try {
        const maps = await loadGoogleMapsApi(apiKey);
        if (cancelled) return;
        if (!mapInstanceRef.current && mapElRef.current) {
          mapInstanceRef.current = new maps.Map(mapElRef.current, {
            center: { lat: 47.4784, lng: -0.5632 },
            zoom: 11,
            mapTypeControl: false,
            streetViewControl: false,
            fullscreenControl: true,
          });
          infoWindowRef.current = new maps.InfoWindow();
        }

        const geocoder = new maps.Geocoder();
        const cache = geocodeCacheRef.current || {};
        const resolved = [];

        for (const b of biensAvecAdresse) {
          const address = getBienGoogleAddress(b);
          const dbLat = parseFloat(b.latitude);
          const dbLng = parseFloat(b.longitude);

          if (isValidLatLng(dbLat, dbLng)) {
            resolved.push({ b, address, lat: dbLat, lng: dbLng, formatted_address: address, source:"database" });
            continue;
          }

          if (cache[address] && isValidLatLng(cache[address].lat, cache[address].lng)) {
            resolved.push({ b, address, ...cache[address], source:"cache" });
            continue;
          }

          const geo = await geocodeAddress(geocoder, address);
          if (cancelled) return;
          if (geo?.lat && geo?.lng) {
            const coords = { lat: geo.lat, lng: geo.lng, formatted_address: geo.formatted_address || address, source: geo.source || "google" };
            cache[address] = coords;
            resolved.push({ b, address, ...coords, source: coords.source });
            saveBienCoordinatesIfPossible(b.id, geo.lat, geo.lng);
          } else {
            resolved.push({ b, address, error: geo.error || "Adresse introuvable" });
          }
          await new Promise(r => setTimeout(r, 120));
        }

        geocodeCacheRef.current = cache;
        writeGeocodeCache(cache);
        setPoints(resolved.filter(p => isValidLatLng(p.lat, p.lng)));

        const failed = resolved.filter(p => p.error).length;
        setMapError(failed > 0 ? `${failed} adresse${failed>1?"s":""} non géocodée${failed>1?"s":""}. Vérifier l'adresse dans la fiche bien.` : "");
      } catch (e) {
        if (!cancelled) {
          setMapError(e?.message || "Impossible de charger Google Maps.");
          setPoints([]);
        }
      } finally {
        if (!cancelled) setLoadingMap(false);
      }
    };
    init();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addressKey, apiKey]);

  const openPointInfo = useCallback((point, marker) => {
    if (!point || !infoWindowRef.current) return;
    const b = point.b;
    const address = point.formatted_address || point.address;
    const html = `
      <div style="font-family:Arial,sans-serif;min-width:230px;max-width:310px;color:#1a1f2e">
        <div style="font-size:14px;font-weight:800;margin-bottom:4px">${escapeHtml(b.adresse || b.ville || "Bien")}</div>
        <div style="font-size:12px;color:#4a5568;line-height:1.45;margin-bottom:8px">${escapeHtml(address)}</div>
        <div style="font-size:12px;line-height:1.7">
          <div><strong>Statut :</strong> ${escapeHtml(avisDuBien(b.statut))}</div>
          <div><strong>Prix :</strong> ${escapeHtml(fmtEur(b.prix_vente))}</div>
          <div><strong>Offre :</strong> ${escapeHtml(fmtEur(b.montant_offre))}</div>
          <div><strong>Travaux :</strong> ${escapeHtml(fmtEur(b.prix_travaux))}</div>
          <div><strong>Rendement :</strong> ${b.rendement_brut ? `${Number(b.rendement_brut).toFixed(1)} %` : "—"}</div>
          <div><strong>Cash-flow :</strong> ${escapeHtml(fmtEur(b.cashflow_estime))}</div>
        </div>
        <a href="${googleMapsSearchUrl(point.address)}" target="_blank" rel="noreferrer" style="display:inline-block;margin-top:9px;color:#1f48a0;text-decoration:none;font-weight:700;font-size:12px">Ouvrir dans Google Maps →</a>
      </div>`;
    infoWindowRef.current.setContent(html);
    if (marker) infoWindowRef.current.open({ anchor: marker, map: mapInstanceRef.current, shouldFocus: false });
  }, [fmtEur]);

  useEffect(() => {
    const maps = window.google?.maps;
    const map = mapInstanceRef.current;
    if (!maps || !map) return;

    markersRef.current.forEach(marker => marker.setMap(null));
    markersRef.current = [];

    if (points.length === 0) return;

    const bounds = new maps.LatLngBounds();
    points.forEach((point, idx) => {
      const color = couleurBien(point.b);
      const marker = new maps.Marker({
        position: { lat: point.lat, lng: point.lng },
        map,
        title: point.address,
        label: { text: String(idx + 1), color: "#ffffff", fontSize: "11px", fontWeight: "700" },
        icon: {
          path: maps.SymbolPath.CIRCLE,
          scale: 11,
          fillColor: color,
          fillOpacity: 0.95,
          strokeColor: "#ffffff",
          strokeWeight: 2,
        },
      });
      marker.addListener("click", () => {
        setSelectedId(point.b.id);
        openPointInfo(point, marker);
      });
      markersRef.current.push(marker);
      bounds.extend({ lat: point.lat, lng: point.lng });
    });

    if (points.length === 1) {
      map.setCenter({ lat: points[0].lat, lng: points[0].lng });
      map.setZoom(14);
    } else {
      map.fitBounds(bounds, 54);
    }
  }, [points, openPointInfo]);

  useEffect(() => {
    const maps = window.google?.maps;
    const map = mapInstanceRef.current;
    if (!maps || !map || !selectedId) return;
    const idx = points.findIndex(p => p.b.id === selectedId);
    if (idx < 0) return;
    const point = points[idx];
    const marker = markersRef.current[idx];
    map.panTo({ lat: point.lat, lng: point.lng });
    if ((map.getZoom?.() || 0) < 12) map.setZoom(13);
    openPointInfo(point, marker);
  }, [selectedId, points, openPointInfo]);

  const selectedPoint = points.find(p => p.b.id === selectedId) || points[0] || null;

  return (
    <div className="inv-card" style={{ marginBottom:SPACING.lg }}>
      <div className="inv-card-hd blue" style={{justifyContent:"space-between"}}>
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}>
          <Icon as={MapPin} size={13} strokeWidth={2.2}/>
          Google Maps — biens en stock
        </span>
        <span style={{fontSize:FONT.xs.size, color:T.textMuted, textTransform:"none", letterSpacing:0}}>
          {points.length}/{biensAvecAdresse.length} bien{biensAvecAdresse.length>1?"s":""} positionné{points.length>1?"s":""}
        </span>
      </div>
      <div className="inv-card-bd">
        {biensAvecAdresse.length === 0 ? (
          <div style={{padding:20, textAlign:"center", color:T.textMuted, border:`1px dashed ${T.border}`, borderRadius:RADIUS.lg, background:T.input}}>
            Aucun bien avec une adresse exploitable pour Google Maps. Renseignez au minimum une adresse ou une ville dans la fiche bien.
          </div>
        ) : !apiKey || apiKey === "REMPLACER_PAR_VOTRE_CLE_API_GOOGLE_MAPS" ? (
          <div style={{padding:20, border:`1px dashed ${T.accentBorder}`, borderRadius:RADIUS.lg, background:T.accentBg, color:T.textSub, lineHeight:1.6}}>
            <div style={{fontWeight:800, color:T.accent, marginBottom:6}}>Clé API Google Maps à ajouter</div>
            Dans le fichier <strong>PageInvest.jsx</strong>, remplacez la valeur de <strong>GOOGLE_MAPS_API_KEY</strong> par votre clé Google Maps, puis activez les API <strong>Maps JavaScript API</strong> et <strong>Geocoding API</strong> dans Google Cloud.
          </div>
        ) : (
          <div style={{display:"grid", gridTemplateColumns:"2.1fr 1fr", gap:SPACING.md, alignItems:"stretch"}}>
            <div style={{border:`1px solid ${T.border}`, borderRadius:RADIUS.xl, overflow:"hidden", background:T.input, minHeight:450, position:"relative"}}>
              <div ref={mapElRef} style={{height:390, width:"100%"}} />
              {loadingMap && (
                <div style={{position:"absolute", inset:0, display:"flex", alignItems:"center", justifyContent:"center", background:"rgba(0,0,0,0.28)", color:"white", fontWeight:800, gap:8}}>
                  <Icon as={RefreshCw} size={15} style={{animation:"spin 1s linear infinite"}}/> Chargement Google Maps…
                </div>
              )}
              <div style={{
                padding:`${SPACING.sm+2}px ${SPACING.lg}px`, borderTop:`1px solid ${T.border}`,
                display:"flex", alignItems:"center", justifyContent:"space-between", gap:SPACING.sm, flexWrap:"wrap",
                background:T.card,
              }}>
                <div style={{minWidth:0}}>
                  <div style={{fontSize:FONT.sm.size+1, fontWeight:800, color:T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
                    {selectedPoint?.b?.adresse || selectedPoint?.b?.ville || "Sélectionnez un bien"}
                  </div>
                  <div style={{fontSize:FONT.xs.size+1, color:mapError ? DA : T.textSub, marginTop:2}}>
                    {mapError || selectedPoint?.formatted_address || selectedPoint?.address || "Carte Google Maps"}
                  </div>
                </div>
                {selectedPoint && (
                  <div style={{display:"flex", gap:8, flexWrap:"wrap"}}>
                    <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={()=>onOpenBien?.(selectedPoint.b.id)}>
                      Ouvrir la fiche
                    </button>
                    <a
                      className="inv-btn inv-btn-out inv-btn-sm"
                      href={googleMapsSearchUrl(selectedPoint.address)}
                      target="_blank"
                      rel="noreferrer"
                      style={{textDecoration:"none"}}
                    >
                      Google Maps <Icon as={ExternalLink} size={11}/>
                    </a>
                  </div>
                )}
              </div>
            </div>

            <div style={{
              border:`1px solid ${T.border}`, borderRadius:RADIUS.xl, background:T.input,
              minHeight:450, maxHeight:450, overflowY:"auto",
            }}>
              <div style={{padding:`${SPACING.sm+2}px ${SPACING.md}px`, borderBottom:`1px solid ${T.border}`, background:T.sectionHd}}>
                <div style={{fontSize:FONT.xs.size, fontWeight:800, color:T.textMuted, textTransform:"uppercase", letterSpacing:1.2}}>
                  Biens géolocalisés
                </div>
              </div>
              <div style={{display:"flex", flexDirection:"column", gap:6, padding:SPACING.sm}}>
                {biensAvecAdresse.map((b, idx) => {
                  const addr = getBienGoogleAddress(b);
                  const point = points.find(p => p.b.id === b.id);
                  const active = selectedId === b.id;
                  const color = couleurBien(b);
                  return (
                    <button
                      key={b.id}
                      onClick={() => point && setSelectedId(b.id)}
                      disabled={!point}
                      style={{
                        width:"100%", textAlign:"left", cursor:point ? "pointer" : "not-allowed", fontFamily:"inherit",
                        padding:`${SPACING.sm+1}px ${SPACING.md}px`, borderRadius:RADIUS.md,
                        border:`1px solid ${active ? T.accentBorder : T.border}`,
                        background: active ? T.accentBg : T.card,
                        transition:"all .12s", opacity:point ? 1 : .55,
                      }}
                      onMouseEnter={e=>{e.currentTarget.style.borderColor=T.borderHover;}}
                      onMouseLeave={e=>{e.currentTarget.style.borderColor=active ? T.accentBorder : T.border;}}
                    >
                      <div style={{display:"flex", alignItems:"flex-start", gap:8}}>
                        <span style={{
                          width:22, height:22, borderRadius:"50%", background:color, color:"white",
                          flexShrink:0, display:"flex", alignItems:"center", justifyContent:"center",
                          fontSize:FONT.xs.size-1, fontWeight:800, marginTop:1,
                          boxShadow:`0 0 0 3px ${color}22`,
                        }}>{idx+1}</span>
                        <div style={{minWidth:0, flex:1}}>
                          <div style={{fontSize:FONT.sm.size+1, fontWeight:800, color:active ? T.accent : T.text, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap"}}>
                            {b.adresse || b.ville || "Bien sans adresse"}
                          </div>
                          <div style={{fontSize:FONT.xs.size+1, color:T.textSub, marginTop:2, lineHeight:1.35}}>
                            {point?.formatted_address || addr}
                          </div>
                          <div style={{display:"flex", gap:6, flexWrap:"wrap", marginTop:6, fontSize:FONT.xs.size, color:T.textMuted}}>
                            <span style={{color, fontWeight:700}}>{avisDuBien(b.statut)}</span>
                            {b.prix_vente > 0 && <span>· {fmtEur(b.prix_vente)}</span>}
                            {b.rendement_brut > 0 && <span>· {Number(b.rendement_brut).toFixed(1)} %</span>}
                            {!point && <span style={{color:DA}}>· non positionné</span>}
                          </div>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function BienGoogleMapCard({ bien, T = THEMES_INV.dark, title = "Localisation du bien" }) {
  const address = getBienFullAddress(bien);
  const mapQuery = getBienMapQuery(bien);
  const embedUrl = googleMapsEmbedUrl(mapQuery);
  const searchUrl = googleMapsSearchUrl(mapQuery || address);

  return (
    <div className="inv-card" style={{ marginBottom: 16, overflow: "hidden" }}>
      <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <Icon as={MapPin} size={13} strokeWidth={2.2} />
          {title}
        </span>

        {mapQuery && (
          <a
            href={searchUrl}
            target="_blank"
            rel="noreferrer"
            className="inv-btn inv-btn-out inv-btn-sm"
            style={{ textDecoration: "none" }}
          >
            <Icon as={ExternalLink} size={12} strokeWidth={2.2} />
            Ouvrir Maps
          </a>
        )}
      </div>

      <div className="inv-card-bd" style={{ padding: 0 }}>
        {!mapQuery ? (
          <div style={{ padding: 16, color: T.textMuted, fontSize: 13 }}>
            Adresse non renseignée. Complétez l’adresse du bien pour afficher la carte.
          </div>
        ) : (
          <>
            <iframe
              title={`Carte du bien ${bien?.reference_interne || address || ""}`}
              src={embedUrl}
              style={{ width: "100%", height: 320, border: 0, display: "block", filter: T.bg === THEMES_INV.dark.bg ? "saturate(.9) contrast(.95)" : "none" }}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              allowFullScreen
            />
            <div style={{ padding: "10px 14px", borderTop: `1px solid ${T.border}`, color: T.textSub, fontSize: 12, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
              <span>{address || mapQuery}</span>
              {isValidLatLng(parseFloat(bien.latitude), parseFloat(bien.longitude)) && (
                <span style={{ color: T.textMuted, fontFamily: "'DM Mono', monospace" }}>
                  {parseFloat(bien.latitude).toFixed(6)}, {parseFloat(bien.longitude).toFixed(6)}
                </span>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  );
}


function StockBiens({ profil, T=THEMES_INV.dark, initialFilter, peutOpportunites=false, onNavigate=null, rechargement=0 }) {
  const [biens, setBiens]       = useState([]);
  const [loading, setLoading]   = useState(true);
  const [ficheId, setFicheId]   = useState(null);
  // Ouverture directe d'un onglet de la fiche (ex. Simulateur depuis une opportunité).
  const [ouvertureFiche, setOuvertureFiche] = useState(null);
  const [showForm, setShowForm] = useState(false);
  // filtreStatut = un des 4 avis ; filtreAvancement = un libellé d'AVANCEMENTS_BIEN.
  const [filtreStatut, setFiltreStatut] = useState("");
  const [filtreAvancement, setFiltreAvancement] = useState("");
  // Propositions aux clients (bien_id seulement) : alimentent l'avancement
  // « Proposé à un client ».
  const [propositionsBiens, setPropositionsBiens] = useState([]);
  const [filtreVille, setFiltreVille]   = useState("");
  const [filtreAgentImmobilier, setFiltreAgentImmobilier] = useState("");
  const [specialFilter, setSpecialFilter] = useState("");
  const [search, setSearch]     = useState("");
  const [compareIds, setCompareIds] = useState([]);
  const [showComparateur, setShowComparateur] = useState(false);
  const [sortConfig, setSortConfig] = useState({ key:"created_at", direction:"desc" });
  // Biens archivés : masqués de la liste principale (et de la carte), visibles
  // seulement via le bouton « Biens archivés ». archive_le null = bien actif.
  const [voirArchives, setVoirArchives] = useState(false);
  // Téléphone (projet invest-mobile, lot 3) : liste en cartes, carte Google
  // Maps et filtres repliés derrière un bouton. Rien de cela sur ordinateur.
  const tel = useIsMobile();
  const [carteOuverte, setCarteOuverte] = useState(false);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [erreurLecture, setErreurLecture] = useState("");
  const [statutEnCours, setStatutEnCours] = useState(null);   // id du bien dont le statut s'enregistre
  const [erreurStatut, setErreurStatut] = useState(null);     // { id, message }
  // Client final de chaque bien, même règle que la fiche (clientFinalBien.mjs).
  // etat : en_cours | erreur | ok — une liste illisible ne s'affiche jamais
  // comme « pas de client ».
  const [clientsFinaux, setClientsFinaux] = useState({ etat:"en_cours", parBien:new Map() });

  const basculerArchive = async (b) => {
    const archiver = !b.archive_le;
    const r = await basculerArchiveBien(b);
    if (!r) return;
    const { archive_le } = r;
    setBiens(prev => prev.map(x => x.id === b.id ? { ...x, archive_le } : x));
    if (archiver) setCompareIds(prev => prev.filter(id => id !== b.id));
  };

  const charger = async () => {
    setLoading(true);
    const [{ data, error: errBiens }, { data: props, error: errProps }] = await Promise.all([
      supabase.from("invest_biens").select("*").order("created_at", { ascending: false }),
      supabase.from("invest_propositions").select("bien_id"),
    ]);
    if (errProps) console.warn("[Biens] propositions illisibles :", errProps.message);
    setErreurLecture(errBiens ? (errBiens.message || "erreur inconnue") : "");
    setBiens(data || []);
    setPropositionsBiens(props || []);
    setLoading(false);
  };
  useEffect(() => { charger(); }, []);
  // Un bien vient d'être créé par le bouton « + » (téléphone) : la liste est relue.
  useEffect(() => { if (rechargement) charger(); }, [rechargement]);
  // Lecture seule, téléphone seulement : les propositions avec le nom du client
  // (la même lecture que la fiche d'un bien), pour afficher le client final.
  useEffect(() => {
    if (!tel) return undefined;
    let annule = false;
    supabase.from("invest_propositions").select("*, client:invest_clients(nom,prenom)").then(({ data: lignes, error }) => {
      if (annule) return;
      if (error) { setClientsFinaux({ etat:"erreur", parBien:new Map() }); return; }
      const groupes = new Map();
      (lignes || []).forEach(p => { if (p?.bien_id != null) { const k = String(p.bien_id); groupes.set(k, [...(groupes.get(k) || []), p]); } });
      setClientsFinaux({ etat:"ok", parBien:new Map([...groupes].map(([k, liste]) => [k, clientFinalDuBien(liste).final])) });
    });
    return () => { annule = true; };
  }, [tel, rechargement]);

  // Statut changé depuis la carte d'un bien (téléphone) : le MÊME enregistrement
  // que « Modifier le bien » → « Enregistrer » (bienEnregistrement.js), avec les
  // valeurs de la fiche telles qu'elles sont, seul le statut change.
  const changerStatutCarte = async (b, avis) => {
    if (avis === avisDuBien(b.statut)) return;
    setStatutEnCours(b.id);
    setErreurStatut(null);
    const r = await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, { bien: b, form: { ...formulaireDepuisBien(b), statut: avis } });
    setStatutEnCours(null);
    if (r.erreur) {
      setErreurStatut({ id:b.id, message: r.etape === "lecture"
        ? `Lecture du bien impossible (${r.erreur}). Rien n'a été modifié.`
        : `Statut non enregistré : ${r.erreur}` });
      return;
    }
    setBiens(prev => prev.map(x => x.id === b.id ? { ...x, ...r.payload } : x));
  };

  // Réception d'une cible de navigation (contrat NAV de _shared.jsx).
  // `open` ouvre la fiche du bien — le Dashboard l'envoyait déjà sous le nom
  // `fiche`, que cet onglet ne connaissait pas : le saut retombait sur la liste.
  useEffect(() => {
    if (!initialFilter) return;
    const cible = readNavTarget(initialFilter);

    if (cible.action === "open" && cible.id) {
      setOuvertureFiche(initialFilter.onglet ? { onglet: initialFilter.onglet, simulationId: initialFilter.simulationId || null, ts: initialFilter._ts || Date.now() } : null);
      setFicheId(cible.id); return;
    }

    setFiltreStatut(""); setFiltreAvancement(""); setFiltreVille(""); setFiltreAgentImmobilier(""); setSpecialFilter(""); setSearch("");
    // Un ancien statut reçu par navigation est traduit en avis.
    if (cible.key === "statut") setFiltreStatut(cible.value ? avisDuBien(cible.value) : "");
    if (cible.key === "a_relancer") { setSpecialFilter("a_relancer"); setSortConfig({ key:"date_relance", direction:"asc" }); }
    if (cible.key === "all") setSortConfig({ key:"created_at", direction:"desc" });
  }, [initialFilter]);

  const today = new Date().toISOString().slice(0,10);
  const villes = [...new Set(biens.map(b => b.ville).filter(Boolean))];
  const getAgentImmobilierLabel = (b = {}) => [
    b.interlocuteur,
    b.agence,
    b.visite_data?.general?.agence_vendeur,
  ].filter(Boolean).join(" ").trim();
  const handleSort = (key) => setSortConfig(prev => ({ key, direction: prev.key === key && prev.direction === "asc" ? "desc" : "asc" }));

  // Avis et avancement de chaque bien, calculés une fois (statutBien.mjs).
  const propsParBien = new Map();
  propositionsBiens.forEach(p => { if (p?.bien_id != null) { const k = String(p.bien_id); propsParBien.set(k, [...(propsParBien.get(k) || []), p]); } });
  const statutsCalcules = new Map(biens.map(b => [b.id, {
    avis: avisDuBien(b.statut),
    avancement: avancementBien({ bien: b, propositions: propsParBien.get(String(b.id)) || [], jour: today }).libelle,
  }]));
  const statutDe = (b) => statutsCalcules.get(b.id) || { avis: avisDuBien(b.statut), avancement: "" };
  const nbArchives = biens.filter(b => b.archive_le).length;
  let filtered = biens.filter(b => {
    if (!!b.archive_le !== voirArchives) return false;
    if (filtreStatut && statutDe(b).avis !== filtreStatut) return false;
    if (filtreAvancement && statutDe(b).avancement !== filtreAvancement) return false;
    if (filtreVille && b.ville !== filtreVille) return false;
    if (filtreAgentImmobilier && !normTxt(getAgentImmobilierLabel(b)).includes(normTxt(filtreAgentImmobilier))) return false;
    if (specialFilter === "a_relancer" && !(b.date_relance && b.date_relance <= today)) return false;
    if (search && !normTxt(`${b.adresse||""} ${b.ville||""} ${b.code_postal||""} ${b.agence||""} ${b.interlocuteur||""} ${statutDe(b).avis} ${statutDe(b).avancement}`).includes(normTxt(search))) return false;
    return true;
  });

  filtered = [...filtered].sort((a,b) => {
    if (sortConfig.key === "agent_immobilier") {
      return compareValues(getAgentImmobilierLabel(a), getAgentImmobilierLabel(b), sortConfig.direction);
    }
    // Tri par statut = par avis, dans l'ordre des 4 avis.
    if (sortConfig.key === "statut") {
      return compareValues(STATUTS_BIEN.indexOf(statutDe(a).avis), STATUTS_BIEN.indexOf(statutDe(b).avis), sortConfig.direction);
    }
    return compareValues(a[sortConfig.key], b[sortConfig.key], sortConfig.direction);
  });

  const fmtDate = d => d ? new Date(d).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"}) : "—";
  const fmtEur  = v => v > 0 ? new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(v)+" €" : "—";
  const aRelancer = biens.filter(b => !b.archive_le && b.date_relance && b.date_relance <= today).length;
  const gridCols = "46px .85fr 2fr 1.15fr 1fr 1fr 1fr 1fr 150px";
  // Nombre de filtres posés (bouton « Filtres (n) » du téléphone).
  const nbFiltres = [filtreStatut, filtreAvancement, filtreVille, filtreAgentImmobilier, specialFilter].filter(Boolean).length;

  const toggleCompareBien = (bienId) => {
    setCompareIds(prev => {
      if (prev.includes(bienId)) return prev.filter(id => id !== bienId);
      if (prev.length >= 3) {
        alert("Le comparateur est limité à 3 biens pour garder une lecture claire.");
        return prev;
      }
      return [...prev, bienId];
    });
  };

  if (showComparateur) {
    return (
      <ComparateurBiensNomade
        biens={biens}
        selectedIds={compareIds}
        onToggle={toggleCompareBien}
        onOpenBien={(bienId) => { setShowComparateur(false); setFicheId(bienId); }}
        onClose={() => setShowComparateur(false)}
        T={T}
      />
    );
  }

  if (ficheId) return <FicheBien key={`${ficheId}-${ouvertureFiche?.ts || 0}`} ongletInitial={ouvertureFiche?.onglet || null} simulationInitiale={ouvertureFiche?.simulationId || null} id={ficheId} profil={profil} T={T} peutOpportunites={peutOpportunites} onNavigate={onNavigate} onRetour={() => { setFicheId(null); charger(); }} />;

  return (
    <div className="inv-biens-page" style={{ padding:`${SPACING.xl}px ${SPACING.xl+4}px`, maxWidth:1500, margin:"0 auto" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", marginBottom:SPACING.xl-4, flexWrap:"wrap", gap:SPACING.sm+2 }}>
        <div style={{ display:"flex", alignItems:"center", gap:SPACING.md }}>
          <div style={{
            width:44, height:44, borderRadius:RADIUS.lg, flexShrink:0,
            background:T.accentBg, color:T.accent,
            display:"flex", alignItems:"center", justifyContent:"center",
          }}>
            <Icon as={Building2} size={22} strokeWidth={2}/>
          </div>
          <div>
            <div style={{ fontSize:FONT.h2.size, fontWeight:800, color:T.text, letterSpacing:-0.3 }}>{voirArchives ? "Biens archivés" : "Stock de Biens"}</div>
            <div style={{ fontSize:FONT.sm.size+1, color:T.textMuted, marginTop:2, display:"inline-flex", alignItems:"center", gap:8 }}>
              {filtered.length} bien{filtered.length!==1?"s":""}{voirArchives ? " archivé"+(filtered.length!==1?"s":"") : ""}
              {!voirArchives && aRelancer > 0 && (
                <span style={{ display:"inline-flex", alignItems:"center", gap:4, color:DA, fontWeight:700 }}>
                  · <Icon as={Bell} size={11} strokeWidth={2.2}/> {aRelancer} à relancer
                </span>
              )}
            </div>
          </div>
        </div>
        <div style={{ display:"flex", alignItems:"center", gap:8, flexWrap:"wrap" }}>
          <button className="inv-btn inv-btn-out" onClick={() => setVoirArchives(v => !v)} title={voirArchives ? "Revenir au stock de biens" : "Voir les biens archivés"}>
            {voirArchives
              ? <><Icon as={X} size={13} strokeWidth={2.2}/> Retour au stock</>
              : <><Icon as={Archive} size={13} strokeWidth={2.2}/> Biens archivés ({nbArchives})</>}
          </button>
          <button className="inv-btn inv-btn-blue" onClick={() => setShowComparateur(true)}>
            <Icon as={BarChart3} size={13} strokeWidth={2.2}/> Comparateur {compareIds.length > 0 ? `(${compareIds.length}/3)` : ""}
          </button>
          <button className="inv-btn inv-btn-gold" onClick={() => setShowForm(true)}>
            <Icon as={Plus} size={13} strokeWidth={2.2}/> Nouveau bien
          </button>
        </div>
      </div>

      {!tel && <CarteBiens biens={filtered} T={T} onOpenBien={setFicheId} />}

      {/* Filtres */}
      <div className="inv-biens-filtres" style={{ display:"flex", gap:SPACING.sm+2, marginBottom:SPACING.lg, flexWrap:"wrap" }}>
        <div style={{position:"relative", width:240}}>
          <Icon as={Search} size={13} color={T.textMuted}
            style={{position:"absolute", left:10, top:"50%", transform:"translateY(-50%)", pointerEvents:"none"}}/>
          <input className="inv-inp" placeholder="Rechercher…" value={search} onChange={e=>setSearch(e.target.value)}
            style={{ width:"100%", textAlign:"left", paddingLeft:30, fontSize:FONT.sm.size+1 }}/>
        </div>
        {tel && (
          <>
            <button type="button" className="inv-btn inv-btn-out" data-biens-filtres="oui" aria-expanded={filtresOuverts} style={{justifyContent:"center",minHeight:44}} onClick={() => setFiltresOuverts(v => !v)}>
              <Icon as={Filter} size={14} strokeWidth={2.2}/> Filtres ({nbFiltres})
            </button>
            <button type="button" className="inv-btn inv-btn-out" data-biens-carte="oui" aria-expanded={carteOuverte} style={{justifyContent:"center",minHeight:44}} onClick={() => setCarteOuverte(v => !v)}>
              <Icon as={MapPin} size={14} strokeWidth={2.2}/> {carteOuverte ? "Masquer la carte" : "Carte"}
            </button>
          </>
        )}
        {(!tel || filtresOuverts) && (<>
        <select className="inv-sel" value={filtreStatut} onChange={e=>{setFiltreStatut(e.target.value); setSpecialFilter("");}}>
          <option value="">Tous avis</option>
          {STATUTS_BIEN.map(s=><option key={s}>{s}</option>)}
        </select>
        <select className="inv-sel" value={filtreAvancement} onChange={e=>{setFiltreAvancement(e.target.value); setSpecialFilter("");}}>
          <option value="">Tout avancement</option>
          {AVANCEMENTS_BIEN.map(s=><option key={s}>{s}</option>)}
        </select>
        <select className="inv-sel" value={filtreVille} onChange={e=>setFiltreVille(e.target.value)}>
          <option value="">Toutes villes</option>
          {villes.map(v=><option key={v}>{v}</option>)}
        </select>
        <div style={{position:"relative", width:220}}>
          <Icon as={Users} size={13} color={T.textMuted}
            style={{position:"absolute", left:10, top:"50%", transform:"translateY(-50%)", pointerEvents:"none"}}/>
          <input
            className="inv-inp"
            placeholder="Agent immobilier…"
            value={filtreAgentImmobilier}
            onChange={e=>setFiltreAgentImmobilier(e.target.value)}
            style={{ width:"100%", textAlign:"left", paddingLeft:30, fontSize:FONT.sm.size+1 }}
          />
        </div>
        <select className="inv-sel" value={`${sortConfig.key}:${sortConfig.direction}`} onChange={e=>{ const [key,direction]=e.target.value.split(":"); setSortConfig({key,direction}); }}>
          <option value="created_at:desc">Date entrée ↓</option>
          <option value="rendement_brut:desc">Rendement brut ↓</option>
          <option value="cashflow_estime:desc">Cash-flow ↓</option>
          <option value="cout_total:desc">Coût total ↓</option>
          <option value="date_relance:asc">Date relance ↑</option>
          <option value="agent_immobilier:asc">Agent immobilier A-Z</option>
          <option value="agent_immobilier:desc">Agent immobilier Z-A</option>
        </select>
        <button className="inv-btn inv-btn-danger inv-btn-sm"
          onClick={() => { setSpecialFilter("a_relancer"); setSortConfig({key:"date_relance", direction:"asc"}); }}>
          <Icon as={Bell} size={12} strokeWidth={2.2}/> Voir à relancer
        </button>
        <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => { setFiltreStatut(""); setFiltreAvancement(""); setFiltreVille(""); setFiltreAgentImmobilier(""); setSpecialFilter(""); setSearch(""); setSortConfig({key:"created_at", direction:"desc"}); }}>
          <Icon as={X} size={12} strokeWidth={2.2}/> Réinitialiser
        </button>
        {compareIds.length > 0 && (
          <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setCompareIds([])}>
            <Icon as={Trash2} size={12} strokeWidth={2.2}/> Vider comparateur
          </button>
        )}
        </>)}
      </div>

      {tel && carteOuverte && <CarteBiens biens={filtered} T={T} onOpenBien={setFicheId} />}

      {/* Liste */}
      {loading ? (
        <div style={{ textAlign:"center", padding:`${SPACING.xl}px 0`, color:T.textMuted, display:"flex", justifyContent:"center", alignItems:"center", gap:8 }}>
          <Icon as={RefreshCw} size={14} style={{animation:"spin 1s linear infinite"}}/>
          Chargement…
        </div>
      ) : tel ? (
        <ListeBiensTelephone biens={filtered} T={T} today={today} statutDe={statutDe} voirArchives={voirArchives}
          recherche={search} nbFiltres={nbFiltres} erreurLecture={erreurLecture} onRelire={charger}
          compareIds={compareIds} onComparer={toggleCompareBien} onOuvrir={setFicheId} onArchiver={basculerArchive}
          onStatut={changerStatutCarte} statutEnCours={statutEnCours} erreurStatut={erreurStatut} clientsFinaux={clientsFinaux}/>
      ) : (
        <div style={{ background:T.card, borderRadius:RADIUS.xl, border:`1px solid ${T.border}`, overflowX:"auto", boxShadow:T.shadowSm }}>
          <div style={{minWidth:1240}}>
            <div style={{
              display:"grid", gridTemplateColumns:gridCols, gap:10,
              padding:`${SPACING.md-2}px ${SPACING.lg}px`, background:T.sectionHd,
              borderBottom:`1px solid ${T.border}`, fontSize:FONT.xs.size-1, fontWeight:700,
              color:T.textMuted, textTransform:"uppercase", letterSpacing:0.8,
            }}>
              <div style={{ textAlign:"center" }}>Comparer</div>
              <SortableHeader label="Date entrée" sortKey="created_at" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Bien" sortKey="adresse" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Statut" sortKey="statut" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Coût total" sortKey="cout_total" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Rendement" sortKey="rendement_brut" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Cash-flow" sortKey="cashflow_estime" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <SortableHeader label="Relance" sortKey="date_relance" sortConfig={sortConfig} onSort={handleSort} T={T}/>
              <div/>
            </div>
            {filtered.length === 0 ? (
              <div style={{ textAlign:"center", padding:`${SPACING.xl}px 0`, color:T.textMuted, fontSize:FONT.base.size, fontStyle:"italic" }}>{voirArchives ? "Aucun bien archivé" : "Aucun bien trouvé"}</div>
            ) : filtered.map(b => {
              const { avis: avisB, avancement: avancementB } = statutDe(b);
              const couleurStatut = STATUT_BIEN_COLORS[avisB] || T.textMuted;
              const enRelance = b.date_relance && b.date_relance <= today;
              const rendCol = b.rendement_brut >= 8 ? SU : b.rendement_brut >= 5 ? WA : T.textMuted;
              const cfVal = b.cashflow_estime || 0;
              const cfCol = cfVal > 0 ? SU : cfVal < 0 ? DA : T.textMuted;
              const inCompare = compareIds.includes(b.id);
              return (
                <div key={b.id} style={{
                  display:"grid", gridTemplateColumns:gridCols, gap:10,
                  padding:`${SPACING.md+2}px ${SPACING.lg}px`,
                  borderBottom:`1px solid ${T.rowBorder}`, alignItems:"center",
                  cursor:"pointer", transition:"background .12s",
                }}
                  onMouseEnter={e=>e.currentTarget.style.background=T.cardHover}
                  onMouseLeave={e=>e.currentTarget.style.background="transparent"}
                  onClick={() => setFicheId(b.id)}>
                  <div style={{ display:"flex", justifyContent:"center" }} onClick={(e)=>e.stopPropagation()}>
                    <input
                      type="checkbox"
                      checked={inCompare}
                      onChange={() => toggleCompareBien(b.id)}
                      title="Ajouter au comparateur"
                    />
                  </div>
                  <div style={{ fontSize:FONT.sm.size, color:T.textMuted }}>{fmtDate(b.created_at)}</div>
                  <div style={{display:"flex", alignItems:"center", gap:SPACING.sm+2, minWidth:0}}>
                    <div style={{
                      width:34, height:34, borderRadius:RADIUS.md, flexShrink:0,
                      background:`${couleurStatut}22`, color:couleurStatut,
                      border:`1px solid ${couleurStatut}40`,
                      display:"flex", alignItems:"center", justifyContent:"center",
                    }}>
                      <Icon as={Home} size={17} strokeWidth={2}/>
                    </div>
                    <div style={{minWidth:0}}>
                      <div style={{ fontWeight:700, color:T.text, fontSize:FONT.base.size, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{b.adresse||"Adresse non renseignée"}</div>
                      <div style={{ fontSize:FONT.xs.size, color:T.textMuted, display:"inline-flex", alignItems:"center", gap:4 }}>
                        {b.ville && <><Icon as={MapPin} size={10}/> {b.ville}</>}
                        {b.agence && <span> · {b.agence}</span>}
                        {b.interlocuteur && <span> · Agent : {b.interlocuteur}</span>}
                      </div>
                    </div>
                  </div>
                  <div style={{ display:"flex", flexDirection:"column", alignItems:"flex-start", gap:3, minWidth:0 }}>
                    <span style={{
                      background:`${couleurStatut}18`, color:couleurStatut,
                      border:`1px solid ${couleurStatut}33`, borderRadius:RADIUS.pill,
                      padding:`${SPACING.xs-2}px ${SPACING.sm+1}px`, fontSize:FONT.xs.size-1, fontWeight:700, whiteSpace:"nowrap",
                    }}>{avisB}</span>
                    <span style={{ fontSize:FONT.xs.size-1, color:T.textMuted, whiteSpace:"nowrap" }} title="Avancement, calculé à partir de la visite, des propositions et de la carte « Offre d'achat »">{avancementB}</span>
                  </div>
                  <div style={{ fontFamily:"'DM Mono',monospace", fontSize:FONT.sm.size, fontWeight:600, color:T.textSub }}>{fmtEur(b.cout_total)}</div>
                  <div style={{ fontFamily:"'DM Mono',monospace", fontSize:FONT.sm.size+1, fontWeight:700, color:rendCol }}>
                    {b.rendement_brut > 0 ? Number(b.rendement_brut).toFixed(1)+"%" : "—"}
                  </div>
                  <div style={{ fontFamily:"'DM Mono',monospace", fontSize:FONT.sm.size, color:cfCol, fontWeight:cfVal !== 0 ? 600 : 400 }}>
                    {b.cashflow_estime ? fmtEur(b.cashflow_estime)+"/mois" : "—"}
                  </div>
                  <div style={{ fontSize:FONT.sm.size, color: enRelance ? DA : T.textMuted, fontWeight: enRelance ? 700 : 400, display:"inline-flex", alignItems:"center", gap:3 }}>
                    {enRelance && <Icon as={Bell} size={11} strokeWidth={2.2}/>}
                    {fmtDate(b.date_relance)}
                  </div>
                  <div style={{ display:"flex", justifyContent:"flex-end", alignItems:"center", gap:8 }}>
                    <button
                      className="inv-btn inv-btn-out inv-btn-sm"
                      onClick={(e) => { e.stopPropagation(); basculerArchive(b); }}
                      title={b.archive_le ? `Archivé le ${new Date(b.archive_le).toLocaleDateString("fr-FR")} — remettre dans le stock` : "Archiver : retirer ce bien du stock sans le supprimer"}
                    >
                      <Icon as={b.archive_le ? ArchiveRestore : Archive} size={12} strokeWidth={2.2}/> {b.archive_le ? "Désarchiver" : "Archiver"}
                    </button>
                    <span style={{ fontSize:FONT.sm.size, color:T.accent, fontWeight:700, display:"inline-flex", alignItems:"center", gap:3 }}>
                      Ouvrir <Icon as={ChevronRight} size={12} strokeWidth={2.5}/>
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {showForm && <FormulaireBien profil={profil} T={T} onSave={() => { setShowForm(false); charger(); }} onClose={() => setShowForm(false)} />}
    </div>
  );
}

// Liste des biens sur téléphone (projet invest-mobile, lot 3) : une carte par
// bien à la place du tableau de 1 240 px. Affichage seulement : le statut passe
// par onStatut (enregistrement commun), l'archivage par onArchiver (le même que
// le tableau), la comparaison par onComparer.
function ListeBiensTelephone({ biens, T, today, statutDe, voirArchives, recherche, nbFiltres, erreurLecture, onRelire, compareIds, onComparer, onOuvrir, onArchiver, onStatut, statutEnCours, erreurStatut, clientsFinaux }) {
  const fmtEur = v => new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(v)+" €";
  const fmtJour = d => new Date(d).toLocaleDateString("fr-FR",{day:"2-digit",month:"short"});
  // Lecture impossible : on ne sait pas s'il y a des biens. Jamais affiché
  // comme une liste vide.
  if (erreurLecture) {
    return (
      <div data-biens-etat="erreur" role="alert" style={{ display:"grid", gap:10, padding:14, borderRadius:RADIUS.lg, border:`1px solid ${DA}`, color:T.text }}>
        <div style={{ fontWeight:800, color:DA, overflowWrap:"anywhere" }}>La liste des biens n'a pas pu être lue ({erreurLecture}). On ne sait pas s'il y a des biens : réessaie.</div>
        <button type="button" className="inv-btn inv-btn-out" style={{ minHeight:44, justifyContent:"center" }} onClick={onRelire}>Réessayer</button>
      </div>
    );
  }
  if (biens.length === 0) {
    const filtre = Boolean(String(recherche || "").trim()) || nbFiltres > 0;
    return (
      <div data-biens-etat={filtre ? "sans-correspondance" : "vide"} style={{ textAlign:"center", padding:`${SPACING.xl}px 0`, color:T.textMuted, fontSize:FONT.base.size }}>
        {filtre
          ? `Aucun bien ${voirArchives ? "archivé " : ""}ne correspond à la recherche ou aux filtres.`
          : voirArchives ? "Aucun bien archivé." : "Aucun bien dans le stock."}
      </div>
    );
  }
  return (
    <div data-biens-cartes="oui" style={{ display:"grid", gap:10 }}>
      {biens.map(b => {
        const { avis, avancement } = statutDe(b);
        const couleur = STATUT_BIEN_COLORS[avis] || T.textMuted;
        const enRelance = b.date_relance && b.date_relance <= today;
        const inCompare = compareIds.includes(b.id);
        const final = clientsFinaux.etat === "ok" ? clientsFinaux.parBien.get(String(b.id)) : null;
        const nomClient = final ? `${final.client?.prenom||""} ${final.client?.nom||""}`.trim() : "";
        // Même chiffre que « Prix affiché » de la fiche du bien.
        const prix = b.prix_vente || b.visite_data?.general?.prix_affiche;
        return (
          <div key={b.id} data-bien-carte="oui" style={{ background:T.card, border:`1px solid ${T.border}`, borderLeft:`4px solid ${couleur}`, borderRadius:RADIUS.lg, padding:12, display:"grid", gap:8, minWidth:0 }}>
            <button type="button" onClick={() => onOuvrir(b.id)} aria-label={`Ouvrir la fiche : ${b.adresse || "bien sans adresse"}`}
              style={{ all:"unset", boxSizing:"border-box", cursor:"pointer", display:"grid", gap:3, minWidth:0, minHeight:44 }}>
              <span style={{ fontSize:16, fontWeight:800, color:T.text, overflowWrap:"anywhere" }}>{b.adresse || "Adresse non renseignée"}</span>
              <span style={{ fontSize:13, color:T.textMuted, overflowWrap:"anywhere" }}>
                {[b.ville ? `${b.ville}${b.code_postal ? ` ${b.code_postal}` : ""}` : "Ville non renseignée", b.agence].filter(Boolean).join(" · ")}
              </span>
            </button>
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"baseline", gap:8, flexWrap:"wrap" }}>
              <span style={{ fontSize:13, color:T.textMuted }}>Prix affiché : {prix > 0
                ? <b style={{ fontSize:16, color:T.text }}>{fmtEur(prix)}</b>
                : <span style={{ fontStyle:"italic" }}>non renseigné</span>}</span>
              <span style={{ fontSize:12.5, color:T.textMuted }} title="Avancement, calculé à partir de la visite, des propositions et de la carte « Offre d'achat »">{avancement}</span>
            </div>
            {(nomClient || b.conseiller_profero || clientsFinaux.etat === "erreur") && (
              <div style={{ fontSize:13, color:T.textSub, display:"grid", gap:2, overflowWrap:"anywhere" }}>
                {nomClient && <span>Client final : <b style={{ color:T.text }}>{nomClient}</b></span>}
                {clientsFinaux.etat === "erreur" && <span style={{ color:WA }}>Client final : non lu (propositions illisibles)</span>}
                {b.conseiller_profero && <span>Conseiller : <b style={{ color:T.text }}>{b.conseiller_profero}</b></span>}
              </div>
            )}
            {enRelance && (
              <div style={{ fontSize:13, color:DA, fontWeight:700, display:"inline-flex", alignItems:"center", gap:4 }}>
                <Icon as={Bell} size={12} strokeWidth={2.2}/> À relancer depuis le {fmtJour(b.date_relance)}
              </div>
            )}
            <div style={{ display:"grid", gridTemplateColumns:"minmax(0,1fr) auto", gap:8, alignItems:"end" }}>
              <label style={{ display:"grid", gap:3, minWidth:0 }}>
                <span style={{ fontSize:11, fontWeight:800, color:T.textMuted, textTransform:"uppercase", letterSpacing:.8 }}>Statut</span>
                <select className="inv-sel" data-bien-statut="oui" value={avis} disabled={statutEnCours === b.id}
                  onChange={e => onStatut(b, e.target.value)} style={{ width:"100%", minHeight:44, color:couleur, fontWeight:800 }}>
                  {STATUTS_BIEN.map(s=><option key={s}>{s}</option>)}
                </select>
              </label>
              <button type="button" className="inv-btn inv-btn-gold" style={{ minHeight:44, justifyContent:"center" }} onClick={() => onOuvrir(b.id)}>
                Ouvrir <Icon as={ChevronRight} size={14} strokeWidth={2.5}/>
              </button>
            </div>
            {statutEnCours === b.id && <div role="status" style={{ fontSize:13, color:T.textMuted }}>Enregistrement du statut…</div>}
            {erreurStatut?.id === b.id && <div role="alert" style={{ fontSize:13.5, fontWeight:800, color:DA, overflowWrap:"anywhere" }}>{erreurStatut.message}</div>}
            <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, flexWrap:"wrap" }}>
              <label style={{ display:"inline-flex", alignItems:"center", gap:8, minHeight:44, fontSize:13, color:T.textSub, cursor:"pointer" }}>
                <input type="checkbox" checked={inCompare} onChange={() => onComparer(b.id)} style={{ width:20, height:20 }}/> Comparer
              </label>
              <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => onArchiver(b)}>
                <Icon as={b.archive_le ? ArchiveRestore : Archive} size={12} strokeWidth={2.2}/> {b.archive_le ? "Désarchiver" : "Archiver"}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Archiver / désarchiver un bien : UNE seule écriture, partagée par le bouton
// de la liste (Stock de biens), celui de l'en-tête de la fiche et celui du
// formulaire « Modifier le bien ».
// Renvoie { archive_le } si c'est fait, null si annulé ou en erreur (alerte affichée).
async function basculerArchiveBien(b) {
  const archiver = !b?.archive_le;
  const libelle = b?.adresse || "ce bien";
  if (archiver && !window.confirm(`Archiver ${libelle} ?\n\nIl n'apparaîtra plus dans le Stock de biens. Rien n'est supprimé : vous le retrouverez dans « Biens archivés ».`)) return null;
  // Même écriture que la décision « Archiver » du tableau de bord (decisionBien.mjs).
  const { archive_le } = champsArchivageBien({ archiver, maintenant: new Date().toISOString() });
  const { error } = await supabase.from("invest_biens").update({ archive_le }).eq("id", b.id);
  if (error) { alert("Archivage impossible : " + error.message); return null; }
  return { archive_le };
}

// Comptes pouvant être conseiller d'un bien (admin et commercial actifs).
// undefined = en cours de chargement ; null = liste indisponible (erreur).
function useUtilisateursConseillers() {
  const [utilisateurs, setUtilisateurs] = useState(undefined);
  useEffect(() => {
    let annule = false;
    supabase.from("utilisateurs").select("nom,role,actif").eq("actif", true).order("nom")
      .then(({ data, error }) => { if (!annule) setUtilisateurs(error ? null : (data || [])); });
    return () => { annule = true; };
  }, []);
  return utilisateurs;
}

// Menu « Conseiller Profero » : évite les fautes de frappe (« TOM », « Matthieu »
// au lieu de « Matthieu Fumoleau »). Règles dans conseillersBien.mjs.
function SelectConseiller({ value, onChange, utilisateurs, T=THEMES_INV.dark, style }) {
  if (utilisateurs === undefined) {
    return <select className="inv-sel" disabled value={value || ""} style={{ width:"100%", ...style }}><option value={value || ""}>{value || "Chargement des conseillers…"}</option></select>;
  }
  const { options, ancienneSaisie, indisponible } = optionsConseillers(utilisateurs, value);
  return (
    <div>
      <select className="inv-sel" value={value || ""} style={{ width:"100%", ...style }} onChange={e=>onChange(e.target.value)}>
        {options.map(o => <option key={o.valeur || "_vide"} value={o.valeur}>{o.libelle}</option>)}
      </select>
      {ancienneSaisie && <div style={{ fontSize:FONT.xs.size, color:WA, marginTop:3, fontWeight:700 }}>Saisie libre d'avant la liste : choisissez le bon nom.</div>}
      {indisponible && <div style={{ fontSize:FONT.xs.size, color:DA, marginTop:3, fontWeight:700 }}>Liste des conseillers indisponible pour le moment.</div>}
    </div>
  );
}

function InpText(props) { return <input className="inv-inp" {...props} style={{ width:"100%", textAlign:"left", ...props.style }}/>; }
function InpNum(props) { return <input className="inv-inp" type="number" {...props} style={{ width:"100%", ...props.style }}/>; }

function FormulaireBien({ bien, profil, onSave, onClose, onArchive, T=THEMES_INV.dark }) {
  const isEdit = !!bien;
  const draftKey = "invest-bien-" + (bien?.id || "new");
  // Valeurs telles que chargées : le brouillon localStorage n'est sauvegardé que
  // si la saisie s'en écarte.
  // Coût total, rendement brut et cash-flow : affichés pour information, jamais
  // recalculés ni enregistrés par ce formulaire (aucun champ de saisie) ; c'est
  // le Simulateur qui les écrit (règle : calcul/ecritureChiffresBien.mjs).
  const pristine = useMemo(() => formulaireDepuisBien(bien), [bien]);
  // Brouillon : seules les clés encore présentes dans le formulaire sont
  // reprises (un ancien brouillon contenait les travaux estimés et l'offre cible).
  // Un ancien brouillon peut contenir un ancien statut : traduit en avis.
  const [form, setForm] = useState(() => { const d = loadDraft(draftKey); if (!d) return pristine; const f = { ...pristine, ...Object.fromEntries(Object.entries(d).filter(([k]) => k in pristine)) }; return { ...f, statut: avisDuBien(f.statut) }; });
  const [saving, setSaving] = useState(false);
  const [archivage, setArchivage] = useState(false);
  const utilisateursConseillers = useUtilisateursConseillers();

  const archiver = async () => {
    setArchivage(true);
    const r = await basculerArchiveBien(bien);
    setArchivage(false);
    if (!r) return;
    clearDraft(draftKey);
    if (onArchive) onArchive(r.archive_le); else onSave();
  };

  useEffect(() => {
    if (JSON.stringify(form) !== JSON.stringify(pristine)) saveDraft(draftKey, form);
    else clearDraft(draftKey);
  }, [form, draftKey, pristine]);

  // Même enregistrement que le statut changé depuis une carte et que « Bien
  // repéré » du bouton « + » : bienEnregistrement.js.
  const sauvegarder = async () => {
    setSaving(true);
    const r = await enregistrerBien({ supabase, geocodage: GEOCODAGE_BIEN }, { bien, form });
    setSaving(false);
    if (r.etape === "lecture") { alert("Erreur : lecture du bien impossible avant l'enregistrement (" + r.erreur + "). Rien n'a été modifié."); return; }
    if (r.erreur) { alert("Erreur : " + r.erreur); return; }
    clearDraft(draftKey); onSave();
  };

  return (
    <div className="inv-fenetre-fond" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:300 }}>
      <div className="inv-fenetre" style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"28px 30px", width:"90%", maxWidth:720, maxHeight:"90vh", overflowY:"auto", boxShadow:"0 30px 80px rgba(0,0,0,.5)" }}>
        <div style={{ fontSize:17, fontWeight:800, color:T.text, marginBottom:20 }}>{isEdit ? "Modifier le bien" : "Nouveau bien"}</div>
        <div style={{marginBottom:14, padding:"10px 12px", borderRadius:RADIUS.md, background:T.accentBg, border:`1px solid ${T.accentBorder}`, color:T.textSub, fontSize:FONT.sm.size+1, lineHeight:1.45}}>
          Fiche bien simplifiée : on garde uniquement les informations utiles pour créer, retrouver et décider rapidement. Les contrôles techniques, DPE, urbanisme, photos et points de vigilance se remplissent dans l’onglet <strong style={{color:T.accent}}>Visite terrain</strong>.
        </div>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:"0 16px" }}>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Référence Profero</label>
            <InpText value={form.reference_interne} onChange={e=>setForm({...form,reference_interne:e.target.value})} placeholder="Ex : ANG-001"/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Statut</label>
            <select className="inv-sel" value={form.statut} style={{ width:"100%" }} onChange={e=>setForm({...form,statut:e.target.value})} title="Avis du conseiller : Intéressant = rentable au prix affiché ; À négocier = rentable seulement si le prix baisse ; Pas intéressant = ne passe pas, même négocié ; À qualifier = pas encore d'avis">
              {STATUTS_BIEN.map(s=><option key={s}>{s}</option>)}
            </select>
          </div>

          <div style={{ marginBottom:12, gridColumn: "1 / 3" }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Adresse du bien</label>
            <AdresseInput className="inv-inp" champ="rue" value={form.adresse} onChange={v=>setForm(f=>({...f,adresse:v}))} placeholder="123 rue de la Paix"
              onSelect={s=>setForm(f=>({...f, adresse:s.adresse || s.label, ville:s.ville, code_postal:s.codePostal, latitude:s.lat ?? f.latitude, longitude:s.lng ?? f.longitude}))}/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Ville</label>
            <AdresseInput className="inv-inp" type="commune" champ="ville" value={form.ville} onChange={v=>setForm(f=>({...f,ville:v}))}
              onSelect={s=>setForm(f=>({...f, ville:s.ville, code_postal:s.codePostal || f.code_postal}))}/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Code postal</label>
            <AdresseInput className="inv-inp" type="commune" champ="cp" value={form.code_postal} onChange={v=>setForm(f=>({...f,code_postal:v}))}
              onSelect={s=>setForm(f=>({...f, code_postal:s.codePostal, ville:s.ville || f.ville}))}/>
          </div>

          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Prix affiché (€)</label>
            <InpNum value={form.prix_vente} onChange={e=>setForm({...form,prix_vente:e.target.value})}/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Date visite prévue</label>
            <InpText type="date" value={form.date_visite} onChange={e=>setForm({...form,date_visite:e.target.value})}/>
          </div>

          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Interlocuteur</label>
            <InpText value={form.interlocuteur} onChange={e=>setForm({...form,interlocuteur:e.target.value})} placeholder="Agent / vendeur"/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Téléphone</label>
            <InpText value={form.telephone_interlocuteur} onChange={e=>setForm({...form,telephone_interlocuteur:e.target.value})}/>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Source</label>
            <select className="inv-sel" value={form.source_bien} style={{ width:"100%" }} onChange={e=>setForm({...form,source_bien:e.target.value})}>
              {SOURCES_BIEN_VISITE.map(s=><option key={s} value={s}>{s || "Sélectionner"}</option>)}
            </select>
          </div>
          <div style={{ marginBottom:12 }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Conseiller Profero</label>
            <SelectConseiller value={form.conseiller_profero} onChange={v=>setForm(f=>({...f,conseiller_profero:v}))} utilisateurs={utilisateursConseillers} T={T}/>
          </div>
          <div style={{ marginBottom:12, gridColumn: "1 / 3" }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Lien annonce</label>
            <InpText value={form.lien_annonce} onChange={e=>setForm({...form,lien_annonce:e.target.value})} placeholder="https://…"/>
          </div>
          <div style={{ marginBottom:12, gridColumn: "1 / 3" }}>
            <label style={{ fontSize:10, fontWeight:700, color:"#9aa0b0", textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:4 }}>Note rapide</label>
            <textarea className="inv-textarea" rows={3} value={form.commentaire} onChange={e=>setForm({...form,commentaire:e.target.value})} placeholder="Information utile avant analyse détaillée : vendeur motivé, point fort, point bloquant, action à faire…"/>
          </div>
        </div>

        <div style={{ display:"flex", gap:10, justifyContent:"flex-end", alignItems:"center", marginTop:8, flexWrap:"wrap" }}>
          {isEdit && (
            <button className="inv-btn inv-btn-out" onClick={archiver} disabled={archivage || saving} style={{ marginRight:"auto" }}
              title={bien.archive_le ? `Archivé le ${new Date(bien.archive_le).toLocaleDateString("fr-FR")} — remettre dans le stock` : "Retirer ce bien du stock sans le supprimer"}>
              <Icon as={bien.archive_le ? ArchiveRestore : Archive} size={13} strokeWidth={2.2}/> {archivage ? "…" : bien.archive_le ? "Désarchiver le bien" : "Archiver le bien"}
            </button>
          )}
          <button className="inv-btn inv-btn-out" onClick={onClose}>Annuler</button>
          <button className="inv-btn inv-btn-gold" onClick={sauvegarder} disabled={saving || archivage}>{saving?"Enregistrement…":"Enregistrer"}</button>
        </div>
      </div>
    </div>
  );
}


// ─── FICHE VISITE BIEN ────────────────────────────────────────────────────────
const VISITE_STATUS = ["", "OK", "À vérifier", "Problème"];
const YES_NO = ["", "Oui", "Non"];
const COMPLEXITE_VISITE = ["", "Simple", "Moyenne", "Complexe"];
const RECO_VISITE = ["", "Passer à l'offre", "Approfondir", "Abandonner"];
const SOURCES_BIEN_VISITE = ["", "LBC", "Agent", "Réseau", "Autre"];
const MANDATS_VISITE = ["", "Exclusif", "Simple"];
const TENSION_LOCATIVE = ["", "Faible", "Moyenne", "Forte"];
const LETTRES_DPE = ["", "A", "B", "C", "D", "E", "F", "G"];
const TYPES_LOT_VISITE = ["", "Studio", "T1", "T2", "T3", "T4", "T5", "T6", "Commerce"];

const TYPE_BIEN_VISITE = ["", "Immeuble de rapport", "Maison", "Appartement", "Local commercial", "Mixte habitation / commerce", "Terrain", "Autre"];
const NIVEAUX_BIEN_VISITE = ["", "RDC uniquement", "R+1", "R+2", "R+3", "R+4", "R+5 et plus", "À vérifier"];
const DELAI_VENTE_VISITE = ["", "Très court (< 7 jours)", "Court (1 à 3 semaines)", "Moyen (1 à 2 mois)", "Long (> 2 mois)", "À vérifier"];
const EXPOSITION_ANNONCE_VISITE = ["", "Nouvelle annonce", "Moins de 15 jours", "15 à 30 jours", "1 à 3 mois", "+3 mois", "À vérifier"];
const COMPTEUR_NOMBRE_VISITE = ["", "0", "1", "2", "3", "4", "5", "6+", "À vérifier"];
const DUREE_CHANTIER_VISITE = ["", "< 1 mois", "1 à 2 mois", "2 à 4 mois", "4 à 6 mois", "+6 mois", "À vérifier"];
const DELAI_RELOCATION_VISITE = ["", "< 7 jours", "1 à 2 semaines", "2 à 4 semaines", "+1 mois", "À vérifier"];
const VACANCE_LOCATIVE_VISITE = ["", "Quasi nulle", "< 2 semaines/an", "2 à 4 semaines/an", "+1 mois/an", "À vérifier"];
const FISCALITE_VISITE = ["", "LMNP réel", "SCI IS", "SCI IR", "Location nue", "À arbitrer avec fiscaliste", "À vérifier"];
const PROFILS_LOCATAIRES_VISITE = ["", "Étudiants", "Jeunes actifs", "Familles", "Couples", "Professionnels / mobilité", "Colocation", "Mixte", "À vérifier"];
const STRATEGIE_LOCATIVE_VISITE = ["", "Location meublée", "Location nue", "Colocation", "Mixte meublé / nu", "Courte durée", "Commerce / professionnel", "À approfondir"];
const PROCHAINE_ETAPE_VISITE = ["", "Faire une offre", "Demander documents complémentaires", "Contacter urbanisme", "Faire devis travaux", "Lancer simulation financière", "Organiser contre-visite", "Abandonner"];
const DUREE_REMBOURSEMENT_VISITE = ["", "15 ans", "20 ans", "25 ans", "30 ans", "À simuler"];

const TECHNIQUE_VISITE_GROUPS = [
  { title:"Gros œuvre", key:"gros_oeuvre", items:[
    ["toiture","État de la toiture"],["charpente","État de la charpente"],["facades","État des façades / ravalement"],
    ["murs_porteurs","État des murs porteurs"],["humidite","Présence d'humidité / moisissures"],
    ["amiante_plomb","Présence d'amiante / plomb (DDT)"],["planchers_dalles","État des planchers / dalles"],
    ["fondations","État des fondations"],["fissures_structurelles","Présence de fissures structurelles"],
  ]},
  { title:"Menuiseries & Isolation", key:"menuiseries_isolation", items:[
    ["type_vitrage","Type de vitrage"],["fenetres_portes_fenetres","État des fenêtres et portes-fenêtres"],
    ["volets","État des volets"],["isolation_combles","Isolation des combles"],["isolation_murs","Isolation des murs"],
    ["isolation_sol","Isolation du sol"],["porte_entree","Type de porte d'entrée"],
  ]},
  { title:"Électricité", key:"electricite", items:[
    ["tableau_electrique","Tableau électrique"],["terre","Mise à la terre"],["differentiels","Disjoncteurs différentiels"],
    ["cablage","Type de câblage"],["compteurs_individuels","Présence de compteurs individuels"],
    ["puissance_kva","Puissance disponible (kVA)"],["vmc","Présence de VMC"],["interphonie","Système d'interphonie"],
  ]},
  { title:"Plomberie & Eau", key:"plomberie_eau", items:[
    ["canalisations","Type de canalisations"],["plomberie_generale","État de la plomberie générale"],
    ["compteurs_lots","Compteurs individuels par lot"],["chauffe_eau","Chauffe-eau"],
    ["colonnes_montantes","Présence de colonnes montantes"],["evacuations","État des évacuations"],
    ["wc_sdb_par_lot","Présence WC / SDB possible par lot"],
  ]},
  { title:"Chauffage", key:"chauffage", items:[
    ["type_chauffage","Type de chauffage"],["chaudiere","Chaudière collective ou individuelle"],
    ["age_systeme","État et âge du système de chauffage"],["chauffage_individuel","Possibilité de chauffage individuel par lot"],
    ["radiateurs","Radiateurs"],["plancher_chauffant","Plancher chauffant"],
  ]},
];

const URBANISME_VISITE_ITEMS = [
  ["zone_plu","Zone PLU"],["zone_abf","Bien en zone ABF"],["permis_requis","Permis de construire requis pour la découpe"],
  ["dp_suffisante","Déclaration préalable suffisante"],["stationnement","Règles de stationnement"],
  ["division_logement","Règles locales de division de logement"],["servitudes","Servitudes existantes"],
  ["risques_naturels","Risques naturels"],["cadastre","Cadastre / plan de masse disponible"],
  ["copropriete","Régime de copropriété"],["reglement_copro","Règlement de copropriété autorisant la division"],
  ["syndic_charges","Syndic / charges de copropriété"],
];

const RISQUES_VISITE_ITEMS = [
  ["structurel","Risque structurel"],["amiante_plomb","Risque amiante / plomb non traité"],["refus_bancaire","Risque de refus bancaire"],
  ["refus_urbanisme","Risque de refus permis / déclaration"],["depassement_travaux","Risque de dépassement budget travaux"],
  ["delai_chantier","Risque de délai chantier"],["vacance","Risque de vacance locative élevée"],
  ["fiscal","Risque fiscal"],["contentieux_copro","Risque de contentieux copropriété"],
  ["voisinage","Risque de voisinage / nuisances"],["motivation_vendeur","Motivation vendeur"],
  ["titre_propriete","Qualité du titre de propriété"],
];

const makeAuditDefaults = (groupsOrItems) => {
  const entries = Array.isArray(groupsOrItems?.[0])
    ? groupsOrItems
    : groupsOrItems.flatMap(g => g.items);
  return entries.reduce((acc, [key]) => ({ ...acc, [key]: { statut:"", commentaire:"" } }), {});
};

const emptyLotCible = (i = 0) => ({
  numero: String(i + 1), type:"", surface:"", loyer:"", meuble:"", stationnement:"",
});
const emptyLotsCibles = (count = 1) => Array.from({length:Math.max(1, count)}, (_,i)=>emptyLotCible(i));

const deepMergeVisite = (base, extra) => {
  if (Array.isArray(base)) return Array.isArray(extra) ? extra : base;
  if (!base || typeof base !== "object") return extra !== undefined && extra !== null ? extra : base;
  const out = { ...base };
  Object.keys(extra || {}).forEach(k => {
    out[k] = deepMergeVisite(base[k], extra[k]);
  });
  return out;
};

const buildDefaultVisiteData = (bien = {}) => ({
  identification: {
    adresse: bien.adresse || "", ville: bien.ville || "", code_postal: bien.code_postal || "",
    latitude: bien.latitude ?? "", longitude: bien.longitude ?? "",
    conseiller_profero: bien.conseiller_profero || "", date_visite: bien.date_visite || "",
    source: bien.source_bien || "", reference_interne: bien.reference_interne || "",
  },
  general: {
    type_bien:"", annee_construction:"", surface_totale:"", nombre_niveaux:"",
    lots_actuels:"", lots_cibles:"", prix_affiche: bien.prix_vente || "",
    mandat:"", agence_vendeur: bien.agence || "", delai_vente_estime:"", duree_exposition_annonce:"",
  },
  configuration: {
    escaliers_interieurs:"", acces_independants:"", compteurs_eau:"", compteurs_gaz:"", compteurs_electricite:"",
    lots: emptyLotsCibles(1),
  },
  technique: makeAuditDefaults(TECHNIQUE_VISITE_GROUPS),
  dpe: {
    dpe_actuel:"", ges_actuel:"", conso_energie:"", emissions_co2:"", dpe_cible:"",
    audit_disponible:"", passoires_identifiees:"", travaux_energetiques:"",
  },
  urbanisme: {
    controles: makeAuditDefaults(URBANISME_VISITE_ITEMS),
    contact_mairie:"", observations:"", autorisations:"", duree_chantier:"",
    complexite:"", vigilance_travaux:"",
  },
  finance: {
    prix_acquisition_negocie:"", frais_notaire:"", frais_agence:"", frais_profero:"", budget_travaux_ttc:"",
    mobilier:"", frais_financement:"", divers_fonds_roulement:"",
    taux_vacance:"", loyers_nets_vacance:"", charges_annuelles:"", loyers_nets_charges:"",
    rendement_brut:"", rendement_net:"", cashflow_mensuel:"", duree_remboursement:"", plus_value_potentielle:"",
  },
  marche: {
    tension_locative:"", delai_relocation:"", loyer_moyen_m2:"", colocation_possible:"",
    meuble_pertinente:"", nue_pertinente:"", regime_fiscal:"", vacance_moyenne:"",
    profil_locataires:"", concurrence:"", points_forts:"", points_faibles:"",
  },
  risques: {
    controles: makeAuditDefaults(RISQUES_VISITE_ITEMS),
    points_negociation:"", marge_negociation:"", conditions_suspensives:"", observations_libres:"",
  },
  conclusion: {
    note_globale:"", recommandation:"", prix_offre_recommande:"", strategie_locative:"",
    fiscalite_recommandee:"", prochaine_etape:"", commentaire_conseiller:"",
  },
});

const normaliseVisiteData = (bien = {}) => {
  const merged = deepMergeVisite(buildDefaultVisiteData(bien), bien.visite_data || {});
  const existingLots = Array.isArray(merged.configuration?.lots) ? merged.configuration.lots : [];
  const countFromGeneral = parseInt(merged.general?.lots_cibles, 10);
  const baseCount = existingLots.length || (Number.isFinite(countFromGeneral) && countFromGeneral > 0 ? countFromGeneral : 1);
  merged.configuration.lots = emptyLotsCibles(baseCount).map((baseLot, i) => ({
    ...baseLot,
    ...(existingLots[i] || {}),
    numero: existingLots[i]?.numero || String(i + 1),
  }));
  if (!merged.general.lots_cibles) merged.general.lots_cibles = String(merged.configuration.lots.length);
  return merged;
};

const numVal = (v) => {
  const n = parseFloat(String(v ?? "").replace(",", "."));
  return Number.isFinite(n) ? n : 0;
};

function MiniField({ label, value, onChange, type="text", options, textarea=false, readOnly=false, required=false, helper="", adresse=null, T=THEMES_INV.dark }) {
  const isMissing = required && !readOnly && (value === null || value === undefined || String(value).trim() === "");
  const commonStyle = {
    width:"100%",
    textAlign:type==="number" ? "right" : "left",
    opacity:readOnly ? .8 : 1,
    borderColor:isMissing ? SEMANTIC.warning.border : undefined,
    background:isMissing ? SEMANTIC.warning.bg : undefined,
  };
  return (
    <div style={{ marginBottom:10 }}>
      <label style={{ fontSize:10, fontWeight:800, color:isMissing ? WA : T.textMuted, textTransform:"uppercase", letterSpacing:1, display:"block", marginBottom:5 }}>
        {label}{required && !readOnly ? <span style={{color:WA}}> •</span> : null}
      </label>
      {textarea ? (
        <textarea className="inv-textarea" rows={3} value={value || ""} readOnly={readOnly} onChange={e=>onChange(e.target.value)} style={commonStyle} />
      ) : options ? (
        <select className="inv-sel" value={value || ""} disabled={readOnly} onChange={e=>onChange(e.target.value)} style={{ width:"100%", ...commonStyle }}>
          {options.map(o => <option key={o} value={o}>{o || "Sélectionner"}</option>)}
        </select>
      ) : adresse ? (
        <AdresseInput className="inv-inp" value={value ?? ""} readOnly={readOnly} onChange={onChange} style={commonStyle}
          type={adresse.type} champ={adresse.champ} onSelect={adresse.onSelect} />
      ) : (
        <input className="inv-inp" type={type} value={value ?? ""} readOnly={readOnly} onChange={e=>onChange(e.target.value)} style={commonStyle} />
      )}
      {(helper || isMissing) && (
        <div style={{fontSize:FONT.xs.size, color:isMissing ? WA : T.textMuted, marginTop:4, lineHeight:1.35}}>
          {isMissing ? "Réponse à compléter pour une fiche complète" : helper}
        </div>
      )}
    </div>
  );
}

function VisitSection({ title, icon, children, T=THEMES_INV.dark }) {
  return (
    <div style={{ border:`1px solid ${T.border}`, borderRadius:RADIUS.lg, overflow:"hidden", marginBottom:14, background:T.input }}>
      <div style={{ padding:`${SPACING.sm}px ${SPACING.md}px`, background:T.sectionHd, color:T.accent, fontSize:FONT.xs.size, fontWeight:900, textTransform:"uppercase", letterSpacing:1.3, display:"flex", alignItems:"center", gap:6 }}>
        {icon && <Icon as={icon} size={13} strokeWidth={2.2}/>}
        {title}
      </div>
      <div style={{ padding:SPACING.md }}>{children}</div>
    </div>
  );
}

function AuditRows({ items, values, onChange, T=THEMES_INV.dark }) {
  const issueStatuses = ["À vérifier", "Problème"];
  return (
    <div style={{ display:"flex", flexDirection:"column", gap:7 }}>
      {items.map(([key,label]) => {
        const row = values?.[key] || { statut:"", commentaire:"" };
        const commentRequired = issueStatuses.includes(row.statut || "");
        const missingStatus = !row.statut;
        const missingComment = commentRequired && !String(row.commentaire || "").trim();
        return (
          <div key={key} style={{ display:"grid", gridTemplateColumns:"1.15fr 120px 1.45fr", gap:8, alignItems:"start", padding:missingStatus || missingComment ? "6px" : 0, borderRadius:RADIUS.md, background:missingStatus || missingComment ? SEMANTIC.warning.bg : "transparent", border:missingStatus || missingComment ? `1px solid ${SEMANTIC.warning.border}` : "1px solid transparent" }}>
            <div style={{ fontSize:FONT.sm.size, color:T.textSub, fontWeight:700, paddingTop:6 }}>{label} <span style={{color:WA}}>•</span></div>
            <select className="inv-sel" value={row.statut || ""} onChange={e=>onChange(key, "statut", e.target.value)} style={{ width:"100%", fontSize:FONT.xs.size+1, padding:"5px 7px" }}>
              {VISITE_STATUS.map(s => <option key={s} value={s}>{s || "Sélectionner"}</option>)}
            </select>
            <div>
              <input className="inv-inp" value={row.commentaire || ""} placeholder={commentRequired ? "Commentaire à compléter…" : "Commentaire utile si besoin…"} onChange={e=>onChange(key, "commentaire", e.target.value)} style={{ width:"100%", textAlign:"left", fontSize:FONT.xs.size+1, padding:"5px 7px", borderColor:missingComment ? SEMANTIC.warning.border : undefined, background:missingComment ? SEMANTIC.warning.bg : undefined }}/>
              {missingComment && <div style={{fontSize:FONT.xs.size, color:WA, marginTop:3}}>Commentaire conseillé pour préciser le point à vérifier ou le problème identifié</div>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const FicheVisiteBien = React.forwardRef(function FicheVisiteBien({ bien, profil, T=THEMES_INV.dark, onSaved, onSaveStateChange }, ref) {
  const [data, setData] = useState(() => normaliseVisiteData(bien));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const [visitStep, setVisitStep] = useState(0);
  const autoSaveTimerRef = useRef(null);
  const autoSaveBootRef = useRef(true);
  const dirtyRef = useRef(false);
  const latestDataRef = useRef(data);

  useEffect(() => {
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveBootRef.current = true;
    const nextData = normaliseVisiteData(bien);
    latestDataRef.current = nextData;
    dirtyRef.current = false;
    setData(nextData);
    setVisitStep(0);
  }, [bien?.id]);
  useEffect(() => { latestDataRef.current = data; }, [data]);
  useEffect(() => { if (onSaveStateChange) onSaveStateChange({ saving, saved }); }, [saving, saved, onSaveStateChange]);

  const markDirtyData = (next) => { latestDataRef.current = next; dirtyRef.current = true; return next; };
  const upd = (section, key, value) => setData(prev => markDirtyData({ ...prev, [section]: { ...prev[section], [key]: value } }));
  const updControl = (section, key, field, value) => setData(prev => markDirtyData({ ...prev, [section]: { ...prev[section], controles: { ...prev[section]?.controles, [key]: { ...prev[section]?.controles?.[key], [field]: value } } } }));
  const updLot = (idx, key, value) => setData(prev => {
    const lots = [...(prev.configuration?.lots || emptyLotsCibles(1))];
    lots[idx] = { ...emptyLotCible(idx), ...lots[idx], [key]: value };
    return markDirtyData({ ...prev, configuration: { ...prev.configuration, lots } });
  });
  const addLotVisite = () => setData(prev => {
    const currentLots = prev.configuration?.lots || emptyLotsCibles(1);
    const lots = [...currentLots, emptyLotCible(currentLots.length)];
    return markDirtyData({
      ...prev,
      general: { ...prev.general, lots_cibles: String(lots.length) },
      configuration: { ...prev.configuration, lots },
    });
  });
  const removeLotVisite = (idx) => setData(prev => {
    const currentLots = prev.configuration?.lots || emptyLotsCibles(1);
    if (currentLots.length <= 1) return prev;
    const lots = currentLots.filter((_, i) => i !== idx).map((lot, i) => ({ ...lot, numero: String(i + 1) }));
    return markDirtyData({
      ...prev,
      general: { ...prev.general, lots_cibles: String(lots.length) },
      configuration: { ...prev.configuration, lots },
    });
  });

  const lots = data.configuration?.lots || [];
  const totalLoyersMensuels = lots.reduce((s,l)=>s+numVal(l.loyer),0);
  const totalLoyersAnnuels = totalLoyersMensuels * 12;
  const fin = data.finance || {};
  const coutOperation =
    numVal(fin.prix_acquisition_negocie) + numVal(fin.frais_notaire) + numVal(fin.frais_agence) +
    numVal(fin.frais_profero) + numVal(fin.budget_travaux_ttc) + numVal(fin.mobilier) +
    numVal(fin.frais_financement) + numVal(fin.divers_fonds_roulement);
  const loyersNetsVacance = totalLoyersAnnuels * (1 - (numVal(fin.taux_vacance) / 100));
  const loyersNetsCharges = loyersNetsVacance - numVal(fin.charges_annuelles);
  const rendementBrut = coutOperation > 0 ? (totalLoyersAnnuels / coutOperation) * 100 : 0;
  const rendementNet = coutOperation > 0 ? (loyersNetsCharges / coutOperation) * 100 : 0;

  const filled = (v) => v !== null && v !== undefined && String(v).trim() !== "";
  const allTechniqueItems = TECHNIQUE_VISITE_GROUPS.flatMap(g => g.items);
  const issueStatuses = ["À vérifier", "Problème"];
  const targetLotsCount = Math.max(1, (lots || []).length || numVal(data.general?.lots_cibles) || 1);
  const isLotComplete = (lot) => filled(lot?.type) && filled(lot?.surface) && filled(lot?.loyer) && filled(lot?.meuble) && filled(lot?.stationnement);
  const countLots = (lots || []).filter(isLotComplete).length;
  const item = (label, done) => ({ label, done: !!done });
  const fieldItem = (label, obj, key) => item(label, filled(obj?.[key]));
  const auditItems = (title, values, items) => items.flatMap(([key,label]) => {
    const row = values?.[key] || {};
    const base = [item(`${title} — ${label}`, filled(row.statut))];
    if (issueStatuses.includes(row.statut || "")) {
      base.push(item(`${title} — commentaire ${label}`, filled(row.commentaire)));
    }
    return base;
  });
  const lotsChecklist = Array.from({length:targetLotsCount}, (_,i) => {
    const lot = lots?.[i] || {};
    return [
      item(`Lot ${i+1} — type`, filled(lot.type)),
      item(`Lot ${i+1} — surface`, filled(lot.surface)),
      item(`Lot ${i+1} — loyer cible`, filled(lot.loyer)),
      item(`Lot ${i+1} — meublé ou nu`, filled(lot.meuble)),
      item(`Lot ${i+1} — stationnement`, filled(lot.stationnement)),
    ];
  }).flat();
  const getStepChecklist = (idx) => {
    switch (idx) {
      case 0:
        return [
          fieldItem("Conseiller Profero", data.identification, "conseiller_profero"),
          fieldItem("Adresse complète", data.identification, "adresse"),
          fieldItem("Ville", data.identification, "ville"),
          fieldItem("Code postal", data.identification, "code_postal"),
          fieldItem("Date de visite", data.identification, "date_visite"),
          fieldItem("Source", data.identification, "source"),
          fieldItem("Type de bien", data.general, "type_bien"),
          fieldItem("Année de construction", data.general, "annee_construction"),
          fieldItem("Surface totale", data.general, "surface_totale"),
          fieldItem("Nombre de niveaux", data.general, "nombre_niveaux"),
          fieldItem("Nombre de lots actuels", data.general, "lots_actuels"),
          fieldItem("Nombre de lots cibles", data.general, "lots_cibles"),
          fieldItem("Prix affiché", data.general, "prix_affiche"),
          fieldItem("Mandat", data.general, "mandat"),
          fieldItem("Agence / vendeur", data.general, "agence_vendeur"),
          fieldItem("Délai de vente estimé", data.general, "delai_vente_estime"),
          fieldItem("Durée d’exposition de l’annonce", data.general, "duree_exposition_annonce"),
        ];
      case 1:
        return [
          fieldItem("Présence d’escaliers intérieurs", data.configuration, "escaliers_interieurs"),
          fieldItem("Accès indépendants existants", data.configuration, "acces_independants"),
          fieldItem("Nombre de compteurs eau", data.configuration, "compteurs_eau"),
          fieldItem("Nombre de compteurs gaz", data.configuration, "compteurs_gaz"),
          fieldItem("Nombre de compteurs électricité", data.configuration, "compteurs_electricite"),
          ...lotsChecklist,
        ];
      case 2:
        return TECHNIQUE_VISITE_GROUPS.flatMap(g => auditItems(g.title, data.technique, g.items));
      case 3:
        return [
          fieldItem("DPE actuel", data.dpe, "dpe_actuel"),
          fieldItem("GES actuel", data.dpe, "ges_actuel"),
          fieldItem("Consommation énergie", data.dpe, "conso_energie"),
          fieldItem("Émissions CO2", data.dpe, "emissions_co2"),
          fieldItem("DPE cible", data.dpe, "dpe_cible"),
          fieldItem("Audit énergétique disponible", data.dpe, "audit_disponible"),
          fieldItem("Passoires identifiées", data.dpe, "passoires_identifiees"),
          fieldItem("Travaux énergétiques envisagés", data.dpe, "travaux_energetiques"),
          ...auditItems("Urbanisme", data.urbanisme?.controles, URBANISME_VISITE_ITEMS),
          fieldItem("Contact mairie / urbanisme consulté", data.urbanisme, "contact_mairie"),
          fieldItem("Observations réglementaires", data.urbanisme, "observations"),
          fieldItem("Autorisations préalables", data.urbanisme, "autorisations"),
          fieldItem("Durée prévisionnelle du chantier", data.urbanisme, "duree_chantier"),
          fieldItem("Complexité estimée", data.urbanisme, "complexite"),
          fieldItem("Points de vigilance travaux", data.urbanisme, "vigilance_travaux"),
        ];
      case 4:
        return [
          fieldItem("Prix acquisition négocié", data.finance, "prix_acquisition_negocie"),
          fieldItem("Frais de notaire", data.finance, "frais_notaire"),
          fieldItem("Frais d’agence", data.finance, "frais_agence"),
          fieldItem("Frais Profero Invest", data.finance, "frais_profero"),
          fieldItem("Budget travaux TTC", data.finance, "budget_travaux_ttc"),
          fieldItem("Mobilier", data.finance, "mobilier"),
          fieldItem("Frais financement / garantie", data.finance, "frais_financement"),
          fieldItem("Divers / fonds de roulement", data.finance, "divers_fonds_roulement"),
          fieldItem("Taux de vacance", data.finance, "taux_vacance"),
          fieldItem("Charges annuelles", data.finance, "charges_annuelles"),
          fieldItem("Cash-flow mensuel", data.finance, "cashflow_mensuel"),
          fieldItem("Durée de remboursement", data.finance, "duree_remboursement"),
          fieldItem("Plus-value potentielle", data.finance, "plus_value_potentielle"),
        ];
      case 5:
        return [
          fieldItem("Tension locative", data.marche, "tension_locative"),
          fieldItem("Délai de relocation", data.marche, "delai_relocation"),
          fieldItem("Loyer moyen secteur", data.marche, "loyer_moyen_m2"),
          fieldItem("Colocation possible", data.marche, "colocation_possible"),
          fieldItem("Location meublée pertinente", data.marche, "meuble_pertinente"),
          fieldItem("Location nue pertinente", data.marche, "nue_pertinente"),
          fieldItem("Régime fiscal adapté", data.marche, "regime_fiscal"),
          fieldItem("Durée moyenne de vacance", data.marche, "vacance_moyenne"),
          fieldItem("Profil locataires cibles", data.marche, "profil_locataires"),
          fieldItem("Concurrence directe", data.marche, "concurrence"),
          fieldItem("Points forts du secteur", data.marche, "points_forts"),
          fieldItem("Points faibles / risques secteur", data.marche, "points_faibles"),
          ...auditItems("Risques", data.risques?.controles, RISQUES_VISITE_ITEMS),
          fieldItem("Marge de négociation", data.risques, "marge_negociation"),
          fieldItem("Points de négociation", data.risques, "points_negociation"),
          fieldItem("Conditions suspensives", data.risques, "conditions_suspensives"),
          fieldItem("Observations libres", data.risques, "observations_libres"),
        ];
      default:
        return [
          fieldItem("Note globale", data.conclusion, "note_globale"),
          fieldItem("Recommandation", data.conclusion, "recommandation"),
          fieldItem("Prix d’offre recommandé", data.conclusion, "prix_offre_recommande"),
          fieldItem("Stratégie locative", data.conclusion, "strategie_locative"),
          fieldItem("Fiscalité recommandée", data.conclusion, "fiscalite_recommandee"),
          fieldItem("Prochaine étape", data.conclusion, "prochaine_etape"),
          fieldItem("Commentaire conseiller", data.conclusion, "commentaire_conseiller"),
        ];
    }
  };
  const stepScores = Array.from({length:7}, (_,i) => {
    const list = getStepChecklist(i);
    return { done:list.filter(x=>x.done).length, total:list.length || 1 };
  });
  const pct = (i) => Math.min(100, Math.round((stepScores[i].done / Math.max(stepScores[i].total, 1)) * 100));
  const globalDone = stepScores.reduce((s,x)=>s+x.done,0);
  const globalTotal = stepScores.reduce((s,x)=>s+x.total,0);
  const globalPct = Math.min(100, Math.round((globalDone / Math.max(globalTotal,1)) * 100));
  const stepCompleted = (i) => getStepChecklist(i).every(x => x.done);
  const currentMissing = getStepChecklist(visitStep).filter(x => !x.done).map(x => x.label);
  const currentStepComplete = currentMissing.length === 0;
  const canReachStep = () => true;


  const sauvegarder = async (options = {}) => {
    const { refresh = true, dataOverride = null, silent = false } = options;
    const dataToSave = dataOverride || latestDataRef.current || data;
    if (!bien?.id) return false;
    if (!silent) { setSaving(true); setError(""); }
    const fullAddress = [dataToSave.identification?.adresse, dataToSave.identification?.code_postal, dataToSave.identification?.ville].filter(Boolean).join(", ").trim();
    const lotsToSave = dataToSave.configuration?.lots || [];
    const totalLoyersMensuelsSave = lotsToSave.reduce((s,l)=>s+numVal(l.loyer),0);
    const totalLoyersAnnuelsSave = totalLoyersMensuelsSave * 12;
    const finToSave = dataToSave.finance || {};
    const coutOperationSave =
      numVal(finToSave.prix_acquisition_negocie) + numVal(finToSave.frais_notaire) + numVal(finToSave.frais_agence) +
      numVal(finToSave.frais_profero) + numVal(finToSave.budget_travaux_ttc) + numVal(finToSave.mobilier) +
      numVal(finToSave.frais_financement) + numVal(finToSave.divers_fonds_roulement);
    const loyersNetsVacanceSave = totalLoyersAnnuelsSave * (1 - (numVal(finToSave.taux_vacance) / 100));
    const loyersNetsChargesSave = loyersNetsVacanceSave - numVal(finToSave.charges_annuelles);
    const rendementBrutSave = coutOperationSave > 0 ? (totalLoyersAnnuelsSave / coutOperationSave) * 100 : 0;
    const rendementNetSave = coutOperationSave > 0 ? (loyersNetsChargesSave / coutOperationSave) * 100 : 0;
    const previousAddress = getBienGoogleAddress(bien || {});
    const geocoded = fullAddress ? await getCoordinatesFromAddress(fullAddress) : null;
    const coords = resolveCoordinatesFromGeocode(geocoded, bien, fullAddress, previousAddress);

    const visiteData = {
      ...dataToSave,
      identification: {
        ...dataToSave.identification,
        latitude: coords.lat ?? "",
        longitude: coords.lng ?? "",
        geocoded_address: geocoded?.formatted_address || fullAddress || "",
        geocoding_status: geocoded?.error ? `Erreur : ${geocoded.error}` : (fullAddress ? "Adresse géolocalisée" : "Adresse non renseignée"),
        reference_interne: bien.reference_interne || dataToSave.identification?.reference_interne || "",
        total_loyers_mensuels_cibles: totalLoyersMensuelsSave,
        total_loyers_annuels_cibles: totalLoyersAnnuelsSave,
      },
      finance: {
        ...dataToSave.finance,
        cout_total_operation_calcule: coutOperationSave,
        loyers_bruts_mensuels: totalLoyersMensuelsSave,
        loyers_bruts_annuels: totalLoyersAnnuelsSave,
        loyers_nets_vacance_calcule: Math.round(loyersNetsVacanceSave),
        loyers_nets_charges_calcule: Math.round(loyersNetsChargesSave),
        rendement_brut_calcule: Number(rendementBrutSave.toFixed(2)),
        rendement_net_calcule: Number(rendementNetSave.toFixed(2)),
      },
    };
    visiteData.simulateur = syncSimulateurFromVisiteData(visiteData, bien);
    visiteData.simulateur_updated_at = new Date().toISOString();

    const payload = {
      adresse: dataToSave.identification?.adresse?.trim() || null,
      ville: dataToSave.identification?.ville?.trim() || null,
      code_postal: dataToSave.identification?.code_postal?.trim() || null,
      latitude: coords.lat,
      longitude: coords.lng,
      date_visite: dataToSave.identification?.date_visite || null,
      conseiller_profero: dataToSave.identification?.conseiller_profero?.trim() || profil?.nom || null,
      source_bien: dataToSave.identification?.source || null,
      visite_data: visiteData,
    };

    const { error } = await supabase.from("invest_biens").update(payload).eq("id", bien.id);
    if (!silent) setSaving(false);
    if (error) {
      console.error("Erreur sauvegarde fiche visite:", error);
      if (!silent) setError(`Erreur sauvegarde : ${error.message}. Vérifiez que la migration SQL fiche visite a bien été exécutée.`);
      return false;
    }
    dirtyRef.current = false;
    if (!silent) {
      setSaved(true);
      setTimeout(()=>setSaved(false), 2200);
    }
    if (refresh && onSaved) onSaved();
    return true;
  };
  useImperativeHandle(ref, () => ({ sauvegarder }));

  // Sauvegarde automatique de la fiche visite :
  // dès qu'une donnée est modifiée, on attend une courte pause de saisie,
  // puis on enregistre dans Supabase sans recharger toute la fiche.
  useEffect(() => {
    if (!bien?.id) return;
    if (autoSaveBootRef.current) {
      autoSaveBootRef.current = false;
      return;
    }
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      sauvegarder({ refresh:false, dataOverride: latestDataRef.current });
    }, 700);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  useEffect(() => {
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (dirtyRef.current && bien?.id) {
        sauvegarder({ refresh:false, dataOverride: latestDataRef.current, silent:true });
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bien?.id]);

  const grid2 = { display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(230px,1fr))", gap:"0 12px" };
  const grid3 = { display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))", gap:"0 12px" };
  const stepDefs = [
    { key:"essentiel", label:"Essentiel", icon:MapPin, help:"Adresse, source, vendeur et caractéristiques principales" },
    { key:"decoupe", label:"Découpe & loyers", icon:Home, help:"Configuration actuelle et loyers cibles par lot" },
    { key:"technique", label:"Technique", icon:Hammer, help:"Contrôle rapide du bâti par corps d'état" },
    { key:"energie", label:"Énergie & urbanisme", icon:AlertTriangle, help:"DPE, PLU, copropriété, autorisations" },
    { key:"finance", label:"Financier", icon:Wallet, help:"Coût global, loyers, rendement et cash-flow" },
    { key:"marche", label:"Marché & risques", icon:TrendingUp, help:"Tension locative, risques et négociation" },
    { key:"conclusion", label:"Conclusion", icon:Check, help:"Décision, prix d'offre et prochaine étape" },
  ];

  const stepButton = (s, i) => {
    const IconComp = s.icon;
    const active = visitStep === i;
    const complete = stepCompleted(i);
    const reachable = canReachStep(i);
    return (
      <button key={s.key} onClick={()=>{ if (reachable) setVisitStep(i); }} disabled={!reachable} style={{
        width:"100%", textAlign:"left", border:`1px solid ${active ? T.accentBorder : complete ? SEMANTIC.success.border : T.border}`,
        background:active ? T.accentBg : T.card, color:active ? T.accent : T.text,
        borderRadius:RADIUS.lg, padding:`${SPACING.sm+1}px ${SPACING.md}px`, cursor:reachable ? "pointer" : "not-allowed",
        display:"grid", gridTemplateColumns:"28px 1fr auto", alignItems:"center", gap:8,
        fontFamily:"inherit", transition:"all .15s", opacity:reachable ? 1 : .45,
      }}>
        <span style={{width:28,height:28,borderRadius:RADIUS.md,background:complete?SU:(active?T.accent:T.input),color:complete?"white":(active?T.onAccent:T.accent),display:"flex",alignItems:"center",justifyContent:"center"}}><Icon as={complete ? Check : IconComp} size={14} strokeWidth={2.2}/></span>
        <span style={{minWidth:0}}>
          <span style={{fontSize:FONT.sm.size+1,fontWeight:900,display:"block",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{i+1}. {s.label}</span>
          <span style={{fontSize:FONT.xs.size,color:T.textMuted,display:"block",marginTop:2,whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis"}}>{s.help}</span>
        </span>
        <span style={{fontFamily:"'DM Mono',monospace",fontSize:FONT.xs.size,fontWeight:900,color:complete?SU:(active?T.accent:T.textMuted)}}>{pct(i)}%</span>
      </button>
    );
  };

  const renderStepContent = () => {
    switch (visitStep) {
      case 0:
        return (
          <>
            <VisitSection title="1. Identification rapide" icon={MapPin} T={T}>
              <div style={grid2}>
                <MiniField label="Référence interne Profero" value={bien.reference_interne || data.identification.reference_interne || "Générée automatiquement"} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Conseiller Profero en charge" value={data.identification.conseiller_profero} onChange={v=>upd("identification","conseiller_profero",v)} required helper="Personne responsable du suivi du bien" T={T}/>
                <MiniField label="Adresse complète" value={data.identification.adresse} onChange={v=>upd("identification","adresse",v)} required helper="Utilisée pour créer automatiquement latitude / longitude" T={T}
                  adresse={{ champ:"rue", onSelect:s=>{ upd("identification","adresse",s.adresse || s.label); upd("identification","ville",s.ville); upd("identification","code_postal",s.codePostal); if (s.lat != null && s.lng != null) { upd("identification","latitude",s.lat); upd("identification","longitude",s.lng); } } }}/>
                <MiniField label="Ville" value={data.identification.ville} onChange={v=>upd("identification","ville",v)} required T={T}
                  adresse={{ type:"commune", champ:"ville", onSelect:s=>{ upd("identification","ville",s.ville); if (s.codePostal) upd("identification","code_postal",s.codePostal); } }}/>
                <MiniField label="Code postal" value={data.identification.code_postal} onChange={v=>upd("identification","code_postal",v)} required T={T}
                  adresse={{ type:"commune", champ:"cp", onSelect:s=>{ upd("identification","code_postal",s.codePostal); if (s.ville) upd("identification","ville",s.ville); } }}/>
                <MiniField label="Date de la visite" type="date" value={data.identification.date_visite} onChange={v=>upd("identification","date_visite",v)} required T={T}/>
                <MiniField label="Source" value={data.identification.source} options={SOURCES_BIEN_VISITE} onChange={v=>upd("identification","source",v)} required T={T}/>
                <MiniField label="Géolocalisation" value={data.identification.geocoding_status || (data.identification.latitude && data.identification.longitude ? "Coordonnées enregistrées" : "Automatique à l'enregistrement")} readOnly onChange={()=>{}} T={T}/>
              </div>
            </VisitSection>
            <VisitSection title="2. Données générales utiles à la décision" icon={Building2} T={T}>
              <div style={grid3}>
                <MiniField label="Type de bien" value={data.general.type_bien} options={TYPE_BIEN_VISITE} onChange={v=>upd("general","type_bien",v)} required T={T}/>
                <MiniField label="Année de construction" type="number" value={data.general.annee_construction} onChange={v=>upd("general","annee_construction",v)} required T={T}/>
                <MiniField label="Surface totale (m²)" type="number" value={data.general.surface_totale} onChange={v=>upd("general","surface_totale",v)} required T={T}/>
                <MiniField label="Nombre de niveaux" value={data.general.nombre_niveaux} options={NIVEAUX_BIEN_VISITE} onChange={v=>upd("general","nombre_niveaux",v)} required T={T}/>
                <MiniField label="Lots actuels" type="number" value={data.general.lots_actuels} onChange={v=>upd("general","lots_actuels",v)} required T={T}/>
                <MiniField label="Lots cibles" type="number" value={data.general.lots_cibles} onChange={v=>upd("general","lots_cibles",v)} required helper="Détermine le nombre de lots à compléter à l’étape suivante" T={T}/>
                <MiniField label="Prix affiché (€)" type="number" value={data.general.prix_affiche} onChange={v=>upd("general","prix_affiche",v)} required T={T}/>
                <MiniField label="Prix/m² affiché" value={numVal(data.general.surface_totale)>0 ? Math.round(numVal(data.general.prix_affiche)/numVal(data.general.surface_totale))+" €/m²" : "—"} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Mandat" value={data.general.mandat} options={MANDATS_VISITE} onChange={v=>upd("general","mandat",v)} required T={T}/>
                <MiniField label="Agence / vendeur" value={data.general.agence_vendeur} onChange={v=>upd("general","agence_vendeur",v)} required T={T}/>
                <MiniField label="Délai de vente estimé" value={data.general.delai_vente_estime} options={DELAI_VENTE_VISITE} onChange={v=>upd("general","delai_vente_estime",v)} required T={T}/>
                <MiniField label="Durée d'exposition de l'annonce" value={data.general.duree_exposition_annonce} options={EXPOSITION_ANNONCE_VISITE} onChange={v=>upd("general","duree_exposition_annonce",v)} required T={T}/>
              </div>
            </VisitSection>
          </>
        );
      case 1:
        return (
          <VisitSection title="Configuration cible et loyers" icon={Home} T={T}>
            <div style={grid3}>
              <MiniField label="Escaliers intérieurs" value={data.configuration.escaliers_interieurs} options={YES_NO} onChange={v=>upd("configuration","escaliers_interieurs",v)} required T={T}/>
              <MiniField label="Accès indépendants existants" value={data.configuration.acces_independants} options={YES_NO} onChange={v=>upd("configuration","acces_independants",v)} required T={T}/>
              <MiniField label="Compteurs eau" value={data.configuration.compteurs_eau} options={COMPTEUR_NOMBRE_VISITE} onChange={v=>upd("configuration","compteurs_eau",v)} required T={T}/>
              <MiniField label="Compteurs gaz" value={data.configuration.compteurs_gaz} options={COMPTEUR_NOMBRE_VISITE} onChange={v=>upd("configuration","compteurs_gaz",v)} required T={T}/>
              <MiniField label="Compteurs électricité" value={data.configuration.compteurs_electricite} options={COMPTEUR_NOMBRE_VISITE} onChange={v=>upd("configuration","compteurs_electricite",v)} required T={T}/>
            </div>
            <div style={{overflowX:"auto", marginTop:10, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, padding:10, background:T.card}}>
              <div style={{display:"grid", gridTemplateColumns:"60px 90px 90px 110px 90px 120px 38px", gap:6, minWidth:610, fontSize:FONT.xs.size, color:T.textMuted, fontWeight:800, textTransform:"uppercase", letterSpacing:.7, marginBottom:6}}>
                <div>Lot</div><div>Type</div><div>Surface</div><div>Loyer cible</div><div>Meublé</div><div>Stationnement</div><div/>
              </div>
              {lots.map((lot,idx)=>(
                <div key={idx} style={{display:"grid", gridTemplateColumns:"60px 90px 90px 110px 90px 120px 38px", gap:6, minWidth:610, marginBottom:6}}>
                  <input className="inv-inp" value={lot.numero} onChange={e=>updLot(idx,"numero",e.target.value)} style={{width:"100%"}}/>
                  <select className="inv-sel" value={lot.type || ""} onChange={e=>updLot(idx,"type",e.target.value)}>{TYPES_LOT_VISITE.map(x=><option key={x}>{x}</option>)}</select>
                  <input className="inv-inp" type="number" value={lot.surface || ""} onChange={e=>updLot(idx,"surface",e.target.value)} style={{width:"100%"}}/>
                  <input className="inv-inp" type="number" value={lot.loyer || ""} onChange={e=>updLot(idx,"loyer",e.target.value)} style={{width:"100%"}}/>
                  <select className="inv-sel" value={lot.meuble || ""} onChange={e=>updLot(idx,"meuble",e.target.value)}>{YES_NO.map(x=><option key={x}>{x || "—"}</option>)}</select>
                  <select className="inv-sel" value={lot.stationnement || ""} onChange={e=>updLot(idx,"stationnement",e.target.value)}>{YES_NO.map(x=><option key={x}>{x || "—"}</option>)}</select>
                  <button className="inv-btn inv-btn-danger inv-btn-sm" onClick={()=>removeLotVisite(idx)} disabled={lots.length <= 1} title="Supprimer ce lot" style={{padding:"5px 7px", justifyContent:"center"}}>×</button>
                </div>
              ))}
              <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", gap:8, marginTop:10, flexWrap:"wrap"}}>
                <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={addLotVisite}>
                  <Icon as={Plus} size={12} strokeWidth={2.2}/> Ajouter un lot
                </button>
                <span style={{fontSize:FONT.xs.size+1, color:T.textMuted}}>Nombre de lots libre · la fiche se sauvegarde automatiquement</span>
              </div>
            </div>
            <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(180px,1fr))", gap:10, marginTop:12}}>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Loyers mensuels cibles</div><div className="inv-kpi-val green" style={{fontSize:18}}>{fmt(totalLoyersMensuels)}</div></div>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Loyers annuels cibles</div><div className="inv-kpi-val green" style={{fontSize:18}}>{fmt(totalLoyersAnnuels)}</div></div>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Lots renseignés</div><div className="inv-kpi-val accent" style={{fontSize:18}}>{countLots}/{lots.length}</div></div>
            </div>
          </VisitSection>
        );
      case 2:
        return (
          <>
            <div style={{padding:"10px 12px", marginBottom:12, borderRadius:RADIUS.md, background:T.accentBg, border:`1px solid ${T.accentBorder}`, color:T.textSub, fontSize:FONT.sm.size+1}}>
              Renseignez d'abord le statut de chaque point. Ajoutez un commentaire uniquement quand il y a un risque, un doute ou une précision utile.
            </div>
            {TECHNIQUE_VISITE_GROUPS.map(g => (
              <VisitSection key={g.key} title={`Technique — ${g.title}`} icon={Hammer} T={T}>
                <AuditRows items={g.items} values={data.technique} onChange={(key,field,value)=>upd("technique",key,{...(data.technique?.[key]||{}),[field]:value})} T={T}/>
              </VisitSection>
            ))}
          </>
        );
      case 3:
        return (
          <>
            <VisitSection title="Performance énergétique & DPE" icon={Sparkles} T={T}>
              <div style={grid3}>
                <MiniField label="DPE actuel" value={data.dpe.dpe_actuel} options={LETTRES_DPE} onChange={v=>upd("dpe","dpe_actuel",v)} required T={T}/>
                <MiniField label="GES actuel" value={data.dpe.ges_actuel} options={LETTRES_DPE} onChange={v=>upd("dpe","ges_actuel",v)} required T={T}/>
                <MiniField label="Consommation énergie" type="number" value={data.dpe.conso_energie} onChange={v=>upd("dpe","conso_energie",v)} required T={T}/>
                <MiniField label="Émissions CO2" type="number" value={data.dpe.emissions_co2} onChange={v=>upd("dpe","emissions_co2",v)} required T={T}/>
                <MiniField label="DPE cible" value={data.dpe.dpe_cible} options={LETTRES_DPE} onChange={v=>upd("dpe","dpe_cible",v)} required T={T}/>
                <MiniField label="Audit énergétique disponible" value={data.dpe.audit_disponible} options={YES_NO} onChange={v=>upd("dpe","audit_disponible",v)} required T={T}/>
              </div>
              <MiniField label="Principales passoires identifiées" textarea value={data.dpe.passoires_identifiees} onChange={v=>upd("dpe","passoires_identifiees",v)} required T={T}/>
              <MiniField label="Travaux d'amélioration énergétique envisagés" textarea value={data.dpe.travaux_energetiques} onChange={v=>upd("dpe","travaux_energetiques",v)} required T={T}/>
            </VisitSection>
            <VisitSection title="Urbanisme, réglementation & faisabilité" icon={AlertTriangle} T={T}>
              <AuditRows items={URBANISME_VISITE_ITEMS} values={data.urbanisme.controles} onChange={(key,field,value)=>updControl("urbanisme",key,field,value)} T={T}/>
              <div style={{...grid3, marginTop:12}}>
                <MiniField label="Contact mairie / urbanisme consulté" value={data.urbanisme.contact_mairie} onChange={v=>upd("urbanisme","contact_mairie",v)} T={T}/>
                <MiniField label="Durée prévisionnelle du chantier" value={data.urbanisme.duree_chantier} options={DUREE_CHANTIER_VISITE} onChange={v=>upd("urbanisme","duree_chantier",v)} required T={T}/>
                <MiniField label="Complexité estimée" value={data.urbanisme.complexite} options={COMPLEXITE_VISITE} onChange={v=>upd("urbanisme","complexite",v)} T={T}/>
              </div>
              <MiniField label="Observations / risques réglementaires" textarea value={data.urbanisme.observations} onChange={v=>upd("urbanisme","observations",v)} required T={T}/>
              <MiniField label="Autorisations préalables à prévoir" textarea value={data.urbanisme.autorisations} onChange={v=>upd("urbanisme","autorisations",v)} required T={T}/>
              <MiniField label="Points de vigilance travaux spécifiques" textarea value={data.urbanisme.vigilance_travaux} onChange={v=>upd("urbanisme","vigilance_travaux",v)} required T={T}/>
            </VisitSection>
          </>
        );
      case 4:
        return (
          <>
            <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(170px,1fr))", gap:10, marginBottom:12}}>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Coût total opération</div><div className="inv-kpi-val" style={{fontSize:18}}>{fmt(coutOperation)}</div></div>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Loyers annuels</div><div className="inv-kpi-val green" style={{fontSize:18}}>{fmt(totalLoyersAnnuels)}</div></div>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Rendement brut</div><div className="inv-kpi-val accent" style={{fontSize:18}}>{rendementBrut ? rendementBrut.toFixed(2)+" %" : "—"}</div></div>
              <div className="inv-kpi" style={{padding:12}}><div className="inv-kpi-lbl">Rendement net</div><div className="inv-kpi-val green" style={{fontSize:18}}>{rendementNet ? rendementNet.toFixed(2)+" %" : "—"}</div></div>
            </div>
            <VisitSection title="Coût total de l'opération" icon={Wallet} T={T}>
              <div style={grid3}>
                <MiniField label="Prix acquisition négocié (€)" type="number" value={fin.prix_acquisition_negocie} onChange={v=>upd("finance","prix_acquisition_negocie",v)} required T={T}/>
                <MiniField label="Frais de notaire estimés (€)" type="number" value={fin.frais_notaire} onChange={v=>upd("finance","frais_notaire",v)} required T={T}/>
                <MiniField label="Frais d'agence (€)" type="number" value={fin.frais_agence} onChange={v=>upd("finance","frais_agence",v)} required T={T}/>
                <MiniField label="Frais Profero Invest (€)" type="number" value={fin.frais_profero} onChange={v=>upd("finance","frais_profero",v)} required T={T}/>
                <MiniField label="Budget travaux TTC (€)" type="number" value={fin.budget_travaux_ttc} onChange={v=>upd("finance","budget_travaux_ttc",v)} required T={T}/>
                <MiniField label="Mobilier si meublé (€)" type="number" value={fin.mobilier} onChange={v=>upd("finance","mobilier",v)} required T={T}/>
                <MiniField label="Frais financement / garantie (€)" type="number" value={fin.frais_financement} onChange={v=>upd("finance","frais_financement",v)} required T={T}/>
                <MiniField label="Divers / fonds de roulement (€)" type="number" value={fin.divers_fonds_roulement} onChange={v=>upd("finance","divers_fonds_roulement",v)} required T={T}/>
              </div>
            </VisitSection>
            <VisitSection title="Rentabilité locative" icon={TrendingUp} T={T}>
              <div style={grid3}>
                <MiniField label="Loyers bruts mensuels" value={fmt(totalLoyersMensuels)} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Loyers bruts annuels" value={fmt(totalLoyersAnnuels)} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Taux de vacance estimé (%)" type="number" value={fin.taux_vacance} onChange={v=>upd("finance","taux_vacance",v)} required T={T}/>
                <MiniField label="Loyers nets de vacance" value={fmt(loyersNetsVacance)} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Charges annuelles" type="number" value={fin.charges_annuelles} onChange={v=>upd("finance","charges_annuelles",v)} required T={T}/>
                <MiniField label="Loyers nets de charges" value={fmt(loyersNetsCharges)} readOnly onChange={()=>{}} T={T}/>
                <MiniField label="Cash-flow mensuel estimé (€)" type="number" value={fin.cashflow_mensuel} onChange={v=>upd("finance","cashflow_mensuel",v)} required T={T}/>
                <MiniField label="Durée de remboursement" value={fin.duree_remboursement} options={DUREE_REMBOURSEMENT_VISITE} onChange={v=>upd("finance","duree_remboursement",v)} required T={T}/>
                <MiniField label="Plus-value potentielle à terme (€)" type="number" value={fin.plus_value_potentielle} onChange={v=>upd("finance","plus_value_potentielle",v)} required T={T}/>
              </div>
            </VisitSection>
          </>
        );
      case 5:
        return (
          <>
            <VisitSection title="Marché locatif local" icon={TrendingUp} T={T}>
              <div style={grid3}>
                <MiniField label="Tension locative" value={data.marche.tension_locative} options={TENSION_LOCATIVE} onChange={v=>upd("marche","tension_locative",v)} required T={T}/>
                <MiniField label="Délai de relocation moyen" value={data.marche.delai_relocation} options={DELAI_RELOCATION_VISITE} onChange={v=>upd("marche","delai_relocation",v)} required T={T}/>
                <MiniField label="Loyer moyen secteur (€/m²)" type="number" value={data.marche.loyer_moyen_m2} onChange={v=>upd("marche","loyer_moyen_m2",v)} required T={T}/>
                <MiniField label="Colocation possible ?" value={data.marche.colocation_possible} options={YES_NO} onChange={v=>upd("marche","colocation_possible",v)} required T={T}/>
                <MiniField label="Location meublée pertinente ?" value={data.marche.meuble_pertinente} options={YES_NO} onChange={v=>upd("marche","meuble_pertinente",v)} required T={T}/>
                <MiniField label="Location nue pertinente ?" value={data.marche.nue_pertinente} options={YES_NO} onChange={v=>upd("marche","nue_pertinente",v)} required T={T}/>
                <MiniField label="Régime fiscal adapté" value={data.marche.regime_fiscal} options={FISCALITE_VISITE} onChange={v=>upd("marche","regime_fiscal",v)} required T={T}/>
                <MiniField label="Durée moyenne de vacance" value={data.marche.vacance_moyenne} options={VACANCE_LOCATIVE_VISITE} onChange={v=>upd("marche","vacance_moyenne",v)} required T={T}/>
              </div>
              <MiniField label="Profil des locataires cibles" value={data.marche.profil_locataires} options={PROFILS_LOCATAIRES_VISITE} onChange={v=>upd("marche","profil_locataires",v)} required T={T}/>
              <MiniField label="Concurrence directe" textarea value={data.marche.concurrence} onChange={v=>upd("marche","concurrence",v)} required T={T}/>
              <MiniField label="Points forts du secteur" textarea value={data.marche.points_forts} onChange={v=>upd("marche","points_forts",v)} required T={T}/>
              <MiniField label="Points faibles ou risques du secteur" textarea value={data.marche.points_faibles} onChange={v=>upd("marche","points_faibles",v)} required T={T}/>
            </VisitSection>
            <VisitSection title="Points de vigilance & risques" icon={AlertTriangle} T={T}>
              <AuditRows items={RISQUES_VISITE_ITEMS} values={data.risques.controles} onChange={(key,field,value)=>updControl("risques",key,field,value)} T={T}/>
              <div style={{...grid3, marginTop:12}}>
                <MiniField label="Marge de négociation estimée" value={data.risques.marge_negociation} onChange={v=>upd("risques","marge_negociation",v)} T={T}/>
              </div>
              <MiniField label="Points de négociation identifiés" textarea value={data.risques.points_negociation} onChange={v=>upd("risques","points_negociation",v)} required T={T}/>
              <MiniField label="Conditions suspensives à prévoir" textarea value={data.risques.conditions_suspensives} onChange={v=>upd("risques","conditions_suspensives",v)} required T={T}/>
              <MiniField label="Observations libres" textarea value={data.risques.observations_libres} onChange={v=>upd("risques","observations_libres",v)} required T={T}/>
            </VisitSection>
          </>
        );
      default:
        return (
          <VisitSection title="Conclusion & recommandation Profero" icon={Check} T={T}>
            <div style={grid3}>
              <MiniField label="Note globale du dossier /10" type="number" value={data.conclusion.note_globale} onChange={v=>upd("conclusion","note_globale",v)} required T={T}/>
              <MiniField label="Recommandation" value={data.conclusion.recommandation} options={RECO_VISITE} onChange={v=>upd("conclusion","recommandation",v)} required T={T}/>
              <MiniField label="Prix d'offre recommandé (€)" type="number" value={data.conclusion.prix_offre_recommande} onChange={v=>upd("conclusion","prix_offre_recommande",v)} required T={T}/>
              <MiniField label="Stratégie locative recommandée" value={data.conclusion.strategie_locative} options={STRATEGIE_LOCATIVE_VISITE} onChange={v=>upd("conclusion","strategie_locative",v)} required T={T}/>
              <MiniField label="Fiscalité recommandée" value={data.conclusion.fiscalite_recommandee} options={FISCALITE_VISITE} onChange={v=>upd("conclusion","fiscalite_recommandee",v)} required T={T}/>
              <MiniField label="Prochaine étape à engager" value={data.conclusion.prochaine_etape} options={PROCHAINE_ETAPE_VISITE} onChange={v=>upd("conclusion","prochaine_etape",v)} required T={T}/>
            </div>
            <MiniField label="Commentaire libre du conseiller Profero" textarea value={data.conclusion.commentaire_conseiller} onChange={v=>upd("conclusion","commentaire_conseiller",v)} required T={T}/>
          </VisitSection>
        );
    }
  };

  return (
    <div className="inv-card" style={{overflow:"visible"}}>
      <div className="inv-card-hd blue" style={{ justifyContent:"space-between", position:"sticky", top:0, zIndex:3 }}>
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={FileText} size={13} strokeWidth={2.2}/>Fiche visite guidée</span>
        <span style={{
          fontSize:FONT.xs.size+1,
          color: saving ? WA : saved ? SU : T.textMuted,
          fontWeight:800,
          display:"inline-flex",
          alignItems:"center",
          gap:5,
        }}>
          {saving && <Icon as={RefreshCw} size={11} strokeWidth={2.2} style={{animation:"spin 1s linear infinite"}}/>}
          {saving ? "Sauvegarde en cours…" : saved ? "Sauvegardé" : "Complétion progressive"}
        </span>
      </div>
      <div className="inv-card-bd">
        {error && <div style={{marginBottom:12, padding:"9px 11px", borderRadius:RADIUS.md, background:SEMANTIC.danger.bg, border:`1px solid ${SEMANTIC.danger.border}`, color:DA, fontSize:FONT.sm.size}}>{error}</div>}

        <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(150px,1fr))", gap:8, marginBottom:14}}>
          <div style={{padding:10, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, background:T.cardHover}}>
            <div className="inv-kpi-lbl">Avancement fiche</div>
            <div style={{fontSize:FONT.md.size, fontWeight:900, color:T.accent}}>{globalPct}%</div>
            <div style={{height:5, borderRadius:5, background:T.input, overflow:"hidden", marginTop:6}}><div style={{width:`${globalPct}%`, height:"100%", background:T.accent}}/></div>
          </div>
          <div style={{padding:10, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, background:T.cardHover}}>
            <div className="inv-kpi-lbl">Recommandation</div>
            <div style={{fontSize:FONT.md.size, fontWeight:900, color:data.conclusion?.recommandation === "Abandonner" ? DA : SU}}>{data.conclusion?.recommandation || "À compléter"}</div>
          </div>
          <div style={{padding:10, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, background:T.cardHover}}>
            <div className="inv-kpi-lbl">Coût total</div>
            <div style={{fontSize:FONT.md.size, fontWeight:900, color:T.text}}>{fmt(coutOperation)}</div>
          </div>
          <div style={{padding:10, border:`1px solid ${T.border}`, borderRadius:RADIUS.md, background:T.cardHover}}>
            <div className="inv-kpi-lbl">Rendement brut</div>
            <div style={{fontSize:FONT.md.size, fontWeight:900, color:T.accent}}>{rendementBrut ? rendementBrut.toFixed(2)+" %" : "—"}</div>
          </div>
        </div>

        <div style={{display:"grid", gridTemplateColumns:"300px 1fr", gap:16, alignItems:"start"}}>
          <div style={{position:"sticky", top:56, display:"flex", flexDirection:"column", gap:8}}>
            {stepDefs.map((s,i)=>stepButton(s,i))}
            <div style={{padding:12, border:`1px solid ${T.border}`, borderRadius:RADIUS.lg, background:T.input, color:T.textMuted, fontSize:FONT.xs.size+1, lineHeight:1.55}}>
              <strong style={{color:T.accent}}>Méthode de saisie :</strong><br/>
              1. compléter l’essentiel<br/>
              2. valider la configuration cible<br/>
              3. les réponses manquantes restent visibles<br/>
              4. commentaire conseillé si “À vérifier” ou “Problème”
            </div>
          </div>

          <div>
            <div style={{display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, marginBottom:12, padding:"10px 12px", border:`1px solid ${T.border}`, borderRadius:RADIUS.lg, background:T.input}}>
              <div>
                <div style={{fontSize:FONT.md.size, fontWeight:900, color:T.text}}>{stepDefs[visitStep].label}</div>
                <div style={{fontSize:FONT.sm.size, color:T.textSub, marginTop:2}}>{stepDefs[visitStep].help}</div>
              </div>
              <div style={{fontFamily:"'DM Mono',monospace", color:T.accent, fontWeight:900}}>{pct(visitStep)}%</div>
            </div>

            {renderStepContent()}

            {!currentStepComplete && (
              <div style={{marginTop:14, padding:"10px 12px", borderRadius:RADIUS.md, background:SEMANTIC.warning.bg, border:`1px solid ${SEMANTIC.warning.border}`, color:T.textSub, fontSize:FONT.sm.size, lineHeight:1.5}}>
                <strong style={{color:WA}}>Réponses manquantes / à compléter :</strong>
                <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(210px,1fr))", gap:"2px 12px", marginTop:6}}>
                  {currentMissing.slice(0, 12).map(m => <span key={m}>• {m}</span>)}
                  {currentMissing.length > 12 && <span>• +{currentMissing.length - 12} autre(s) point(s)</span>}
                </div>
              </div>
            )}

            <div style={{display:"flex", justifyContent:"space-between", alignItems:"center", gap:10, marginTop:14, paddingTop:12, borderTop:`1px solid ${T.border}`}}>
              <button className="inv-btn inv-btn-out" onClick={()=>setVisitStep(Math.max(0, visitStep-1))} disabled={visitStep===0}>
                <Icon as={ChevronLeft} size={13} strokeWidth={2.2}/> Précédent
              </button>
              <div style={{fontSize:FONT.xs.size+1, color:currentStepComplete ? SU : WA, fontWeight:800}}>
                {currentStepComplete ? "Étape complète" : `${currentMissing.length} réponse(s) manquante(s)`} · étape {visitStep+1}/{stepDefs.length}
              </div>
              <button className="inv-btn inv-btn-blue" onClick={()=>setVisitStep(Math.min(stepDefs.length-1, visitStep+1))} disabled={visitStep===stepDefs.length-1} title={currentStepComplete ? "Étape suivante" : "Étape suivante — réponses à compléter visibles ci-dessus"}>
                Suivant <Icon as={ChevronRight} size={13} strokeWidth={2.2}/>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
});




function mapVisiteLotsToSimulateurLots(visiteData = {}) {
  const lotsCibles = Array.isArray(visiteData?.configuration?.lots) ? visiteData.configuration.lots : [];
  return lotsCibles
    .filter(l => l && (l.type || l.surface || l.loyer || l.meuble || l.stationnement))
    .map((l, idx) => {
      const lotNumber = l.numero || String(idx + 1);
      const comments = [
        `Lot ${lotNumber}`,
        l.meuble ? `Location : ${l.meuble}` : "",
        l.stationnement ? `Stationnement : ${l.stationnement}` : "",
      ].filter(Boolean).join(" · ");
      return {
        type: l.type || "T2",
        m2: numVal(l.surface),
        loyer: numVal(l.loyer),
        niveau: l.niveau || "RDC",
        comment: comments,
      };
    });
}

function deepCloneSimulationData(value) {
  if (value === null || value === undefined) return value;

  try {
    if (typeof structuredClone === "function") {
      return structuredClone(value);
    }
  } catch (e) {
    // fallback JSON ci-dessous
  }

  try {
    return JSON.parse(JSON.stringify(value));
  } catch (e) {
    if (Array.isArray(value)) return value.map((item) => deepCloneSimulationData(item));
    if (typeof value === "object") return { ...value };
    return value;
  }
}

function hasMeaningfulSimulationLot(lot = {}) {
  const type = String(lot.type || "").trim();
  const hasType = type && type !== "Sélectionner";
  const hasSurface = numVal(lot.m2 || lot.surface) > 0;
  const hasLoyer = numVal(lot.loyer) > 0;
  const hasComment = String(lot.comment || lot.commentaire || "").trim() !== "";

  return hasType || hasSurface || hasLoyer || hasComment;
}

function syncSimulateurFromVisiteData(visiteData = {}, bien = {}) {
  const existingSim = deepCloneSimulationData(visiteData?.simulateur || {});
  const existingInputs = deepCloneSimulationData(existingSim.inputs || {});
  const existingSelects = deepCloneSimulationData(existingSim.selects || {});
  const existingDescriptions = deepCloneSimulationData(existingSim.descriptions || {});
  const finance = visiteData.finance || {};
  const general = visiteData.general || {};
  const dpe = visiteData.dpe || {};
  const marche = visiteData.marche || {};

  const lotsFromVisite = mapVisiteLotsToSimulateurLots(visiteData);
  const existingLots = Array.isArray(existingSim.lots)
    ? deepCloneSimulationData(existingSim.lots)
    : [];

  const shouldKeepExistingLots = existingLots.some(hasMeaningfulSimulationLot);
  const lots = shouldKeepExistingLots ? existingLots : lotsFromVisite;

  const surfaceFromLots = lots.reduce((s, l) => s + (numVal(l.m2 || l.surface) || 0), 0);

  const pickPositive = (...vals) => {
    for (const v of vals) {
      const n = numVal(v);
      if (n > 0) return n;
    }
    return 0;
  };

  // IMPORTANT :
  // On privilégie maintenant les valeurs déjà présentes dans la simulation.
  // Avant, les valeurs de la fiche bien repassaient devant et écrasaient chaque simulation,
  // ce qui faisait que l'original et le duplicata semblaient rester liés.
  const prixAffiche = pickPositive(existingInputs.prixAffiche, general.prix_affiche, bien.prix_vente);
  const prixNegocie = pickPositive(existingInputs.prixNegocie, finance.prix_acquisition_negocie, bien.montant_offre, prixAffiche);
  const budgetTravaux = pickPositive(existingInputs.budgetTravaux, finance.budget_travaux_ttc, bien.prix_travaux);
  const surface = pickPositive(existingInputs.surface, general.surface_totale, bien.surface_totale, surfaceFromLots);

  const adresse = [
    visiteData.identification?.adresse || bien.adresse,
    visiteData.identification?.code_postal || bien.code_postal,
    visiteData.identification?.ville || bien.ville,
  ].filter(Boolean).join(", ");

  return {
    ...existingSim,
    version: existingSim.version || 4,
    savedAt: existingSim.savedAt || new Date().toISOString(),
    projectName: existingSim.projectName || `Simulation — ${bien.reference_interne || bien.adresse || "Bien"}`,

    inputs: {
      tauxNotaire: 0.08,
      enedis: 0,
      taxeFonciere: 0,
      assurance: 0,
      compta: 0,
      provisions: 0,
      apport1: 0,
      apport2: 0,
      taux1: 4.20,
      taux2: 4.20,
      duree1: 20,
      duree2: 25,
      coefEtat: 1.0,
      imprevusPct: 10,
      ...existingInputs,
      prixAffiche,
      prixNegocie,
      budgetTravaux,
      surface,
      honoraires: pickPositive(existingInputs.honoraires, finance.frais_profero),
    },

    selects: {
      gestionActive: false,
      modeDetention: "IS",
      tmi: "0.30",
      selectedScenario: 1,
      ...existingSelects,
    },

    lots: lots.length
      ? deepCloneSimulationData(lots)
      : [{ type: "Sélectionner", m2: 0, loyer: 0, niveau: "RDC", comment: "" }],

    // Partie travaux :
    // budgetQty et budgetPrice sont clonés pour que les lignes travaux du duplicata
    // ne pointent plus vers les mêmes objets que la simulation d'origine.
    budgetQty: deepCloneSimulationData(existingSim.budgetQty || {}),
    budgetPrice: deepCloneSimulationData(existingSim.budgetPrice || {}),
    customDivers: Array.isArray(existingSim.customDivers)
      ? deepCloneSimulationData(existingSim.customDivers)
      : [],

    descriptions: {
      description: existingDescriptions.description || bien.commentaire || "",
      travaux: existingDescriptions.travaux || dpe.travaux_energetiques || "",
      atouts: existingDescriptions.atouts || marche.points_forts || "",
      adresse: existingDescriptions.adresse || adresse || "",
    },

    photos: Array.isArray(existingSim.photos)
      ? deepCloneSimulationData(existingSim.photos)
      : [null, null, null, null],

    bien_id: bien.id || existingSim.bien_id || null,
    synced_from_fiche_bien_at: existingSim.synced_from_fiche_bien_at || new Date().toISOString(),
  };
}

function makeSimulationId() {
  return `sim_${Date.now()}_${Math.random().toString(16).slice(2, 8)}`;
}

function duplicateSimulationDonnees(source = {}, { newSimulationId, name, bienId }) {
  const cloned = deepCloneSimulationData(source || {});
  const now = new Date().toISOString();

  return {
    ...cloned,
    projectName: name,
    simulation_id: newSimulationId,
    bien_id: bienId || cloned.bien_id || null,
    savedAt: now,
    duplicated_at: now,
    duplicated_from_simulation_id: cloned.simulation_id || null,

    inputs: deepCloneSimulationData(cloned.inputs || {}),
    selects: deepCloneSimulationData(cloned.selects || {}),

    lots: Array.isArray(cloned.lots)
      ? deepCloneSimulationData(cloned.lots)
      : [{ type: "Sélectionner", m2: 0, loyer: 0, niveau: "RDC", comment: "" }],

    // Partie travaux indépendante
    budgetQty: deepCloneSimulationData(cloned.budgetQty || {}),
    budgetPrice: deepCloneSimulationData(cloned.budgetPrice || {}),
    customDivers: Array.isArray(cloned.customDivers)
      ? deepCloneSimulationData(cloned.customDivers)
      : [],

    descriptions: deepCloneSimulationData(cloned.descriptions || {}),
    photos: Array.isArray(cloned.photos)
      ? deepCloneSimulationData(cloned.photos)
      : [null, null, null, null],
  };
}

function makeSimulationEntry({ id = makeSimulationId(), nom = "Simulation", donnees = {}, createdAt = null } = {}) {
  const now = new Date().toISOString();
  const clonedDonnees = deepCloneSimulationData(donnees || {});
  const label = nom || clonedDonnees?.projectName || "Simulation";

  return {
    id,
    nom: label,
    created_at: createdAt || now,
    updated_at: now,
    donnees: {
      ...clonedDonnees,
      projectName: label,
      simulation_id: id,
      bien_id: clonedDonnees?.bien_id || null,
      savedAt: clonedDonnees?.savedAt || now,

      inputs: deepCloneSimulationData(clonedDonnees.inputs || {}),
      selects: deepCloneSimulationData(clonedDonnees.selects || {}),
      lots: Array.isArray(clonedDonnees.lots)
        ? deepCloneSimulationData(clonedDonnees.lots)
        : [{ type: "Sélectionner", m2: 0, loyer: 0, niveau: "RDC", comment: "" }],
      budgetQty: deepCloneSimulationData(clonedDonnees.budgetQty || {}),
      budgetPrice: deepCloneSimulationData(clonedDonnees.budgetPrice || {}),
      customDivers: Array.isArray(clonedDonnees.customDivers)
        ? deepCloneSimulationData(clonedDonnees.customDivers)
        : [],
      descriptions: deepCloneSimulationData(clonedDonnees.descriptions || {}),
      photos: Array.isArray(clonedDonnees.photos)
        ? deepCloneSimulationData(clonedDonnees.photos)
        : [null, null, null, null],
    },
  };
}

function buildDefaultSimulateurStateFromBien(bien = {}) {
  const visite = bien.visite_data || {};
  const finance = visite.finance || {};
  const general = visite.general || {};
  const lots = mapVisiteLotsToSimulateurLots(visite);

  const prixAffiche = parseFloat(general.prix_affiche || bien.prix_vente) || 0;
  const prixNegocie = parseFloat(finance.prix_acquisition_negocie || bien.montant_offre || bien.prix_vente) || prixAffiche || 0;
  const budgetTravaux = parseFloat(finance.budget_travaux_ttc || bien.prix_travaux) || 0;
  const surface = parseFloat(general.surface_totale || bien.surface_totale) || lots.reduce((s,l)=>s+(l.m2||0),0) || 0;
  const label = `Simulation — ${bien.reference_interne || bien.adresse || "Bien"}`;

  return {
    version: 4,
    savedAt: bien.updated_at || new Date().toISOString(),
    projectName: label,
    inputs: {
      prixAffiche,
      prixNegocie,
      budgetTravaux,
      tauxNotaire: 0.08,
      surface,
      honoraires: parseFloat(finance.frais_profero) || 0,
      enedis: 0,
      taxeFonciere: 0,
      assurance: 0,
      compta: 0,
      provisions: 0,
      apport1: 0,
      apport2: 0,
      taux1: 4.20,
      taux2: 4.20,
      duree1: 20,
      duree2: 25,
      coefEtat: 1.0,
      imprevusPct: 10,
    },
    selects: {
      gestionActive: false,
      modeDetention: "IS",
      tmi: "0.30",
      selectedScenario: 1,
    },
    lots: lots.length ? deepCloneSimulationData(lots) : [{ type: "Sélectionner", m2: 0, loyer: 0, niveau: "RDC", comment: "" }],
    budgetQty: {},
    budgetPrice: {},
    customDivers: [],
    descriptions: {
      description: bien.commentaire || "",
      travaux: visite.dpe?.travaux_energetiques || "",
      atouts: visite.marche?.points_forts || "",
      adresse: [bien.adresse, bien.code_postal, bien.ville].filter(Boolean).join(", "),
    },
    photos: [null, null, null, null],
    bien_id: bien.id || null,
  };
}

function getBienSimulations(bien = {}) {
  const visite = bien.visite_data || {};
  const sims = Array.isArray(visite.simulateurs) ? visite.simulateurs.filter(s => s?.id) : [];

  if (sims.length) {
    return sims.map((s, idx) => {
      const id = s.id || makeSimulationId();
      const nom = s.nom || s.donnees?.projectName || `Simulation ${idx + 1}`;

      return makeSimulationEntry({
        id,
        nom,
        donnees: {
          ...deepCloneSimulationData(s.donnees || {}),
          projectName: nom,
          bien_id: bien.id || s.donnees?.bien_id || null,
          simulation_id: id,
        },
        createdAt: s.created_at,
      });
    });
  }

  if (visite.simulateur) {
    const label = visite.simulateur.projectName || `Simulation — ${bien.reference_interne || bien.adresse || "Bien"}`;
    const id = visite.simulateur.simulation_id || visite.simulateur_active_id || `sim_default_${bien.id || "bien"}`;

    return [makeSimulationEntry({
      id,
      nom: label,
      donnees: {
        ...deepCloneSimulationData(visite.simulateur),
        projectName: label,
        bien_id: bien.id || visite.simulateur.bien_id || null,
        simulation_id: id,
      },
      createdAt: visite.simulateur.savedAt || bien.updated_at,
    })];
  }

  const defaultState = syncSimulateurFromVisiteData(
    { ...visite, simulateur: buildDefaultSimulateurStateFromBien(bien) },
    bien
  );

  const id = visite.simulateur_active_id || `sim_default_${bien.id || "bien"}`;

  return [makeSimulationEntry({
    id,
    nom: defaultState.projectName || `Simulation — ${bien.reference_interne || bien.adresse || "Bien"}`,
    donnees: {
      ...defaultState,
      simulation_id: id,
    },
    createdAt: bien.created_at,
  })];
}

function getActiveSimulationEntry(bien = {}, selectedSimulationId = "") {
  const sims = getBienSimulations(bien);
  const visite = bien.visite_data || {};
  const wantedId = selectedSimulationId || visite.simulateur_active_id || sims[0]?.id || "";
  return sims.find(s => s.id === wantedId) || sims[0] || null;
}

function buildSimulateurProjectFromBien(bien = {}, selectedSimulationId = "") {
  const active = getActiveSimulationEntry(bien, selectedSimulationId);
  const activeData = deepCloneSimulationData(active?.donnees || {});
  const synced = syncSimulateurFromVisiteData(
    { ...(bien.visite_data || {}), simulateur: activeData },
    bien
  );

  const nom = active?.nom || synced.projectName || `Simulation — ${bien.reference_interne || bien.adresse || "Bien"}`;

  return {
    id: null,
    nom,
    client_id: "",
    donnees: {
      ...deepCloneSimulationData(synced),
      projectName: nom,
      simulation_id: active?.id || selectedSimulationId || synced.simulation_id || null,
      bien_id: bien.id || synced.bien_id || null,
    },
  };
}

function hasMetricValue(value) {
  if (value === null || value === undefined || value === "") return false;
  const n = getNumberLoose(value);
  return Number.isFinite(n);
}

function metricValue(...values) {
  for (const value of values) {
    if (hasMetricValue(value)) return getNumberLoose(value);
  }
  return 0;
}

function getSimulationMetricsFromBien(bien = {}, selectedSimulationId = "") {
  const active = getActiveSimulationEntry(bien, selectedSimulationId);
  const sim = active?.donnees || bien.visite_data?.simulateur || {};
  const inputs = sim.inputs || {};
  const selects = sim.selects || {};
  const lots = Array.isArray(sim.lots) ? sim.lots : [];
  const activeLots = lots.filter(l => l && (l.type || "") !== "Sélectionner");

  // IMPORTANT — dossier investisseur :
  // On reprend strictement l'hypothèse active du simulateur, et non les champs agrégés du bien.
  // Sinon le dossier peut afficher un cash-flow différent si plusieurs simulations existent
  // ou si l'hypothèse 2 est sélectionnée.
  const prix = metricValue(inputs.prixNegocie, bien.montant_offre, bien.prix_vente);
  const prixAffiche = metricValue(inputs.prixAffiche, bien.prix_vente);
  const travaux = metricValue(inputs.budgetTravaux, bien.prix_travaux);
  const honoraires = metricValue(inputs.honoraires);
  const enedis = metricValue(inputs.enedis);
  const tauxNotaire = hasMetricValue(inputs.tauxNotaire) ? getNumberLoose(inputs.tauxNotaire) : 0.08;
  const fraisNotaire = hasMetricValue(inputs.fraisNotaireManuel) ? getNumberLoose(inputs.fraisNotaireManuel) : prix * tauxNotaire;
  const coutTotalSimulateur = prix + fraisNotaire + travaux + honoraires + enedis;
  const coutTotal = coutTotalSimulateur > 0 ? coutTotalSimulateur : metricValue(bien.cout_total);

  const loyerMensuel = activeLots.reduce((s,l)=>s+numVal(l.loyer),0);
  const loyerAnnuel = loyerMensuel * 12;
  const rendement = coutTotal > 0 ? (loyerAnnuel / coutTotal) * 100 : metricValue(bien.rendement_brut);

  const gestionActive = !!selects.gestionActive;
  const gestionMensuelle = gestionActive
    ? activeLots.reduce((s,l)=>s+(GESTION_PRICES[l.type] || 0),0)
    : 0;
  const gestionAnnuelle = gestionMensuelle * 12;

  const taxeFonciere = metricValue(inputs.taxeFonciere);
  const assurance = metricValue(inputs.assurance);
  const compta = metricValue(inputs.compta);
  const provisions = metricValue(inputs.provisions);
  const chargesAnnuelles = taxeFonciere + assurance + compta + gestionAnnuelle + provisions;
  const rendementNet = coutTotal > 0 ? ((loyerAnnuel - chargesAnnuelles) / coutTotal) * 100 : 0;

  const selectedScenario = String(selects.selectedScenario || 1) === "2" ? 2 : 1;
  const apport = selectedScenario === 2 ? metricValue(inputs.apport2) : metricValue(inputs.apport1);
  const taux = selectedScenario === 2 ? metricValue(inputs.taux2) : metricValue(inputs.taux1);
  const duree = selectedScenario === 2 ? metricValue(inputs.duree2, 25) : metricValue(inputs.duree1, 20);
  const montantFinance = Math.max(coutTotal - apport, 0);
  const mensualite = pmt(montantFinance, taux, duree);
  const annuite = mensualite * 12;
  const cashflow = (loyerAnnuel - chargesAnnuelles) / 12 - mensualite;
  const pointEquilibreMois = loyerAnnuel > 0 ? ((chargesAnnuelles + annuite) / loyerAnnuel) * 12 : 0;
  const margeSecuritePct = loyerAnnuel > 0 ? (1 - ((chargesAnnuelles + annuite) / loyerAnnuel)) * 100 : 0;

  return {
    simulation: active,
    simulationId: active?.id || selectedSimulationId || sim.simulation_id || "",
    simulationNom: active?.nom || sim.projectName || "Simulation",
    selectedScenario,
    prixAffiche,
    prix,
    travaux,
    coutTotal,
    loyerMensuel,
    loyerAnnuel,
    rendement,
    rendementNet,
    cashflow: Number.isFinite(cashflow) ? cashflow : metricValue(bien.cashflow_estime),
    mensualite,
    annuite,
    apport,
    taux,
    duree,
    chargesAnnuelles,
    gestionMensuelle,
    pointEquilibreMois,
    margeSecuritePct,
    lots: activeLots.length,
    surface: metricValue(inputs.surface, bien.surface_totale, bien.visite_data?.general?.surface_totale),
    score: computeAutoBienScore(bien),
    ville: bien.ville || "—",
    adresse: getBienFullAddress(bien) || "—",
    statut: avisDuBien(bien.statut),
  };
}

function ComparateurBiensNomade({ biens = [], selectedIds = [], onToggle, onOpenBien, onClose, T = THEMES_INV.dark }) {
  const selected = selectedIds.map(id => biens.find(b => b.id === id)).filter(Boolean);
  const fmtEurLocal = v => numVal(v) > 0 ? new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(numVal(v)) + " €" : "—";
  const fmtPctLocal = v => numVal(v) > 0 ? `${numVal(v).toFixed(1)} %` : "—";
  const rows = [
    ["Adresse", m => m.adresse],
    ["Ville", m => m.ville],
    ["Statut", m => m.statut],
    ["Simulation", m => m.simulation?.nom || "—"],
    ["Prix affiché", m => fmtEurLocal(m.prixAffiche)],
    ["Prix négocié / offre", m => fmtEurLocal(m.prix)],
    ["Travaux", m => fmtEurLocal(m.travaux)],
    ["Coût total", m => fmtEurLocal(m.coutTotal)],
    ["Loyer mensuel", m => fmtEurLocal(m.loyerMensuel)],
    ["Rendement brut", m => fmtPctLocal(m.rendement)],
    ["Cash-flow", m => `${fmtEurLocal(m.cashflow)}/mois`],
    ["Lots", m => m.lots || "—"],
    ["Surface", m => m.surface ? `${m.surface} m²` : "—"],
    ["Score Profero", m => m.score ? `${m.score}/100` : "—"],
  ];
  const metrics = selected.map(b => ({ bien: b, m: getSimulationMetricsFromBien(b) }));

  return (
    <div style={{ padding:`${SPACING.xl}px ${SPACING.xl+4}px`, maxWidth:1500, margin:"0 auto" }}>
      <div style={{ display:"flex", alignItems:"center", justifyContent:"space-between", gap:12, marginBottom:18, flexWrap:"wrap" }}>
        <div style={{ display:"flex", alignItems:"center", gap:12 }}>
          <button className="inv-btn inv-btn-out inv-btn-sm" onClick={onClose}><Icon as={ArrowLeft} size={12}/> Stock de biens</button>
          <div>
            <div style={{ fontSize:26, fontWeight:900, color:T.text }}>Comparateur de projets</div>
            <div style={{ fontSize:13, color:T.textSub, marginTop:2 }}>Sélectionnez jusqu’à 3 biens pour comparer rapidement les hypothèses et la rentabilité</div>
          </div>
        </div>
        <span className="inv-badge">{selected.length}/3 biens sélectionnés</span>
      </div>

      {selected.length === 0 ? (
        <div className="inv-card" style={{ padding:24, textAlign:"center", color:T.textMuted }}>Aucun bien sélectionné. Retournez dans le stock et cochez jusqu’à 3 biens.</div>
      ) : (
        <div className="inv-card" style={{ overflowX:"auto" }}>
          <div style={{ minWidth:860 }}>
            <div style={{ display:"grid", gridTemplateColumns:`220px repeat(${Math.max(1, selected.length)}, minmax(220px, 1fr))`, gap:0 }}>
              <div style={{ padding:14, background:T.sectionHd, borderBottom:`1px solid ${T.border}`, color:T.textMuted, fontWeight:800, textTransform:"uppercase", fontSize:11 }}>Critère</div>
              {metrics.map(({ bien }) => (
                <div key={bien.id} style={{ padding:14, background:T.sectionHd, borderBottom:`1px solid ${T.border}`, borderLeft:`1px solid ${T.border}` }}>
                  <div style={{ color:T.text, fontWeight:900, fontSize:14 }}>{bien.reference_interne || bien.adresse || "Bien"}</div>
                  <div style={{ color:T.textMuted, fontSize:12, marginTop:3 }}>{[bien.adresse, bien.code_postal, bien.ville].filter(Boolean).join(" ")}</div>
                  <div style={{ display:"flex", gap:6, marginTop:9, flexWrap:"wrap" }}>
                    <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => onOpenBien?.(bien.id)}><Icon as={Eye} size={12}/> Ouvrir</button>
                    <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => onToggle?.(bien.id)}>Retirer</button>
                  </div>
                </div>
              ))}
              {rows.map(([label, getter]) => (
                <React.Fragment key={label}>
                  <div style={{ padding:"11px 14px", borderBottom:`1px solid ${T.border}`, color:T.textMuted, fontWeight:800, fontSize:12 }}>{label}</div>
                  {metrics.map(({ bien, m }) => (
                    <div key={`${bien.id}-${label}`} style={{ padding:"11px 14px", borderBottom:`1px solid ${T.border}`, borderLeft:`1px solid ${T.border}`, color:T.text, fontWeight:700, fontSize:13 }}>
                      {getter(m)}
                    </div>
                  ))}
                </React.Fragment>
              ))}
            </div>
          </div>
        </div>
      )}

      <div style={{ marginTop:18 }} className="inv-card">
        <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Building2} size={13}/>Ajouter / retirer des biens</span></div>
        <div className="inv-card-bd" style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(260px,1fr))", gap:10 }}>
          {biens.map(b => {
            const active = selectedIds.includes(b.id);
            const disabled = !active && selectedIds.length >= 3;
            const m = getSimulationMetricsFromBien(b);
            return (
              <button key={b.id} disabled={disabled} onClick={() => onToggle?.(b.id)} className="inv-btn inv-btn-out" style={{ justifyContent:"space-between", textAlign:"left", opacity: disabled ? .5 : 1, padding:12 }}>
                <span style={{ minWidth:0 }}>
                  <span style={{ display:"block", color:T.text, fontWeight:900, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{b.reference_interne || b.adresse || "Bien"}</span>
                  <span style={{ display:"block", color:T.textSub, fontSize:11, marginTop:3, overflow:"hidden", textOverflow:"ellipsis", whiteSpace:"nowrap" }}>{getBienFullAddress(b) || "Adresse non renseignée"}</span>
                  <span style={{ display:"block", color:T.textMuted, fontSize:11, marginTop:3 }}>{fmtEurLocal(m.coutTotal)} · {fmtPctLocal(m.rendement)} · {fmtEurLocal(m.cashflow)}/mois</span>
                </span>
                <Icon as={active ? Check : Plus} size={14}/>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function dossierFmtEur(value) {
  const n = getNumberLoose(value);
  if (!Number.isFinite(n) || n === 0) return "—";
  return new Intl.NumberFormat("fr-FR", { maximumFractionDigits:0 }).format(n) + " €";
}

function dossierFmtPct(value) {
  const n = getNumberLoose(value);
  if (!Number.isFinite(n) || n === 0) return "—";
  return n.toFixed(1).replace(".", ",") + " %";
}

function getDossierLotsFromBien(bien = {}, selectedSimulationId = "") {
  const v = bien.visite_data || {};
  const active = getActiveSimulationEntry(bien, selectedSimulationId);
  const simLots = Array.isArray(active?.donnees?.lots) ? active.donnees.lots : (Array.isArray(v.simulateur?.lots) ? v.simulateur.lots : []);
  const visiteLots = Array.isArray(v.configuration?.lots) ? v.configuration.lots : [];
  return (simLots.length ? simLots : visiteLots)
    .filter(l => l && (l.type || l.typologie || l.surface || l.m2 || l.loyer) && (l.type || "") !== "Sélectionner")
    .map((l, index) => ({
      numero: l.numero || String(index + 1),
      type: l.type || l.typologie || l.type_lot || "Lot",
      surface: getNumberLoose(l.m2 || l.surface),
      loyer: getNumberLoose(l.loyer || l.loyer_cible),
      niveau: l.niveau || "—",
      commentaire: l.comment || l.commentaire || "",
    }));
}

function cleanDossierMediaList(list = []) {
  return (Array.isArray(list) ? list : [])
    .map((item, index) => ({
      id: item?.id || `media_${Date.now()}_${index}`,
      url: String(item?.url || "").trim(),
      titre: item?.titre || "",
      legende: item?.legende || "",
      source: item?.source || (String(item?.url || "").startsWith("data:") ? "upload" : "url"),
      filename: item?.filename || "",
      size_bytes: item?.size_bytes || null,
      uploaded_at: item?.uploaded_at || null,
    }))
    .filter(item => item.url || item.titre || item.legende);
}

function emptyDossierMediaItem(prefix = "media") {
  return { id:`${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`, url:"", titre:"", legende:"", source:"url", filename:"", size_bytes:null, uploaded_at:null };
}

function dossierFileNameToTitle(filename = "") {
  return String(filename || "")
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .trim();
}

function dossierFormatFileSize(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

function readDossierFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(new Error("Lecture du fichier impossible."));
    reader.readAsDataURL(file);
  });
}

function loadDossierImage(dataUrl) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Image impossible à charger."));
    img.src = dataUrl;
  });
}

async function compressDossierImageFile(file, { maxWidth = 1800, maxHeight = 1800, quality = 0.84 } = {}) {
  if (!file) throw new Error("Aucun fichier sélectionné.");
  if (!String(file.type || "").startsWith("image/")) throw new Error("Seules les images sont acceptées pour le dossier investisseur.");

  const originalDataUrl = await readDossierFileAsDataUrl(file);
  const img = await loadDossierImage(originalDataUrl);
  const ratio = Math.min(maxWidth / img.width, maxHeight / img.height, 1);
  const width = Math.max(1, Math.round(img.width * ratio));
  const height = Math.max(1, Math.round(img.height * ratio));

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return originalDataUrl;
  ctx.drawImage(img, 0, 0, width, height);

  // JPEG volontairement utilisé pour garder les dossiers légers dans visite_data.
  // Les PNG transparents restent acceptés, mais seront convertis en image optimisée.
  return canvas.toDataURL("image/jpeg", quality);
}

async function buildDossierMediaItemFromFile(file, prefix = "photo") {
  const url = await compressDossierImageFile(file);
  return {
    id: `${prefix}_${Date.now()}_${Math.random().toString(16).slice(2, 7)}`,
    url,
    titre: dossierFileNameToTitle(file.name),
    legende: "",
    source: "upload",
    filename: file.name || "image",
    size_bytes: file.size || null,
    uploaded_at: new Date().toISOString(),
  };
}

function buildDossierPresentationDefaults(bien = {}, selectedSimulationId = "") {
  const v = bien.visite_data || {};
  const gen = v.general || {};
  const marche = v.marche || {};
  const concl = v.conclusion || {};
  const terrain = v.mode_visite_terrain || {};
  const dossierSaved = v.dossier_presentation || {};
  const metrics = getSimulationMetricsFromBien(bien, selectedSimulationId);
  const lots = getDossierLotsFromBien(bien, selectedSimulationId);
  const adresse = [bien.adresse, bien.code_postal, bien.ville].filter(Boolean).join(" ");
  const ville = bien.ville || gen.ville || "la ville ciblée";
  const lotsLabel = lots.length ? `${lots.length} logement${lots.length > 1 ? "s" : ""}` : (gen.lots_cibles ? `${gen.lots_cibles} logement(s)` : "plusieurs logements");
  const rb = metrics.rendement ? dossierFmtPct(metrics.rendement) : (bien.rendement_brut ? dossierFmtPct(bien.rendement_brut) : "à confirmer");
  const prixCible = metricValue(metrics.prix, bien.montant_offre, bien.prix_vente);
  const travaux = metricValue(metrics.travaux, bien.prix_travaux);
  const coutTotal = metricValue(metrics.coutTotal, bien.cout_total, prixCible + travaux);

  const photoPrincipale = dossierSaved.photo_url || v.photo_principale_url || bien.photo_url || "";
  const galeriePhotos = cleanDossierMediaList(dossierSaved.photos || []);
  const plansProjet = cleanDossierMediaList(dossierSaved.plans || []);

  return {
    titre: bien.reference_interne ? `Dossier investisseur — ${bien.reference_interne}` : "Dossier investisseur premium",
    sous_titre: adresse || "Projet immobilier analysé et structuré par Profero Invest",
    photo_url: photoPrincipale,
    photos: galeriePhotos.length ? galeriePhotos : [emptyDossierMediaItem("photo")],
    plans: plansProjet.length ? plansProjet : [emptyDossierMediaItem("plan")],
    accroche: `Un projet immobilier structuré pour transformer un actif existant en ${lotsLabel}, avec une rentabilité brute estimée à ${rb} selon les hypothèses actuellement renseignées.`,
    phrase_couverture: "Une opportunité pensée pour créer de la valeur par l’analyse, la structuration et la réalisation des travaux.",
    synthese_executive: `Ce dossier présente une opportunité d’investissement située à ${ville}. L’objectif est de valider la pertinence patrimoniale, locative et financière du projet avant engagement : emplacement, potentiel de transformation, budget global, loyers cibles et points de vigilance.`,
    analyse_ville_titre: `Analyse de ${ville}`,
    analyse_ville: marche.points_forts || `La ville de ${ville} doit être présentée sous l’angle de son attractivité résidentielle et locative : bassin d’emploi, accessibilité, services, écoles, commerces, évolution de la demande et profondeur du marché locatif.`,
    dynamique_economique: "À compléter : principaux bassins d’emploi, zones d’activité, établissements d’enseignement, pôles de santé, infrastructures et moteurs économiques locaux.",
    population_cible: marche.profil_locataires || "À compléter : étudiants, jeunes actifs, familles, salariés en mobilité, profils professionnels ou demande mixte selon le secteur.",
    analyse_quartier: terrain.points_forts || "À compléter : qualité du quartier, proximité transports, commerces, stationnement, écoles, services, perception terrain et facilité de relocation.",
    demande_locative: marche.tension_locative || marche.profil_locataires ? `Tension locative : ${marche.tension_locative || "à préciser"}. Profil cible : ${marche.profil_locataires || "à préciser"}.` : "À compléter : niveau de demande, typologie recherchée, loyers observés, vacance estimée et concurrence directe.",
    projet_global: concl.strategie_locative ? `Le projet est orienté ${concl.strategie_locative}, avec une configuration cible adaptée à la demande locative locale et aux objectifs patrimoniaux de l’investisseur.` : `Le projet consiste à repositionner le bien en ${lotsLabel}, après validation technique, financière et réglementaire. L’objectif est de créer une offre locative plus lisible, mieux valorisée et adaptée au marché local.`,
    vision_avant_apres: "Avant : un bien sous-exploité ou insuffisamment optimisé. Après : un actif restructuré, lisible, mieux positionné et générateur de revenus locatifs récurrents.",
    programme_travaux: v.dpe?.travaux_energetiques || terrain.points_blocants || "À détailler : rénovation intérieure, remise aux normes, redistribution, création ou optimisation des lots, amélioration énergétique, mobilier éventuel et finitions locatives.",
    strategie_locative: concl.strategie_locative || marche.profil_locataires || "À préciser : location meublée, location nue, colocation, mixte ou stratégie patrimoniale selon profil investisseur.",
    analyse_financiere_commentaire: `Les hypothèses financières sont construites à partir des éléments disponibles : prix cible ${dossierFmtEur(prixCible)}, travaux ${dossierFmtEur(travaux)}, coût global ${dossierFmtEur(coutTotal)} et loyers projetés issus de la configuration cible.`,
    arguments_investisseurs: "1. Création de valeur par la transformation du bien.\n2. Potentiel de revenus locatifs récurrents.\n3. Projet structuré avec analyse technique, locative et financière.\n4. Accompagnement Profero Invest et coordination possible avec les équipes travaux.",
    points_forts: marche.points_forts || terrain.points_forts || "Emplacement, potentiel de division, création de valeur par travaux, optimisation des loyers, mutualisation des coûts et projet clé en main.",
    points_vigilance: marche.points_faibles || terrain.points_blocants || "À vérifier : urbanisme, DPE, budget travaux, stationnement, diagnostics, copropriété le cas échéant et faisabilité technique définitive.",
    reponse_aux_risques: "Les points de vigilance sont intégrés à l’analyse afin d’éviter une décision uniquement basée sur la rentabilité théorique. Chaque risque doit être validé par document, devis, échange mairie, diagnostic ou contre-visite si nécessaire.",
    accompagnement_profero: "Profero Invest accompagne l’investisseur dans l’analyse, la structuration du projet, la mise en relation avec les bons interlocuteurs, le suivi des hypothèses et la préparation de la décision. Lorsque cela est pertinent, le projet peut être coordonné avec les compétences travaux du groupe.",
    conclusion: concl.commentaire_conseiller || concl.recommandation || "Opportunité à présenter sous réserve de validation des hypothèses financières, techniques et réglementaires.",
    profil_investisseur: "Investisseur recherchant un projet immobilier structuré, avec création de valeur, vision locative claire et accompagnement opérationnel.",
    prochaine_etape: concl.prochaine_etape || terrain.prochaine_action || "Valider les documents, affiner le chiffrage travaux, confirmer les loyers de marché et arbitrer le prix d’offre.",
    conditions: "Document de travail non contractuel, établi à partir des informations disponibles à date. Les chiffres sont à confirmer par devis, diagnostics, financement, documents juridiques et validation réglementaire.",
    responsable: bien.conseiller_profero || v.identification?.conseiller_profero || "Profero Invest",
    date_edition: new Date().toISOString().slice(0,10),
    afficher_page_ville: true,
    afficher_page_photos: true,
    afficher_page_plans: true,
    afficher_page_risques: true,
    afficher_page_accompagnement: true,
  };
}

function mergeDossierPresentationData(bien = {}, selectedSimulationId = "") {
  const defaults = buildDossierPresentationDefaults(bien, selectedSimulationId);
  const saved = bien.visite_data?.dossier_presentation || {};
  return {
    ...defaults,
    ...saved,
    photos: cleanDossierMediaList(saved.photos || defaults.photos),
    plans: cleanDossierMediaList(saved.plans || defaults.plans),
  };
}

function DossierField({ label, value, onChange, textarea=false, rows=3, placeholder="", T=THEMES_INV.dark }) {
  return (
    <div style={{marginBottom:10}}>
      <label className="inv-kpi-lbl">{label}</label>
      {textarea ? (
        <textarea className="inv-textarea" rows={rows} value={value || ""} onChange={e=>onChange(e.target.value)} placeholder={placeholder}/>
      ) : (
        <input className="inv-inp" value={value || ""} onChange={e=>onChange(e.target.value)} placeholder={placeholder} style={{width:"100%",textAlign:"left"}}/>
      )}
    </div>
  );
}

function DossierToggle({ label, checked, onChange, T=THEMES_INV.dark }) {
  return (
    <label style={{display:"flex",alignItems:"center",gap:8,padding:"8px 9px",borderRadius:RADIUS.md,border:`1px solid ${T.border}`,background:T.input,color:T.textSub,fontSize:FONT.sm.size,fontWeight:800,cursor:"pointer"}}>
      <input type="checkbox" checked={checked !== false} onChange={e=>onChange(e.target.checked)}/>
      {label}
    </label>
  );
}

function DossierMediaEditor({ title, icon, items = [], onChange, T=THEMES_INV.dark, addLabel="Ajouter", mediaType="photo", onMessage }) {
  const list = Array.isArray(items) && items.length ? items : [emptyDossierMediaItem(mediaType)];
  const [uploading, setUploading] = useState(false);

  const update = (idx, patch) => {
    const next = list.map((item, i) => i === idx ? { ...item, ...patch } : item);
    onChange(next);
  };
  const add = () => onChange([...list, emptyDossierMediaItem(mediaType)]);
  const remove = (idx) => {
    const next = list.filter((_, i) => i !== idx);
    onChange(next.length ? next : [emptyDossierMediaItem(mediaType)]);
  };
  const move = (idx, dir) => {
    const next = [...list];
    const target = idx + dir;
    if (target < 0 || target >= next.length) return;
    [next[idx], next[target]] = [next[target], next[idx]];
    onChange(next);
  };

  const importFiles = async (files, targetIndex = null) => {
    const selected = Array.from(files || []).filter(Boolean);
    if (!selected.length) return;
    setUploading(true);
    try {
      const uploaded = [];
      for (const file of selected) {
        uploaded.push(await buildDossierMediaItemFromFile(file, mediaType));
      }
      if (targetIndex !== null && targetIndex !== undefined) {
        const first = uploaded[0];
        const rest = uploaded.slice(1);
        const next = list.map((item, i) => i === targetIndex ? { ...item, ...first } : item);
        onChange(rest.length ? [...next, ...rest] : next);
      } else {
        const existing = list.filter(item => item.url || item.titre || item.legende);
        onChange([...existing, ...uploaded]);
      }
      onMessage?.(`${uploaded.length} image${uploaded.length > 1 ? "s" : ""} ajoutée${uploaded.length > 1 ? "s" : ""}`);
    } catch (e) {
      const message = e?.message || "Import image impossible.";
      onMessage?.(`Erreur : ${message}`);
      alert(message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="inv-card" style={{marginBottom:12}}>
      <div className="inv-card-hd mid" style={{justifyContent:"space-between"}}>
        <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={icon} size={13}/>{title}</span>
        <label className="inv-btn inv-btn-blue inv-btn-sm" style={{cursor:"pointer",textTransform:"none",letterSpacing:0}}>
          <Icon as={Upload} size={12}/>{uploading ? "Import…" : "Importer images"}
          <input type="file" accept="image/*" multiple style={{display:"none"}} onChange={e=>{importFiles(e.target.files); e.target.value="";}} disabled={uploading}/>
        </label>
      </div>
      <div className="inv-card-bd" style={{display:"flex",flexDirection:"column",gap:10}}>
        <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,lineHeight:1.45,background:T.input,border:`1px solid ${T.border}`,borderRadius:RADIUS.md,padding:"8px 10px"}}>
          Vous pouvez importer directement des images depuis l’ordinateur. Elles sont optimisées automatiquement et sauvegardées dans le dossier investisseur. L’URL reste disponible si vous préférez utiliser un lien public.
        </div>
        {list.map((item, idx) => (
          <div key={item.id || idx} style={{display:"grid",gridTemplateColumns:"128px 1fr 72px",gap:10,alignItems:"start",padding:10,border:`1px solid ${T.border}`,borderRadius:RADIUS.lg,background:T.input}}>
            {item.url ? (
              <img src={item.url} alt="" style={{width:128,height:92,objectFit:"cover",borderRadius:RADIUS.md,border:`1px solid ${T.border}`}} onError={e=>{e.currentTarget.style.display="none";}}/>
            ) : (
              <label style={{width:128,height:92,borderRadius:RADIUS.md,border:`1px dashed ${T.border}`,display:"flex",alignItems:"center",justifyContent:"center",color:T.textMuted,fontSize:FONT.xs.size,fontWeight:800,textAlign:"center",cursor:"pointer",background:T.card}}>
                <span><Icon as={Upload} size={15}/><br/>Ajouter<br/>une image</span>
                <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{importFiles(e.target.files, idx); e.target.value="";}} disabled={uploading}/>
              </label>
            )}
            <div>
              <div style={{display:"flex",gap:6,alignItems:"center",marginBottom:6,flexWrap:"wrap"}}>
                <label className="inv-btn inv-btn-out inv-btn-sm" style={{cursor:"pointer",textTransform:"none",letterSpacing:0}}>
                  <Icon as={Upload} size={11}/> Remplacer par fichier
                  <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{importFiles(e.target.files, idx); e.target.value="";}} disabled={uploading}/>
                </label>
                {item.source === "upload" && (
                  <span style={{fontSize:FONT.xs.size,color:SU,fontWeight:800}}>Image importée {item.size_bytes ? `· ${dossierFormatFileSize(item.size_bytes)}` : ""}</span>
                )}
              </div>
              <input className="inv-inp" value={item.url || ""} onChange={e=>update(idx,{url:e.target.value,source:e.target.value?.startsWith("data:")?"upload":"url"})} placeholder="URL image / lien public ou image importée" style={{width:"100%",textAlign:"left",marginBottom:6}}/>
              <div style={{display:"grid",gridTemplateColumns:"1fr 1.3fr",gap:6}}>
                <input className="inv-inp" value={item.titre || ""} onChange={e=>update(idx,{titre:e.target.value})} placeholder="Titre" style={{width:"100%",textAlign:"left"}}/>
                <input className="inv-inp" value={item.legende || ""} onChange={e=>update(idx,{legende:e.target.value})} placeholder="Légende courte" style={{width:"100%",textAlign:"left"}}/>
              </div>
            </div>
            <div style={{display:"flex",flexDirection:"column",gap:6}}>
              <button className="inv-btn inv-btn-out inv-btn-sm" onClick={()=>move(idx,-1)} disabled={idx===0} title="Monter" style={{padding:"7px 8px",justifyContent:"center"}}><Icon as={ChevronUp} size={12}/></button>
              <button className="inv-btn inv-btn-out inv-btn-sm" onClick={()=>move(idx,1)} disabled={idx===list.length-1} title="Descendre" style={{padding:"7px 8px",justifyContent:"center"}}><Icon as={ChevronDown} size={12}/></button>
              <button className="inv-btn inv-btn-danger inv-btn-sm" onClick={()=>remove(idx)} title="Retirer" style={{padding:"7px 8px",justifyContent:"center"}}><Icon as={Trash2} size={12}/></button>
            </div>
          </div>
        ))}
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={add} style={{alignSelf:"flex-start"}}><Icon as={Plus} size={12}/>{addLabel}</button>
      </div>
    </div>
  );
}

function DossierPresentationInvestisseurCard({ bien, T = THEMES_INV.dark, onSaved, selectedSimulationId = "" }) {
  // Brouillon localStorage par bien + simulation : le dossier n'a pas d'autosave
  // Supabase, un reload (ou un changement de simulation) perdait la saisie.
  const draftKey = `invest-dossier-${bien?.id || "sans-bien"}-${selectedSimulationId || "actif"}`;
  const snapRef = useRef("");
  const [data, setData] = useState(() => {
    const fresh = mergeDossierPresentationData(bien, selectedSimulationId);
    snapRef.current = JSON.stringify(fresh);
    return loadDraft(draftKey) || fresh;
  });
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState("");
  const [section, setSection] = useState("identite");

  useEffect(() => {
    const fresh = mergeDossierPresentationData(bien, selectedSimulationId);
    snapRef.current = JSON.stringify(fresh);
    setData(loadDraft(draftKey) || fresh);
    setSection("identite");
  }, [bien?.id, selectedSimulationId]);

  useEffect(() => {
    if (JSON.stringify(data) !== snapRef.current) saveDraft(draftKey, data);
    else clearDraft(draftKey);
  }, [data, draftKey]);

  const metrics = getSimulationMetricsFromBien(bien, selectedSimulationId);
  const lots = getDossierLotsFromBien(bien, selectedSimulationId);
  const update = (key, value) => setData(prev => ({ ...prev, [key]: value }));

  const importCoverPhoto = async (file) => {
    if (!file) return;
    setMsg("");
    try {
      const media = await buildDossierMediaItemFromFile(file, "cover");
      setData(prev => ({
        ...prev,
        photo_url: media.url,
        photo_filename: media.filename,
        photo_source: "upload",
        photo_uploaded_at: media.uploaded_at,
      }));
      setMsg("Photo principale ajoutée");
      setTimeout(()=>setMsg(""), 2200);
    } catch (e) {
      const message = e?.message || "Import de la photo impossible.";
      setMsg(`Erreur : ${message}`);
      alert(message);
    }
  };

  const save = async () => {
    setSaving(true);
    setMsg("");
    const dossier_presentation = {
      ...data,
      photos: cleanDossierMediaList(data.photos),
      plans: cleanDossierMediaList(data.plans),
      updated_at: new Date().toISOString(),
    };
    const visite_data = { ...(bien.visite_data || {}), dossier_presentation };
    const { error } = await supabase.from("invest_biens").update({ visite_data }).eq("id", bien.id);
    setSaving(false);
    if (error) {
      setMsg(`Erreur : ${error.message}`);
      return;
    }
    snapRef.current = JSON.stringify(dossier_presentation);
    setData(dossier_presentation);
    clearDraft(draftKey);
    setMsg("Dossier investisseur sauvegardé");
    onSaved?.();
    setTimeout(()=>setMsg(""),2500);
  };

  const resetDefaults = () => {
    if (!window.confirm("Reprendre les textes automatiques depuis la fiche bien ? Les textes personnalisés du dossier seront remplacés.")) return;
    setData(buildDossierPresentationDefaults(bien, selectedSimulationId));
  };

  const sections = [
    ["identite", "Identité", Briefcase],
    ["visuels", "Photos & plans", ImageIcon],
    ["ville", "Ville & secteur", MapPin],
    ["projet", "Projet", Home],
    ["finance", "Financier", Wallet],
    ["vente", "Argumentaire", TrendingUp],
    ["risques", "Risques", AlertTriangle],
    ["final", "Finalisation", Check],
  ];

  const mediaCount = cleanDossierMediaList(data.photos).filter(x=>x.url).length;
  const planCount = cleanDossierMediaList(data.plans).filter(x=>x.url).length;
  const requiredScoreItems = [data.titre, data.photo_url, data.accroche, data.analyse_ville, data.analyse_quartier, data.projet_global, data.programme_travaux, data.arguments_investisseurs, data.conclusion];
  const completion = Math.round((requiredScoreItems.filter(x=>String(x||"").trim()).length / requiredScoreItems.length) * 100);

  const renderForm = () => {
    if (section === "visuels") return (
      <>
        <div className="inv-card" style={{marginBottom:12}}>
          <div className="inv-card-hd blue" style={{justifyContent:"space-between"}}>
            <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={ImageIcon} size={13}/>Photo principale de couverture</span>
            <label className="inv-btn inv-btn-blue inv-btn-sm" style={{cursor:"pointer",textTransform:"none",letterSpacing:0}}>
              <Icon as={Upload} size={12}/> Importer une photo
              <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{importCoverPhoto(e.target.files?.[0]); e.target.value="";}} />
            </label>
          </div>
          <div className="inv-card-bd">
            <div style={{display:"grid",gridTemplateColumns:"190px 1fr",gap:12,alignItems:"start"}}>
              {data.photo_url ? (
                <img src={data.photo_url} alt="Photo principale" style={{width:190,height:122,objectFit:"cover",borderRadius:RADIUS.lg,border:`1px solid ${T.border}`}} onError={e=>{e.currentTarget.style.display="none";}}/>
              ) : (
                <label style={{width:190,height:122,borderRadius:RADIUS.lg,border:`1px dashed ${T.border}`,background:T.input,display:"flex",alignItems:"center",justifyContent:"center",color:T.textMuted,fontWeight:800,textAlign:"center",cursor:"pointer"}}>
                  <span><Icon as={Upload} size={18}/><br/>Ajouter la photo<br/>de couverture</span>
                  <input type="file" accept="image/*" style={{display:"none"}} onChange={e=>{importCoverPhoto(e.target.files?.[0]); e.target.value="";}} />
                </label>
              )}
              <div>
                <DossierField label="URL photo principale ou image importée" value={data.photo_url} onChange={v=>update("photo_url",v)} placeholder="Collez une URL ou importez directement une image depuis l’ordinateur" T={T}/>
                {data.photo_source === "upload" && data.photo_filename && (
                  <div style={{fontSize:FONT.xs.size+1,color:SU,fontWeight:800,marginTop:-4,marginBottom:8}}>Image importée : {data.photo_filename}</div>
                )}
                <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,lineHeight:1.45}}>Utiliser de préférence une image horizontale de bonne qualité. L’image importée est compressée automatiquement pour rester exploitable dans le dossier.</div>
              </div>
            </div>
          </div>
        </div>
        <DossierMediaEditor title="Galerie photos du bien" icon={ImageIcon} items={data.photos} onChange={v=>update("photos",v)} T={T} addLabel="Ajouter une photo" mediaType="photo" onMessage={(m)=>{setMsg(m); setTimeout(()=>setMsg(""), 2200);}}/>
        <DossierMediaEditor title="Plans du projet" icon={FileText} items={data.plans} onChange={v=>update("plans",v)} T={T} addLabel="Ajouter un plan" mediaType="plan" onMessage={(m)=>{setMsg(m); setTimeout(()=>setMsg(""), 2200);}}/>
      </>
    );

    if (section === "ville") return (
      <div className="inv-card">
        <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={MapPin} size={13}/>Analyse ville, quartier et demande locative</span></div>
        <div className="inv-card-bd">
          <DossierField label="Titre analyse ville" value={data.analyse_ville_titre} onChange={v=>update("analyse_ville_titre",v)} T={T}/>
          <DossierField label="Analyse de la ville" textarea rows={5} value={data.analyse_ville} onChange={v=>update("analyse_ville",v)} placeholder="Attractivité, population, économie, accessibilité, patrimoine, perspectives…" T={T}/>
          <DossierField label="Dynamique économique" textarea rows={4} value={data.dynamique_economique} onChange={v=>update("dynamique_economique",v)} placeholder="Bassins d’emploi, zones d’activités, écoles, santé, universités…" T={T}/>
          <DossierField label="Analyse du quartier / micro-localisation" textarea rows={4} value={data.analyse_quartier} onChange={v=>update("analyse_quartier",v)} placeholder="Transports, commerces, stationnement, ambiance, sécurité, services…" T={T}/>
          <DossierField label="Demande locative" textarea rows={4} value={data.demande_locative} onChange={v=>update("demande_locative",v)} placeholder="Tension locative, loyers observés, concurrence, vacance…" T={T}/>
          <DossierField label="Population cible" textarea rows={3} value={data.population_cible} onChange={v=>update("population_cible",v)} placeholder="Étudiants, jeunes actifs, familles, mobilité professionnelle…" T={T}/>
        </div>
      </div>
    );

    if (section === "projet") return (
      <div className="inv-card">
        <div className="inv-card-hd mid"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Home} size={13}/>Projet global et transformation</span></div>
        <div className="inv-card-bd">
          <DossierField label="Présentation du projet global" textarea rows={5} value={data.projet_global} onChange={v=>update("projet_global",v)} T={T}/>
          <DossierField label="Vision avant / après" textarea rows={4} value={data.vision_avant_apres} onChange={v=>update("vision_avant_apres",v)} T={T}/>
          <DossierField label="Programme travaux" textarea rows={5} value={data.programme_travaux} onChange={v=>update("programme_travaux",v)} T={T}/>
          <DossierField label="Stratégie locative" textarea rows={4} value={data.strategie_locative} onChange={v=>update("strategie_locative",v)} T={T}/>
        </div>
      </div>
    );

    if (section === "finance") return (
      <div className="inv-card">
        <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Wallet} size={13}/>Analyse financière</span></div>
        <div className="inv-card-bd">
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(145px,1fr))",gap:8,marginBottom:12}}>
            {[
              ["Prix cible", dossierFmtEur(metricValue(metrics.prix, bien.montant_offre, bien.prix_vente))],
              ["Travaux", dossierFmtEur(metricValue(metrics.travaux, bien.prix_travaux))],
              ["Coût global", dossierFmtEur(metricValue(metrics.coutTotal, bien.cout_total))],
              ["Loyers", `${dossierFmtEur(metrics.loyerMensuel)}/mois`],
              ["Rendement", dossierFmtPct(metricValue(metrics.rendement, bien.rendement_brut))],
              ["Cash-flow", `${dossierFmtEur(metricValue(metrics.cashflow, bien.cashflow_estime))}/mois`],
            ].map(([label,value]) => (
              <div key={label} style={{padding:"9px 10px",borderRadius:RADIUS.md,background:T.input,border:`1px solid ${T.border}`}}>
                <div style={{fontSize:FONT.xs.size,color:T.textMuted,textTransform:"uppercase",fontWeight:900,letterSpacing:.7}}>{label}</div>
                <div style={{fontFamily:"'DM Mono',monospace",fontSize:FONT.sm.size,fontWeight:900,color:T.text,marginTop:3}}>{value}</div>
              </div>
            ))}
          </div>
          <DossierField label="Commentaire d’analyse financière" textarea rows={5} value={data.analyse_financiere_commentaire} onChange={v=>update("analyse_financiere_commentaire",v)} T={T}/>
        </div>
      </div>
    );

    if (section === "vente") return (
      <div className="inv-card">
        <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={TrendingUp} size={13}/>Argumentaire investisseur</span></div>
        <div className="inv-card-bd">
          <DossierField label="Arguments investisseurs" textarea rows={6} value={data.arguments_investisseurs} onChange={v=>update("arguments_investisseurs",v)} T={T}/>
          <DossierField label="Points forts identifiés" textarea rows={5} value={data.points_forts} onChange={v=>update("points_forts",v)} T={T}/>
          <DossierField label="Profil d’investisseur cible" textarea rows={3} value={data.profil_investisseur} onChange={v=>update("profil_investisseur",v)} T={T}/>
        </div>
      </div>
    );

    if (section === "risques") return (
      <div className="inv-card">
        <div className="inv-card-hd danger"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={AlertTriangle} size={13}/>Crédibilité, risques et réponses</span></div>
        <div className="inv-card-bd">
          <DossierField label="Points de vigilance" textarea rows={5} value={data.points_vigilance} onChange={v=>update("points_vigilance",v)} T={T}/>
          <DossierField label="Réponse / méthode Profero" textarea rows={5} value={data.reponse_aux_risques} onChange={v=>update("reponse_aux_risques",v)} T={T}/>
        </div>
      </div>
    );

    if (section === "final") return (
      <div className="inv-card">
        <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Check} size={13}/>Conclusion et génération</span></div>
        <div className="inv-card-bd">
          <DossierField label="Conclusion Profero Invest" textarea rows={5} value={data.conclusion} onChange={v=>update("conclusion",v)} T={T}/>
          <DossierField label="Prochaine étape" textarea rows={3} value={data.prochaine_etape} onChange={v=>update("prochaine_etape",v)} T={T}/>
          <DossierField label="Accompagnement Profero" textarea rows={5} value={data.accompagnement_profero} onChange={v=>update("accompagnement_profero",v)} T={T}/>
          <DossierField label="Mentions / conditions" textarea rows={3} value={data.conditions} onChange={v=>update("conditions",v)} T={T}/>
          <div style={{display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(190px,1fr))",gap:8,marginTop:8}}>
            <DossierToggle label="Page ville" checked={data.afficher_page_ville} onChange={v=>update("afficher_page_ville",v)} T={T}/>
            <DossierToggle label="Page photos" checked={data.afficher_page_photos} onChange={v=>update("afficher_page_photos",v)} T={T}/>
            <DossierToggle label="Page plans" checked={data.afficher_page_plans} onChange={v=>update("afficher_page_plans",v)} T={T}/>
            <DossierToggle label="Page risques" checked={data.afficher_page_risques} onChange={v=>update("afficher_page_risques",v)} T={T}/>
            <DossierToggle label="Page accompagnement" checked={data.afficher_page_accompagnement} onChange={v=>update("afficher_page_accompagnement",v)} T={T}/>
          </div>
        </div>
      </div>
    );

    return (
      <div className="inv-card">
        <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Briefcase} size={13}/>Identité du dossier</span></div>
        <div className="inv-card-bd">
          <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:10}}>
            <DossierField label="Titre du dossier" value={data.titre} onChange={v=>update("titre",v)} T={T}/>
            <DossierField label="Sous-titre / adresse" value={data.sous_titre} onChange={v=>update("sous_titre",v)} T={T}/>
            <DossierField label="Responsable" value={data.responsable} onChange={v=>update("responsable",v)} T={T}/>
            <DossierField label="Date d’édition" value={data.date_edition} onChange={v=>update("date_edition",v)} T={T}/>
          </div>
          <DossierField label="Phrase de couverture" textarea rows={3} value={data.phrase_couverture} onChange={v=>update("phrase_couverture",v)} T={T}/>
          <DossierField label="Accroche investisseur" textarea rows={4} value={data.accroche} onChange={v=>update("accroche",v)} T={T}/>
          <DossierField label="Résumé exécutif" textarea rows={5} value={data.synthese_executive} onChange={v=>update("synthese_executive",v)} T={T}/>
        </div>
      </div>
    );
  };

  return (
    <div style={{display:"grid",gridTemplateColumns:"260px 1fr 320px",gap:16,alignItems:"start"}}>
      <div style={{position:"sticky",top:14,display:"flex",flexDirection:"column",gap:10}}>
        <div className="inv-card">
          <div className="inv-card-hd blue"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Briefcase} size={13}/>Dossier premium</span></div>
          <div className="inv-card-bd">
            {msg && <div style={{fontSize:FONT.xs.size+1,color:msg.startsWith("Erreur")?DA:SU,fontWeight:800,marginBottom:8}}>{msg}</div>}
            <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:10,marginBottom:8}}>
              <div>
                <div className="inv-kpi-lbl">Complétion dossier</div>
                <div style={{fontSize:FONT.h2.size,fontWeight:900,color:T.text,lineHeight:1}}>{completion}%</div>
              </div>
              <div style={{fontSize:FONT.xs.size,color:T.textMuted,textAlign:"right"}}>{mediaCount} photo{mediaCount>1?"s":""}<br/>{planCount} plan{planCount>1?"s":""}</div>
            </div>
            <div style={{height:8,borderRadius:RADIUS.pill,background:T.input,overflow:"hidden",border:`1px solid ${T.border}`,marginBottom:12}}>
              <div style={{height:"100%",width:`${completion}%`,background:completion>=80?SU:completion>=45?WA:DA,transition:"width .2s"}}/>
            </div>
            <div style={{fontSize:FONT.xs.size+1,color:T.textSub,lineHeight:1.5,marginBottom:10}}>Ces textes sont repris dans les supports de l'opportunité.</div>
            <button className="inv-btn inv-btn-blue" onClick={save} disabled={saving} style={{width:"100%",justifyContent:"center",marginBottom:8}}><Icon as={saving ? RefreshCw : Save} size={13} style={saving ? {animation:"spin 1s linear infinite"} : undefined}/> {saving?"Sauvegarde…":"Sauvegarder"}</button>
            <button className="inv-btn inv-btn-out inv-btn-sm" onClick={resetDefaults} style={{width:"100%",justifyContent:"center"}}>Reprendre textes auto</button>
          </div>
        </div>
        <div style={{display:"flex",flexDirection:"column",gap:7}}>
          {sections.map(([key,label,IconComp]) => {
            const active = section === key;
            return (
              <button key={key} onClick={()=>setSection(key)} style={{display:"flex",alignItems:"center",gap:8,width:"100%",textAlign:"left",border:`1px solid ${active?T.accentBorder:T.border}`,background:active?T.accentBg:T.card,color:active?T.accent:T.textSub,borderRadius:RADIUS.lg,padding:"9px 10px",cursor:"pointer",fontFamily:"inherit",fontWeight:900,fontSize:FONT.sm.size}}>
                <Icon as={IconComp} size={14}/>{label}
              </button>
            );
          })}
        </div>
      </div>

      <div>{renderForm()}</div>

      <div style={{position:"sticky",top:14,display:"flex",flexDirection:"column",gap:12}}>
        <div className="inv-card">
          <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Eye} size={13}/>Aperçu investisseur</span></div>
          <div className="inv-card-bd">
            {data.photo_url ? (
              <img src={data.photo_url} alt="Photo du bien" style={{width:"100%",height:170,objectFit:"cover",borderRadius:RADIUS.lg,border:`1px solid ${T.border}`,marginBottom:12}} onError={e=>{e.currentTarget.style.display="none";}}/>
            ) : (
              <div style={{height:145,borderRadius:RADIUS.lg,border:`1px dashed ${T.border}`,background:T.input,display:"flex",alignItems:"center",justifyContent:"center",color:T.textMuted,fontWeight:800,marginBottom:12}}>Photo de couverture à ajouter</div>
            )}
            <div style={{fontSize:FONT.md.size,fontWeight:900,color:T.text,lineHeight:1.2}}>{data.titre}</div>
            <div style={{fontSize:FONT.sm.size,color:T.textSub,marginTop:5,lineHeight:1.45}}>{data.sous_titre}</div>
            <div style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:8,marginTop:12}}>
              {[
                ["Prix cible", dossierFmtEur(metricValue(metrics.prix, bien.montant_offre, bien.prix_vente))],
                ["Travaux", dossierFmtEur(metricValue(metrics.travaux, bien.prix_travaux))],
                ["Rendement", dossierFmtPct(metricValue(metrics.rendement, bien.rendement_brut))],
                ["Cash-flow", `${dossierFmtEur(metricValue(metrics.cashflow, bien.cashflow_estime))}/mois`],
                ["Lots", lots.length || "—"],
                ["Surface", metricValue(metrics.surface) ? `${metricValue(metrics.surface)} m²` : "—"],
              ].map(([label,value])=>(
                <div key={label} style={{padding:"8px 9px",borderRadius:RADIUS.md,background:T.input,border:`1px solid ${T.border}`}}>
                  <div style={{fontSize:FONT.xs.size,color:T.textMuted,textTransform:"uppercase",fontWeight:900,letterSpacing:.7}}>{label}</div>
                  <div style={{fontFamily:"'DM Mono',monospace",fontSize:FONT.sm.size,fontWeight:900,color:T.text,marginTop:3}}>{value}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="inv-card">
          <div className="inv-card-hd mid"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Home} size={13}/>Configuration cible</span></div>
          <div className="inv-card-bd">
            {lots.length === 0 ? (
              <div style={{fontSize:FONT.sm.size,color:T.textMuted,fontStyle:"italic"}}>Aucun lot renseigné dans la simulation ou la visite terrain.</div>
            ) : lots.slice(0,6).map((lot,idx)=>(
              <div key={idx} style={{display:"grid",gridTemplateColumns:"1fr auto",gap:8,padding:"8px 0",borderBottom:`1px solid ${T.border}`}}>
                <div>
                  <div style={{fontSize:FONT.sm.size+1,fontWeight:900,color:T.text}}>Lot {lot.numero} · {lot.type}</div>
                  <div style={{fontSize:FONT.xs.size+1,color:T.textMuted,marginTop:2}}>{lot.surface ? `${lot.surface} m²` : "Surface à compléter"}</div>
                </div>
                <div style={{fontFamily:"'DM Mono',monospace",fontWeight:900,color:SU,fontSize:FONT.sm.size}}>{dossierFmtEur(lot.loyer)}</div>
              </div>
            ))}
            {lots.length > 6 && <div style={{fontSize:FONT.xs.size,color:T.textMuted,marginTop:8}}>+ {lots.length - 6} autre(s) lot(s)</div>}
          </div>
        </div>
      </div>
    </div>
  );
}


function FicheBien({ id, profil, onRetour, T=THEMES_INV.dark, peutOpportunites=false, onNavigate=null, ongletInitial=null, simulationInitiale=null }) {
  const [bien, setBien]       = useState(null);
  const [props, setProps]     = useState([]);
  // Dossiers d'urbanisme rattachés à ce bien. La colonne bien_id et son index
  // existaient depuis la création de la table ; l'onglet Urbanisme les remplit
  // désormais, ce qui rend cette carte possible.
  const [dossiersUrba, setDossiersUrba] = useState([]);
  const [edlDuBien, setEdlDuBien] = useState([]);
  const [clients, setClients] = useState([]);
  const [showEdit, setShowEdit] = useState(false);
  const [archivageFiche, setArchivageFiche] = useState(false);
  // Téléphone (projet invest-mobile, lot 3) : actions principales en gros,
  // les autres derrière « ••• », et un bouton « Photo » qui ouvre l'appareil.
  const tel = useIsMobile();
  const [menuFicheOuvert, setMenuFicheOuvert] = useState(false);
  const inputPhotoDirecteRef = useRef(null);
  const [photoDirecte, setPhotoDirecte] = useState(null);   // { fichiers, ts } en attente d'envoi par la Visite terrain
  const [showProp, setShowProp] = useState(false);
  const [historiquePropsOuvert, setHistoriquePropsOuvert] = useState(false);
  const [newProp, setNewProp] = useState(() => loadDraft("invest-bien-prop-" + id) || { client_id:"", statut:"proposé", commentaire:"", lien_dossier:"" });
  const [savingProp, setSavingProp] = useState(false);

  // Brouillon localStorage de la proposition à un client (par bien).
  useEffect(() => {
    setNewProp(loadDraft("invest-bien-prop-" + id) || { client_id:"", statut:"proposé", commentaire:"", lien_dossier:"" });
  }, [id]);
  useEffect(() => {
    const vide = !newProp.client_id && !newProp.commentaire && !newProp.lien_dossier && newProp.statut === "proposé";
    if (vide) clearDraft("invest-bien-prop-" + id);
    else saveDraft("invest-bien-prop-" + id, newProp);
  }, [newProp, id]);
  const [geolocatingBien, setGeolocatingBien] = useState(false);
  const [geoMessageBien, setGeoMessageBien] = useState("");
  const [ficheTab, setFicheTab] = useState(["fiche","terrain","simulateur","dossier"].includes(ongletInitial) ? ongletInitial : "fiche");
  const ficheVisiteRef = useRef(null);
  const [visiteSaveState, setVisiteSaveState] = useState({ saving:false, saved:false });
  const [selectedSimulationId, setSelectedSimulationId] = useState(simulationInitiale || "");
  const [oppRafraichir, setOppRafraichir] = useState(0);

  const charger = async () => {
    const [{ data: b }, { data: p }, { data: c }] = await Promise.all([
      supabase.from("invest_biens").select("*").eq("id", id).single(),
      supabase.from("invest_propositions").select("*, client:invest_clients(nom,prenom)").eq("bien_id", id).order("created_at",{ascending:false}),
      supabase.from("invest_clients").select("id,nom,prenom,budget,statut,etape,strategie_data").order("nom"),
    ]);
    setBien(b); setProps(p||[]); setClients(c||[]);
  };
  useEffect(() => { charger(); }, [id]);

  useEffect(() => {
    if (!bien) return;
    const sims = getBienSimulations(bien);
    const activeId = bien.visite_data?.simulateur_active_id || sims[0]?.id || "";
    if (!selectedSimulationId || !sims.some(s => s.id === selectedSimulationId)) {
      setSelectedSimulationId(activeId);
    }
  }, [bien?.id, bien?.visite_data?.simulateur_active_id, bien?.visite_data?.simulateur_updated_at, selectedSimulationId]);

  const ajouterProp = async () => {
    if (!newProp.client_id) return;
    setSavingProp(true);
    await supabase.from("invest_propositions").insert({ bien_id: id, ...newProp, date_proposition: new Date().toISOString().slice(0,10) });
    setNewProp({ client_id:"", statut:"proposé", commentaire:"", lien_dossier:"" });
    setSavingProp(false);
    setShowProp(false);
    charger();
  };

  const associerClientMatching = async (clientId) => {
    if (!clientId) return;
    const { error } = await supabase.from("invest_propositions").insert({
      bien_id: id,
      client_id: clientId,
      statut: "proposé",
      commentaire: "Proposé depuis le matching automatique",
      lien_dossier: "",
      date_proposition: new Date().toISOString().slice(0,10),
    });
    if (error) alert("Impossible d'associer ce client : " + error.message);
    else charger();
  };

  const validerGeolocalisationBien = async () => {
    const adresseComplete = getBienGoogleAddress(bien || {});
    if (!adresseComplete) {
      setGeoMessageBien("Adresse manquante : renseignez au minimum l'adresse, le code postal ou la ville.");
      return;
    }

    setGeolocatingBien(true);
    setGeoMessageBien("");

    try {
      const geo = await getCoordinatesFromAddress(adresseComplete);
      if (!geo || !isValidLatLng(parseFloat(geo.lat), parseFloat(geo.lng))) {
        setGeoMessageBien(`Adresse introuvable par Google Maps : ${geo?.error || "vérifiez l'adresse"}`);
        setGeolocatingBien(false);
        return;
      }

      const lat = parseFloat(geo.lat);
      const lng = parseFloat(geo.lng);
      const updatedVisiteData = {
        ...(bien.visite_data || {}),
        identification: {
          ...(bien.visite_data?.identification || {}),
          latitude: lat,
          longitude: lng,
          geocoding_status: `Géolocalisation validée le ${new Date().toLocaleDateString("fr-FR")}`,
          adresse_google: geo.formatted_address || adresseComplete,
        },
      };

      const { error } = await supabase
        .from("invest_biens")
        .update({
          latitude: lat,
          longitude: lng,
          visite_data: updatedVisiteData,
        })
        .eq("id", id);

      if (error) {
        console.error("Erreur géolocalisation bien:", error);
        setGeoMessageBien(`Erreur Supabase : ${error.message}`);
      } else {
        setBien(prev => ({
          ...prev,
          latitude: lat,
          longitude: lng,
          visite_data: updatedVisiteData,
        }));
        setGeoMessageBien(`Géolocalisation validée : ${lat.toFixed(6)}, ${lng.toFixed(6)}`);
        charger();
      }
    } catch (e) {
      console.error("Erreur géolocalisation:", e);
      setGeoMessageBien(e?.message || "Géolocalisation impossible.");
    } finally {
      setGeolocatingBien(false);
    }
  };

  const fmtDate = d => d ? new Date(d).toLocaleDateString("fr-FR",{day:"2-digit",month:"long",year:"numeric"}) : "—";
  const fmtEur  = v => v > 0 ? new Intl.NumberFormat("fr-FR",{maximumFractionDigits:0}).format(v)+" €" : "—";

  const persistSimulationsBien = async (nextSimulations, activeId, legacySimulation = null) => {
    if (!bien) return;

    const cleanSimulations = (Array.isArray(nextSimulations) ? nextSimulations : [])
      .filter(Boolean)
      .map((s, index) => {
        const simId = s.id || s.donnees?.simulation_id || makeSimulationId();
        const simName = s.nom || s.donnees?.projectName || `Simulation ${index + 1}`;

        return makeSimulationEntry({
          id: simId,
          nom: simName,
          donnees: {
            ...deepCloneSimulationData(s.donnees || {}),
            projectName: simName,
            bien_id: bien.id || id,
            simulation_id: simId,
          },
          createdAt: s.created_at,
        });
      });

    const active = cleanSimulations.find(s => s.id === activeId) || cleanSimulations[0] || null;

    const activeLegacySimulation = legacySimulation
      ? deepCloneSimulationData(legacySimulation)
      : deepCloneSimulationData(active?.donnees || bien.visite_data?.simulateur || null);

    const updatedVisiteData = {
      ...(bien.visite_data || {}),
      simulateurs: cleanSimulations,
      simulateur_active_id: active?.id || "",
      simulateur: activeLegacySimulation,
      simulateur_updated_at: new Date().toISOString(),
    };

    const { error } = await supabase
      .from("invest_biens")
      .update({ visite_data: updatedVisiteData })
      .eq("id", id);

    if (error) {
      alert("Erreur simulation : " + error.message);
      return;
    }

    setBien(prev => ({
      ...prev,
      visite_data: deepCloneSimulationData(updatedVisiteData),
    }));

    setSelectedSimulationId(active?.id || "");
    charger();
  };

  const creerSimulationBien = async () => {
    if (!bien) return;

    const name = window.prompt(
      "Nom de la nouvelle simulation",
      `Simulation ${getBienSimulations(bien).length + 1}`
    );

    if (!name) return;

    const newId = makeSimulationId();

    const baseState = syncSimulateurFromVisiteData(
      { ...(bien.visite_data || {}), simulateur: buildDefaultSimulateurStateFromBien(bien) },
      bien
    );

    const entry = makeSimulationEntry({
      id: newId,
      nom: name.trim(),
      donnees: {
        ...deepCloneSimulationData(baseState),
        projectName: name.trim(),
        bien_id: bien.id || id,
        simulation_id: newId,
        savedAt: new Date().toISOString(),
      },
    });

    await persistSimulationsBien([...getBienSimulations(bien), entry], entry.id, entry.donnees);
  };

  const dupliquerSimulationBien = async () => {
    if (!bien) return;

    const sims = getBienSimulations(bien);
    const active = getActiveSimulationEntry(bien, selectedSimulationId);

    if (!active) return;

    const name = window.prompt(
      "Nom de la simulation dupliquée",
      `${active.nom || "Simulation"} — copie`
    );

    if (!name) return;

    const newId = makeSimulationId();

    const clonedData = duplicateSimulationDonnees(active.donnees || {}, {
      newSimulationId: newId,
      name: name.trim(),
      bienId: bien.id || id,
    });

    const entry = makeSimulationEntry({
      id: newId,
      nom: name.trim(),
      donnees: clonedData,
    });

    await persistSimulationsBien([...sims, entry], entry.id, entry.donnees);
  };

  const renommerSimulationBien = async () => {
    if (!bien) return;

    const sims = getBienSimulations(bien);
    const active = getActiveSimulationEntry(bien, selectedSimulationId);

    if (!active) return;

    const name = window.prompt("Nouveau nom de la simulation", active.nom || "Simulation");

    if (!name) return;

    const next = sims.map(s => {
      if (s.id !== active.id) return s;

      return makeSimulationEntry({
        id: s.id,
        nom: name.trim(),
        donnees: {
          ...deepCloneSimulationData(s.donnees || {}),
          projectName: name.trim(),
          bien_id: bien.id || id,
          simulation_id: s.id,
          savedAt: new Date().toISOString(),
        },
        createdAt: s.created_at,
      });
    });

    await persistSimulationsBien(
      next,
      active.id,
      next.find(s => s.id === active.id)?.donnees || null
    );
  };

  const supprimerSimulationBien = async () => {
    if (!bien) return;

    const sims = getBienSimulations(bien);
    const active = getActiveSimulationEntry(bien, selectedSimulationId);

    if (!active) return;

    if (sims.length <= 1) {
      alert("Il faut conserver au moins une simulation pour le bien.");
      return;
    }

    if (!window.confirm(`Supprimer la simulation « ${active.nom} » ?`)) return;

    const next = sims.filter(s => s.id !== active.id);
    await persistSimulationsBien(next, next[0]?.id || "", next[0]?.donnees || null);
  };

  useEffect(() => {
    if (!id) { setDossiersUrba([]); return; }
    let annule = false;
    supabase.from("invest_urbanisme_dossiers")
      .select("id,reference,statut,autorisation,date_max_depot,date_depot,completude,nb_pieces_manquantes")
      .eq("bien_id", id)
      .order("updated_at", { ascending:false })
      .then(({ data, error }) => {
        if (annule) return;
        // 42P01 : module urbanisme absent de cet environnement — la carte se
        // masque, ce n'est pas une erreur à remonter.
        if (error) { if (error.code !== "42P01") console.warn("[Biens] dossiers urbanisme:", error.message); return; }
        setDossiersUrba(data || []);
      });
    return () => { annule = true; };
  }, [id]);

  useEffect(() => {
    if (!id) { setEdlDuBien([]); return; }
    let annule = false;
    listerEDLDuBien(id).then(r => { if (!annule) setEdlDuBien(r); });
    return () => { annule = true; };
  }, [id]);

  if (!bien) return <div style={{ textAlign:"center", padding:"60px", color:T.textMuted }}>Chargement…</div>;

  // Statut = avis du conseiller + avancement calculé (statutBien.mjs).
  const avisFiche = avisDuBien(bien.statut);
  const avancementFiche = avancementBien({ bien, propositions: props, jour: new Date().toISOString().slice(0,10) }).libelle;
  const couleur = STATUT_BIEN_COLORS[avisFiche] || "#9aa0b0";
  const currentTheme = T?.bg === THEMES_INV.light.bg ? "light" : "dark";
  const visiteDataBien = bien.visite_data || {};
  const simulationsBien = getBienSimulations(bien);
  const activeSimulation = getActiveSimulationEntry(bien, selectedSimulationId);
  const activeSimulationId = activeSimulation?.id || simulationsBien[0]?.id || "";
  const simulateurProjetBien = buildSimulateurProjectFromBien(bien, activeSimulationId);
  const conclusionBien = visiteDataBien.conclusion || {};
  const generalBien = visiteDataBien.general || {};
  const financeBien = visiteDataBien.finance || {};
  // « Fiche client » (fiche 4c) : même constructeur que le Simulateur, sur la simulation active du bien.
  const ouvrirFicheClient = () => {
    const r = ficheClientDepuisSimulation(activeSimulation?.donnees, {
      dateEdition: new Date().toLocaleDateString("fr-FR", { day:"2-digit", month:"2-digit", year:"numeric" }),
    });
    if (!r.ok) { alert(r.message); return; }
    openFicheClientInvestisseurPDF(r.data);
  };

  const quitterFicheBien = async () => {
    onRetour();
  };

  // Bouton « Archiver » de l'en-tête : même écriture que la liste et le
  // formulaire (basculerArchiveBien). Archivé → retour au Stock de biens ;
  // désarchivé → la fiche se recharge.
  const archiverDepuisFiche = async () => {
    setArchivageFiche(true);
    const r = await basculerArchiveBien(bien);
    setArchivageFiche(false);
    if (!r) return;
    if (r.archive_le) onRetour(); else charger();
  };

  // Depuis une opportunité : ouvre l'onglet Simulateur sur la simulation source.
  const ouvrirSimulateurDepuisOpp = (simId) => { if (simId) setSelectedSimulationId(simId); setFicheTab("simulateur"); };
  const changerOngletFiche = async (key) => {
    setFicheTab(key);
  };

  // États des lieux du bien, dans l'ordre chronologique inverse : la carte
  // donne la suite entrée / sortie, que l'adresse en texte libre ne permettait
  // pas de reconstituer.
  const EtatsDesLieuxCard = () => {
    if (!edlDuBien.length) return null;
    return (
      <div className="inv-card">
        <div className="inv-card-hd">
          <span style={{display:"inline-flex",alignItems:"center",gap:6}}>
            <Icon as={ClipboardList} size={13} strokeWidth={2.2}/>États des lieux ({edlDuBien.length})
          </span>
        </div>
        <div className="inv-card-bd">
          {edlDuBien.map(e => {
            const archive = e.statut === "archive";
            return (
              <div key={e.id} style={{ padding:"10px 0", borderBottom:`1px solid ${T.border}` }}>
                <div style={{ display:"flex", justifyContent:"space-between", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontWeight:700, fontSize:13, color:T.text }}>
                    {e.type || "EDL"}{e.date_edl ? ` · ${new Date(e.date_edl).toLocaleDateString("fr-FR")}` : ""}
                  </span>
                  <span style={{ fontSize:11.5, fontWeight:800, color: archive ? SU : WA }}>
                    {archive ? "Archivé" : "Brouillon"}
                  </span>
                </div>
                <div style={{ fontSize:11.5, color:T.textMuted, marginTop:3 }}>
                  {e.titre || "Sans titre"}
                  {e.nb_reserves > 0 ? ` · ${e.nb_reserves} réserve(s)` : ""}
                  {e.nb_photos > 0 ? ` · ${e.nb_photos} photo(s)` : ""}
                  {/* Un brouillon garde ses photos sur le seul appareil de
                      saisie : tant qu'il n'est pas archivé, elles n'existent
                      nulle part ailleurs. */}
                  {!archive ? " · photos encore locales à l'appareil de saisie" : ""}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const UrbanismeCard = () => {
    if (!dossiersUrba.length) return null;
    const aujourdhui = new Date().toISOString().slice(0, 10);
    return (
      <div className="inv-card">
        <div className="inv-card-hd">
          <span style={{display:"inline-flex",alignItems:"center",gap:6}}>
            <Icon as={Landmark} size={13} strokeWidth={2.2}/>Dossiers urbanisme ({dossiersUrba.length})
          </span>
        </div>
        <div className="inv-card-bd">
          {dossiersUrba.map(dos => {
            // Une date maximum de dépôt passée sur un dossier pas encore
            // déposé est la seule alerte vraiment opposable de cette carte.
            const enRetard = dos.date_max_depot && !dos.date_depot && dos.date_max_depot < aujourdhui;
            return (
              <div key={dos.id} style={{ padding:"10px 0", borderBottom:`1px solid ${T.border}` }}>
                <div style={{ display:"flex", justifyContent:"space-between", gap:8, flexWrap:"wrap" }}>
                  <span style={{ fontWeight:700, fontSize:13, color:T.text }}>
                    {dos.reference || "Sans référence"}{dos.autorisation ? ` · ${dos.autorisation}` : ""}
                  </span>
                  <span style={{ fontSize:11.5, fontWeight:800, color: enRetard ? DA : T.textSub }}>
                    {dos.statut}
                  </span>
                </div>
                <div style={{ fontSize:11.5, color: enRetard ? DA : T.textMuted, marginTop:3 }}>
                  {dos.date_depot
                    ? `Déposé le ${new Date(dos.date_depot).toLocaleDateString("fr-FR")}`
                    : dos.date_max_depot
                      ? `${enRetard ? "Dépôt en retard depuis le" : "À déposer avant le"} ${new Date(dos.date_max_depot).toLocaleDateString("fr-FR")}`
                      : "Aucune date de dépôt fixée"}
                  {dos.nb_pieces_manquantes > 0 ? ` · ${dos.nb_pieces_manquantes} pièce(s) manquante(s)` : ""}
                  {` · complétude ${dos.completude || 0}%`}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const LignePropositionClient = ({ p, mise }) => (
    <div style={{ padding:"10px 0", borderBottom:`1px solid ${T.border}` }}>
      <div style={{ fontWeight:700, fontSize:mise ? 15 : 13, color:T.text }}>{p.client?.prenom} {p.client?.nom}</div>
      <div style={{ fontSize:11, color:T.textMuted, marginTop:2 }}>
        {p.date_proposition ? new Date(p.date_proposition).toLocaleDateString("fr-FR") : "Date inconnue"} · <span style={{ fontWeight:600, color:T.accent }}>{p.statut}</span>
        {p.commentaire && ` · ${p.commentaire}`}
      </div>
      {p.lien_dossier && <a href={p.lien_dossier} target="_blank" rel="noreferrer" style={{ fontSize:11, color:T.accent }}>📄 Dossier présenté ↗</a>}
    </div>
  );

  // Carte « Clients associés » : seul le client final est affiché ;
  // toutes les propositions restent dans l'historique (repliable).
  const ClientsAssociesCard = () => {
    const { final, aVerifier, concurrents, historique } = clientFinalDuBien(props);
    return (
      <div className="inv-card">
        <div className="inv-card-hd" style={{ justifyContent:"space-between" }}>
          <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Users} size={13} strokeWidth={2.2}/>Client final</span>
          <button className="inv-btn inv-btn-sm" style={{ background:T.accentBg, color:"black", border:`1px solid ${T.accentBorder}` }} onClick={() => setShowProp(true)}>＋ Proposer</button>
        </div>
        <div className="inv-card-bd">
          {historique.length === 0 ? (
            <div style={{ fontSize:13, color:T.textMuted, fontStyle:"italic", textAlign:"center", padding:"16px 0" }}>Aucun client associé</div>
          ) : final ? (
            <>
              <LignePropositionClient p={final} mise />
              {aVerifier && (
                <div style={{ fontSize:11, color:"#b45309", background:"#fef3c7", borderRadius:6, padding:"6px 8px", marginTop:8 }}>
                  À vérifier : {concurrents.length + 1} clients sont « offre en cours » sur ce bien ({concurrents.map(c => `${c.client?.prenom||""} ${c.client?.nom||""}`.trim()).join(", ")}). Le plus récent est affiché ; passez les autres en « refusé » pour lever le doute.
                </div>
              )}
            </>
          ) : (
            <div style={{ fontSize:13, color:T.textMuted, fontStyle:"italic", textAlign:"center", padding:"12px 0" }}>Pas encore de client final : toutes les propositions ont été refusées.</div>
          )}
          {historique.length > 0 && (
            <div style={{ marginTop:10 }}>
              <button type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setHistoriquePropsOuvert(v => !v)}>
                {historiquePropsOuvert ? "▾" : "▸"} Historique des propositions ({historique.length})
              </button>
              {historiquePropsOuvert && (
                <div style={{ marginTop:6 }}>
                  {historique.map(p => <LignePropositionClient key={p.id} p={p} />)}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    );
  };

  // « Supprimer » : un seul geste, toujours confirmé, pour le bouton de
  // l'ordinateur et pour celui du menu « ••• » du téléphone.
  const supprimerBien = async () => {
    if (!window.confirm(`Supprimer ce bien (${bien.adresse||"sans adresse"}) ? Cette action est irréversible.`)) return;
    // Un bien qui a une étude de découpe dans Profero Plan ne se supprime pas (la base le refuse) :
    // on le dit AVANT de toucher aux propositions. Colonne absente (base pas encore à jour) : rien à vérifier.
    const etudes = await supabase.from("division_etudes").select("id").eq("invest_bien_id", id).limit(1);
    if (!etudes.error && etudes.data?.length) { alert("Ce bien a une étude de découpe dans Profero Plan : il ne peut pas être supprimé. Archivez-le plutôt."); return; }
    await supabase.from("invest_propositions").delete().eq("bien_id", id);
    await supabase.from("invest_biens").delete().eq("id", id);
    onRetour();
  };

  return (
    <div className="inv-biens-page" style={{ padding:"24px 28px", maxWidth:1420, margin:"0 auto" }}>
      <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:24, flexWrap:"wrap" }}>
        <button className="inv-btn inv-btn-out inv-btn-sm" onClick={quitterFicheBien}>← Stock de biens</button>
        <div style={{ flex:"1 1 260px", minWidth:0 }}>
          <div style={{ fontSize:22, fontWeight:800, color:T.text }}>{bien.adresse||"Bien sans adresse"}</div>
          <div style={{ fontSize:13, color:T.textSub, marginTop:2 }}>
            {bien.reference_interne ? <span style={{color:T.accent,fontWeight:800,marginRight:8}}>{bien.reference_interne}</span> : null}
            {bien.ville||""}{bien.code_postal ? ` ${bien.code_postal}` : ""}{bien.agence ? ` · ${bien.agence}` : ""}
          </div>
        </div>
        <span style={{ background:`${couleur}18`, color:couleur, border:`1px solid ${couleur}33`, borderRadius:20, padding:"4px 14px", fontSize:12, fontWeight:700 }} title="Avis du conseiller · avancement calculé">{avisFiche} · {avancementFiche}</span>
        {!tel && (<>
        <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => setFicheTab("dossier")} title="Préparer le dossier investisseur">
          <Icon as={Briefcase} size={12} strokeWidth={2.2}/> Dossier investisseur
        </button>
        <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={() => setShowEdit(true)}>
          <Icon as={Pencil} size={12} strokeWidth={2.2}/> Modifier
        </button>
        <button className="inv-btn inv-btn-out inv-btn-sm" onClick={archiverDepuisFiche} disabled={archivageFiche}
          title={bien.archive_le ? `Archivé le ${new Date(bien.archive_le).toLocaleDateString("fr-FR")} — remettre dans le stock` : "Retirer ce bien du stock sans le supprimer"}>
          <Icon as={bien.archive_le ? ArchiveRestore : Archive} size={12} strokeWidth={2.2}/> {archivageFiche ? "…" : bien.archive_le ? "Désarchiver" : "Archiver"}
        </button>
        <button
          className="inv-btn inv-btn-blue inv-btn-sm"
          onClick={validerGeolocalisationBien}
          disabled={geolocatingBien}
          title="Valider et enregistrer les coordonnées Google Maps à partir de l'adresse"
        >
          <Icon as={geolocatingBien ? RefreshCw : MapPin} size={12} strokeWidth={2.2} style={geolocatingBien ? {animation:"spin 1s linear infinite"} : undefined}/>
          {geolocatingBien ? "Géoloc…" : "Valider géoloc."}
        </button>
        <button className="inv-btn inv-btn-danger inv-btn-sm" onClick={supprimerBien}><Icon as={Trash2} size={12} strokeWidth={2.2}/> Supprimer</button>
        </>)}
        {tel && (
          <div data-fiche-actions-tel="oui" style={{ flex:"1 1 100%", display:"grid", gap:8, minWidth:0 }}>
            <input ref={inputPhotoDirecteRef} type="file" accept="image/*" capture="environment" style={{display:"none"}}
              onChange={e => {
                const fichiers = Array.from(e.target.files || []);
                e.target.value = "";
                if (!fichiers.length) return;
                setPhotoDirecte({ fichiers, ts: Date.now() });
                setMenuFicheOuvert(false);
                setFicheTab("terrain");
              }}/>
            <div style={{ display:"grid", gridTemplateColumns:"minmax(0,1.2fr) minmax(0,1fr) 56px", gap:8 }}>
              <button type="button" className="inv-btn inv-btn-gold" data-fiche-photo="oui" style={{ minHeight:48, justifyContent:"center", fontSize:15 }}
                onClick={() => inputPhotoDirecteRef.current?.click()}>
                <Icon as={Camera} size={17} strokeWidth={2.2}/> Photo
              </button>
              <button type="button" className="inv-btn inv-btn-out" style={{ minHeight:48, justifyContent:"center", fontSize:15 }} onClick={() => setShowEdit(true)}>
                <Icon as={Pencil} size={15} strokeWidth={2.2}/> Modifier
              </button>
              <button type="button" className="inv-btn inv-btn-out" data-fiche-menu="oui" aria-label="Autres actions" aria-expanded={menuFicheOuvert}
                style={{ minHeight:48, justifyContent:"center", fontSize:18, letterSpacing:1 }} onClick={() => setMenuFicheOuvert(v => !v)}>•••</button>
            </div>
            <div style={{ fontSize:12, color:T.textMuted, lineHeight:1.35 }}>« Photo » ouvre l'appareil photo ; la photo est rangée tout de suite dans les photos de la Visite terrain de ce bien.</div>
            {menuFicheOuvert && (
              <div data-fiche-menu-contenu="oui" style={{ display:"grid", gap:8, padding:10, borderRadius:RADIUS.md, border:`1px solid ${T.border}`, background:T.card }}>
                <button type="button" className="inv-btn inv-btn-blue" style={{ minHeight:44, justifyContent:"flex-start" }} onClick={() => { setMenuFicheOuvert(false); setFicheTab("dossier"); }}>
                  <Icon as={Briefcase} size={14} strokeWidth={2.2}/> Dossier investisseur
                </button>
                <button type="button" className="inv-btn inv-btn-out" style={{ minHeight:44, justifyContent:"flex-start" }} onClick={archiverDepuisFiche} disabled={archivageFiche}>
                  <Icon as={bien.archive_le ? ArchiveRestore : Archive} size={14} strokeWidth={2.2}/> {archivageFiche ? "…" : bien.archive_le ? "Désarchiver (remettre dans le stock)" : "Archiver (retirer du stock sans supprimer)"}
                </button>
                <button type="button" className="inv-btn inv-btn-out" style={{ minHeight:44, justifyContent:"flex-start" }} onClick={validerGeolocalisationBien} disabled={geolocatingBien}>
                  <Icon as={geolocatingBien ? RefreshCw : MapPin} size={14} strokeWidth={2.2}/> {geolocatingBien ? "Géolocalisation…" : "Valider la géolocalisation"}
                </button>
                {/* « Supprimer » : à part, sous un trait, et toujours confirmé. */}
                <div data-fiche-supprimer="oui" style={{ borderTop:`1px solid ${T.border}`, marginTop:10, paddingTop:14 }}>
                  <button type="button" className="inv-btn inv-btn-danger" style={{ minHeight:44, width:"100%", justifyContent:"center" }} onClick={supprimerBien}>
                    <Icon as={Trash2} size={14} strokeWidth={2.2}/> Supprimer ce bien
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {geoMessageBien && (
        <div style={{
          marginBottom:16, padding:"10px 13px", borderRadius:RADIUS.md,
          background: geoMessageBien.startsWith("Géolocalisation validée") ? SEMANTIC.success.bg : SEMANTIC.warning.bg,
          border:`1px solid ${geoMessageBien.startsWith("Géolocalisation validée") ? SEMANTIC.success.border : SEMANTIC.warning.border}`,
          color: geoMessageBien.startsWith("Géolocalisation validée") ? SU : WA,
          fontSize:FONT.sm.size+1, fontWeight:700,
        }}>
          {geoMessageBien}
        </div>
      )}

      <div style={{ display:"flex", gap:4, marginBottom:18, borderBottom:`1px solid ${T.border}`, paddingBottom:8, flexWrap:"wrap" }}>
        {[
          ["fiche", "Fiche bien", FileText],
          ["terrain", "Visite terrain", PhoneIcon],
          ["simulateur", "Simulateur", BarChart3],
          ["dossier", "Dossier investisseur", Briefcase],
        ].map(([key,label,IconComp]) => (
          <button key={key}
            onClick={() => changerOngletFiche(key)}
            style={{
              padding:"8px 18px", border:"none", borderRadius:6, cursor:"pointer",
              fontFamily:"'Inter',sans-serif", fontSize:14, fontWeight:800,
              letterSpacing:.6, textTransform:"uppercase", display:"inline-flex", alignItems:"center", gap:7,
              background: ficheTab===key ? T.accent : "transparent",
              color: ficheTab===key ? T.onAccent : T.textSub,
              transition:"all .15s",
              ...(tel ? { minHeight:44, padding:"8px 12px", fontSize:13, flex:"1 1 44%", justifyContent:"center" } : null),
            }}>
            <Icon as={IconComp} size={13} strokeWidth={2.2}/> {label}
          </button>
        ))}
      </div>

      {ficheTab === "fiche" && (
        <>
          <div className="inv-card" style={{marginBottom:16}}>
            <div className="inv-card-hd blue" style={{justifyContent:"space-between",gap:10,flexWrap:"wrap"}}>
              <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Sparkles} size={13} strokeWidth={2.2}/>Synthèse rapide du bien</span>
              <div style={{display:"flex",gap:8,flexWrap:"wrap"}}>
                <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={ouvrirFicheClient}>
                  <Icon as={FileText} size={12}/> Fiche client
                </button>
              </div>
            </div>
            <div className="inv-card-bd">
              <div style={{display:"grid", gridTemplateColumns:"repeat(auto-fit,minmax(160px,1fr))", gap:10}}>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Référence</div>
                  <div className="inv-kpi-val accent" style={{fontSize:18}}>{bien.reference_interne || "—"}</div>
                </div>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Prix affiché</div>
                  <div className="inv-kpi-val" style={{fontSize:18}}>{fmtEur(bien.prix_vente || generalBien.prix_affiche)}</div>
                </div>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Offre / prix cible</div>
                  <div className="inv-kpi-val orange" style={{fontSize:18}}>{fmtEur(bien.montant_offre || conclusionBien.prix_offre_recommande || financeBien.prix_acquisition_negocie)}</div>
                </div>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Rendement brut</div>
                  <div className="inv-kpi-val green" style={{fontSize:18}}>{bien.rendement_brut ? Number(bien.rendement_brut).toFixed(1)+" %" : (financeBien.rendement_brut_calcule ? Number(financeBien.rendement_brut_calcule).toFixed(1)+" %" : "—")}</div>
                </div>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Recommandation</div>
                  <div className={`inv-kpi-val ${conclusionBien.recommandation === "Abandonner" ? "red" : "green"}`} style={{fontSize:18}}>{conclusionBien.recommandation || "À compléter"}</div>
                </div>
                <div className="inv-kpi" style={{padding:12}}>
                  <div className="inv-kpi-lbl">Note dossier</div>
                  <div className="inv-kpi-val accent" style={{fontSize:18}}>{conclusionBien.note_globale ? `${conclusionBien.note_globale}/10` : "—"}</div>
                </div>
              </div>
            </div>
          </div>

          <BienGoogleMapCard bien={bien} T={T} title="Carte du bien" />
        </>
      )}

      {ficheTab === "simulateur" ? (
        <>
          <div className="inv-card" style={{ marginBottom:16 }}>
            <div className="inv-card-hd gold">
              <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={BarChart3} size={13}/>Simulations du bien</span>
            </div>
            <div className="inv-card-bd">
              <div className="inv-tel-1col" style={{ display:"grid", gridTemplateColumns:"minmax(260px, 1fr) auto auto auto auto", gap:8, alignItems:"end" }}>
                <div>
                  <label className="inv-kpi-lbl">Simulation active</label>
                  <select className="inv-sel" value={activeSimulationId} onChange={e=>setSelectedSimulationId(e.target.value)} style={{ width:"100%" }}>
                    {simulationsBien.map((s, index) => <option key={s.id} value={s.id}>{s.nom || `Simulation ${index + 1}`}</option>)}
                  </select>
                </div>
                <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={creerSimulationBien}><Icon as={Plus} size={12}/> Nouvelle</button>
                <button className="inv-btn inv-btn-out inv-btn-sm" onClick={dupliquerSimulationBien}><Icon as={Copy} size={12}/> Dupliquer</button>
                <button className="inv-btn inv-btn-out inv-btn-sm" onClick={renommerSimulationBien}><Icon as={Pencil} size={12}/> Renommer</button>
                <button className="inv-btn inv-btn-danger inv-btn-sm" onClick={supprimerSimulationBien}><Icon as={Trash2} size={12}/> Supprimer</button>
              </div>
              <div style={{ marginTop:8, fontSize:FONT.xs.size+1, color:T.textMuted }}>
                Vous pouvez créer plusieurs hypothèses pour le même bien : version prudente, version optimiste, offre basse, offre haute, financement 20 ans / 25 ans, etc. La simulation sélectionnée est celle qui alimente la fiche client et les indicateurs principaux du bien.
              </div>
            </div>
          </div>

          <Simulateur
            key={`${id}-${activeSimulationId}-${activeSimulation?.updated_at || bien.visite_data?.simulateur_updated_at || bien.updated_at || "sim"}`}
            projet={simulateurProjetBien}
            profil={profil}
            embedded={true}
            bienId={id}
            bienSource={bien}
            simulationId={activeSimulationId}
            simulationName={activeSimulation?.nom || simulateurProjetBien?.nom || "Simulation"}
            onBienSaved={charger}
            onRetour={() => setFicheTab("fiche")}
            theme={currentTheme}
            setTheme={null}
          />
        </>
      ) : ficheTab === "terrain" ? (
        <ModeVisiteTerrainOnglet bien={bien} profil={profil} T={T} onSaved={charger} photoDirecte={photoDirecte} onPhotoDirectePrise={() => setPhotoDirecte(null)} />
      ) : ficheTab === "dossier" ? (
        <DossierPresentationInvestisseurCard bien={bien} T={T} onSaved={charger} selectedSimulationId={activeSimulationId} />
      ) : (
        <div className="inv-tel-1col" style={{ display:"grid", gridTemplateColumns:"minmax(0,1fr) 360px", gap:16, alignItems:"start" }}>
          <div className="inv-grid-safe" style={{ display:"flex", flexDirection:"column", gap:16, minWidth:0 }}>
            <div className="inv-card">
              <div className="inv-card-hd blue" style={{justifyContent:"space-between"}}>
                <span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Home} size={13} strokeWidth={2.2}/>Fiche bien simplifiée</span>
                <span style={{fontSize:FONT.xs.size+1,color:T.textMuted,fontWeight:800}}>Saisie rapide équipe</span>
              </div>
              <div className="inv-card-bd">
                <div style={{padding:"10px 12px",borderRadius:RADIUS.md,background:T.accentBg,border:`1px solid ${T.accentBorder}`,color:T.textSub,fontSize:FONT.sm.size+1,lineHeight:1.5,marginBottom:12}}>
                  Cette fiche garde les éléments principaux pour décider vite. Les détails techniques, DPE, urbanisme, photos, risques et questions à l’agent sont regroupés dans l’onglet <strong style={{color:T.accent}}>Visite terrain</strong>.
                </div>
                <div className="inv-tel-1col" style={{display:"grid",gridTemplateColumns:"1fr 1fr",gap:14}}>
                  <div>
                    <div style={{fontSize:FONT.xs.size,fontWeight:900,color:T.accent,textTransform:"uppercase",letterSpacing:1.2,marginBottom:8}}>Identification</div>
                    {[
                      ["Référence", bien.reference_interne || "—"],
                      ["Statut", `${avisFiche} · ${avancementFiche}`],
                      ["Adresse", [bien.adresse,bien.code_postal,bien.ville].filter(Boolean).join(" ") || "—"],
                      ["Interlocuteur", bien.interlocuteur || "—"],
                      ["Téléphone", bien.telephone_interlocuteur || "—"],
                      ["Source", bien.source_bien || bien.visite_data?.identification?.source || "—"],
                      ["Conseiller", bien.conseiller_profero || bien.visite_data?.identification?.conseiller_profero || "—"],
                      ["Date visite", fmtDate(bien.date_visite)],
                    ].map(([l,v])=>(
                      <div key={l} className="inv-row"><span className="inv-lbl">{l}</span><span className="inv-val calc">{v}</span></div>
                    ))}
                    {bien.lien_annonce && (
                      <a href={bien.lien_annonce} target="_blank" rel="noreferrer" className="inv-btn inv-btn-out inv-btn-sm" style={{marginTop:10,color:T.accent,borderColor:T.accentBorder}}><Icon as={ExternalLink} size={12}/> Ouvrir l’annonce</a>
                    )}
                  </div>
                  <div>
                    <div style={{fontSize:FONT.xs.size,fontWeight:900,color:T.accent,textTransform:"uppercase",letterSpacing:1.2,marginBottom:8}}>Budget rapide</div>
                    {[
                      ["Prix affiché", fmtEur(bien.prix_vente || generalBien.prix_affiche)],
                      ["Travaux estimés", fmtEur(bien.prix_travaux || financeBien.budget_travaux_ttc)],
                      ["Offre cible", fmtEur(bien.montant_offre || conclusionBien.prix_offre_recommande || financeBien.prix_acquisition_negocie)],
                      ["Coût total", fmtEur(bien.cout_total || financeBien.cout_total_operation_calcule)],
                      ["Rendement brut", bien.rendement_brut ? Number(bien.rendement_brut).toFixed(1)+" %" : (financeBien.rendement_brut_calcule ? Number(financeBien.rendement_brut_calcule).toFixed(1)+" %" : "—")],
                      ["Cash-flow", bien.cashflow_estime ? fmtEur(bien.cashflow_estime)+"/mois" : (financeBien.cashflow_mensuel ? fmtEur(financeBien.cashflow_mensuel)+"/mois" : "—")],
                    ].map(([l,v])=>(
                      <div key={l} className="inv-row"><span className="inv-lbl">{l}</span><span className="inv-val calc" style={{fontFamily:"'DM Mono',monospace",fontWeight:800}}>{v}</span></div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {bien.commentaire && (
              <div className="inv-card">
                <div className="inv-card-hd mid"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={MessageSquare} size={13} strokeWidth={2.2}/>Note rapide</span></div>
                <div className="inv-card-bd" style={{ fontSize:13, color:T.textSub, lineHeight:1.7 }}>{bien.commentaire}</div>
              </div>
            )}

            <DocumentsSection folder={`biens/${id}`} T={T} categories={DOCUMENT_CATEGORIES_BIEN} />
            <HistoriqueBienCard bien={bien} propositions={props} T={T} />
          </div>

          <div style={{ display:"flex", flexDirection:"column", gap:16, minWidth:0 }}>
            <TransmissionBienRenovation T={T} bien={bien} profil={profil} onChange={charger} />
            <TravauxRenovationBien T={T} bienId={bien.id} profil={profil} />
            <BudgetDevisCoutBien T={T} bien={bien} profil={profil} />
            <ClientsAssociesCard />
            <UrbanismeCard />
            <EtatsDesLieuxCard />
            {peutOpportunites && <OpportunitesDuBien bienId={id} T={T} profil={profil} rafraichir={oppRafraichir} onOuvrirPage={onNavigate ? () => onNavigate("opportunites") : null} onOuvrirSimulateur={ouvrirSimulateurDepuisOpp} />}

            <div className="inv-card">
              <div className="inv-card-hd gold"><span style={{display:"inline-flex",alignItems:"center",gap:6}}><Icon as={Sparkles} size={13}/>Actions rapides</span></div>
              <div className="inv-card-bd" style={{display:"grid",gridTemplateColumns:"1fr",gap:8}}>
                <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={() => setFicheTab("terrain")} style={{width:"100%",justifyContent:"center"}}><Icon as={PhoneIcon} size={12}/> Remplir la visite terrain</button>
                <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setFicheTab("simulateur")} style={{width:"100%",justifyContent:"center"}}><Icon as={BarChart3} size={12}/> Ouvrir le simulateur</button>
                <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={() => setFicheTab("dossier")} style={{width:"100%",justifyContent:"center"}}><Icon as={Briefcase} size={12}/> Préparer le dossier investisseur</button>
                {peutOpportunites && <CommercialiserBien bien={bien} profil={profil} T={T} icone={<Icon as={Send} size={12}/>} style={{width:"100%",justifyContent:"center"}} onOuvrirSimulateur={ouvrirSimulateurDepuisOpp} onChange={() => setOppRafraichir(n => n + 1)} />}
                <button className="inv-btn inv-btn-blue inv-btn-sm" onClick={ouvrirFicheClient} style={{width:"100%",justifyContent:"center"}}><Icon as={FileText} size={12}/> Fiche client</button>
                <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => setShowEdit(true)} style={{width:"100%",justifyContent:"center"}}><Icon as={Pencil} size={12}/> Modifier les infos principales</button>
              </div>
            </div>

            <AnalyseRapideBienCard bien={bien} T={T} onSaved={charger} />
            <AutoScoreBienCard bien={bien} T={T} />
            <MatchingClientsBienCard bien={bien} clients={clients} propositions={props} T={T} onAssociate={associerClientMatching} />
          </div>
        </div>
      )}

      {showEdit && <FormulaireBien bien={bien} profil={profil} T={T} onSave={() => { setShowEdit(false); charger(); }} onClose={() => setShowEdit(false)}
        onArchive={(archive_le) => { setShowEdit(false); if (archive_le) onRetour(); else charger(); }} />}

      {showProp && (
        <div className="inv-fenetre-fond" style={{ position:"fixed", inset:0, background:"rgba(0,0,0,.5)", display:"flex", alignItems:"center", justifyContent:"center", zIndex:300 }}>
          <div className="inv-fenetre" style={{ background:T.surface, border:`1px solid ${T.border}`, borderRadius:14, padding:"24px 26px", width:"90%", maxWidth:440 }}>
            <div style={{ fontSize:16, fontWeight:800, color:T.text, marginBottom:16 }}>Proposer ce bien à un client</div>
            <div style={{ marginBottom:12 }}>
              <label style={{ fontSize:10, fontWeight:700, color:T.textMuted, textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:5 }}>Client</label>
              <select className="inv-sel" value={newProp.client_id} style={{ width:"100%" }} onChange={e=>setNewProp({...newProp,client_id:e.target.value})}>
                <option value="">Sélectionner un client…</option>
                {clients.map(c=><option key={c.id} value={c.id}>{c.prenom} {c.nom}</option>)}
              </select>
            </div>
            <div style={{ marginBottom:12 }}>
              <label style={{ fontSize:10, fontWeight:700, color:T.textMuted, textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:5 }}>Statut</label>
              <select className="inv-sel" value={newProp.statut} style={{ width:"100%" }} onChange={e=>setNewProp({...newProp,statut:e.target.value})}>
                {STATUTS_PROP.map(s=><option key={s}>{s}</option>)}
              </select>
            </div>
            <div style={{ marginBottom:12 }}>
              <label style={{ fontSize:10, fontWeight:700, color:T.textMuted, textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:5 }}>Commentaire</label>
              <textarea className="inv-textarea" rows={2} value={newProp.commentaire} onChange={e=>setNewProp({...newProp,commentaire:e.target.value})}/>
            </div>
            <div style={{ marginBottom:16 }}>
              <label style={{ fontSize:10, fontWeight:700, color:T.textMuted, textTransform:"uppercase", letterSpacing:1.2, display:"block", marginBottom:5 }}>Lien dossier présenté</label>
              <input className="inv-inp" value={newProp.lien_dossier} style={{ width:"100%", textAlign:"left" }} onChange={e=>setNewProp({...newProp,lien_dossier:e.target.value})} placeholder="https://…"/>
            </div>
            <div style={{ display:"flex", gap:10, justifyContent:"flex-end" }}>
              <button className="inv-btn inv-btn-out" onClick={() => setShowProp(false)}>Annuler</button>
              <button className="inv-btn inv-btn-blue" onClick={ajouterProp} disabled={savingProp||!newProp.client_id}>{savingProp?"…":"Proposer"}</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}


// ─── ADMIN INVEST ─────────────────────────────────────────────────────────────

export default StockBiens;
export { StockBiens, FicheBien, FormulaireBien, FicheVisiteBien, CarteBiens, GEOCODAGE_BIEN };
