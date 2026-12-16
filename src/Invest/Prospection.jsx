import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../supabase";
import { loadDraft, saveDraft, clearDraft, useIsMobile } from "../hooks";
import { Icon } from "../ui";
import { FONT, RADIUS, MARQUE } from "../constants";
import { TuileChiffre, BlocCarte, BandeauAccueil } from "./styleRenovation.jsx";
import {
  EXPLICATIONS_TUILES, valeursTuiles, detailTotalProspects, couleurConseiller, joursDeRetard,
  colonnesPipeline, LARGEUR_COLONNE_TELEPHONE, colonnesAffichees,
} from "./prospectionPresentation.mjs";
import {
  estEnRelance, etapeAffichage, libelleCompteur, libelleStatut, rangTri, statutCible,
  statutPourCompteur, troisiemeRelance, compteurRelance,
} from "./prospectionRelances.mjs";
import { expliquerScore } from "./prospectionScoreExplication.mjs";
import {
  liensContact, TEXTE_SANS_NUMERO, TUILES_TELEPHONE, TEXTE_INDISPONIBLE_COURT, LIBELLES_COURTS_VUES,
  repartirVues, nombreFiltresActifs, libelleBoutonFiltres,
} from "./prospectionTelephone.mjs";
import {
  MOTIFS_PERTE, REPORTS, ajouterJours, dateReport, estActif, fileRemiseAPlat, joursRetardSuite,
  libelleMotifPerte, repartitionMotifsPerte, suiteAJour, validerPerte, validerSuite,
  RESULTATS_FAIT, MESSAGE_TROP_LOIN, dateMaxSuite, depasseHorizon, donneesAvecSuivi, estLongTerme,
  estUnReport, libelleReports, longTermeAEcrire, reportAutorise, reportsSansEchange, validerFait,
  validerLongTerme, validerSuiteEtLongTerme,
  VUE_JOURNEE, vueParDefaut, peutChoisirConseillerJournee, journeeConseiller, propositionsApresAppel, validerAppel, resumeAppel,
  cleConseiller, memeConseiller, etatMiseAJour, texteMiseAJour, miseAJourRepoussee, CLE_MISE_A_JOUR_PLUS_TARD,
  etatBlocageInvest,
} from "./prospectionSuivi.mjs";
import { sourcesPourFiche, validerCreation } from "./prospectionSources.mjs";
import { THEMES_INV, SU, WA, DA, fmtDashboardEur, readNavTarget, useAnnuaireInvest, NAV } from "./_shared";
import { fichesCrmEnProspects, chercherDoublon, messageDoublon } from "./prospectsUnifies.mjs";
import CarteOpportunitesCrm from "./opportunites/CarteOpportunitesCrm";
import { BanniereNotificationsInvest } from "./NotificationsInvest";
import ConsultationUrgence from "./ConsultationUrgence";
import TableauDisciplineCrm from "./TableauDisciplineCrm";
import { VUE_DISCIPLINE, peutVoirTableauDiscipline } from "./disciplineCrm.mjs";
import { rattacherInteretsAuClient } from "./opportunites/carteCrmSupabase";
import { messageRattachement } from "./opportunites/carteCrm";
import { normaliserEmail, normaliserTelephone, motifIlikeExact, trouverParTelephone } from "./crm/rapprochement";
import {
  UserPlus,
  Search,
  Phone,
  Mail,
  MessageCircle,
  MessageSquare,
  Calendar,
  Save,
  Trash2,
  RefreshCw,
  ArrowRight,
  CheckCircle2,
  XCircle,
  Clock,
  Target,
  Euro,
  Users,
  Pencil,
  X,
  GripVertical,
  Copy,
  Flame,
  AlertTriangle,
  Upload,
  CalendarDays,
  ListChecks,
  BarChart3,
  PieChart,
  TrendingUp,
  Bell,
  ExternalLink,
  Eye,
  EyeOff,
  ChevronDown,
  ChevronUp,
  SlidersHorizontal,
  MoreHorizontal,
} from "lucide-react";

/**
 * CRM Prospection — V19.11 historique automatique complet
 *
 * Objectif :
 * - CRM volontairement simple
 * - Statuts en colonnes
 * - Déplacement des prospects par drag & drop
 * - Sauvegarde automatique du statut dans Supabase
 * - Fiche prospect compacte à droite
 * - Filtres rapides : à traiter, en retard, RDV, prospects chauds
 * - Messages commerciaux prêts à copier
 *
 * Tables utilisées :
 * - public.invest_prospects
 * - public.invest_prospect_actions
 */

const STATUTS = [
  { id: "nouveau", label: "Nouveau", icon: UserPlus, color: "#60A5FA", tone: "Lead entrant" },
  { id: "contact", label: "Contact", icon: Phone, color: "#F59E0B", tone: "Premier échange" },
  // Une seule étape « À relancer » : le compteur (1re, 2e, 3e relance) vient de prospectionRelances.mjs.
  { id: "relance", label: "À relancer", icon: RefreshCw, color: "#FB923C", tone: "1re, 2e ou 3e relance" },
  { id: "rdv", label: "RDV", icon: Calendar, color: "#8B5CF6", tone: "Rendez-vous" },
  { id: "proposition", label: "Proposition", icon: Target, color: "#22C55E", tone: "Offre envoyée" },
  { id: "signe", label: "Signé", icon: CheckCircle2, color: SU, tone: "Converti" },
  { id: "perdu", label: "Perdu", icon: XCircle, color: "#64748B", tone: "Sorti du pipe" },
];

const TEXTE_AIDE_IMPORT = "Import accepté : CSV, JSON, TXT, VCF ou liste collée. Champs reconnus : prénom, nom, téléphone, email, source, responsable, objectif, budget, zone, relance, note.";

const OBJECTIFS = [
  "",
  "Créer du patrimoine",
  "Cash-flow",
  "Préparer la retraite",
  "Optimisation fiscale",
  "Achat-revente",
  "Investir à distance",
  "Projet à définir",
];

const BUDGETS_RAPIDES = [
  "",
  "100000",
  "150000",
  "200000",
  "250000",
  "300000",
  "400000",
  "500000",
];

const PROCHAINES_ACTIONS = [
  "",
  "Appeler",
  "Envoyer un message",
  "Programmer un RDV",
  "Envoyer une proposition",
  "Relancer la proposition",
  "Convertir en client",
  "Classer perdu",
];

const EMPTY_FORM = {
  nom: "",
  prenom: "",
  societe: "",
  telephone: "",
  email: "",
  source: "",
  responsable: "",
  statut: "nouveau",
  objectif: "",
  budget_global: "",
  zone_recherche: "",
  prochaine_action: "",
  date_prochaine_action: "",
  prochain_point_etape: "",
  date_prochain_point_etape: "",
  long_terme: false,
  justification_long_terme: "",
  date_rdv: "",
  honoraires_estimes_ht: "",
  commentaire: "",
};

const EMPTY_ACTION = {
  type_action: "note",
  resume: "",
  tache_resume: "",
  tache_collaborateur: "",
  tache_email: "",
  tache_date: "",
  prochaine_action: "",
  date_prochaine_action: "",
};

function auteur(profil) {
  return profil?.email || profil?.nom || profil?.prenom || profil?.role || "Profero";
}

function num(v) {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(String(v).replace(/\s/g, "").replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

function txt(v) {
  return String(v || "").trim();
}

function normalizeSearch(v) {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

// Clé de rapprochement d'un conseiller (sans accents ni majuscules ; variantes
// de Matthieu regroupées) : règle partagée avec l'écran « À mettre à jour »,
// dans le module pur prospectionSuivi.mjs.
function conseillerKey(name) {
  return cleConseiller(name);
}

function conseillerDisplayName(name) {
  const key = conseillerKey(name);

  if (!key) return "";
  if (key === "matthieu-fumoleau") return "Matthieu Fumoleau";

  return txt(name);
}

function dateOnly(v) {
  return v ? String(v).slice(0, 10) : "";
}

function todayIso() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function fmtDate(v) {
  if (!v) return "—";
  try {
    return new Date(v).toLocaleDateString("fr-FR");
  } catch {
    return "—";
  }
}

function isLate(v) {
  return !!v && dateOnly(v) < todayIso();
}

function isTodayOrLate(v) {
  return !!v && dateOnly(v) <= todayIso();
}

function isActiveProspect(p) {
  return !["perdu", "converti", "signe"].includes(p?.statut);
}

function compareActionDate(a, b) {
  const da = a?.date_prochaine_action ? new Date(a.date_prochaine_action).getTime() : Number.MAX_SAFE_INTEGER;
  const db = b?.date_prochaine_action ? new Date(b.date_prochaine_action).getTime() : Number.MAX_SAFE_INTEGER;
  return da - db;
}

function prospectName(p) {
  const full = `${p?.prenom || ""} ${p?.nom || ""}`.trim();
  return full || p?.societe || "Prospect sans nom";
}

function statusOf(statut) {
  if (statut === "converti") return STATUTS.find((s) => s.id === "signe");
  const etape = etapeAffichage(statut);
  return STATUTS.find((s) => s.id === etape) || STATUTS[0];
}

function statusSoftBg(statut) {
  const status = statusOf(statut);
  return `linear-gradient(135deg, ${status.color}1F, rgba(255,255,255,.035))`;
}

function isSignedStatus(statut) {
  return ["signe", "converti"].includes(statut);
}

function isLostStatus(statut) {
  return statut === "perdu";
}

function isRelaunchStatus(statut) {
  return estEnRelance(statut);
}

function moneyValue(p) {
  return Number(p?.ca_potentiel_ht || p?.honoraires_estimes_ht || 0) || 0;
}

function isFluidifySource(source) {
  return String(source || "").toLowerCase().includes("fluidify");
}

function fluidifyData(p = {}) {
  const root = p?.donnees || {};
  const data = root.fluidify || root.Fluidify || {};

  return {
    icp: data.icp || "",
    linkedin: data.linkedin || data.profil_linkedin || data.profilLinkedin || "",
    date_lancement_campagne: data.date_lancement_campagne || data.dateLancementCampagne || "",
    statut_conversation: data.statut_conversation || data.statutConversation || "",
    type_reponse: data.type_reponse || data.typeReponse || "",
    lien_conversation_lemlist: data.lien_conversation_lemlist || data.lienConversationLemlist || "",
    funnel: data.funnel || "",
    commentaires: data.commentaires || "",
    imported_at: data.imported_at || "",
    payload_original: data.payload_original || null,
  };
}

function hasFluidifyData(p = {}) {
  const data = fluidifyData(p);
  return isFluidifySource(p.source) || Object.values(data).some(Boolean);
}

function fmtDateTimeMaybe(value) {
  if (!value) return "—";
  try {
    return new Date(value).toLocaleString("fr-FR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(value);
  }
}

function containsPositiveIntent(text = "") {
  const value = String(text || "").toLowerCase();
  return [
    "interested",
    "intéress",
    "interess",
    "rdv",
    "rendez",
    "ok pour",
    "partant",
    "souhaite",
    "demande",
    "rappeler",
    "call",
    "meeting",
    "échange",
    "echange",
  ].some((word) => value.includes(word));
}

function transformationScoreDetail(p = {}) {
  if (p.statut === "perdu") {
    return {
      score: 0,
      label: "Perdu",
      color: DA,
      reasons: ["Prospect classé perdu."],
      penalties: [],
      breakdown: { intention: 0, avancement: 0, qualification: 0, suivi: 0 },
    };
  }

  if (p.statut === "signe" || p.statut === "converti") {
    return {
      score: 100,
      label: "Signé",
      color: SU,
      reasons: ["Prospect transformé en client."],
      penalties: [],
      breakdown: { intention: 35, avancement: 25, qualification: 25, suivi: 15 },
    };
  }

  const data = fluidifyData(p);
  const reasons = [];
  const penalties = [];

  let intention = 0;
  const funnel = String(data.funnel || "").toLowerCase();
  const conversation = String(data.statut_conversation || "").toLowerCase();
  const typeReponse = String(data.type_reponse || "");
  const commentaires = String(data.commentaires || p.commentaire || "");
  const objectif = String(p.objectif || data.icp || "");

  if (p.date_rdv || funnel.includes("rdv")) {
    intention = 35;
    reasons.push("RDV identifié ou déjà calé.");
  } else if (funnel.includes("interested") || containsPositiveIntent(typeReponse) || containsPositiveIntent(commentaires)) {
    intention = 25;
    reasons.push("Signal d’intérêt positif détecté.");
  } else if (objectif.length > 12 || typeReponse.length > 12) {
    intention = 20;
    reasons.push("Besoin ou réponse exploitable identifié.");
  } else if (conversation || funnel) {
    intention = 10;
    reasons.push("Conversation engagée mais intention encore faible.");
  }

  let avancement = 0;
  switch (p.statut) {
    case "proposition":
      avancement = 25;
      reasons.push("Proposition envoyée.");
      break;
    case "rdv":
      avancement = 20;
      reasons.push("Prospect passé en étape RDV.");
      break;
    case "contact":
      avancement = 10;
      reasons.push("Premier contact engagé.");
      break;
    case "relance":
      avancement = 8;
      reasons.push("Prospect en 1re relance.");
      break;
    case "relance_1":
      avancement = 6;
      reasons.push("Prospect en 2e relance.");
      break;
    case "relance_2":
      avancement = 3;
      reasons.push("Prospect en 3e relance : probabilité plus faible.");
      break;
    case "nouveau":
    default:
      avancement = 5;
      reasons.push("Lead entrant à traiter.");
      break;
  }

  let qualification = 0;
  if (p.telephone || p.email) {
    qualification += 5;
    reasons.push("Coordonnées exploitables.");
  } else {
    penalties.push("Aucun téléphone ou email renseigné.");
  }

  if (p.objectif || data.icp) {
    qualification += 5;
    reasons.push("Objectif ou ICP renseigné.");
  }

  if (Number(p.budget_global || 0) > 0) {
    qualification += 7;
    reasons.push("Budget renseigné.");
  }

  if (p.zone_recherche) {
    qualification += 4;
    reasons.push("Zone géographique renseignée.");
  }

  if (data.icp) {
    qualification += 4;
    reasons.push("Profil investisseur / ICP Fluidify disponible.");
  }

  let suivi = 0;
  const actionDate = dateOnly(p.date_prochaine_action);
  const rdvDate = dateOnly(p.date_rdv);
  const today = todayIso();
  const next14 = addDays(14);

  if (rdvDate && rdvDate >= today && rdvDate <= next14) {
    suivi += 15;
    reasons.push("RDV prévu prochainement.");
  } else if (rdvDate) {
    suivi += 10;
    reasons.push("RDV renseigné.");
  } else if (actionDate && actionDate >= today) {
    suivi += 8;
    reasons.push("Prochaine action planifiée.");
  }

  let penalty = 0;

  if (isLate(p.date_prochaine_action)) {
    penalty -= 10;
    penalties.push("Action de relance en retard.");
  }

  if (isActiveProspect(p) && !p.date_prochaine_action && !p.date_rdv) {
    penalty -= 10;
    penalties.push("Aucune prochaine action planifiée.");
  }

  if (troisiemeRelance(p.statut) && !p.date_rdv) {
    penalty -= 10;
    penalties.push("3e relance sans RDV : probabilité de transformation réduite.");
  }

  if (!p.telephone && !p.email) {
    penalty -= 8;
    penalties.push("Prospect difficilement joignable.");
  }

  const rawScore = intention + avancement + qualification + suivi + penalty;
  const score = Math.max(0, Math.min(100, Math.round(rawScore)));

  let label = "Froid";
  let color = "#60A5FA";

  if (score >= 70) {
    label = "Chaud";
    color = "#EF4444";
  } else if (score >= 40) {
    label = "Tiède";
    color = WA;
  }

  return {
    score,
    label,
    color,
    reasons: reasons.slice(0, 7),
    penalties,
    breakdown: {
      intention,
      avancement,
      qualification,
      suivi,
      penalty,
    },
  };
}

function priorityScore(p) {
  return transformationScoreDetail(p).score;
}

function temperature(p) {
  const detail = transformationScoreDetail(p);
  const explication = expliquerScore(detail);
  return {
    phrase: explication.phrase,
    pesePlus: explication.pesePlus,
    label: detail.label,
    color: detail.color,
    score: detail.score,
    reasons: detail.reasons,
    penalties: detail.penalties,
    breakdown: detail.breakdown,
  };
}

function prospectToForm(p) {
  if (!p) return { ...EMPTY_FORM };

  return {
    nom: p.nom || "",
    prenom: p.prenom || "",
    societe: p.societe || "",
    telephone: p.telephone || "",
    email: p.email || "",
    source: p.source || "",
    responsable: p.responsable || "",
    statut: p.statut || "nouveau",
    objectif: p.objectif || "",
    budget_global: p.budget_global ?? "",
    zone_recherche: p.zone_recherche || "",
    prochaine_action: p.prochaine_action || "",
    date_prochaine_action: dateOnly(p.date_prochaine_action),
    prochain_point_etape: p.donnees?.suivi?.prochain_point_etape || p.donnees?.prochain_point_etape || "",
    date_prochain_point_etape: dateOnly(p.donnees?.suivi?.date_prochain_point_etape || p.donnees?.date_prochain_point_etape),
    long_terme: estLongTerme(p.donnees),
    justification_long_terme: p.donnees?.suivi?.long_terme?.justification || "",
    date_rdv: dateOnly(p.date_rdv),
    honoraires_estimes_ht: p.honoraires_estimes_ht ?? p.ca_potentiel_ht ?? "",
    commentaire: p.commentaire || "",
    donnees: p.donnees || {},
  };
}

function formToPayload(form, profil, isNew = false) {
  const honoraires = num(form.honoraires_estimes_ht);

  const payload = {
    nom: txt(form.nom),
    prenom: txt(form.prenom),
    societe: txt(form.societe),
    telephone: txt(form.telephone),
    email: txt(form.email),
    source: txt(form.source),
    responsable: txt(form.responsable),
    statut: txt(form.statut) || "nouveau",
    objectif: txt(form.objectif),
    budget_global: num(form.budget_global),
    zone_recherche: txt(form.zone_recherche),
    prochaine_action: txt(form.prochaine_action),
    date_prochaine_action: form.date_prochaine_action || null,
    date_rdv: form.date_rdv || null,
    honoraires_estimes_ht: honoraires,
    ca_potentiel_ht: honoraires,
    commentaire: txt(form.commentaire),
    donnees: {
      ...(form.donnees || {}),
      suivi: {
        ...((form.donnees || {}).suivi || {}),
        prochain_point_etape: txt(form.prochain_point_etape),
        date_prochain_point_etape: form.date_prochain_point_etape || null,
      },
    },
    updated_by: auteur(profil),
    is_deleted: false,
  };

  if (isNew) payload.created_by = auteur(profil);

  return payload;
}

function messageRelance(p) {
  const prenom = p?.prenom || "";
  return `Bonjour ${prenom},\n\nJe me permets de revenir vers vous concernant votre projet d'investissement immobilier.\n\nAvez-vous toujours le souhait d'avancer sur ce sujet ?\n\nJe reste disponible pour échanger et vous accompagner dans la structuration du projet.\n\nBien cordialement,\nProfero Invest`;
}

function messageConfirmationRdv(p) {
  const prenom = p?.prenom || "";
  const rdv = p?.date_rdv ? fmtDate(p.date_rdv) : "la date convenue";
  return `Bonjour ${prenom},\n\nJe vous confirme notre rendez-vous prévu le ${rdv} concernant votre projet d'investissement immobilier.\n\nL'objectif sera de faire le point sur votre situation, vos objectifs, votre budget et la meilleure stratégie à mettre en place.\n\nBien cordialement,\nProfero Invest`;
}

function messageProposition(p) {
  const prenom = p?.prenom || "";
  return `Bonjour ${prenom},\n\nSuite à nos échanges, je vous confirme que votre projet semble cohérent avec l'accompagnement Profero Invest.\n\nNous pouvons vous accompagner sur la stratégie, la recherche du bien, l'analyse de rentabilité, la négociation, le financement et le suivi du projet.\n\nJe reste disponible pour vous présenter la proposition d'accompagnement.\n\nBien cordialement,\nProfero Invest`;
}

function stripAccents(v) {
  return String(v || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function normalizeImportKey(k) {
  const key = stripAccents(k)
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const aliases = {
    prenom: "prenom",
    first_name: "prenom",
    firstname: "prenom",
    nom: "nom",
    last_name: "nom",
    lastname: "nom",
    name: "nom",
    full_name: "nom_complet",
    nom_complet: "nom_complet",
    prospect: "nom_complet",
    societe: "societe",
    entreprise: "societe",
    telephone: "telephone",
    tel: "telephone",
    phone: "telephone",
    mobile: "telephone",
    email: "email",
    mail: "email",
    source: "source",
    origine: "source",
    responsable: "responsable",
    commercial: "responsable",
    objectif: "objectif",
    projet: "objectif",
    budget: "budget_global",
    budget_global: "budget_global",
    zone: "zone_recherche",
    ville: "zone_recherche",
    secteur: "zone_recherche",
    zone_recherche: "zone_recherche",
    prochaine_action: "prochaine_action",
    action: "prochaine_action",
    relance: "date_prochaine_action",
    date_relance: "date_prochaine_action",
    date_prochaine_action: "date_prochaine_action",
    rdv: "date_rdv",
    date_rdv: "date_rdv",
    rendez_vous: "date_rdv",
    honoraires: "honoraires_estimes_ht",
    honoraires_ht: "honoraires_estimes_ht",
    honoraires_estimes_ht: "honoraires_estimes_ht",
    commentaire: "commentaire",
    note: "commentaire",
    notes: "commentaire",
    statut: "statut",
  };

  return aliases[key] || key;
}

function parseCSVLine(line, delimiter) {
  const out = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    const next = line[i + 1];

    if (ch === '"' && inQuotes && next === '"') {
      cur += '"';
      i += 1;
      continue;
    }

    if (ch === '"') {
      inQuotes = !inQuotes;
      continue;
    }

    if (ch === delimiter && !inQuotes) {
      out.push(cur.trim());
      cur = "";
      continue;
    }

    cur += ch;
  }

  out.push(cur.trim());
  return out;
}

function normalizeImportedRow(row) {
  const normalized = {};

  Object.entries(row || {}).forEach(([key, value]) => {
    const cleanKey = normalizeImportKey(key);
    const cleanValue = typeof value === "string" ? value.trim() : value;

    if (cleanValue !== undefined && cleanValue !== null && String(cleanValue).trim() !== "") {
      normalized[cleanKey] = cleanValue;
    }
  });

  if (normalized.nom_complet && !normalized.nom && !normalized.prenom) {
    const parts = String(normalized.nom_complet).trim().split(/\s+/);
    normalized.prenom = parts.shift() || "";
    normalized.nom = parts.join(" ");
  }

  if (!normalized.nom && !normalized.prenom && normalized.email) {
    normalized.nom = String(normalized.email).split("@")[0];
  }

  if (!normalized.nom && !normalized.prenom && normalized.telephone) {
    normalized.nom = "Prospect importé";
  }

  if (normalized.statut) {
    const status = stripAccents(normalized.statut).toLowerCase();
    if (status.includes("relance") && (status.includes("2") || status.includes("deux"))) normalized.statut = "relance_2";
    else if (status.includes("relance") && (status.includes("1") || status.includes("une") || status.includes("premiere"))) normalized.statut = "relance_1";
    else if (status.includes("relance")) normalized.statut = "relance";
    else if (status.includes("contact")) normalized.statut = "contact";
    else if (status.includes("rdv") || status.includes("rendez")) normalized.statut = "rdv";
    else if (status.includes("proposition")) normalized.statut = "proposition";
    else if (status.includes("sign")) normalized.statut = "signe";
    else if (status.includes("perdu")) normalized.statut = "perdu";
    else normalized.statut = "nouveau";
  }

  return normalized;
}

function parseCSV(content) {
  const lines = String(content || "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) return [];

  const firstLine = lines[0];
  const delimiter = (firstLine.match(/;/g) || []).length >= (firstLine.match(/,/g) || []).length ? ";" : ",";
  const headers = parseCSVLine(firstLine, delimiter).map(normalizeImportKey);

  return lines.slice(1)
    .map((line) => {
      const values = parseCSVLine(line, delimiter);
      const row = {};
      headers.forEach((h, i) => {
        row[h] = values[i] || "";
      });
      return normalizeImportedRow(row);
    })
    .filter((p) => p.nom || p.prenom || p.societe || p.email || p.telephone);
}

function extractLabeledValue(content, labels) {
  for (const label of labels) {
    const rx = new RegExp(`(?:^|\\n)\\s*${label}\\s*[:\\-]\\s*(.+)`, "i");
    const match = String(content || "").match(rx);
    if (match?.[1]) return match[1].split(/\n/)[0].trim();
  }
  return "";
}

function parseTextProspect(content) {
  const raw = String(content || "");
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  const email = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "";
  const telephone = raw.match(/(?:\+33|0033|0)[\d\s.\-()]{8,}/)?.[0] || "";

  const explicitPrenom = extractLabeledValue(raw, ["prenom", "prénom", "first name"]);
  const explicitNom = extractLabeledValue(raw, ["nom", "name", "last name"]);
  const explicitFullName = extractLabeledValue(raw, ["prospect", "client", "nom complet"]);

  let prenom = explicitPrenom;
  let nom = explicitNom;

  if (!prenom && !nom) {
    const nameLine = explicitFullName || lines.find((line) => {
      const l = stripAccents(line).toLowerCase();
      return !l.includes("@")
        && !l.includes("tel")
        && !l.includes("mail")
        && !l.includes("budget")
        && !l.includes("source")
        && !l.includes("objectif")
        && !l.includes("zone")
        && !l.includes("note")
        && !/^begin:vcard/i.test(l)
        && !/^version:/i.test(l)
        && !/^fn:/i.test(l)
        && line.length <= 80;
    }) || "";

    const cleaned = nameLine.replace(/^(nom|prospect|client)\s*[:\-]\s*/i, "").trim();
    const parts = cleaned.split(/\s+/).filter(Boolean);
    prenom = parts.shift() || "";
    nom = parts.join(" ");
  }

  const prospect = normalizeImportedRow({
    prenom,
    nom,
    telephone,
    email,
    source: extractLabeledValue(raw, ["source", "origine"]),
    responsable: extractLabeledValue(raw, ["responsable", "commercial"]),
    objectif: extractLabeledValue(raw, ["objectif", "projet"]),
    budget_global: extractLabeledValue(raw, ["budget", "budget global"]),
    zone_recherche: extractLabeledValue(raw, ["zone", "ville", "secteur"]),
    prochaine_action: extractLabeledValue(raw, ["prochaine action", "action"]),
    date_prochaine_action: extractLabeledValue(raw, ["date relance", "relance"]),
    date_rdv: extractLabeledValue(raw, ["rdv", "date rdv", "rendez-vous"]),
    honoraires_estimes_ht: extractLabeledValue(raw, ["honoraires", "honoraires ht"]),
    commentaire: extractLabeledValue(raw, ["note", "commentaire"]) || raw.slice(0, 1200),
  });

  return prospect.nom || prospect.prenom || prospect.email || prospect.telephone ? [prospect] : [];
}

function parseVCard(content) {
  const cards = String(content || "")
    .split(/BEGIN:VCARD/i)
    .map((c) => c.trim())
    .filter(Boolean);

  const prospects = cards.map((card) => {
    const fn = card.match(/^FN:(.+)$/im)?.[1]?.trim() || "";
    const email = card.match(/^EMAIL[^:]*:(.+)$/im)?.[1]?.trim() || "";
    const telephone = card.match(/^TEL[^:]*:(.+)$/im)?.[1]?.trim() || "";

    const parts = fn.split(/\s+/).filter(Boolean);
    const prenom = parts.shift() || "";
    const nom = parts.join(" ");

    return normalizeImportedRow({
      prenom,
      nom,
      email,
      telephone,
      source: "Import contact",
      prochaine_action: "Appeler",
    });
  });

  return prospects.filter((p) => p.nom || p.prenom || p.email || p.telephone);
}

function parseImportedProspects(content, fileName = "") {
  const lower = String(fileName || "").toLowerCase();
  const raw = String(content || "").trim();

  if (!raw) return [];

  if (lower.endsWith(".vcf") || raw.includes("BEGIN:VCARD")) {
    const vcards = parseVCard(raw);
    if (vcards.length) return vcards;
  }

  if (lower.endsWith(".json") || raw.startsWith("{") || raw.startsWith("[")) {
    const parsed = JSON.parse(raw);
    const arr = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed.prospects)
        ? parsed.prospects
        : Array.isArray(parsed.data)
          ? parsed.data
          : [parsed];

    return arr
      .map(normalizeImportedRow)
      .filter((p) => p.nom || p.prenom || p.societe || p.email || p.telephone);
  }

  if (lower.endsWith(".csv") || raw.split(/\r?\n/)[0]?.includes(";") || raw.split(/\r?\n/)[0]?.includes(",")) {
    const csv = parseCSV(raw);
    if (csv.length) return csv;
  }

  return parseTextProspect(raw);
}

function looksLikeHeaderLine(line) {
  const normalized = stripAccents(line || "").toLowerCase();
  const headerWords = [
    "prenom",
    "nom",
    "telephone",
    "email",
    "source",
    "responsable",
    "objectif",
    "budget",
    "zone",
    "note",
  ];

  return headerWords.filter((w) => normalized.includes(w)).length >= 2;
}

function splitName(fullName) {
  const cleaned = String(fullName || "")
    .replace(/^(prospect|client|nom)\s*[:\-]\s*/i, "")
    .trim();

  if (!cleaned) return { prenom: "", nom: "" };

  const parts = cleaned.split(/\s+/).filter(Boolean);

  if (parts.length === 1) {
    return { prenom: "", nom: parts[0] };
  }

  const prenom = parts.shift() || "";
  return { prenom, nom: parts.join(" ") };
}

function parseDirectProspectLine(line) {
  const raw = String(line || "").trim();
  if (!raw) return null;

  const delimiter = raw.includes(";")
    ? ";"
    : raw.includes("\t")
      ? "\t"
      : (raw.match(/,/g) || []).length >= 2
        ? ","
        : null;

  if (!delimiter) {
    const parsed = parseTextProspect(raw)[0];
    return parsed || null;
  }

  const cells = parseCSVLine(raw, delimiter).map((c) => String(c || "").trim());
  const [nameCell = "", telCell = "", emailCell = "", sourceCell = "", objectifCell = "", budgetCell = "", zoneCell = "", ...rest] = cells;

  const emailFromLine = raw.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0] || "";
  const phoneFromLine = raw.match(/(?:\+33|0033|0)[\d\s.\-()]{8,}/)?.[0] || "";

  const name = splitName(nameCell);
  const email = emailCell.includes("@") ? emailCell : emailFromLine;
  const telephone = telCell || phoneFromLine;

  return normalizeImportedRow({
    prenom: name.prenom,
    nom: name.nom,
    telephone,
    email,
    source: sourceCell,
    objectif: objectifCell,
    budget_global: budgetCell,
    zone_recherche: zoneCell,
    commentaire: rest.filter(Boolean).join(" - "),
  });
}

function parsePastedProspectList(content) {
  const raw = String(content || "").trim();
  if (!raw) return [];

  const firstLine = raw.split(/\r?\n/).find((l) => l.trim()) || "";

  if (
    raw.startsWith("{") ||
    raw.startsWith("[") ||
    raw.includes("BEGIN:VCARD") ||
    looksLikeHeaderLine(firstLine)
  ) {
    const parsed = parseImportedProspects(raw, looksLikeHeaderLine(firstLine) ? "prospects.csv" : "prospects.txt");
    if (parsed.length) return parsed;
  }

  const blocks = raw
    .split(/\n\s*\n/g)
    .map((b) => b.trim())
    .filter(Boolean);

  if (blocks.length > 1) {
    const blockProspects = blocks
      .map((block) => parseTextProspect(block)[0])
      .filter(Boolean)
      .map(normalizeImportedRow);

    if (blockProspects.length) return blockProspects;
  }

  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean)
    .map(parseDirectProspectLine)
    .filter(Boolean)
    .map(normalizeImportedRow)
    .filter((p) => p.nom || p.prenom || p.societe || p.email || p.telephone);
}


const NEW_PROSPECT_NOTIFICATION_EMAIL = "matthieu.fumoleau@groupe-profero.com";

// Ce que perd la conversion quand la base refuse une colonne.
//
// `clientPayloads` tente quatre charges utiles de moins en moins riches, parce
// que le schéma de invest_clients n'est pas versionné dans le dépôt et que le
// code ne peut donc pas savoir quelles colonnes existent. Tant que ce n'est
// pas corrigé côté base, l'index du niveau retenu dit exactement ce qui a été
// abandonné — l'utilisateur peut le ressaisir, au lieu de découvrir des mois
// plus tard une fiche client sans budget ni source.
const CHAMPS_PERDUS_PAR_NIVEAU = {
  1: "l'étape, le statut, la date de signature, la stratégie et les notes",
  2: "la source, le budget, l'étape, le statut, la stratégie et les notes",
  3: "le téléphone, l'email, la source, le budget et toutes les notes",
};


function monthKey(dateValue) {
  const d = dateValue ? new Date(dateValue) : new Date();
  if (Number.isNaN(d.getTime())) return "Non daté";
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function monthLabel(key) {
  if (!key || key === "Non daté") return "Non daté";
  const [year, month] = key.split("-");
  const d = new Date(Number(year), Number(month) - 1, 1);
  return d.toLocaleDateString("fr-FR", { month: "short", year: "2-digit" });
}

function groupCount(items, getKey, fallback = "Non renseigné") {
  const map = new Map();
  (items || []).forEach((item) => {
    const key = String(getKey(item) || fallback).trim() || fallback;
    map.set(key, (map.get(key) || 0) + 1);
  });
  return Array.from(map.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

function groupSum(items, getKey, getValue, fallback = "Non renseigné") {
  const map = new Map();
  (items || []).forEach((item) => {
    const key = String(getKey(item) || fallback).trim() || fallback;
    const value = Number(getValue(item) || 0) || 0;
    map.set(key, (map.get(key) || 0) + value);
  });
  return Array.from(map.entries())
    .map(([label, value]) => ({ label, value }))
    .sort((a, b) => b.value - a.value);
}

function ChartBar({ label, value, max, color, T, valueLabel }) {
  const pct = max > 0 ? Math.max(4, Math.min(100, (value / max) * 100)) : 0;

  return (
    <div style={{ marginBottom: 9 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
        <div
          style={{
            color: T.textSub,
            fontSize: 11.5,
            fontWeight: 800,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {label}
        </div>
        <div style={{ color: T.text, fontSize: 11.5, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>
          {valueLabel || value}
        </div>
      </div>
      <div style={{ height: 8, borderRadius: 999, background: "rgba(148,163,184,.16)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: color || T.accent }} />
      </div>
    </div>
  );
}

function MiniBarChart({ title, subtitle, icon, color, data, T, money = false }) {
  const IconChart = icon;
  const max = Math.max(1, ...data.map((d) => Number(d.value || 0)));

  return (
    <div className="inv-card" style={{ padding: 12, minHeight: 230 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
        <div>
          <div style={{ color: T.text, fontSize: 14, fontWeight: 900, display: "flex", alignItems: "center", gap: 7 }}>
            <Icon as={IconChart} size={15} />
            {title}
          </div>
          <div style={{ color: T.textMuted, fontSize: 11, marginTop: 3 }}>{subtitle}</div>
        </div>
      </div>

      {data.length === 0 ? (
        <div style={{ color: T.textMuted, fontSize: 12, border: `1px dashed ${T.border}`, borderRadius: RADIUS.md, padding: 16, textAlign: "center" }}>
          Pas encore assez de données
        </div>
      ) : (
        data.slice(0, 8).map((row) => (
          <ChartBar
            key={row.label}
            label={row.label}
            value={row.value}
            max={max}
            color={color}
            T={T}
            valueLabel={money ? fmtDashboardEur(row.value) : String(row.value)}
          />
        ))
      )}
    </div>
  );
}

function FunnelStep({ label, count, total, color, T }) {
  const pct = total > 0 ? Math.round((count / total) * 100) : 0;

  return (
    <div style={{ border: `1px solid ${T.border}`, background: T.cardHover, borderRadius: RADIUS.md, padding: 10 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 8 }}>
        <div style={{ color: T.text, fontSize: 12, fontWeight: 900 }}>{label}</div>
        <div style={{ color, fontSize: 12, fontWeight: 900, fontVariantNumeric: "tabular-nums" }}>{count}</div>
      </div>
      <div style={{ height: 7, borderRadius: 999, background: "rgba(148,163,184,.16)", overflow: "hidden", marginBottom: 6 }}>
        <div style={{ width: `${Math.max(4, pct)}%`, height: "100%", background: color, borderRadius: 999 }} />
      </div>
      <div style={{ color: T.textMuted, fontSize: 10.5 }}>{pct}% du total</div>
    </div>
  );
}

function AnalysisStatCard({ icon, label, value, helper, color, T }) {
  const IconStat = icon;
  return (
    <div
      className="inv-card"
      style={{
        padding: 14,
        background: `linear-gradient(135deg, ${color || T.accent}14, rgba(255,255,255,.035))`,
        border: `1px solid ${color || T.accent}2E`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
        <div>
          <div style={{ color: T.textMuted, fontSize: 10.5, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".08em" }}>{label}</div>
          <div style={{ color: T.text, fontSize: 24, fontWeight: 950, marginTop: 5, lineHeight: 1 }}>{value}</div>
          {helper ? <div style={{ color: T.textMuted, fontSize: 11, marginTop: 6 }}>{helper}</div> : null}
        </div>
        <div
          style={{
            width: 38,
            height: 38,
            borderRadius: 14,
            display: "grid",
            placeItems: "center",
            background: `${color || T.accent}1C`,
            border: `1px solid ${color || T.accent}42`,
            color: color || T.accent,
            flexShrink: 0,
          }}
        >
          <Icon as={IconStat} size={18} />
        </div>
      </div>
    </div>
  );
}

function AdvancedBarRow({ label, value, max, color, T, helper, valueLabel }) {
  const pct = max > 0 ? Math.max(3, Math.min(100, (Number(value || 0) / max) * 100)) : 0;

  return (
    <div style={{ marginBottom: 11 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 5, alignItems: "baseline" }}>
        <div style={{ minWidth: 0 }}>
          <div
            style={{
              color: T.textSub,
              fontSize: 11.5,
              fontWeight: 900,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {label}
          </div>
          {helper ? <div style={{ color: T.textMuted, fontSize: 10, marginTop: 1 }}>{helper}</div> : null}
        </div>
        <div style={{ color: T.text, fontSize: 11.5, fontWeight: 950, fontVariantNumeric: "tabular-nums", flexShrink: 0 }}>{valueLabel || value}</div>
      </div>
      <div style={{ height: 9, borderRadius: 999, background: "rgba(148,163,184,.15)", overflow: "hidden" }}>
        <div style={{ width: `${pct}%`, height: "100%", borderRadius: 999, background: color || T.accent }} />
      </div>
    </div>
  );
}

function AdvancedBarCard({ title, subtitle, icon, color, data, T, money = false, valueSuffix = "" }) {
  const IconChart = icon;
  const max = Math.max(1, ...data.map((d) => Number(d.value || 0)));

  return (
    <div className="inv-card" style={{ padding: 14, minHeight: 280 }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 8, marginBottom: 13 }}>
        <div>
          <div style={{ color: T.text, fontSize: 14, fontWeight: 950, display: "flex", alignItems: "center", gap: 7 }}>
            <Icon as={IconChart} size={15} />
            {title}
          </div>
          <div style={{ color: T.textMuted, fontSize: 11, marginTop: 3 }}>{subtitle}</div>
        </div>
      </div>

      {data.length === 0 ? (
        <div style={{ color: T.textMuted, fontSize: 12, border: `1px dashed ${T.border}`, borderRadius: 14, padding: 20, textAlign: "center" }}>
          Pas encore assez de données
        </div>
      ) : (
        data.slice(0, 9).map((row) => (
          <AdvancedBarRow
            key={row.label}
            label={row.label}
            value={row.value}
            max={max}
            color={row.color || color}
            T={T}
            helper={row.helper}
            valueLabel={money ? fmtDashboardEur(row.value) : `${row.value}${valueSuffix}`}
          />
        ))
      )}
    </div>
  );
}

function ConversionSourceCard({ data, T }) {
  const max = Math.max(1, ...data.map((d) => d.total));

  return (
    <div className="inv-card" style={{ padding: 14, minHeight: 300 }}>
      <div style={{ color: T.text, fontSize: 14, fontWeight: 950, display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
        <Icon as={PieChart} size={15} />
        Conversion par source
      </div>
      <div style={{ color: T.textMuted, fontSize: 11, marginBottom: 14 }}>
        Volume, signés et taux de conversion par canal d'acquisition
      </div>

      {data.length === 0 ? (
        <div style={{ color: T.textMuted, fontSize: 12, border: `1px dashed ${T.border}`, borderRadius: 14, padding: 20, textAlign: "center" }}>
          Pas encore de source renseignée
        </div>
      ) : (
        data.slice(0, 8).map((row) => {
          const pct = max > 0 ? Math.max(4, (row.total / max) * 100) : 0;
          return (
            <div key={row.label} style={{ marginBottom: 13 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 5 }}>
                <div style={{ color: T.textSub, fontSize: 11.5, fontWeight: 900 }}>{row.label}</div>
                <div style={{ color: T.text, fontSize: 11.5, fontWeight: 950, fontVariantNumeric: "tabular-nums" }}>
                  {row.signed}/{row.total} · {row.rate}%
                </div>
              </div>
              <div style={{ height: 9, borderRadius: 999, background: "rgba(148,163,184,.15)", overflow: "hidden", position: "relative" }}>
                <div style={{ position: "absolute", inset: 0, width: `${pct}%`, background: "rgba(96,165,250,.45)", borderRadius: 999 }} />
                <div style={{ position: "absolute", inset: 0, width: `${Math.min(100, (pct * row.rate) / 100)}%`, background: SU, borderRadius: 999 }} />
              </div>
              <div style={{ color: T.textMuted, fontSize: 10, marginTop: 3 }}>
                RDV : {row.rdv} · Proposition : {row.proposal} · CA signé : {fmtDashboardEur(row.signedCa)}
              </div>
            </div>
          );
        })
      )}
    </div>
  );
}

function MiniTrendCard({ data, T }) {
  const max = Math.max(1, ...data.flatMap((d) => [d.created, d.signed]));

  return (
    <div className="inv-card" style={{ padding: 14, minHeight: 300 }}>
      <div style={{ color: T.text, fontSize: 14, fontWeight: 950, display: "flex", alignItems: "center", gap: 7, marginBottom: 4 }}>
        <Icon as={TrendingUp} size={15} />
        Évolution mensuelle
      </div>
      <div style={{ color: T.textMuted, fontSize: 11, marginBottom: 14 }}>
        Prospects entrants et signatures par mois
      </div>

      <div style={{ display: "grid", gridTemplateColumns: `repeat(${Math.max(1, data.length)}, minmax(34px, 1fr))`, gap: 8, alignItems: "end", height: 170 }}>
        {data.map((row) => (
          <div key={row.label} style={{ height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 6 }}>
            <div style={{ height: "130px", display: "flex", alignItems: "end", justifyContent: "center", gap: 4, width: "100%" }}>
              <div
                title={`Entrants : ${row.created}`}
                style={{
                  width: "38%",
                  height: `${Math.max(3, (row.created / max) * 100)}%`,
                  borderRadius: "9px 9px 3px 3px",
                  background: "#60A5FA",
                  opacity: .9,
                }}
              />
              <div
                title={`Signés : ${row.signed}`}
                style={{
                  width: "38%",
                  height: `${Math.max(3, (row.signed / max) * 100)}%`,
                  borderRadius: "9px 9px 3px 3px",
                  background: SU,
                  opacity: .95,
                }}
              />
            </div>
            <div style={{ color: T.textMuted, fontSize: 10, textAlign: "center", minHeight: 24 }}>{row.label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", gap: 12, marginTop: 10, color: T.textMuted, fontSize: 11 }}>
        <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 3, background: "#60A5FA", marginRight: 5 }} />Entrants</span>
        <span><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 3, background: SU, marginRight: 5 }} />Signés</span>
      </div>
    </div>
  );
}

function FluidifyFocusCard({ prospects, T }) {
  const fluidify = prospects.filter((p) => isFluidifySource(p.source));
  const total = fluidify.length;
  const contacted = fluidify.filter((p) => ["contact", "relance", "relance_1", "relance_2", "rdv", "proposition", "signe", "converti"].includes(p.statut)).length;
  const relaunch = fluidify.filter((p) => isRelaunchStatus(p.statut)).length;
  const rdv = fluidify.filter((p) => p.statut === "rdv" || p.date_rdv || ["proposition", "signe", "converti"].includes(p.statut)).length;
  const proposal = fluidify.filter((p) => ["proposition", "signe", "converti"].includes(p.statut)).length;
  const signed = fluidify.filter((p) => isSignedStatus(p.statut)).length;
  const signedCa = fluidify.filter((p) => isSignedStatus(p.statut)).reduce((s, p) => s + moneyValue(p), 0);
  const potential = fluidify.reduce((s, p) => s + moneyValue(p), 0);
  const withLinkedIn = fluidify.filter((p) => Boolean(fluidifyData(p).linkedin)).length;
  const withLemlist = fluidify.filter((p) => Boolean(fluidifyData(p).lien_conversation_lemlist)).length;
  const withConversationStatus = fluidify.filter((p) => Boolean(fluidifyData(p).statut_conversation)).length;

  const funnelRows = groupCount(fluidify, (p) => fluidifyData(p).funnel || "Non renseigné").slice(0, 5);
  const conversationRows = groupCount(fluidify, (p) => fluidifyData(p).statut_conversation || "Non renseigné").slice(0, 5);

  const steps = [
    { label: "Leads", value: total, color: "#60A5FA" },
    { label: "Contactés", value: contacted, color: "#F59E0B" },
    { label: "Relances", value: relaunch, color: "#F97316" },
    { label: "RDV", value: rdv, color: "#8B5CF6" },
    { label: "Propositions", value: proposal, color: "#22C55E" },
    { label: "Signés", value: signed, color: SU },
  ];

  const max = Math.max(1, ...steps.map((s) => s.value));
  const rate = total > 0 ? Math.round((signed / total) * 100) : 0;

  return (
    <div className="inv-card" style={{ padding: 14, minHeight: 300, background: "linear-gradient(135deg, rgba(201,163,74,.13), rgba(255,255,255,.035))" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, marginBottom: 12 }}>
        <div>
          <div style={{ color: T.text, fontSize: 14, fontWeight: 950, display: "flex", alignItems: "center", gap: 7 }}>
            <Icon as={Target} size={15} />
            Focus Fluidify
          </div>
          <div style={{ color: T.textMuted, fontSize: 11, marginTop: 3 }}>Lecture dédiée des leads entrants Fluidify</div>
        </div>
        <Badge color={T.accent} T={T}>{rate}% signé</Badge>
      </div>

      {steps.map((step) => (
        <AdvancedBarRow
          key={step.label}
          label={step.label}
          value={step.value}
          max={max}
          color={step.color}
          T={T}
          valueLabel={String(step.value)}
        />
      ))}

      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8, marginTop: 12 }}>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, padding: 10, background: "rgba(255,255,255,.035)" }}>
          <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900 }}>CA potentiel</div>
          <div style={{ color: T.text, fontSize: 17, fontWeight: 950, marginTop: 3 }}>{fmtDashboardEur(potential)}</div>
        </div>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, padding: 10, background: "rgba(255,255,255,.035)" }}>
          <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900 }}>CA signé</div>
          <div style={{ color: SU, fontSize: 17, fontWeight: 950, marginTop: 3 }}>{fmtDashboardEur(signedCa)}</div>
        </div>
        <div style={{ border: `1px solid ${T.border}`, borderRadius: 14, padding: 10, background: "rgba(255,255,255,.035)" }}>
          <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900 }}>Données utiles</div>
          <div style={{ color: T.text, fontSize: 12, fontWeight: 850, marginTop: 3, lineHeight: 1.45 }}>
            LinkedIn : {withLinkedIn}/{total}<br />
            Lemlist : {withLemlist}/{total}<br />
            Statut conv. : {withConversationStatus}/{total}
          </div>
        </div>
      </div>

      {(funnelRows.length > 0 || conversationRows.length > 0) && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10, marginTop: 12 }}>
          <div>
            <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>
              Funnel Fluidify
            </div>
            {funnelRows.map((row) => (
              <AdvancedBarRow key={row.label} label={row.label} value={row.value} max={Math.max(1, ...funnelRows.map((r) => r.value))} color={T.accent} T={T} valueLabel={String(row.value)} />
            ))}
          </div>

          <div>
            <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 6 }}>
              Statut conversation
            </div>
            {conversationRows.map((row) => (
              <AdvancedBarRow key={row.label} label={row.label} value={row.value} max={Math.max(1, ...conversationRows.map((r) => r.value))} color="#60A5FA" T={T} valueLabel={String(row.value)} />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function InsightPanel({ insights, T }) {
  return (
    <div className="inv-card" style={{ padding: 14 }}>
      <div style={{ color: T.text, fontSize: 14, fontWeight: 950, display: "flex", alignItems: "center", gap: 7, marginBottom: 10 }}>
        <Icon as={Bell} size={15} />
        Points d'attention automatiques
      </div>

      <div style={{ display: "grid", gap: 8 }}>
        {insights.map((insight, index) => (
          <div
            key={`${insight.label}-${index}`}
            style={{
              display: "flex",
              alignItems: "flex-start",
              gap: 9,
              border: `1px solid ${insight.color}32`,
              background: `${insight.color}12`,
              borderRadius: 14,
              padding: 10,
            }}
          >
            <div style={{ width: 24, height: 24, borderRadius: 9, background: `${insight.color}1E`, color: insight.color, display: "grid", placeItems: "center", flexShrink: 0 }}>
              <Icon as={insight.icon} size={13} />
            </div>
            <div>
              <div style={{ color: T.text, fontSize: 12, fontWeight: 950 }}>{insight.label}</div>
              <div style={{ color: T.textSub, fontSize: 11.5, marginTop: 2, lineHeight: 1.45 }}>{insight.text}</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function KpiAnalysisView({ prospects, stats, T }) {
  const total = prospects.length;
  const active = prospects.filter(isActiveProspect).length;
  const signed = prospects.filter((p) => isSignedStatus(p.statut)).length;
  const lost = prospects.filter((p) => isLostStatus(p.statut)).length;
  const late = prospects.filter((p) => isLate(p.date_prochaine_action) && isActiveProspect(p)).length;
  const withoutNextAction = prospects.filter((p) => isActiveProspect(p) && !p.date_prochaine_action).length;
  const withoutContact = prospects.filter((p) => !p.telephone && !p.email).length;
  const relance2 = prospects.filter((p) => troisiemeRelance(p.statut)).length;
  const propositions = prospects.filter((p) => ["proposition", "signe", "converti"].includes(p.statut)).length;
  const rdv = prospects.filter((p) => p.statut === "rdv" || p.date_rdv).length;
  const caPotential = prospects.reduce((sum, p) => sum + moneyValue(p), 0);
  const caSigned = prospects.filter((p) => isSignedStatus(p.statut)).reduce((sum, p) => sum + moneyValue(p), 0);

  const conversionRate = total > 0 ? Math.round((signed / total) * 100) : 0;
  const proposalRate = total > 0 ? Math.round((propositions / total) * 100) : 0;
  const rdvRate = total > 0 ? Math.round((rdv / total) * 100) : 0;
  const lostRate = total > 0 ? Math.round((lost / total) * 100) : 0;

  const byStatus = STATUTS.map((s) => ({
    label: s.label,
    value: prospects.filter((p) => etapeAffichage(p.statut) === s.id || (s.id === "signe" && p.statut === "converti")).length,
    color: s.color,
    helper: s.tone,
  }));

  const bySourceCount = groupCount(prospects, (p) => p.source).slice(0, 8);
  const byResponsable = groupCount(prospects, (p) => conseillerDisplayName(p.responsable) || "Non renseigné").slice(0, 8);
  const caByStatus = groupSum(prospects, (p) => statusOf(p.statut).label, moneyValue).slice(0, 9);
  const caBySource = groupSum(prospects, (p) => p.source, moneyValue).slice(0, 8);

  const sourceMap = new Map();
  prospects.forEach((p) => {
    const label = String(p.source || "Non renseigné").trim() || "Non renseigné";
    const row = sourceMap.get(label) || { label, total: 0, signed: 0, rdv: 0, proposal: 0, signedCa: 0 };
    row.total += 1;
    if (isSignedStatus(p.statut)) {
      row.signed += 1;
      row.signedCa += moneyValue(p);
    }
    if (p.statut === "rdv" || p.date_rdv || ["proposition", "signe", "converti"].includes(p.statut)) row.rdv += 1;
    if (["proposition", "signe", "converti"].includes(p.statut)) row.proposal += 1;
    sourceMap.set(label, row);
  });
  const conversionBySource = Array.from(sourceMap.values())
    .map((row) => ({ ...row, rate: row.total > 0 ? Math.round((row.signed / row.total) * 100) : 0 }))
    .sort((a, b) => b.total - a.total || b.rate - a.rate);

  const monthMap = new Map();
  prospects.forEach((p) => {
    const createdKey = monthKey(p.created_at || p.date_premier_contact || p.updated_at);
    const createdRow = monthMap.get(createdKey) || { key: createdKey, created: 0, signed: 0 };
    createdRow.created += 1;
    monthMap.set(createdKey, createdRow);

    if (isSignedStatus(p.statut)) {
      const signedKey = monthKey(p.converted_at || p.date_signature || p.updated_at || p.created_at);
      const signedRow = monthMap.get(signedKey) || { key: signedKey, created: 0, signed: 0 };
      signedRow.signed += 1;
      monthMap.set(signedKey, signedRow);
    }
  });
  const byMonth = Array.from(monthMap.values())
    .filter((row) => row.key && row.key !== "Non daté")
    .sort((a, b) => a.key.localeCompare(b.key))
    .slice(-8)
    .map((row) => ({ ...row, label: monthLabel(row.key) }));

  const insights = [];
  if (late > 0) insights.push({ icon: AlertTriangle, color: DA, label: `${late} prospect(s) en retard`, text: "Des relances sont dépassées. À traiter en priorité dans la vue Planning." });
  if (relance2 > 0) insights.push({ icon: RefreshCw, color: "#EF4444", label: `${relance2} prospect(s) en 3e relance`, text: "Ces prospects risquent de sortir du tunnel. Prévoir une décision : dernier appel, RDV, ou perdu." });
  if (withoutNextAction > 0) insights.push({ icon: Clock, color: WA, label: `${withoutNextAction} prospect(s) sans prochaine action`, text: "Chaque prospect actif devrait avoir une prochaine action et une date de relance." });
  if (withoutContact > 0) insights.push({ icon: Mail, color: WA, label: `${withoutContact} prospect(s) sans contact`, text: "Téléphone ou email manquant : la qualité de la donnée doit être améliorée." });
  if (conversionRate >= 25 && total >= 4) insights.push({ icon: CheckCircle2, color: SU, label: "Conversion encourageante", text: `Le taux de conversion est de ${conversionRate}%. L'enjeu est maintenant d'augmenter le volume qualifié.` });
  if (!insights.length) insights.push({ icon: CheckCircle2, color: SU, label: "Pipeline propre", text: "Aucun point bloquant majeur détecté dans les données actuelles." });

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <AnalysisStatCard icon={Users} label="Prospects (total)" value={total} helper={detailTotalProspects({ total, actifs: active, signes: signed, perdus: lost })} color="#60A5FA" T={T} />
        <AnalysisStatCard icon={TrendingUp} label="Conversion" value={`${conversionRate}%`} helper={`${signed} signé(s) · ${lostRate}% perdus`} color={conversionRate >= 25 ? SU : WA} T={T} />
        <AnalysisStatCard icon={Calendar} label="RDV" value={`${rdvRate}%`} helper={`${rdv} RDV identifiés`} color="#8B5CF6" T={T} />
        <AnalysisStatCard icon={Target} label="Proposition" value={`${proposalRate}%`} helper={`${propositions} proposition(s)`} color="#22C55E" T={T} />
        <AnalysisStatCard icon={Clock} label="Retards" value={late} helper="Relances dépassées" color={late > 0 ? DA : SU} T={T} />
        <AnalysisStatCard icon={Euro} label="CA signé" value={fmtDashboardEur(caSigned)} helper={`Potentiel : ${fmtDashboardEur(caPotential)}`} color={SU} T={T} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(320px, .75fr)", gap: 12 }}>
        <AdvancedBarCard
          title="Tunnel commercial"
          subtitle="Répartition des prospects dans chaque étape du pipeline"
          icon={BarChart3}
          color="#60A5FA"
          data={byStatus}
          T={T}
        />
        <InsightPanel insights={insights} T={T} />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 }}>
        <AdvancedBarCard title="Leads par source" subtitle="Volume généré par canal" icon={PieChart} color="#60A5FA" data={bySourceCount} T={T} />
        <ConversionSourceCard data={conversionBySource} T={T} />
        <FluidifyFocusCard prospects={prospects} T={T} />
        <MiniTrendCard data={byMonth} T={T} />
        <AdvancedBarCard title="CA potentiel par statut" subtitle="Valeur estimée du pipeline par étape" icon={Euro} color={WA} data={caByStatus} T={T} money />
        <AdvancedBarCard title="CA potentiel par source" subtitle="Canaux qui portent le plus de valeur commerciale" icon={Euro} color={SU} data={caBySource} T={T} money />
        <AdvancedBarCard title="Prospects par responsable" subtitle="Répartition de la charge commerciale" icon={Users} color="#8B5CF6" data={byResponsable} T={T} />
        <AdvancedBarCard title="Motifs de perte" subtitle="Pourquoi les prospects sortent du pipe" icon={XCircle} color="#64748B" data={repartitionMotifsPerte(prospects)} T={T} />
        <AdvancedBarCard
          title="Qualité des données"
          subtitle="Points à corriger pour fiabiliser le suivi commercial"
          icon={ListChecks}
          color={DA}
          data={[
            { label: "Sans prochaine action", value: withoutNextAction, helper: "Prospects actifs" },
            { label: "Sans téléphone / email", value: withoutContact, helper: "Données de contact" },
            { label: "3e relance", value: relance2, helper: "Risque de perte" },
            { label: "En retard", value: late, helper: "Relance dépassée" },
          ].filter((row) => row.value > 0)}
          T={T}
        />
      </div>
    </div>
  );
}

function Badge({ children, color, T }) {
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 4,
        padding: "3px 8px",
        borderRadius: 999,
        background: `${color || T.accent}18`,
        color: color || T.accent,
        fontSize: 11,
        fontWeight: 900,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </span>
  );
}

function Field({ label, children }) {
  return (
    <div>
      <label
        style={{
          display: "block",
          marginBottom: 4,
          color: "#8E96A8",
          fontSize: 10,
          fontWeight: 900,
          textTransform: "uppercase",
          letterSpacing: 0.6,
        }}
      >
        {label}
      </label>
      {children}
    </div>
  );
}

function Input({ value, onChange, type = "text", placeholder = "", max }) {
  return (
    <input
      className="inv-inp"
      type={type}
      value={value || ""}
      placeholder={placeholder}
      max={max}
      onChange={(e) => onChange(e.target.value)}
      style={{
        width: "100%",
        height: 34,
        fontSize: 13,
        textAlign: type === "number" ? "right" : "left",
      }}
    />
  );
}

function Select({ value, onChange, options }) {
  return (
    <select
      className="inv-sel"
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
      style={{ width: "100%", height: 34, fontSize: 13 }}
    >
      {options.map((o) => (
        <option key={o || "empty"} value={o}>
          {o || "—"}
        </option>
      ))}
    </select>
  );
}

function StatusPills({ value, onChange }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
      {STATUTS.map((s) => {
        const active = etapeAffichage(value) === s.id || (value === "converti" && s.id === "signe");
        return (
          <button
            key={s.id}
            type="button"
            onClick={() => onChange(s.id)}
            style={{
              border: `1px solid ${active ? s.color : "rgba(148,163,184,.22)"}`,
              background: active ? `${s.color}22` : "transparent",
              color: active ? s.color : "#9CA3AF",
              borderRadius: 999,
              height: 28,
              fontSize: 11,
              fontWeight: 900,
              cursor: "pointer",
              whiteSpace: "nowrap",
            }}
          >
            {s.label}
          </button>
        );
      })}
      {estEnRelance(value) && (
        <div data-compteur-relances style={{ gridColumn: "1 / -1", display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", marginTop: 2 }}>
          <span style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF" }}>Compteur :</span>
          {[1, 2, 3].map((n) => {
            const st = statutPourCompteur(n);
            const actif = compteurRelance(value) === n;
            return (
              <button
                key={n}
                type="button"
                onClick={() => onChange(st)}
                style={{
                  border: `1px solid ${actif ? "#FB923C" : "rgba(148,163,184,.22)"}`,
                  background: actif ? "#FB923C22" : "transparent",
                  color: actif ? "#FB923C" : "#9CA3AF",
                  borderRadius: 999, height: 26, padding: "0 10px", fontSize: 11, fontWeight: 900, cursor: "pointer",
                }}
              >
                {libelleCompteur(st)}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Prospection sur téléphone (projet invest-mobile, tâches 4a et 7a) ──
// Contexte fourni par la page UNIQUEMENT sur téléphone (useIsMobile, 767 px) ;
// sur ordinateur il vaut null et rien de ce bloc ne s'affiche. Il porte les
// deux gestes des cartes : « Appelé » (ouvre la saisie rapide existante, même
// enregistrement que « Ma journée ») et « un appel vient d'être lancé ».
const TelephoneProspection = createContext(null);

const STYLE_ACTION_TEL = {
  minHeight: 44, minWidth: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center",
  gap: 2, padding: "4px 2px", borderRadius: 10, fontSize: 11.5, fontWeight: 800, lineHeight: 1.1,
  textDecoration: "none", cursor: "pointer", boxSizing: "border-box", textAlign: "center",
};

// Boutons d'action d'une carte : Appeler, SMS, E-mail, Appelé. Sans numéro,
// pas de bouton d'appel : une case inactive le dit. « Appelé » n'est proposé
// que pour un prospect en cours suivi dans Prospection.
function ActionsProspectTelephone({ p, T, marge = 6 }) {
  const tel = useContext(TelephoneProspection);
  if (!tel) return null;
  const liens = liensContact(p);
  const suiviIci = !p._depuisCrm && estActif(p.statut);
  const aNoter = tel.appelANoterId === p.id;
  const lien = { ...STYLE_ACTION_TEL, border: `1px solid ${T.border}`, background: T.cardHover, color: T.text };
  const inactif = { ...STYLE_ACTION_TEL, cursor: "default", border: `1px dashed ${T.border}`, background: "transparent", color: T.textMuted, fontWeight: 600, fontStyle: "italic" };
  const colonnes = [liens.appel ? "1fr 1fr" : "2fr", liens.email ? "1fr" : null, "1fr"].filter(Boolean).join(" ");
  return (
    <div data-actions-prospect="oui" onClick={(e) => e.stopPropagation()} style={{ display: "grid", gridTemplateColumns: colonnes, gap: 6, marginTop: marge }}>
      {liens.appel ? (
        <>
          <a href={liens.appel} data-action-prospect="appeler" aria-label={`Appeler ${prospectName(p)}`} style={lien} onClick={() => tel.onAppelLance(p)}>
            <Icon as={Phone} size={16} />
            Appeler
          </a>
          <a href={liens.sms} data-action-prospect="sms" aria-label={`Envoyer un SMS à ${prospectName(p)}`} style={lien}>
            <Icon as={MessageSquare} size={16} />
            SMS
          </a>
        </>
      ) : (
        <span data-action-prospect="sans-numero" style={inactif}>{TEXTE_SANS_NUMERO}</span>
      )}
      {liens.email && (
        <a href={liens.email} data-action-prospect="email" aria-label={`Écrire un e-mail à ${prospectName(p)}`} style={lien}>
          <Icon as={Mail} size={16} />
          E-mail
        </a>
      )}
      {suiviIci ? (
        <button
          type="button"
          data-action-prospect="appele"
          data-a-noter={aNoter ? "oui" : undefined}
          onClick={() => tel.onAppele(p)}
          style={{
            ...STYLE_ACTION_TEL, border: `1px solid ${MARQUE.or500}`, background: MARQUE.or500, color: MARQUE.marine900,
            boxShadow: aNoter ? `0 0 0 3px ${MARQUE.or500}66` : "none",
          }}
        >
          <Icon as={CheckCircle2} size={16} />
          Appelé
        </button>
      ) : (
        <span data-action-prospect="suivi-ailleurs" style={inactif}>{p._depuisCrm ? "Suivi dans le CRM" : "Suivi terminé"}</span>
      )}
    </div>
  );
}

// Vue « Liste » sur téléphone : une carte par prospect — nom, étape (toujours
// modifiable), prochaine action et son échéance, puis les boutons d'action.
function CarteListeTelephone({ p, selected, onSelect, onStatusChange, T }) {
  const st = statusOf(p.statut);
  const temp = temperature(p);
  const late = isLate(p.date_prochaine_action);
  const retard = joursDeRetard(p.date_prochaine_action, todayIso());
  return (
    <div
      data-carte-liste={st.id}
      style={{
        border: `1px solid ${selected ? T.accent : T.border}`, borderLeft: `3px solid ${late ? DA : st.color}`,
        background: selected ? T.accentBg : T.card, borderRadius: 12, padding: 10, minWidth: 0,
      }}
    >
      <div
        role="button"
        tabIndex={0}
        onClick={() => onSelect(p)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") onSelect(p); }}
        style={{ cursor: "pointer", display: "grid", gap: 4, minHeight: 40, alignContent: "center" }}
      >
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <span style={{ color: T.text, fontSize: 15, fontWeight: 900, overflowWrap: "anywhere", lineHeight: 1.25 }}>{prospectName(p)}</span>
          <span style={{ color: T.textSub, fontSize: 12, fontWeight: 800, flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>
            {fmtDashboardEur(Number(p.ca_potentiel_ht || p.honoraires_estimes_ht || 0) || 0)}
          </span>
        </div>
        <div style={{ color: late ? DA : T.textSub, fontSize: 13, fontWeight: late ? 900 : 600, overflowWrap: "anywhere", lineHeight: 1.3 }}>
          {p.prochaine_action || "À définir"}
          {" · "}
          {p.date_prochaine_action ? fmtDate(p.date_prochaine_action) : "Pas de date"}
          {retard > 0 ? ` · en retard de ${retard} j` : ""}
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 5, alignItems: "center" }}>
          <Badge color={temp.color} T={T}>{temp.label} · {temp.score}/100</Badge>
          <span style={{ color: T.textMuted, fontSize: 12 }}>
            {conseillerDisplayName(p.responsable) || "À attribuer"}{p.source ? ` · ${p.source}` : ""}
          </span>
        </div>
        <div style={{ color: T.textMuted, fontSize: 12, lineHeight: 1.3, overflowWrap: "anywhere" }}>{temp.phrase}</div>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
        <span style={{ color: T.textMuted, fontSize: 12, fontWeight: 700, flexShrink: 0 }}>Étape</span>
        <select
          className="inv-sel"
          aria-label={`Étape de ${prospectName(p)}`}
          value={p.statut === "converti" ? "signe" : etapeAffichage(p.statut || "nouveau")}
          onChange={(e) => onStatusChange(p.id, e.target.value)}
          style={{ flex: 1, minWidth: 0, borderColor: `${st.color}55`, color: st.color, fontWeight: 900 }}
        >
          {STATUTS.map((s) => (
            <option key={s.id} value={s.id}>{s.label}</option>
          ))}
        </select>
        {estEnRelance(p.statut) && (
          <span style={{ fontSize: 12, fontWeight: 800, color: st.color, flexShrink: 0 }}>{libelleCompteur(p.statut)}</span>
        )}
      </div>
      <ActionsProspectTelephone p={p} T={T} marge={8} />
    </div>
  );
}

// Tuiles d'en-tête sur téléphone : quatre chiffres sur une ligne, libellé
// court. Un toucher déplie le libellé complet et l'explication de chaque
// chiffre (les mêmes textes que sur ordinateur). Valeur absente : « non
// dispo. », jamais 0.
function TuilesTelephone({ valeurs, T }) {
  const [ouvert, setOuvert] = useState(false);
  const lignes = TUILES_TELEPHONE.map((t) => {
    const brut = valeurs[t.cle];
    const absent = brut === null || brut === undefined || brut === "";
    return { ...t, absent, valeur: absent ? null : t.cle === "ca" ? fmtDashboardEur(brut) : brut, alerte: t.cle === "atraiter" && !absent && Number(brut) > 0 };
  });
  return (
    <div data-tuiles-telephone="oui" style={{ border: `1px solid ${T.border}`, background: T.card, borderRadius: 12, marginBottom: 8, overflow: "hidden" }}>
      <button
        type="button"
        aria-expanded={ouvert}
        aria-label="Chiffres de la prospection : afficher ou masquer les explications"
        onClick={() => setOuvert((v) => !v)}
        style={{ all: "unset", boxSizing: "border-box", width: "100%", minHeight: 48, cursor: "pointer", display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr)) 18px", alignItems: "center", gap: 4, padding: "6px 8px" }}
      >
        {lignes.map((l) => (
          <span key={l.cle} data-tuile-telephone={l.cle} data-non-disponible={l.absent ? "oui" : undefined} style={{ display: "grid", gap: 1, minWidth: 0, textAlign: "center" }}>
            <span style={l.absent
              ? { fontSize: 12, fontWeight: 700, fontStyle: "italic", color: T.textMuted, lineHeight: 1.6 }
              : { fontSize: 17, fontWeight: 900, color: l.alerte ? DA : T.text, lineHeight: 1.15, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>
              {l.absent ? TEXTE_INDISPONIBLE_COURT : l.valeur}
            </span>
            <span style={{ fontSize: 11, fontWeight: 700, color: T.textMuted, lineHeight: 1.15 }}>{l.court}</span>
          </span>
        ))}
        <span style={{ color: T.textMuted, display: "inline-flex", justifyContent: "center" }}><Icon as={ouvert ? ChevronUp : ChevronDown} size={16} /></span>
      </button>
      {ouvert && (
        <div data-tuiles-explications="oui" style={{ borderTop: `1px solid ${T.border}`, padding: "8px 10px", display: "grid", gap: 8 }}>
          {lignes.map((l) => (
            <div key={l.cle} style={{ fontSize: 12.5, lineHeight: 1.35, color: T.textSub }}>
              <span style={{ fontWeight: 900, color: T.text }}>{l.libelle} : {l.absent ? "non disponible" : l.valeur}</span>
              {" — "}{EXPLICATIONS_TUILES[l.cle]}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function QuickFilterButton({ active, icon, label, count, color, onClick, T }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        border: `1px solid ${active ? color : T.border}`,
        background: active ? `${color}18` : T.cardHover,
        color: active ? color : T.textSub,
        borderRadius: RADIUS.md,
        padding: "7px 9px",
        cursor: "pointer",
        fontSize: 12,
        fontWeight: 900,
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        whiteSpace: "nowrap",
      }}
    >
      <Icon as={icon} size={13} />
      {label}
      {typeof count === "number" && <span style={{ fontVariantNumeric: "tabular-nums" }}>{count}</span>}
    </button>
  );
}

function ProspectDragCard({ p, selected, onClick, onDragStart, onDragEnd, T, showStatus = false, glisser = true }) {
  const temp = temperature(p);
  const late = isLate(p.date_prochaine_action);
  const statut = statusOf(p.statut);
  const retard = joursDeRetard(p.date_prochaine_action, todayIso());
  const conseiller = conseillerDisplayName(p.responsable);
  const couleurC = couleurConseiller(conseillerKey(p.responsable));
  const tel = useContext(TelephoneProspection);

  const carte = (
    <button
      type="button"
      draggable={glisser}
      data-carte-prospect={statut.id}
      onDragStart={(e) => { if (p._depuisCrm) { e.preventDefault(); return; } onDragStart(e, p); }}
      onDragEnd={onDragEnd}
      onClick={onClick}
      title={showStatus ? "Glisser-déposer dans la colonne d'un conseiller pour lui attribuer ce prospect" : "Glisser-déposer dans une autre colonne pour changer le statut"}
      style={{
        width: "100%",
        border: `1px solid ${selected ? T.accent : T.border}`,
        borderLeft: `3px solid ${late ? DA : statut.color}`,
        background: selected ? T.accentBg : `linear-gradient(155deg, ${statut.color}16, ${T.card} 62%)`,
        borderRadius: 12,
        padding: "9px 9px 8px",
        cursor: glisser ? "grab" : "pointer",
        textAlign: "left",
        marginBottom: tel ? 0 : 8,
        boxShadow: selected ? `0 0 0 1px ${T.accent}30` : "0 1px 3px rgba(0,0,0,0.14)",
        display: "block",
        minWidth: 0,
      }}
    >
      <div style={{ color: T.text, fontWeight: 800, fontSize: 13, lineHeight: 1.25, overflowWrap: "anywhere" }}>
        {prospectName(p)}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 5 }}>
        <span
          data-etiquette-conseiller="oui"
          style={{
            display: "inline-block", padding: "1px 8px", borderRadius: 999, background: `${couleurC}22`, color: couleurC,
            border: `1px solid ${couleurC}55`, fontSize: 10.5, fontWeight: 700, maxWidth: "100%",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}
        >
          {conseiller || "À attribuer"}
        </span>
        {showStatus && <Badge color={statut.color} T={T}>{libelleStatut(p.statut, statut.label)}</Badge>}
        {!showStatus && estEnRelance(p.statut) && <Badge color={statut.color} T={T}>{libelleCompteur(p.statut)}</Badge>}
        {p._depuisCrm && <Badge color="#2563eb" T={T}>Fiche CRM Clients</Badge>}
      </div>

      <div style={{ color: late ? DA : T.textSub, fontSize: 11, marginTop: 6, display: "flex", alignItems: "flex-start", gap: 4, minWidth: 0 }}>
        <span style={{ flexShrink: 0, paddingTop: 1 }}><Icon as={Clock} size={11} /></span>
        <span style={{ overflowWrap: "anywhere", lineHeight: 1.3 }}>
          {p.prochaine_action || "Aucune action"}
          {p.date_prochaine_action ? ` · ${fmtDate(p.date_prochaine_action)}` : ""}
          {retard > 0 ? ` · en retard de ${retard} j` : ""}
        </span>
      </div>

      <div style={{ marginTop: 6 }}>
        <Badge color={temp.color} T={T}>{temp.label} · {temp.score}/100</Badge>
      </div>
      <div data-phrase-score="oui" title={temp.phrase} style={{ color: T.textMuted, fontSize: 10.5, lineHeight: 1.3, marginTop: 4, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {temp.phrase}
      </div>
    </button>
  );
  // Ordinateur : la carte seule, inchangée. Téléphone : la carte, puis ses
  // boutons d'action (un bouton ne peut pas en contenir d'autres).
  if (!tel) return carte;
  return (
    <div data-carte-telephone="oui" style={{ marginBottom: 10, minWidth: 0 }}>
      {carte}
      <ActionsProspectTelephone p={p} T={T} />
    </div>
  );
}

function PipelineColumn({
  statut,
  prospects,
  selectedId,
  dragOverStatus,
  onSelect,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  glisser,
  T,
}) {
  const IconStatus = statut.icon;
  const activeDrop = dragOverStatus === statut.id;

  return (
    <div
      data-colonne-pipeline={statut.id}
      onDragOver={(e) => onDragOver(e, statut.id)}
      onDragLeave={onDragLeave}
      onDrop={(e) => onDrop(e, statut.id)}
      style={{
        background: activeDrop ? `${statut.color}18` : T.card,
        border: `1px solid ${activeDrop ? statut.color : T.border}`,
        borderTop: `3px solid ${statut.color}`,
        borderRadius: 16,
        boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
        padding: 8,
        minWidth: 0,
        alignSelf: "start",
        transition: "background .12s ease, border-color .12s ease",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 6,
          marginBottom: 8,
          padding: "2px 2px 8px",
          borderBottom: `1px solid ${T.rowBorder || T.border}`,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
          <div
            style={{
              width: 24, height: 24, borderRadius: RADIUS.md, background: `${statut.color}1a`, color: statut.color,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}
          >
            <Icon as={IconStatus} size={13} strokeWidth={2} />
          </div>
          <div
            style={{
              color: T.textSub, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase",
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}
            title={statut.tone}
          >
            {statut.label}
          </div>
        </div>

        <span
          style={{
            minWidth: 22, textAlign: "center", padding: "1px 7px", borderRadius: 999, background: `${statut.color}22`,
            color: statut.color, fontSize: 12, fontWeight: 800, flexShrink: 0,
          }}
        >
          {prospects.length}
        </span>
      </div>

      <div>
        {prospects.length === 0 ? (
          <div
            style={{
              border: `1px dashed ${activeDrop ? statut.color : T.border}`,
              borderRadius: RADIUS.md,
              color: activeDrop ? statut.color : T.textMuted,
              fontSize: 11,
              textAlign: "center",
              padding: "14px 6px",
            }}
          >
            {glisser ? "Déposer ici" : "Aucun prospect"}
          </div>
        ) : (
          prospects.map((p) => (
            <ProspectDragCard
              key={p.id}
              p={p}
              selected={selectedId === p.id}
              onClick={() => onSelect(p)}
              onDragStart={onDragStart}
              onDragEnd={onDragEnd}
              glisser={glisser}
              T={T}
            />
          ))
        )}
      </div>
    </div>
  );
}

function PlanningMiniCard({ p, onClick, selected, T }) {
  const temp = temperature(p);
  const late = isLate(p.date_prochaine_action);
  const retard = joursDeRetard(p.date_prochaine_action, todayIso());
  const tel = useContext(TelephoneProspection);

  const carte = (
    <button
      type="button"
      onClick={() => onClick(p)}
      style={{
        width: "100%",
        border: `1px solid ${selected ? T.accent : T.border}`,
        borderLeft: `3px solid ${late ? DA : T.border}`,
        background: selected ? T.accentBg : T.card,
        borderRadius: 10,
        padding: "8px 9px",
        cursor: "pointer",
        textAlign: "left",
        marginBottom: tel ? 0 : 6,
        display: "block",
      }}
    >
      <div style={{ color: T.text, fontSize: 12.5, fontWeight: 800, lineHeight: 1.25, overflowWrap: "anywhere" }}>
        {prospectName(p)}
      </div>

      <div style={{ color: late ? DA : T.textSub, fontSize: 11, marginTop: 4, display: "flex", alignItems: "flex-start", gap: 4 }}>
        <span style={{ flexShrink: 0, paddingTop: 1 }}><Icon as={ListChecks} size={11} /></span>
        <span style={{ overflowWrap: "anywhere", lineHeight: 1.3 }}>
          {p.prochaine_action || "Action à définir"}
          {p.date_prochaine_action ? ` · ${fmtDate(p.date_prochaine_action)}` : ""}
          {retard > 0 ? ` · en retard de ${retard} j` : ""}
        </span>
      </div>

      <div style={{ marginTop: 5 }}>
        <Badge color={temp.color} T={T}>{temp.label} · {temp.score}/100</Badge>
      </div>
      <div data-phrase-score="oui" title={temp.phrase} style={{ color: T.textMuted, fontSize: 10.5, lineHeight: 1.3, marginTop: 4, overflowWrap: "anywhere" }}>
        {temp.phrase}
      </div>
    </button>
  );
  if (!tel) return carte;
  return (
    <div data-carte-telephone="oui" style={{ marginBottom: 10, minWidth: 0 }}>
      {carte}
      <ActionsProspectTelephone p={p} T={T} />
    </div>
  );
}

function PlanningBucket({ title, subtitle, icon, color, items, onSelect, selectedId, T }) {
  const IconBucket = icon;
  const tel = useContext(TelephoneProspection);

  return (
    <div
      data-planning-bucket={title}
      style={{
        border: `1px solid ${T.border}`,
        borderTop: `3px solid ${color}`,
        background: T.card,
        borderRadius: 16,
        boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
        padding: 10,
        alignSelf: "start",
        minWidth: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 8 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span
              style={{
                width: 24, height: 24, borderRadius: RADIUS.md, background: `${color}1a`, color,
                display: "inline-flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
              }}
            >
              <Icon as={IconBucket} size={13} />
            </span>
            <span style={{ color: T.textSub, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase" }}>{title}</span>
          </div>
          <div style={{ color: T.textMuted, fontSize: 11, marginTop: 3 }}>{subtitle}</div>
        </div>

        <Badge color={color} T={T}>{items.length}</Badge>
      </div>

      <div style={tel ? { paddingRight: 2 } : { maxHeight: 420, overflowY: "auto", paddingRight: 2 }}>
        {items.length === 0 ? (
          <div
            style={{
              color: T.textMuted, fontSize: 11, border: `1px dashed ${T.border}`, borderRadius: RADIUS.md,
              padding: "12px 8px", textAlign: "center",
            }}
          >
            Rien à faire
          </div>
        ) : (
          items.map((p) => (
            <PlanningMiniCard
              key={p.id}
              p={p}
              onClick={onSelect}
              selected={selectedId === p.id}
              T={T}
            />
          ))
        )}
      </div>
    </div>
  );
}

function PlanningPanel({ buckets, onSelect, selectedId, T }) {
  return (
    <BlocCarte
      T={T}
      titre="Planning commercial"
      icone={CalendarDays}
      ton="bleu"
      padding="12px"
    >
      <div style={{ color: T.textMuted, fontSize: 12, marginBottom: 10 }}>
        Actions à faire : en retard d'abord, puis aujourd'hui, demain, 7 jours, 14 jours, 30 jours et 3 mois.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 10 }}>
        {buckets.map((bucket) => (
          <PlanningBucket
            key={bucket.id}
            {...bucket}
            onSelect={onSelect}
            selectedId={selectedId}
            T={T}
          />
        ))}
      </div>
    </BlocCarte>
  );
}

function ViewButton({ active, icon, label, helper, onClick, T }) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={helper}
      data-vue={label}
      style={{
        border: `1px solid ${active ? T.accent : T.border}`,
        background: active ? T.accentBg : "transparent",
        color: active ? T.accent : T.textSub,
        borderRadius: RADIUS.md,
        padding: "7px 12px",
        cursor: "pointer",
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        fontSize: 13,
        fontWeight: 700,
        whiteSpace: "nowrap",
        flexShrink: 0,
      }}
    >
      <Icon as={icon} size={14} />
      {label}
    </button>
  );
}

function ListView({ prospects, selectedId, onSelect, onStatusChange, T }) {
  const tel = useContext(TelephoneProspection);
  const sorted = prospects
    .slice()
    .sort((a, b) => {
      const activeA = isActiveProspect(a) ? 0 : 1;
      const activeB = isActiveProspect(b) ? 0 : 1;
      if (activeA !== activeB) return activeA - activeB;
      return compareActionDate(a, b);
    });

  // Téléphone : la même liste, dans le même ordre, en cartes (le tableau de
  // 760 px de large obligeait à faire glisser l'écran pour lire une ligne).
  if (tel) {
    return (
      <div data-liste-telephone="oui" style={{ display: "grid", gap: 10 }}>
        {sorted.length === 0 ? (
          <div className="inv-card" style={{ padding: 24, color: T.textMuted, textAlign: "center" }}>Aucun prospect</div>
        ) : sorted.map((p) => (
          <CarteListeTelephone key={p.id} p={p} selected={selectedId === p.id} onSelect={onSelect} onStatusChange={onStatusChange} T={T} />
        ))}
      </div>
    );
  }

  return (
    <div className="inv-card" style={{ padding: 0, overflowX: "auto" }}>
      <div style={{ minWidth: 760 }}>
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1.4fr .9fr .75fr .8fr .9fr .65fr",
          gap: 8,
          padding: "9px 10px",
          borderBottom: `1px solid ${T.border}`,
          color: T.textMuted,
          fontSize: 10,
          fontWeight: 900,
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        <div>Prospect</div>
        <div>Contact</div>
        <div>Statut</div>
        <div>Responsable</div>
        <div>Prochaine action</div>
        <div style={{ textAlign: "right" }}>CA</div>
      </div>

      <div style={{ maxHeight: "calc(100vh - 360px)", overflowY: "auto" }}>
        {sorted.length === 0 ? (
          <div style={{ padding: 24, color: T.textMuted, textAlign: "center" }}>Aucun prospect</div>
        ) : (
          sorted.map((p) => {
            const st = statusOf(p.statut);
            const temp = temperature(p);
            const selected = selectedId === p.id;
            const late = isLate(p.date_prochaine_action);

            return (
              <div
                key={p.id}
                role="button"
                tabIndex={0}
                onClick={() => onSelect(p)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") onSelect(p);
                }}
                style={{
                  width: "100%",
                  display: "grid",
                  gridTemplateColumns: "1.4fr .9fr .75fr .8fr .9fr .65fr",
                  gap: 8,
                  alignItems: "center",
                  padding: "9px 10px",
                  border: "none",
                  borderBottom: `1px solid ${T.border}`,
                  background: selected ? T.accentBg : "transparent",
                  cursor: "pointer",
                  textAlign: "left",
                }}
              >
                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      color: T.text,
                      fontSize: 12.5,
                      fontWeight: 900,
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {prospectName(p)}
                  </div>
                  <div style={{ display: "flex", gap: 5, marginTop: 4, alignItems: "center" }}>
                    <Badge color={temp.color} T={T}>{temp.label} · {temp.score}/100</Badge>
                    {p.source && <span style={{ color: T.textMuted, fontSize: 10.5 }}>{p.source}</span>}
                  </div>
                  <div data-phrase-score="oui" title={temp.phrase} style={{ color: T.textMuted, fontSize: 10.5, marginTop: 3, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {temp.phrase}
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      color: T.textSub,
                      fontSize: 11,
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {p.telephone || "—"}
                  </div>
                  <div
                    style={{
                      color: T.textMuted,
                      fontSize: 10.5,
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                      marginTop: 2,
                    }}
                  >
                    {p.email || "—"}
                  </div>
                </div>

                <div onClick={(e) => e.stopPropagation()}>
                  <select
                    className="inv-sel"
                    value={p.statut === "converti" ? "signe" : etapeAffichage(p.statut || "nouveau")}
                    onChange={(e) => onStatusChange(p.id, e.target.value)}
                    style={{
                      height: 30,
                      fontSize: 11.5,
                      borderColor: `${st.color}55`,
                      color: st.color,
                      fontWeight: 900,
                    }}
                  >
                    {STATUTS.map((s) => (
                      <option key={s.id} value={s.id}>{s.label}</option>
                    ))}
                  </select>
                  {estEnRelance(p.statut) && (
                    <div style={{ fontSize: 10.5, fontWeight: 800, color: st.color, marginTop: 2 }}>{libelleCompteur(p.statut)}</div>
                  )}
                </div>

                <div
                  style={{
                    color: T.textSub,
                    fontSize: 11.5,
                    overflow: "hidden",
                    whiteSpace: "nowrap",
                    textOverflow: "ellipsis",
                  }}
                >
                  {conseillerDisplayName(p.responsable) || "—"}
                </div>

                <div style={{ minWidth: 0 }}>
                  <div
                    style={{
                      color: late ? DA : T.textSub,
                      fontSize: 11.5,
                      fontWeight: late ? 900 : 600,
                      overflow: "hidden",
                      whiteSpace: "nowrap",
                      textOverflow: "ellipsis",
                    }}
                  >
                    {p.prochaine_action || "À définir"}
                  </div>
                  <div style={{ color: late ? DA : T.textMuted, fontSize: 10.5, marginTop: 2 }}>
                    {p.date_prochaine_action ? fmtDate(p.date_prochaine_action) : "Pas de date"}
                  </div>
                </div>

                <div
                  style={{
                    color: T.text,
                    fontSize: 12,
                    fontWeight: 900,
                    textAlign: "right",
                    fontVariantNumeric: "tabular-nums",
                  }}
                >
                  {fmtDashboardEur(Number(p.ca_potentiel_ht || p.honoraires_estimes_ht || 0) || 0)}
                </div>
              </div>
            );
          })
        )}
      </div>
      </div>
    </div>
  );
}

// ── Suivi des prospects : « Et ensuite ? », « Classer perdu », remise à plat ──
// Règles dans prospectionSuivi.mjs (module pur) ; ces composants n'écrivent rien
// eux-mêmes : ils rendent la main au parent, qui enregistre.

// onFermer absent (null) : fenêtre non fermable (écran de blocage de la partie
// Invest) — ni croix, ni clic à côté.
function FenetreSuivi({ titre, children, onFermer, largeur = 520 }) {
  return (
    <div className="inv-fenetre-fond"
      role="dialog"
      aria-modal="true"
      onMouseDown={(e) => { if (onFermer && e.target === e.currentTarget) onFermer(); }}
      style={{ position: "fixed", inset: 0, zIndex: 10000, background: "rgba(2,6,23,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}
    >
      <div className="inv-card inv-fenetre" onMouseDown={(e) => e.stopPropagation()} style={{ width: `min(${largeur}px, 96vw)`, maxHeight: "92vh", overflowY: "auto", padding: 0 }}>
        <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ fontWeight: 900 }}>{titre}</span>
          {onFermer && (
            <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={onFermer} aria-label="Fermer">
              <Icon as={X} size={12} />
            </button>
          )}
        </div>
        <div style={{ padding: 14 }}>{children}</div>
      </div>
    </div>
  );
}

// Valeur de départ des champs de suite : la case « long terme » reprend la fiche.
function suiteDepart(p, action = "", date = "") {
  return {
    prochaine_action: action,
    date_prochaine_action: date,
    long_terme: estLongTerme(p?.donnees),
    justification_long_terme: p?.donnees?.suivi?.long_terme?.justification || "",
  };
}

// Case « Prospect long terme » + justification : seule façon de fixer une suite
// à plus de 31 jours. Partagée par les fenêtres de suite et la fiche.
function CaseLongTerme({ coche, justification, onChange }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 12, fontWeight: 800, cursor: "pointer" }}>
        <input type="checkbox" checked={Boolean(coche)} onChange={(e) => onChange({ coche: e.target.checked, justification })} />
        Prospect long terme (prochaine action à plus de 31 jours)
      </label>
      {coche && (
        <input
          className="inv-inp"
          value={justification || ""}
          onChange={(e) => onChange({ coche, justification: e.target.value })}
          placeholder="Pourquoi ? (obligatoire) Ex : projet prévu pour 2028"
          style={{ height: 34 }}
        />
      )}
    </div>
  );
}

// Champs « prochaine action + date » réutilisés par « Et ensuite ? » et la remise à plat.
function ChampsSuite({ valeur, onChange, jour }) {
  const raccourcis = [["Aujourd'hui", 0], ["J+2", 2], ["J+7", 7], ["J+15", 15]];
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <label style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF" }}>Prochaine action</label>
      <input
        className="inv-inp"
        value={valeur.prochaine_action}
        onChange={(e) => onChange({ ...valeur, prochaine_action: e.target.value })}
        placeholder="Ex : Rappeler après sa visite bancaire"
        style={{ height: 34 }}
      />
      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
        {PROCHAINES_ACTIONS.filter((a) => a && a !== "Classer perdu").map((a) => (
          <button key={a} type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => onChange({ ...valeur, prochaine_action: a })}
            style={{ opacity: valeur.prochaine_action === a ? 1 : .8 }}>
            {a}
          </button>
        ))}
      </div>
      <label style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginTop: 4 }}>Quand</label>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
        <input
          type="date"
          className="inv-inp"
          min={jour}
          max={valeur.long_terme ? undefined : dateMaxSuite(jour)}
          value={valeur.date_prochaine_action}
          onChange={(e) => onChange({ ...valeur, date_prochaine_action: e.target.value })}
          style={{ height: 34, width: 160 }}
        />
        {raccourcis.map(([l, n]) => (
          <button key={l} type="button" className="inv-btn inv-btn-out inv-btn-sm" onClick={() => onChange({ ...valeur, date_prochaine_action: ajouterJours(jour, n) })}>
            {l}
          </button>
        ))}
      </div>
      {!valeur.long_terme && (
        <div style={{ fontSize: 11, color: "#9CA3AF" }}>Au plus tard le {fmtDate(dateMaxSuite(jour))} (31 jours), sauf prospect long terme.</div>
      )}
      <CaseLongTerme
        coche={valeur.long_terme}
        justification={valeur.justification_long_terme}
        onChange={({ coche, justification }) => onChange({ ...valeur, long_terme: coche, justification_long_terme: justification })}
      />
    </div>
  );
}

// « Et ensuite ? » : demandée à chaque changement d'étape vers une étape active,
// et avant d'enregistrer un échange quand la suite n'est pas à jour.
function FenetreEtEnsuite({ demande, jour, onValider, onAnnuler }) {
  const p = demande.prospect;
  const depart = suiteAJour(p, jour)
    ? suiteDepart(p, p.prochaine_action || "", String(p.date_prochaine_action).slice(0, 10))
    : suiteDepart(p);
  const [suite, setSuite] = useState(depart);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    const v = validerSuiteEtLongTerme(suite, jour);
    if (!v.ok) { setErreur(v.erreur); return; }
    setEnvoi(true);
    const r = await onValider(suite);
    setEnvoi(false);
    if (r && r.erreur) setErreur(r.erreur);
  };
  return (
    <FenetreSuivi titre="Et ensuite ?" onFermer={onAnnuler}>
      <div style={{ fontSize: 13, marginBottom: 10 }}>
        <b>{prospectName(p)}</b>
        {demande.nouveauStatut
          ? <> passe en <b>{libelleStatut(demande.nouveauStatut, statusOf(demande.nouveauStatut).label)}</b>. </>
          : <> : échange à enregistrer. </>}
        Un prospect actif a toujours une prochaine action datée.
      </div>
      {p.prochaine_action && !suiteAJour(p, jour) && (
        <div style={{ fontSize: 11.5, color: WA, fontWeight: 800, marginBottom: 10 }}>
          Ancienne suite dépassée : « {p.prochaine_action} »{p.date_prochaine_action ? ` prévue le ${fmtDate(p.date_prochaine_action)}` : " sans date"}.
        </div>
      )}
      <ChampsSuite valeur={suite} onChange={(s) => { setSuite(s); setErreur(""); }} jour={jour} />
      {erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12, marginTop: 10 }}>{erreur}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button className="inv-btn inv-btn-out" type="button" onClick={onAnnuler} disabled={envoi}>Annuler</button>
        <button className="inv-btn inv-btn-gold" type="button" onClick={valider} disabled={envoi}>{envoi ? "Enregistrement…" : "Valider"}</button>
      </div>
    </FenetreSuivi>
  );
}

// Choix du motif, partagé par « Classer perdu » et la remise à plat.
function ChoixMotifPerte({ valeur, onChange }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      {MOTIFS_PERTE.map((m) => (
        <label key={m.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
          <input type="radio" name="motif-perte" checked={valeur.motif === m.id} onChange={() => onChange({ ...valeur, motif: m.id })} />
          {m.label}
        </label>
      ))}
      <input
        className="inv-inp"
        value={valeur.precision}
        onChange={(e) => onChange({ ...valeur, precision: e.target.value })}
        placeholder={valeur.motif === "autre" ? "Précise le motif (obligatoire)" : "Précision (facultatif)"}
        style={{ height: 34, marginTop: 4 }}
      />
    </div>
  );
}

function FenetrePerte({ prospect, onValider, onAnnuler }) {
  const [choix, setChoix] = useState({ motif: "", precision: "" });
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const valider = async () => {
    const v = validerPerte(choix);
    if (!v.ok) { setErreur(v.erreur); return; }
    setEnvoi(true);
    const r = await onValider(v.raison_perte);
    setEnvoi(false);
    if (r && r.erreur) setErreur(r.erreur);
  };
  return (
    <FenetreSuivi titre="Classer perdu" onFermer={onAnnuler}>
      <div style={{ fontSize: 13, marginBottom: 10 }}>
        Pourquoi <b>{prospectName(prospect)}</b> sort-il du pipe ? Le motif alimente l'onglet Analyse.
      </div>
      <ChoixMotifPerte valeur={choix} onChange={(c) => { setChoix(c); setErreur(""); }} />
      {erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12, marginTop: 10 }}>{erreur}</div>}
      <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
        <button className="inv-btn inv-btn-out" type="button" onClick={onAnnuler} disabled={envoi}>Annuler</button>
        <button className="inv-btn inv-btn-gold" type="button" onClick={valider} disabled={envoi}>{envoi ? "Enregistrement…" : "Classer perdu"}</button>
      </div>
    </FenetreSuivi>
  );
}

// Remise à plat : les prospects en retard un par un. La file est figée à
// l'ouverture : un prospect traité ne revient pas dans la même séance.
// Mode « obligatoire » (écran « À mettre à jour » des commerciaux) : titre et
// explication propres, pas de bouton « Passer » ; pendant la période d'essai,
// « Plus tard » (et la croix) referment l'écran via onFermer.
// Mode « bloquant » (à partir de la date de bascule, tâche 3b) : ni « Plus
// tard » ni croix ; seul « Continuer », une fois la file terminée, appelle
// onFermer (relecture de la liste). `urgence` : bouton « Consultation
// d'urgence » affiché sous la fiche.
function FenetreRemiseAPlat({ file, crmEnRetard, jour, onReporter, onFait, onPerdu, onFermer, obligatoire = false, explication = "", bloquant = false, urgence = null }) {
  const [index, setIndex] = useState(0);
  const [mode, setMode] = useState("choix"); // choix | fait | perdu
  const [suite, setSuite] = useState(() => suiteDepart(file[0]));
  const [nouveauStatut, setNouveauStatut] = useState("");
  const [resultat, setResultat] = useState("");
  const [choixPerte, setChoixPerte] = useState({ motif: "", precision: "" });
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [bilan, setBilan] = useState({ reportes: 0, faits: 0, perdus: 0, passes: 0 });

  const p = file[index];
  const suivant = (cle) => {
    setBilan((b) => ({ ...b, [cle]: b[cle] + 1 }));
    setSuite(suiteDepart(file[index + 1]));
    setIndex((i) => i + 1);
    setMode("choix");
    setNouveauStatut("");
    setResultat("");
    setChoixPerte({ motif: "", precision: "" });
    setErreur("");
  };
  const executer = async (action, cle) => {
    setEnvoi(true);
    setErreur("");
    const r = await action();
    setEnvoi(false);
    if (r && r.erreur) { setErreur(r.erreur); return; }
    suivant(cle);
  };

  if (!p) {
    return (
      <FenetreSuivi titre={obligatoire ? "Mise à jour terminée" : "Remise à plat terminée"} onFermer={bloquant ? null : onFermer}>
        <div style={{ fontSize: 13, display: "grid", gap: 6 }}>
          {file.length === 0
            ? <div>Aucun prospect en retard : toutes les prochaines actions sont à jour.</div>
            : <>
                <div><b>{bilan.reportes}</b> reporté(s), <b>{bilan.faits}</b> avec une nouvelle suite, <b>{bilan.perdus}</b> classé(s) perdu(s).</div>
                {bilan.passes > 0 && <div style={{ color: WA, fontWeight: 800 }}>{bilan.passes} passé(s) sans décision : ils restent en retard.</div>}
              </>}
          {crmEnRetard > 0 && (
            <div style={{ color: "#9CA3AF" }}>{crmEnRetard} fiche(s) du CRM Clients en retard ne sont pas dans cette file : leur suivi se modifie dans le CRM.</div>
          )}
        </div>
        <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 14 }}>
          <button className="inv-btn inv-btn-gold" type="button" onClick={onFermer}>{obligatoire ? "Continuer" : "Fermer"}</button>
        </div>
      </FenetreSuivi>
    );
  }

  const retard = joursRetardSuite(p, jour);
  const report = reportAutorise(p.donnees);
  const compteurReports = libelleReports(p.donnees);
  // « Répondeur » sans changement d'étape compte comme un report : refusé au 3e.
  const repondeurBloque = resultat === "repondeur" && !nouveauStatut && !report.ok;
  return (
    <FenetreSuivi titre={`${obligatoire ? "À mettre à jour" : "Remise à plat"} — ${index + 1} / ${file.length}`} onFermer={bloquant ? null : onFermer} largeur={560}>
      {obligatoire && (
        <div style={{ display: "grid", gap: 4, marginBottom: 12, fontSize: 12.5 }}>
          <div>{explication}</div>
          {bloquant
            ? <div style={{ color: WA, fontWeight: 800 }}>La partie Invest est fermée tant que cette liste n'est pas terminée. Dès qu'elle l'est, tu retrouves l'accès normal.</div>
            : <div style={{ color: "#9CA3AF" }}>Période d'essai : tu peux encore remettre à plus tard. Bientôt, cet écran devra être terminé avant d'accéder à la partie Invest.</div>}
        </div>
      )}
      <div style={{ height: 4, background: "rgba(148,163,184,.2)", borderRadius: 4, marginBottom: 12 }}>
        <div style={{ height: 4, width: `${(index / file.length) * 100}%`, background: SU, borderRadius: 4 }} />
      </div>
      <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 900 }}>{prospectName(p)}</div>
        <div style={{ fontSize: 12, color: "#9CA3AF" }}>
          {libelleStatut(p.statut, statusOf(p.statut).label)}
          {p.responsable ? ` · ${conseillerDisplayName(p.responsable)}` : " · sans conseiller"}
          {p.source ? ` · ${p.source}` : ""}
        </div>
        {p.telephone && <a href={`tel:${p.telephone}`} style={{ fontSize: 13, fontWeight: 800 }}>{p.telephone}</a>}
        <div style={{ fontSize: 12.5, marginTop: 4, color: WA, fontWeight: 800 }}>
          {p.prochaine_action ? `« ${p.prochaine_action} »` : "Aucune prochaine action"}
          {retard === null ? " — sans date" : ` — prévue le ${fmtDate(p.date_prochaine_action)}, ${retard} jour(s) de retard`}
        </div>
        {compteurReports && (
          <div style={{ fontSize: 12, fontWeight: 800, color: report.ok ? WA : DA }}>{compteurReports}</div>
        )}
        {p.commentaire && <div style={{ fontSize: 12, color: "#9CA3AF", whiteSpace: "pre-wrap", maxHeight: 60, overflow: "hidden" }}>{p.commentaire}</div>}
      </div>

      {mode === "choix" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Reporter la même action</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {REPORTS.map((r) => (
                <button key={r.id} className="inv-btn inv-btn-out" type="button" disabled={envoi || !p.prochaine_action || !report.ok}
                  title={!report.ok ? report.raison : p.prochaine_action ? `Nouvelle date : ${fmtDate(dateReport(jour, r.id))}` : "Aucune action à reporter : choisir « Fait, prochaine étape »"}
                  onClick={() => executer(() => onReporter(p, dateReport(jour, r.id)), "reportes")}>
                  {r.label}
                </button>
              ))}
            </div>
            {!report.ok && (
              <div style={{ fontSize: 11.5, fontWeight: 800, color: DA, marginTop: 5 }}>Report impossible : {report.raison}.</div>
            )}
            {report.ok && !p.prochaine_action && (
              <div style={{ fontSize: 11.5, color: "#9CA3AF", marginTop: 5 }}>Aucune action à reporter : choisir « Fait, prochaine étape ».</div>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            <button className="inv-btn inv-btn-gold" type="button" disabled={envoi} onClick={() => { setMode("fait"); setErreur(""); }}>
              <Icon as={CheckCircle2} size={13} /> Fait, prochaine étape
            </button>
            <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={() => { setMode("perdu"); setErreur(""); }}>
              <Icon as={XCircle} size={13} /> Classer perdu
            </button>
            {bloquant ? null : obligatoire ? (
              <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={onFermer} style={{ marginLeft: "auto" }}
                title="Période d'essai : l'écran se rouvrira demain (ou à la prochaine ouverture de l'application)">
                Plus tard
              </button>
            ) : (
              <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={() => suivant("passes")} style={{ marginLeft: "auto" }}>
                Passer
              </button>
            )}
          </div>
        </div>
      )}

      {mode === "fait" && (
        <div style={{ display: "grid", gap: 10 }}>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Changer d'étape (facultatif)</div>
            <select className="inv-sel" value={nouveauStatut} onChange={(e) => setNouveauStatut(e.target.value)} style={{ height: 34 }}>
              <option value="">Rester en « {libelleStatut(p.statut, statusOf(p.statut).label)} »</option>
              {STATUTS.filter((s) => estActif(s.id) && s.id !== etapeAffichage(p.statut)).map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
            </select>
          </div>
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 5 }}>Résultat de l'action (obligatoire)</div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
              {RESULTATS_FAIT.map((r) => (
                <label key={r.id} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, cursor: "pointer" }}>
                  <input type="radio" name="resultat-fait" checked={resultat === r.id} onChange={() => { setResultat(r.id); setErreur(""); }} />
                  {r.label}
                </label>
              ))}
            </div>
            {resultat === "repondeur" && (
              <div style={{ fontSize: 11.5, color: repondeurBloque ? DA : "#9CA3AF", fontWeight: repondeurBloque ? 800 : 400, marginTop: 5 }}>
                {repondeurBloque
                  ? `Un répondeur n'est pas un échange : ${report.raison}.`
                  : "Un répondeur n'est pas un échange : il compte comme un report."}
              </div>
            )}
            {resultat === "pas_interesse" && (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 6, fontSize: 12 }}>
                <span>Pas intéressé : le classer perdu ?</span>
                <button className="inv-btn inv-btn-out inv-btn-sm" type="button" disabled={envoi}
                  onClick={() => { setMode("perdu"); setErreur(""); }}>
                  <Icon as={XCircle} size={12} /> Classer perdu
                </button>
              </div>
            )}
          </div>
          <ChampsSuite valeur={suite} onChange={(s) => { setSuite(s); setErreur(""); }} jour={jour} />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={() => setMode("choix")}>Retour</button>
            <button className="inv-btn inv-btn-gold" type="button" disabled={envoi || repondeurBloque}
              title={repondeurBloque ? report.raison : undefined}
              onClick={() => {
                const f = validerFait({ resultat, changementEtape: Boolean(nouveauStatut) }, p.donnees);
                if (!f.ok) { setErreur(f.erreur); return; }
                const v = validerSuiteEtLongTerme(suite, jour);
                if (!v.ok) { setErreur(v.erreur); return; }
                executer(() => onFait(p, suite, nouveauStatut || null, resultat), "faits");
              }}>{envoi ? "Enregistrement…" : "Enregistrer et suivant"}</button>
          </div>
        </div>
      )}

      {mode === "perdu" && (
        <div style={{ display: "grid", gap: 10 }}>
          <ChoixMotifPerte valeur={choixPerte} onChange={(c) => { setChoixPerte(c); setErreur(""); }} />
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
            <button className="inv-btn inv-btn-out" type="button" disabled={envoi} onClick={() => setMode("choix")}>Retour</button>
            <button className="inv-btn inv-btn-gold" type="button" disabled={envoi} onClick={() => {
              const v = validerPerte(choixPerte);
              if (!v.ok) { setErreur(v.erreur); return; }
              executer(() => onPerdu(p, v.raison_perte), "perdus");
            }}>{envoi ? "Enregistrement…" : "Classer perdu et suivant"}</button>
          </div>
        </div>
      )}

      {erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12, marginTop: 10 }}>{erreur}</div>}
      {urgence && <div style={{ borderTop: "1px solid rgba(148,163,184,.2)", marginTop: 14, paddingTop: 10 }}>{urgence}</div>}
    </FenetreSuivi>
  );
}

// ── « Ma journée » : la liste du jour de la personne connectée ──
// Contenu des blocs, tri et états vide / inconnu : journeeConseiller
// (prospectionSuivi.mjs). Ce composant n'écrit rien : « Appelé » rend la main
// au parent, qui ouvre la saisie rapide.
function LigneJournee({ ligne, onOuvrir, onAppele, T }) {
  const p = ligne.prospect;
  const temp = temperature(p);
  const tel = useContext(TelephoneProspection);
  return (
    <div data-ligne-journee style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "10px 12px", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, background: statusSoftBg(p.statut) }}>
      <div style={{ flex: "1 1 220px", minWidth: 0, display: "grid", gap: 3 }}>
        <button type="button" onClick={() => onOuvrir(p)} style={{ all: "unset", cursor: "pointer", fontWeight: 900, fontSize: 14, color: T.text, ...(tel ? { display: "flex", alignItems: "center", minHeight: 40, fontSize: 15 } : {}) }}>
          {prospectName(p)}
        </button>
        <div style={{ fontSize: 12, color: T.textSub }}>
          {libelleStatut(p.statut, statusOf(p.statut).label)} · {temp.label} · {temp.score}/100
        </div>
        <div style={{ fontSize: 12.5, fontWeight: 700, color: ligne.bloc === "retard" ? WA : T.text }}>
          {p.prochaine_action ? `« ${p.prochaine_action} »` : "Aucune prochaine action"}
          {ligne.retard === null ? " — sans date" : ligne.retard > 0 ? ` — prévue le ${fmtDate(p.date_prochaine_action)}, ${ligne.retard} jour(s) de retard` : ` — ${fmtDate(p.date_prochaine_action)}`}
        </div>
        {ligne.dateRdv && (ligne.rdvDuJour || ligne.bloc === "a_venir") && (
          <div style={{ fontSize: 12, fontWeight: 800, color: "#8B5CF6" }}>
            {ligne.rdvDuJour ? "RDV aujourd'hui" : `RDV le ${fmtDate(ligne.dateRdv)}`}
          </div>
        )}
      </div>
      {tel ? (
        // Téléphone : mêmes boutons que sur toutes les cartes (Appeler, SMS, E-mail, Appelé).
        <div style={{ flex: "1 1 100%", minWidth: 0 }}><ActionsProspectTelephone p={p} T={T} marge={0} /></div>
      ) : (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {p.telephone
          ? <a href={`tel:${p.telephone}`} className="inv-btn inv-btn-out" style={{ minHeight: 40, display: "inline-flex", alignItems: "center", gap: 6, textDecoration: "none" }}><Icon as={Phone} size={14} /> {p.telephone}</a>
          : <span style={{ fontSize: 12, color: T.textMuted }}>Pas de téléphone</span>}
        <button type="button" className="inv-btn inv-btn-gold" style={{ minHeight: 40 }} onClick={() => onAppele(p)}>
          <Icon as={CheckCircle2} size={14} /> Appelé
        </button>
      </div>
      )}
    </div>
  );
}

function VueMaJournee({ journee, nomAffiche, autrePersonne, peutChoisir, conseillerChoisi, options, onChoisirConseiller, onOuvrir, onAppele, onRecharger, role, T }) {
  const aQui = autrePersonne ? `au nom de ${nomAffiche}` : "à ton nom";
  return (
    <BlocCarte T={T} titre={autrePersonne ? `Journée de ${nomAffiche}` : "Ma journée"} icone={ListChecks} ton="bleu" padding="12px 14px">
      <div style={{ display: "grid", gap: 12 }} data-vue-journee>
        {/* Rappel du matin (tâche 5b) : invite le commercial à activer les
            notifications sur cet appareil, ou dit pourquoi c'est impossible ici. */}
        <BanniereNotificationsInvest role={role} T={T} autrePersonne={autrePersonne}/>
        {peutChoisir && (
          <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 12.5, fontWeight: 800 }}>
            Voir la journée de
            <select className="inv-sel" value={conseillerChoisi} onChange={(e) => onChoisirConseiller(e.target.value)} style={{ height: 34, fontSize: 13 }}>
              <option value="">Moi</option>
              {options.map((o) => <option key={o.key} value={o.label}>{o.label}</option>)}
            </select>
          </label>
        )}
        {journee.etat === "en_attente" && (
          <div style={{ fontSize: 13, color: T.textSub }}>Chargement de la liste des prospects…</div>
        )}
        {journee.etat === "impossible" && (
          <div style={{ display: "grid", gap: 6, fontSize: 13 }}>
            <div style={{ color: DA, fontWeight: 800 }}>Impossible d'afficher la journée : {journee.raison}.</div>
            <div style={{ color: T.textSub }}>Cela ne veut pas dire qu'il n'y a rien à faire.</div>
            <div><button type="button" className="inv-btn inv-btn-out" onClick={onRecharger}>Réessayer</button></div>
          </div>
        )}
        {journee.etat === "aucun_prospect" && (
          <div style={{ fontSize: 13, display: "grid", gap: 4 }}>
            <div style={{ fontWeight: 800 }}>Aucun prospect {aQui}.</div>
            <div style={{ color: T.textSub }}>
              {peutChoisir && !autrePersonne
                ? "Aucun prospect actif n'a ce nom comme responsable. Choisis un conseiller ci-dessus pour voir sa journée."
                : "Aucun prospect actif n'a ce nom comme responsable."}
            </div>
          </div>
        )}
        {journee.etat === "rien_de_prevu" && (
          <div style={{ fontSize: 13, fontWeight: 800, color: SU }}>
            Rien en retard, rien aujourd'hui ni dans les 7 jours ({journee.actifsAMonNom} prospect(s) actif(s) {aQui}).
          </div>
        )}
        {journee.etat === "ok" && journee.blocs.map((b) => (
          <div key={b.id} data-bloc-journee={b.id} style={{ display: "grid", gap: 8 }}>
            <div style={{ fontSize: 12, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".04em", color: b.id === "retard" && b.lignes.length ? DA : T.textSub }}>
              {b.titre} · {b.lignes.length}
            </div>
            {b.lignes.length === 0
              ? <div style={{ fontSize: 12.5, color: T.textMuted }}>{b.id === "retard" ? "Aucun retard." : "Rien de prévu."}</div>
              : b.lignes.map((l) => <LigneJournee key={l.prospect.id} ligne={l} onOuvrir={onOuvrir} onAppele={onAppele} T={T} />)}
          </div>
        ))}
        {journee.crmAMonNom > 0 && (
          <div style={{ fontSize: 12, color: T.textSub }}>
            {journee.crmAMonNom} fiche(s) du CRM Clients {aQui} ont une action en retard ou prévue : leur suivi se fait dans le CRM.
          </div>
        )}
      </div>
    </BlocCarte>
  );
}

// Saisie rapide « Appelé » : résultat obligatoire, note facultative, suite.
// Pensée pour le téléphone : une colonne, gros boutons. N'écrit rien : rend la
// main au parent (même chemin que « Fait, prochaine étape »).
function FenetreAppel({ prospect, jour, onEnregistrer, onClasserPerdu, onAnnuler }) {
  const p = prospect;
  const [resultat, setResultat] = useState("");
  const [note, setNote] = useState("");
  const [suite, setSuite] = useState(() => suiteDepart(p));
  const [passerEnRdv, setPasserEnRdv] = useState(true);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const propositions = propositionsApresAppel(resultat, p.statut);
  const changement = propositions.passerEnRdv && passerEnRdv;
  const report = reportAutorise(p.donnees);
  const repondeurBloque = resultat === "repondeur" && !report.ok;
  const libelleResultat = RESULTATS_FAIT.find((r) => r.id === resultat)?.label || "";
  const tel = useContext(TelephoneProspection);

  const enregistrer = async () => {
    const v = validerAppel({ resultat, suite, changementEtape: changement }, p.donnees, jour);
    if (!v.ok) { setErreur(v.erreur); return; }
    setEnvoi(true);
    setErreur("");
    const r = await onEnregistrer({ resultat, note, suite, nouveauStatut: changement ? "rdv" : null });
    setEnvoi(false);
    if (r && r.erreur) setErreur(r.erreur);
  };
  const gros = { minHeight: 44, width: "100%", justifyContent: "flex-start", fontSize: 14 };

  return (
    <FenetreSuivi titre={`Appel — ${prospectName(p)}`} onFermer={onAnnuler}>
      <div style={{ display: "grid", gap: 12 }} data-fenetre-appel>
        <div style={{ fontSize: 12.5, color: "#9CA3AF" }}>
          {libelleStatut(p.statut, statusOf(p.statut).label)}
          {p.prochaine_action ? ` · « ${p.prochaine_action} »` : ""}
          {p.telephone ? <> · <a href={`tel:${p.telephone}`} style={tel ? { fontWeight: 800, color: MARQUE.or500 } : { fontWeight: 800 }}>{p.telephone}</a></> : ""}
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 6 }}>Résultat de l'appel (obligatoire)</div>
          <div style={{ display: "grid", gap: 6 }}>
            {RESULTATS_FAIT.map((r) => (
              <button key={r.id} type="button" className={`inv-btn ${resultat === r.id ? "inv-btn-gold" : "inv-btn-out"}`} style={gros}
                aria-pressed={resultat === r.id} disabled={envoi}
                onClick={() => { setResultat(r.id); setErreur(""); }}>
                {r.label}
              </button>
            ))}
          </div>
          {resultat === "repondeur" && (
            <div style={{ fontSize: 12, color: repondeurBloque ? DA : "#9CA3AF", fontWeight: repondeurBloque ? 800 : 400, marginTop: 6 }}>
              {repondeurBloque
                ? `Un répondeur n'est pas un échange : ${report.raison}.`
                : "Un répondeur n'est pas un échange : il compte comme un report."}
            </div>
          )}
          {propositions.passerEnRdv && (
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, fontWeight: 800, marginTop: 8, cursor: "pointer" }}>
              <input type="checkbox" checked={passerEnRdv} onChange={(e) => setPasserEnRdv(e.target.checked)} />
              Passer l'étape en « RDV »
            </label>
          )}
          {propositions.classerPerdu && (
            <div style={{ display: "grid", gap: 6, marginTop: 8, fontSize: 12.5 }}>
              <span>Pas intéressé : le classer perdu ? (sinon, indique la suite ci-dessous)</span>
              <button type="button" className="inv-btn inv-btn-out" style={gros} disabled={envoi}
                onClick={() => onClasserPerdu({ resultat: libelleResultat, note })}>
                <Icon as={XCircle} size={14} /> Classer perdu
              </button>
            </div>
          )}
        </div>
        <div>
          <div style={{ fontSize: 11, fontWeight: 800, color: "#9CA3AF", marginBottom: 6 }}>Note (facultatif)</div>
          <textarea className="inv-inp" value={note} onChange={(e) => setNote(e.target.value)} rows={2}
            placeholder="Ex : rappeler après sa visite bancaire" style={{ width: "100%", textAlign: "left", padding: 8, minHeight: 56 }} />
        </div>
        <ChampsSuite valeur={suite} onChange={(s) => { setSuite(s); setErreur(""); }} jour={jour} />
        {erreur && <div style={{ color: DA, fontWeight: 800, fontSize: 12.5 }}>{erreur}</div>}
        <div style={{ display: "grid", gap: 6 }}>
          <button type="button" className="inv-btn inv-btn-gold" style={{ ...gros, justifyContent: "center" }}
            disabled={envoi || repondeurBloque} title={repondeurBloque ? report.raison : undefined} onClick={enregistrer}>
            {envoi ? "Enregistrement…" : "Enregistrer l'appel"}
          </button>
          <button type="button" className="inv-btn inv-btn-out" style={{ ...gros, justifyContent: "center" }} disabled={envoi} onClick={onAnnuler}>Annuler</button>
        </div>
      </div>
    </FenetreSuivi>
  );
}

const CLE_AFFICHER_TERMINEES = "profero.prospection.afficherSignePerdu";

function PipelineView({
  glisser,
  grouped,
  afficherTerminees,
  onBasculerTerminees,
  selectedId,
  dragOverStatus,
  onSelect,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDragLeave,
  onDrop,
  T,
}) {
  const visibles = colonnesAffichees(grouped, afficherTerminees);
  const masquees = grouped.filter((g) => !visibles.includes(g));
  return (
    <div>
    <div className="inv-prosp-filtres-tel" style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
      <QuickFilterButton
        active={afficherTerminees}
        icon={afficherTerminees ? EyeOff : Eye}
        label={afficherTerminees
          ? "Masquer Signé et Perdu"
          : `Afficher Signé (${masquees.find((g) => g.statut.id === "signe")?.prospects.length ?? 0}) et Perdu (${masquees.find((g) => g.statut.id === "perdu")?.prospects.length ?? 0})`}
        color={SU}
        onClick={onBasculerTerminees}
        T={T}
      />
    </div>
    <div
      className="inv-prospection-kanban"
      style={{
        "--inv-cols": colonnesPipeline(visibles.map((g) => g.statut.id)),
        "--inv-cols-tel": `repeat(${visibles.length}, minmax(${LARGEUR_COLONNE_TELEPHONE}px, ${LARGEUR_COLONNE_TELEPHONE}px))`,
      }}
    >
      {visibles.map(({ statut, prospects: items }) => (
        <PipelineColumn
          key={statut.id}
          statut={statut}
          prospects={items}
          selectedId={selectedId}
          dragOverStatus={dragOverStatus}
          onSelect={onSelect}
          onDragStart={onDragStart}
          onDragEnd={onDragEnd}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          glisser={glisser}
          T={T}
        />
      ))}
    </div>
    </div>
  );
}

// Vue « Par conseiller » : une colonne par conseiller, plus « À attribuer » en
// tête pour les contacts entrants que personne n'a encore pris. Glisser une
// carte dans la colonne d'un conseiller la lui attribue. On ne peut pas
// déposer dans « À attribuer » : seul un contact entrant y reste, jamais
// l'inverse.
function ConseillerBoardView({
  glisser, columns, selectedId, dragOverKey, onSelect, onDragStart, onDragEnd, onDragOverKey, onDragLeave, onDropKey, T,
}) {
  return (
    <div
      className="inv-prospection-kanban"
      style={{
        "--inv-cols": `repeat(${columns.length}, minmax(210px, 1fr))`,
        "--inv-cols-tel": `repeat(${columns.length}, minmax(${LARGEUR_COLONNE_TELEPHONE}px, ${LARGEUR_COLONNE_TELEPHONE}px))`,
      }}
    >
      {columns.map((col) => {
        const accepte = !col.aAttribuer;
        const activeDrop = accepte && dragOverKey === col.key;
        const color = col.aAttribuer ? "#F59E0B" : T.accent;
        return (
          <div
            key={col.key}
            onDragOver={accepte ? (e) => onDragOverKey(e, col.key) : undefined}
            onDragLeave={accepte ? onDragLeave : undefined}
            onDrop={accepte ? (e) => onDropKey(e, col) : undefined}
            style={{
              background: activeDrop ? `${color}18` : T.card,
              border: `1px solid ${activeDrop ? color : T.border}`,
              borderTop: `3px solid ${color}`,
              borderRadius: 16,
              boxShadow: "0 1px 3px rgba(0,0,0,0.18)",
              padding: 8,
              minWidth: 0,
              alignSelf: "start",
              transition: "background .12s ease, border-color .12s ease",
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 8, padding: "2px 2px 8px", borderBottom: `1px solid ${T.rowBorder || T.border}` }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ color: T.textSub, fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.8, textTransform: "uppercase", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{col.label}</div>
                <div style={{ color: T.textMuted, fontSize: 10.5, marginTop: 2 }}>
                  {col.aAttribuer ? "Contacts entrants à attribuer" : `${col.actifs} en cours`}
                </div>
              </div>
              <span style={{ minWidth: 22, textAlign: "center", padding: "1px 7px", borderRadius: 999, background: `${color}22`, color, fontSize: 12, fontWeight: 800, flexShrink: 0 }}>{col.prospects.length}</span>
            </div>
            {col.prospects.length === 0 ? (
              <div style={{ border: `1px dashed ${T.border}`, borderRadius: RADIUS.md, color: T.textMuted, fontSize: 11, textAlign: "center", padding: "14px 6px" }}>
                {col.aAttribuer ? "Aucun contact en attente d'attribution" : (glisser ? "Déposer ici pour attribuer" : "Aucun prospect")}
              </div>
            ) : (
              col.prospects.map((p) => (
                <ProspectDragCard
                  key={p.id}
                  p={p}
                  showStatus
                  glisser={glisser}
                  selected={selectedId === p.id}
                  onClick={() => onSelect(p)}
                  onDragStart={onDragStart}
                  onDragEnd={onDragEnd}
                  T={T}
                />
              ))
            )}
          </div>
        );
      })}
    </div>
  );
}

function FicheSection({ title, icon, children, T, accent, helper }) {
  const color = accent || T.accent;

  return (
    <section
      style={{
        border: `1px solid ${T.border}`,
        borderRadius: 20,
        padding: 12,
        marginBottom: 12,
        background: "linear-gradient(135deg, rgba(255,255,255,.045), rgba(255,255,255,.022))",
        boxShadow: "0 14px 35px rgba(2,6,23,.14)",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span
            style={{
              width: 28,
              height: 28,
              borderRadius: 11,
              display: "grid",
              placeItems: "center",
              background: `${color}18`,
              color,
              border: `1px solid ${color}35`,
              flexShrink: 0,
            }}
          >
            <Icon as={icon} size={14} />
          </span>

          <div style={{ minWidth: 0 }}>
            <div style={{ color: T.text, fontSize: 13, fontWeight: 950 }}>
              {title}
            </div>
            {helper && (
              <div style={{ color: T.textMuted, fontSize: 11, marginTop: 2, lineHeight: 1.3 }}>
                {helper}
              </div>
            )}
          </div>
        </div>
      </div>

      {children}
    </section>
  );
}

function ProspectHistoryCard({ actions, T }) {
  const count = actions?.length || 0;

  return (
    <section
      style={{
        border: `1px solid ${T.accent}55`,
        borderRadius: 22,
        padding: 16,
        margin: "0 0 16px",
        background: "linear-gradient(135deg, rgba(201,163,74,.16), rgba(255,255,255,.035))",
        boxShadow: "0 20px 55px rgba(2,6,23,.22)",
      }}
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "flex-start",
          gap: 10,
          marginBottom: 9,
        }}
      >
        <div style={{ display: "flex", gap: 8, alignItems: "center", minWidth: 0 }}>
          <span
            style={{
              width: 38,
              height: 38,
              borderRadius: 15,
              display: "grid",
              placeItems: "center",
              background: `${T.accent}18`,
              color: T.accent,
              border: `1px solid ${T.accent}35`,
              flexShrink: 0,
            }}
          >
            <Icon as={ListChecks} size={18} />
          </span>

          <div style={{ minWidth: 0 }}>
            <div style={{ color: T.text, fontSize: 17, fontWeight: 950 }}>
              Historique des échanges
            </div>
            <div style={{ color: T.textSub, fontSize: 12.5, marginTop: 3, lineHeight: 1.35 }}>
              Tous les échanges, tâches assignées, changements de statut et mises à jour de suivi sont tracés ici.
            </div>
          </div>
        </div>

        <Badge color={T.accent} T={T}>
          {count} action{count > 1 ? "s" : ""}
        </Badge>
      </div>

      <div style={{ maxHeight: 390, overflowY: "auto", paddingRight: 6 }}>
        {count === 0 ? (
          <div
            style={{
              color: T.textMuted,
              fontSize: 13,
              padding: 14,
              border: `1px dashed ${T.border}`,
              borderRadius: 14,
              background: "rgba(255,255,255,.025)",
            }}
          >
            Aucun échange historisé pour le moment.
          </div>
        ) : (
          actions.map((a) => <ActionRow key={a.id} action={a} T={T} />)
        )}
      </div>
    </section>
  );
}

function ProspectSummaryCard({ prospect, T }) {
  const detail = transformationScoreDetail(prospect);
  const conseiller = conseillerDisplayName(prospect.responsable) || "Conseiller non renseigné";
  const action = txt(prospect.prochaine_action) || "Action à définir";
  const actionDate = dateOnly(prospect.date_prochaine_action);
  const etape = txt(prospect.prochain_point_etape) || "Point d’étape à définir";
  const etapeDate = dateOnly(prospect.date_prochain_point_etape);
  const isActionLate = actionDate && actionDate < todayIso();

  const summaryItems = [
    {
      label: "Conseiller",
      value: conseiller,
      icon: Users,
      color: T.accent,
    },
    {
      label: "Action à faire",
      value: action,
      helper: actionDate ? fmtDate(actionDate) : "Date à définir",
      icon: Clock,
      color: isActionLate ? DA : WA,
    },
    {
      label: "Point d’étape",
      value: etape,
      helper: etapeDate ? fmtDate(etapeDate) : "Date à définir",
      icon: CalendarDays,
      color: "#8B5CF6",
    },
    {
      label: "Score",
      value: `${detail.label} · ${detail.score}/100`,
      icon: TrendingUp,
      color: detail.color,
    },
  ];

  return (
    <div
      style={{
        border: `1px solid ${T.border}`,
        borderRadius: 20,
        padding: 12,
        margin: "10px 0 14px",
        background: "linear-gradient(135deg, rgba(255,255,255,.06), rgba(255,255,255,.025))",
      }}
    >
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
          gap: 9,
        }}
      >
        {summaryItems.map((item) => (
          <div
            key={item.label}
            style={{
              border: `1px solid ${item.color}35`,
              background: `${item.color}10`,
              borderRadius: 16,
              padding: 10,
              display: "flex",
              alignItems: "center",
              gap: 9,
              minWidth: 0,
            }}
          >
            <div
              style={{
                width: 32,
                height: 32,
                borderRadius: 12,
                background: `${item.color}18`,
                border: `1px solid ${item.color}45`,
                color: item.color,
                display: "grid",
                placeItems: "center",
                flexShrink: 0,
              }}
            >
              <Icon as={item.icon} size={14} />
            </div>

            <div style={{ minWidth: 0 }}>
              <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em" }}>
                {item.label}
              </div>
              <div
                style={{
                  color: T.text,
                  fontSize: 12.5,
                  fontWeight: 950,
                  marginTop: 3,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
                title={item.value}
              >
                {item.value}
              </div>
              {item.helper && (
                <div style={{ color: item.color, fontSize: 10.5, fontWeight: 900, marginTop: 2 }}>
                  {item.helper}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function ScoreTransformationCard({ prospect, T }) {
  const detail = transformationScoreDetail(prospect);
  const maxBreakdown = 35;
  const explication = expliquerScore(detail);

  const breakdownRows = [
    ["Intention", detail.breakdown.intention, 35],
    ["Avancement", detail.breakdown.avancement, 25],
    ["Qualification", detail.breakdown.qualification, 25],
    ["Suivi", detail.breakdown.suivi, 15],
  ];

  return (
    <div
      style={{
        border: `1px solid ${detail.color}45`,
        borderRadius: 22,
        padding: 12,
        margin: "0 0 12px",
        background: `linear-gradient(135deg, ${detail.color}18, rgba(255,255,255,.035))`,
        boxShadow: `0 18px 45px ${detail.color}14`,
      }}
    >
            <div data-score-compact="oui" style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
        <div style={{ flexShrink: 0 }}>
          <div style={{ color: detail.color, fontSize: 26, lineHeight: 1, fontWeight: 950 }}>{detail.score}/100</div>
          <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".06em", marginTop: 3 }}>Score de transformation</div>
        </div>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <div data-phrase-score="oui" style={{ color: T.text, fontSize: 13.5, fontWeight: 800, lineHeight: 1.35 }}>{explication.phrase}</div>
          {explication.pesePlus && <div style={{ color: T.textSub, fontSize: 11.5, marginTop: 2 }}>{explication.pesePlus}</div>}
          <div style={{ height: 6, borderRadius: 999, background: "rgba(148,163,184,.18)", overflow: "hidden", marginTop: 7 }}>
            <div style={{ width: `${Math.max(3, detail.score)}%`, height: "100%", background: detail.color, borderRadius: 999 }} />
          </div>
        </div>
      </div>

      <details style={{ marginTop: 8 }}>
        <summary style={{ cursor: "pointer", color: T.textMuted, fontSize: 11.5, fontWeight: 800 }}>Voir le détail du score</summary>
<div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
          gap: 14,
          alignItems: "stretch",
          marginTop: 10,
        }}
      >
        <div
          style={{
            border: `1px solid ${T.border}`,
            borderRadius: 18,
            padding: 12,
            background: "rgba(255,255,255,.026)",
            minHeight: 126,
          }}
        >
          <div style={{ color: T.textMuted, fontSize: 10.5, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 9 }}>
            Décomposition du score
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
              gap: 8,
            }}
          >
            {breakdownRows.map(([label, value, max]) => (
              <div
                key={label}
                style={{
                  border: `1px solid ${T.border}`,
                  background: "rgba(255,255,255,.035)",
                  borderRadius: 14,
                  padding: "8px 10px",
                  minWidth: 0,
                }}
              >
                <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".06em", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {label}
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "baseline", marginTop: 5 }}>
                  <span style={{ color: T.text, fontSize: 16, fontWeight: 950 }}>{value}</span>
                  <span style={{ color: T.textMuted, fontSize: 10.5, fontWeight: 850 }}>/{max}</span>
                </div>
                <div style={{ height: 6, borderRadius: 999, background: "rgba(148,163,184,.18)", overflow: "hidden", marginTop: 7 }}>
                  <div
                    style={{
                      height: "100%",
                      width: `${Math.max(0, Math.min(100, (Number(value || 0) / Number(max || maxBreakdown)) * 100))}%`,
                      background: detail.color,
                      borderRadius: 999,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <div
          style={{
            border: `1px solid ${T.border}`,
            borderRadius: 18,
            padding: 12,
            background: "rgba(255,255,255,.026)",
            minHeight: 126,
            display: "grid",
            gridTemplateColumns: detail.penalties.length > 0 ? "1fr 1fr" : "1fr",
            gap: 10,
          }}
        >
          <div>
            <div style={{ color: T.textMuted, fontSize: 10.5, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 7 }}>
              Motifs positifs
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              {detail.reasons.slice(0, 4).map((reason) => (
                <div key={reason} style={{ color: T.textSub, fontSize: 11.3, lineHeight: 1.35 }}>
                  • {reason}
                </div>
              ))}
              {detail.reasons.length === 0 && (
                <div style={{ color: T.textMuted, fontSize: 11.3 }}>Aucun signal fort identifié.</div>
              )}
            </div>
          </div>

          {detail.penalties.length > 0 && (
            <div>
              <div style={{ color: T.textMuted, fontSize: 10.5, fontWeight: 950, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 7 }}>
                Vigilance
              </div>
              <div style={{ display: "grid", gap: 4 }}>
                {detail.penalties.slice(0, 4).map((penalty) => (
                  <div key={penalty} style={{ color: WA, fontSize: 11.3, lineHeight: 1.35 }}>
                    • {penalty}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
      </details>
    </div>
  );
}

function FluidifyDetailCard({ prospect, T }) {
  const data = fluidifyData(prospect);

  if (!hasFluidifyData(prospect)) return null;

  const rows = [
    ["ICP", data.icp],
    ["Funnel", data.funnel],
    ["Statut conversation", data.statut_conversation],
    ["Type de réponse", data.type_reponse],
    ["Date lancement campagne", data.date_lancement_campagne ? fmtDate(data.date_lancement_campagne) : "—"],
    ["Import Profero", data.imported_at ? fmtDateTimeMaybe(data.imported_at) : "—"],
  ];

  const hasLinkedIn = Boolean(data.linkedin);
  const hasLemlist = Boolean(data.lien_conversation_lemlist);

  return (
    <div
      style={{
        border: `1px solid ${T.accent}35`,
        borderRadius: 18,
        padding: 12,
        margin: "10px 0 12px",
        background: "linear-gradient(135deg, rgba(201,163,74,.13), rgba(255,255,255,.035))",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "flex-start", marginBottom: 10 }}>
        <div>
          <div style={{ color: T.text, fontSize: 13, fontWeight: 950, display: "flex", alignItems: "center", gap: 7 }}>
            <Icon as={Target} size={14} />
            Informations Fluidify
          </div>
          <div style={{ color: T.textMuted, fontSize: 11, marginTop: 2 }}>
            Données reçues automatiquement depuis Saleslab / Fluidify
          </div>
        </div>

        <Badge color={T.accent} T={T}>Source Fluidify</Badge>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
          gap: 8,
        }}
      >
        {rows.map(([label, value]) => (
          <div
            key={label}
            style={{
              border: `1px solid ${T.border}`,
              background: "rgba(255,255,255,.035)",
              borderRadius: 14,
              padding: "8px 10px",
              minHeight: 52,
            }}
          >
            <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".06em" }}>
              {label}
            </div>
            <div style={{ color: T.text, fontSize: 12.5, fontWeight: 800, marginTop: 4, lineHeight: 1.35 }}>
              {value || "—"}
            </div>
          </div>
        ))}
      </div>

      {(data.commentaires || hasLinkedIn || hasLemlist) && (
        <div style={{ marginTop: 10, display: "grid", gap: 8 }}>
          {data.commentaires && (
            <div
              style={{
                border: `1px solid ${T.border}`,
                background: "rgba(255,255,255,.035)",
                borderRadius: 14,
                padding: 10,
              }}
            >
              <div style={{ color: T.textMuted, fontSize: 10, fontWeight: 900, textTransform: "uppercase", letterSpacing: ".06em", marginBottom: 4 }}>
                Commentaires Fluidify
              </div>
              <div style={{ color: T.textSub, fontSize: 12.5, lineHeight: 1.5, whiteSpace: "pre-wrap" }}>
                {data.commentaires}
              </div>
            </div>
          )}

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {hasLinkedIn && (
              <a
                className="inv-btn inv-btn-out inv-btn-sm"
                href={data.linkedin}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: "none" }}
              >
                <Icon as={ExternalLink} size={12} />
                Ouvrir LinkedIn
              </a>
            )}

            {hasLemlist && (
              <a
                className="inv-btn inv-btn-out inv-btn-sm"
                href={data.lien_conversation_lemlist}
                target="_blank"
                rel="noreferrer"
                style={{ textDecoration: "none" }}
              >
                <Icon as={ExternalLink} size={12} />
                Conversation Lemlist
              </a>
            )}

            <button
              className="inv-btn inv-btn-out inv-btn-sm"
              type="button"
              onClick={() => navigator.clipboard?.writeText(JSON.stringify(data, null, 2))}
            >
              <Icon as={Copy} size={12} />
              Copier données Fluidify
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function SectionTitle({ icon, title, T }) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 8,
        color: T.text,
        fontSize: 12,
        fontWeight: 950,
        margin: "12px 0 8px",
        paddingTop: 2,
      }}
    >
      <span
        style={{
          width: 24,
          height: 24,
          borderRadius: 9,
          display: "grid",
          placeItems: "center",
          background: `${T.accent}18`,
          color: T.accent,
          border: `1px solid ${T.accent}35`,
        }}
      >
        <Icon as={icon} size={13} />
      </span>
      {title}
    </div>
  );
}

function ActionRow({ action, T }) {
  const author = txt(
    action.created_by ||
    action.auteur ||
    action.donnees?.auteur ||
    action.donnees?.created_by ||
    ""
  );

  return (
    <div
      style={{
        padding: 14,
        marginBottom: 11,
        border: `1px solid ${action.donnees?.tache_assignee ? T.accent + "55" : T.border}`,
        borderLeft: `4px solid ${action.donnees?.tache_assignee ? T.accent : T.accent + "80"}`,
        borderRadius: 16,
        background: action.donnees?.tache_assignee
          ? "linear-gradient(135deg, rgba(201,163,74,.13), rgba(255,255,255,.035))"
          : "linear-gradient(135deg, rgba(255,255,255,.06), rgba(255,255,255,.025))",
        boxShadow: "0 10px 26px rgba(2,6,23,.16)",
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ color: T.text, fontWeight: 950, fontSize: 14, textTransform: "capitalize" }}>
            {action.donnees?.tache_assignee || action.type_action === "tache" ? "Tâche assignée" : (action.type_action || "note")}
          </div>

          <div style={{ color: T.textMuted, fontSize: 11.5, marginTop: 4, display: "flex", alignItems: "center", gap: 6 }}>
            <Icon as={Users} size={12} />
            <span>{author || "Collaborateur non renseigné"}</span>
          </div>
        </div>

        <div style={{ color: T.textSub, fontSize: 12, fontWeight: 850, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
          {fmtDate(action.date_action)}
        </div>
      </div>

      <div style={{ color: T.text, fontSize: 14.5, marginTop: 10, lineHeight: 1.5, fontWeight: 700, whiteSpace: "pre-wrap" }}>
        {action.resume}
      </div>

      {action.donnees?.tache_assignee && (
        <div
          style={{
            marginTop: 10,
            padding: "8px 10px",
            borderRadius: 12,
            border: `1px solid ${T.accent}35`,
            background: `${T.accent}10`,
            color: T.textSub,
            fontSize: 11.5,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            gap: 5,
            flexWrap: "wrap",
          }}
        >
          <Icon as={Users} size={12} />
          <span>
            Tâche assignée à {action.donnees?.collaborateur || action.donnees?.collaborateur_email || "collaborateur"}
            {action.donnees?.date_echeance ? ` · échéance ${fmtDate(action.donnees.date_echeance)}` : ""}
          </span>
        </div>
      )}

      {(action.prochaine_action || action.date_prochaine_action) && (
        <div
          style={{
            marginTop: 9,
            padding: "8px 10px",
            borderRadius: 12,
            border: `1px solid ${T.border}`,
            background: "rgba(255,255,255,.04)",
            color: T.textSub,
            fontSize: 11.5,
            fontWeight: 800,
            display: "flex",
            alignItems: "center",
            gap: 5,
          }}
        >
          <Icon as={Clock} size={10} />
          <span>
            Suite prévue : {action.prochaine_action || "Action à définir"}
            {action.date_prochaine_action ? ` · ${fmtDate(action.date_prochaine_action)}` : ""}
          </span>
        </div>
      )}
    </div>
  );
}

// Blocage de la partie Invest (tâche 3b) :
//   dateBascule   — date de bascule réglée par l'admin (lue par PageInvest) ;
//   onEtatBlocage — PageInvest est prévenue de l'état du blocage (même calcul
//                   que l'écran : etatBlocageInvest) ;
//   modeBlocage   — la page n'affiche que l'écran de blocage (mise à jour
//                   obligatoire, consultation d'urgence), rien d'autre.
export default function Prospection({ profil, T = THEMES_INV.dark, initialFilter = null, peutOpportunites = false, onNavigate = null, dateBascule = null, onEtatBlocage = null, modeBlocage = false }) {
  const [prospects, setProspects] = useState([]);
  const [selected, setSelected] = useState(null);
  const [isCreating, setIsCreating] = useState(false);
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [actions, setActions] = useState([]);
  const [actionForm, setActionForm] = useState({ ...EMPTY_ACTION });

  const [query, setQuery] = useState("");
  const [quickFilter, setQuickFilter] = useState("all");
  const [advisorFilter, setAdvisorFilter] = useState("all");
  // « Ma journée » est la vue d'arrivée d'un commercial ; le pipeline pour les autres rôles.
  const [viewMode, setViewMode] = useState(() => vueParDefaut(profil?.role));
  const [conseillerJournee, setConseillerJournee] = useState(""); // "" = la personne connectée
  const [appelEnCours, setAppelEnCours] = useState(null); // prospect de la saisie rapide « Appelé »
  const [demandeSuite, setDemandeSuite] = useState(null); // { prospect, nouveauStatut } ou { prospect, echange }
  const [demandePerte, setDemandePerte] = useState(null); // { prospect }
  const [remiseAPlatOuverte, setRemiseAPlatOuverte] = useState(null); // file figée à l'ouverture
  // Colonnes « Signé » et « Perdu » masquées par défaut ; choix mémorisé sur cet appareil.
  const [afficherTerminees, setAfficherTerminees] = useState(() => {
    try { return localStorage.getItem(CLE_AFFICHER_TERMINEES) === "1"; } catch { return false; }
  });
  const basculerTerminees = useCallback(() => {
    setAfficherTerminees((v) => {
      try { localStorage.setItem(CLE_AFFICHER_TERMINEES, v ? "0" : "1"); } catch { /* stockage indisponible */ }
      return !v;
    });
  }, []);
  const [bulkImportOpen, setBulkImportOpen] = useState(false);
  const [importAideOpen, setImportAideOpen] = useState(false);
  const telephone = useIsMobile();
  // Téléphone (projet invest-mobile, 4a + 7a) : panneaux repliés de l'en-tête
  // et prospect dont l'appel vient d'être lancé (on propose alors de noter le
  // résultat, sans l'imposer). Rien de tout cela n'existe sur ordinateur.
  const [actionsOuvertes, setActionsOuvertes] = useState(false);
  const [filtresOuverts, setFiltresOuverts] = useState(false);
  const [autresVuesOuvertes, setAutresVuesOuvertes] = useState(false);
  const [appelANoter, setAppelANoter] = useState(null);
  const contexteTelephone = useMemo(() => (telephone ? {
    // « Appelé » : la saisie rapide existante (FenetreAppel → enregistrerAppel).
    onAppele: (p) => { setAppelANoter(null); setAppelEnCours(p); },
    onAppelLance: (p) => setAppelANoter(p),
    appelANoterId: appelANoter?.id || null,
  } : null), [telephone, appelANoter]);
  const [bulkImportText, setBulkImportText] = useState(() => loadDraft("invest-prospection-import") || "");
  const [loading, setLoading] = useState(true);
  // État du chargement de la liste : "en_cours" | "erreur" | "ok". Sert à ne
  // jamais conclure « rien à mettre à jour » quand la liste n'a pas pu être lue.
  const [chargementListe, setChargementListe] = useState("en_cours");
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const importInputRef = useRef(null);

  const [draggingId, setDraggingId] = useState(null);
  const [dragOverStatus, setDragOverStatus] = useState(null);

  const [msg, setMsg] = useState("");
  const [error, setError] = useState("");
  const [mailNotice, setMailNotice] = useState(null);

  const setField = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  // ── Brouillons localStorage (perte de saisie sur reload/crash) ────────────
  // Snapshot JSON de la fiche telle qu'elle a été hydratée (BDD ou vierge) :
  // le brouillon n'est sauvegardé que si la saisie s'en écarte.
  const formSnapRef = useRef("");

  const formDraftKey = isCreating || selected ? "invest-prospect-" + (selected?.id || "new") : null;
  useEffect(() => {
    if (!formDraftKey) return;
    if (JSON.stringify(form) !== formSnapRef.current) saveDraft(formDraftKey, form);
    else clearDraft(formDraftKey);
  }, [form, formDraftKey]);

  const actionDraftKey = selected?.id ? "invest-prospect-action-" + selected.id : null;
  useEffect(() => {
    if (!actionDraftKey) return;
    if (JSON.stringify(actionForm) !== JSON.stringify({ ...EMPTY_ACTION })) saveDraft(actionDraftKey, actionForm);
    else clearDraft(actionDraftKey);
  }, [actionForm, actionDraftKey]);

  useEffect(() => {
    if (String(bulkImportText || "").trim()) saveDraft("invest-prospection-import", bulkImportText);
    else clearDraft("invest-prospection-import");
  }, [bulkImportText]);

  const showMailNotice = useCallback((type, text) => {
    setMailNotice({ type, text });
    window.setTimeout(() => setMailNotice(null), 5200);
  }, []);

  const loadProspects = useCallback(async () => {
    setLoading(true);
    setChargementListe("en_cours");
    setError("");

    const { data, error: err } = await supabase
      .from("invest_prospects")
      .select("*")
      .eq("is_deleted", false)
      .order("updated_at", { ascending: false });

    if (err) {
      setError(err.message || "Erreur de chargement");
      setProspects([]);
      setChargementListe("erreur");
    } else {
      // Les fiches « Prospect » du CRM Clients apparaissent aussi ici (en lecture,
      // sans copie) ; une personne déjà présente dans la table n'est pas doublée.
      const { data: clients, error: errClients } = await supabase
        .from("invest_clients")
        .select("id,nom,prenom,email,telephone,statut,conseiller,source,budget,prochaine_action,date_prochaine_action,created_at,strategie_data");
      if (errClients) {
        setError(`Les fiches « Prospect » du CRM Clients n'ont pas pu être chargées (${errClients.message}) : elles ne sont pas affichées ici.`);
        setProspects(data || []);
      } else {
        setProspects([...(data || []), ...fichesCrmEnProspects({ prospects: data || [], clients: clients || [] })]);
      }
      // Les fiches du CRM ne sont jamais dans la file « À mettre à jour » :
      // leur échec de chargement n'empêche pas la vérification.
      setChargementListe("ok");
    }

    setLoading(false);
  }, []);

  // Personnes déjà connues (prospects + fiches clients), relues à chaque saisie :
  // un collègue a pu créer la même personne il y a une minute.
  const lireConnus = async () => {
    const [rp, rc] = await Promise.all([
      supabase.from("invest_prospects").select("id,nom,prenom,email,telephone,statut,converted_client_id,is_deleted").eq("is_deleted", false),
      supabase.from("invest_clients").select("id,nom,prenom,email,telephone,statut"),
    ]);
    if (rp.error || rc.error) return { erreur: (rp.error || rc.error).message, prospects: [], clients: [] };
    return { erreur: null, prospects: rp.data || [], clients: rc.data || [] };
  };

  const ouvrirExistant = (doublon) => {
    if (doublon.type === "client") {
      if (onNavigate) onNavigate("crm", NAV.ficheClient(doublon.id));
      else setMsg("Cette personne a une fiche dans le CRM Clients : ouvre le CRM pour la consulter.");
      return;
    }
    const p = prospects.find((x) => String(x.id) === String(doublon.id));
    if (p) selectProspect(p);
  };

  const loadActions = useCallback(async (id) => {
    if (!id) {
      setActions([]);
      return;
    }

    const { data } = await supabase
      .from("invest_prospect_actions")
      .select("*")
      .eq("prospect_id", id)
      .order("date_action", { ascending: false })
      .limit(50);

    setActions(data || []);
  }, []);

  const notifyNewProspectByEmail = useCallback(async (prospect, mode = "création") => {
    if (!prospect?.id) {
      return { ok: false, message: "Prospect introuvable pour la notification." };
    }

    try {
      const { data, error: notifyErr } = await supabase.functions.invoke("notify-new-prospect", {
        body: {
          to: NEW_PROSPECT_NOTIFICATION_EMAIL,
          mode,
          prospect: {
            id: prospect.id,
            nom: prospect.nom || "",
            prenom: prospect.prenom || "",
            societe: prospect.societe || "",
            telephone: prospect.telephone || "",
            email: prospect.email || "",
            source: prospect.source || "",
            responsable: prospect.responsable || "",
            objectif: prospect.objectif || "",
            budget_global: prospect.budget_global || null,
            zone_recherche: prospect.zone_recherche || "",
            prochaine_action: prospect.prochaine_action || "",
            date_prochaine_action: prospect.date_prochaine_action || null,
            date_rdv: prospect.date_rdv || null,
            honoraires_estimes_ht: prospect.honoraires_estimes_ht || prospect.ca_potentiel_ht || null,
            commentaire: prospect.commentaire || "",
            created_at: prospect.created_at || new Date().toISOString(),
          },
        },
      });

      if (notifyErr) {
        const details = notifyErr?.message || JSON.stringify(notifyErr);
        console.warn("Notification nouveau prospect non envoyée", notifyErr);
        return { ok: false, message: details || "Erreur Edge Function notify-new-prospect." };
      }

      if (!data?.ok) {
        const details = data?.error || data?.warning || data?.message || "La fonction notify-new-prospect n'a pas confirmé l'envoi du mail.";
        console.warn("Notification nouveau prospect non confirmée", data);
        return { ok: false, message: details };
      }

      return { ok: true, message: `Mail envoyé via ${data.provider || "notification"}.` };
    } catch (err) {
      const details = err?.message || String(err);
      console.warn("Notification nouveau prospect non envoyée", err);
      return { ok: false, message: details || "Erreur inconnue pendant l'envoi du mail." };
    }
  }, []);


  const notifySignedProspectByEmail = useCallback(async (prospect, mode = "passage en signé") => {
    const result = await notifyNewProspectByEmail(prospect, mode);

    showMailNotice(
      result.ok ? "success" : "warning",
      result.ok
        ? `Mail de signature envoyé à ${NEW_PROSPECT_NOTIFICATION_EMAIL}.`
        : `Prospect signé, mais le mail de signature n'a pas été confirmé. Détail : ${result.message || "fonction notify-new-prospect non confirmée"}`
    );

    return result;
  }, [notifyNewProspectByEmail, showMailNotice]);

  const notifyAssignedTaskByEmail = useCallback(async ({ prospect, task }) => {
    const email = txt(task?.email);

    if (!email) {
      return { ok: false, message: "Email collaborateur manquant." };
    }

    try {
      const { data, error: notifyErr } = await supabase.functions.invoke("notify-new-prospect", {
        body: {
          to: email,
          mode: "tâche assignée",
          event_type: "task_assigned",
          task,
          prospect: {
            id: prospect?.id || selected?.id || "",
            nom: prospect?.nom || form.nom || "",
            prenom: prospect?.prenom || form.prenom || "",
            societe: prospect?.societe || form.societe || "",
            telephone: prospect?.telephone || form.telephone || "",
            email: prospect?.email || form.email || "",
            source: prospect?.source || form.source || "",
            responsable: prospect?.responsable || form.responsable || "",
            objectif: prospect?.objectif || form.objectif || "",
            budget_global: prospect?.budget_global || form.budget_global || null,
            zone_recherche: prospect?.zone_recherche || form.zone_recherche || "",
            prochaine_action: task?.title || form.prochaine_action || "",
            date_prochaine_action: task?.date || form.date_prochaine_action || null,
            commentaire: prospect?.commentaire || form.commentaire || "",
          },
        },
      });

      if (notifyErr) {
        return { ok: false, message: notifyErr?.message || JSON.stringify(notifyErr) };
      }

      if (!data?.ok) {
        return { ok: false, message: data?.error || data?.message || "Mail tâche non confirmé." };
      }

      return { ok: true, message: `Mail envoyé à ${email}.` };
    } catch (err) {
      return { ok: false, message: err?.message || String(err) };
    }
  }, [form, selected?.id]);

  useEffect(() => {
    loadProspects();
  }, [loadProspects]);

  useEffect(() => {
    loadActions(selected?.id);
  }, [selected?.id, loadActions]);

  const stats = useMemo(() => {
    const actifs = prospects.filter((p) => !["perdu", "converti", "signe"].includes(p.statut)).length;
    const rdv = prospects.filter((p) => p.date_rdv && dateOnly(p.date_rdv) >= todayIso()).length;
    const relances = prospects.filter((p) => isLate(p.date_prochaine_action) && !["perdu", "converti"].includes(p.statut)).length;
    const relancePipeline = prospects.filter((p) => ["relance", "relance_1", "relance_2"].includes(p.statut)).length;
    const today = prospects.filter((p) => isTodayOrLate(p.date_prochaine_action) && !["perdu", "converti", "signe"].includes(p.statut)).length;
    const hot = prospects.filter((p) => temperature(p).label === "Chaud" && !["perdu", "converti", "signe"].includes(p.statut)).length;
    const ca = prospects.reduce((s, p) => s + (Number(p.ca_potentiel_ht || p.honoraires_estimes_ht || 0) || 0), 0);

    const nbAvecMontant = prospects.filter((p) => moneyValue(p) > 0).length;

    return { actifs, rdv, relances, relancePipeline, today, hot, ca, nbAvecMontant };
  }, [prospects]);

  // Tuiles du haut : « non disponible » tant que la liste n'est pas chargée ou si le chargement a échoué.
  const tuiles = useMemo(
    () => valeursTuiles(prospects.length === 0 && (loading || error) ? null : stats),
    [stats, prospects.length, loading, error],
  );

  const planningBuckets = useMemo(() => {
    const today = todayIso();
    const tomorrow = addDays(1);
    const day7 = addDays(7);
    const day14 = addDays(14);
    const day30 = addDays(30);
    const day90 = addDays(90);

    const active = prospects
      .filter(isActiveProspect)
      .slice()
      .sort(compareActionDate);

    return [
      {
        id: "late",
        title: "En retard",
        subtitle: "Avant aujourd'hui",
        icon: AlertTriangle,
        color: DA,
        items: active.filter((p) => p.date_prochaine_action && dateOnly(p.date_prochaine_action) < today),
      },
      {
        id: "today",
        title: "Aujourd'hui",
        subtitle: "À contacter maintenant",
        icon: Clock,
        color: WA,
        items: active.filter((p) => dateOnly(p.date_prochaine_action) === today),
      },
      {
        id: "tomorrow",
        title: "Demain",
        subtitle: "Actions prévues demain",
        icon: Calendar,
        color: "#8B5CF6",
        items: active.filter((p) => dateOnly(p.date_prochaine_action) === tomorrow),
      },
      {
        id: "week",
        title: "7 jours",
        subtitle: "J+2 à J+7",
        icon: CalendarDays,
        color: SU,
        items: active.filter((p) => {
          const d = dateOnly(p.date_prochaine_action);
          return d > tomorrow && d <= day7;
        }),
      },
      {
        id: "two_weeks",
        title: "14 jours",
        subtitle: "J+8 à J+14",
        icon: CalendarDays,
        color: "#38BDF8",
        items: active.filter((p) => {
          const d = dateOnly(p.date_prochaine_action);
          return d > day7 && d <= day14;
        }),
      },
      {
        id: "month",
        title: "30 jours",
        subtitle: "J+15 à J+30",
        icon: CalendarDays,
        color: "#F59E0B",
        items: active.filter((p) => {
          const d = dateOnly(p.date_prochaine_action);
          return d > day14 && d <= day30;
        }),
      },
      {
        id: "quarter",
        title: "3 mois",
        subtitle: "J+31 à J+90",
        icon: CalendarDays,
        color: "#A78BFA",
        items: active.filter((p) => {
          const d = dateOnly(p.date_prochaine_action);
          return d > day30 && d <= day90;
        }),
      },
    ];
  }, [prospects]);

  const conseillerOptions = useMemo(() => {
    const map = new Map();

    prospects.forEach((p) => {
      const raw = txt(p.responsable);
      const key = conseillerKey(raw);
      const label = conseillerDisplayName(raw);

      if (key && label) map.set(key, label);
    });

    return Array.from(map.entries())
      .map(([key, label]) => ({ key, label }))
      .sort((a, b) => a.label.localeCompare(b.label, "fr"));
  }, [prospects]);

  const filtered = useMemo(() => {
    const q = normalizeSearch(query);

    return prospects.filter((p) => {
      const haystack = normalizeSearch([
        prospectName(p),
        `${p.nom || ""} ${p.prenom || ""}`,
        `${p.prenom || ""} ${p.nom || ""}`,
        p.nom,
        p.prenom,
        p.societe,
        p.telephone,
        p.email,
        p.source,
        p.responsable,
        conseillerDisplayName(p.responsable),
        p.objectif,
        p.zone_recherche,
        p.commentaire,
        fluidifyData(p).icp,
        fluidifyData(p).commentaires,
      ].join(" "));

      const okQuery = !q || haystack.includes(q);
      const okAdvisor = advisorFilter === "all" || conseillerKey(p.responsable) === advisorFilter;

      let okQuick = true;
      if (quickFilter === "today") {
        okQuick = isTodayOrLate(p.date_prochaine_action) && !["perdu", "converti", "signe"].includes(p.statut);
      }
      if (quickFilter === "late") {
        okQuick = isLate(p.date_prochaine_action) && !["perdu", "converti", "signe"].includes(p.statut);
      }
      if (quickFilter === "rdv") {
        okQuick = !!p.date_rdv && dateOnly(p.date_rdv) >= todayIso();
      }
      if (quickFilter === "hot") {
        okQuick = temperature(p).label === "Chaud" && !["perdu", "converti", "signe"].includes(p.statut);
      }

      return okQuery && okAdvisor && okQuick;
    });
  }, [prospects, query, advisorFilter, quickFilter]);

  const grouped = useMemo(() => {
    return STATUTS.map((s) => ({
      statut: s,
      prospects: filtered.filter((p) => etapeAffichage(p.statut) === s.id || (s.id === "signe" && p.statut === "converti")),
    }));
  }, [filtered]);

  // Colonnes de la vue « Par conseiller ». L'annuaire fournit l'équipe (pour
  // pouvoir attribuer à quelqu'un qui n'a encore aucun prospect) ; les
  // responsables saisis à la main (« Matthieu », « Camille ») sont rattachés à
  // la personne de l'annuaire dont le nom commence par ce prénom.
  const annuaireProspection = useAnnuaireInvest();
  const conseillerColumns = useMemo(() => {
    const equipe = (annuaireProspection?.personnes || []).map((pe) => pe.nom).filter(Boolean);
    const colonnes = [];
    const trouver = (clef) => colonnes.find((c) => memeConseiller(c.key, clef));
    equipe.forEach((nom) => {
      const clef = conseillerKey(nom);
      if (clef && !trouver(clef)) colonnes.push({ key: clef, label: conseillerDisplayName(nom), prospects: [] });
    });
    const aAttribuer = { key: "__a_attribuer__", label: "À attribuer", aAttribuer: true, prospects: [] };
    filtered.forEach((p) => {
      const clef = conseillerKey(p.responsable);
      if (!clef) { aAttribuer.prospects.push(p); return; }
      let col = trouver(clef);
      if (!col) { col = { key: clef, label: conseillerDisplayName(p.responsable), prospects: [] }; colonnes.push(col); }
      col.prospects.push(p);
    });
    const ordreEtapes = STATUTS.map((st) => st.id);
    const ordre = (p) => rangTri(p.statut === "converti" ? "signe" : p.statut, ordreEtapes);
    const trier = (a, b) => ordre(a) - ordre(b)
      || String(a.date_prochaine_action || "9999").localeCompare(String(b.date_prochaine_action || "9999"));
    const termine = (p) => ["perdu", "converti", "signe"].includes(p.statut);
    colonnes.forEach((c) => { c.prospects.sort(trier); c.actifs = c.prospects.filter((p) => !termine(p)).length; });
    aAttribuer.prospects.sort(trier);
    colonnes.sort((a, b) => b.prospects.length - a.prospects.length || a.label.localeCompare(b.label, "fr"));
    return [aAttribuer, ...colonnes];
  }, [filtered, annuaireProspection]);

  const [dragOverKey, setDragOverKey] = useState(null);
  const handleDropConseiller = async (e, col) => {
    e.preventDefault();
    const prospectId = e.dataTransfer.getData("text/plain") || draggingId;
    setDraggingId(null);
    setDragOverKey(null);
    const prospect = prospects.find((p) => p.id === prospectId);
    if (!prospect || conseillerKey(prospect.responsable) === col.key) return;
    if (prospect._depuisCrm) { setMsg("Cette personne est une fiche du CRM Clients : son conseiller se change dans le CRM."); return; }
    setError("");
    setProspects((prev) => prev.map((p) => (p.id === prospectId ? { ...p, responsable: col.label } : p)));
    const { error: err } = await supabase
      .from("invest_prospects")
      .update({ responsable: col.label, updated_by: auteur(profil) })
      .eq("id", prospectId);
    if (err) {
      setError(err.message || "Impossible d'attribuer le prospect.");
      await loadProspects();
      return;
    }
    await addHistoryEntry({
      prospectId,
      type_action: "attribution",
      resume: `Prospect attribué à ${col.label}${prospect.responsable ? ` (avant : ${conseillerDisplayName(prospect.responsable)})` : ""}`,
      resultat: "Conseiller modifié",
      donnees: { attribution: true, ancien_responsable: prospect.responsable || "", nouveau_responsable: col.label },
    });
    setMsg(`Prospect attribué à ${col.label}.`);
    setTimeout(() => setMsg(""), 1600);
  };

  const selectProspect = (p) => {
    if (p?._depuisCrm) {
      // Fiche saisie dans le CRM Clients : elle se consulte et se modifie là-bas.
      if (onNavigate) onNavigate("crm", NAV.ficheClient(p._clientId));
      else setMsg("Cette personne est une fiche du CRM Clients : ouvre le CRM pour la consulter.");
      return;
    }
    setIsCreating(false);
    setSelected(p);
    const fresh = prospectToForm(p);
    formSnapRef.current = JSON.stringify(fresh);
    // Brouillon non sauvegardé laissé sur ce prospect (reload, fermeture…) : on le restaure.
    setForm(loadDraft("invest-prospect-" + p.id) || fresh);
    setActionForm(loadDraft("invest-prospect-action-" + p.id) || { ...EMPTY_ACTION });
    setMsg("");
    setError("");
    setMailNotice(null);
  };

  // Réception d'une cible de navigation (contrat NAV de _shared.jsx).
  //
  // Cet onglet n'avait aucune prop `initialFilter` : le Dashboard lui envoyait
  // pourtant des ouvertures de fiche, que le routeur ne transmettait à personne.
  // Le clic ne produisait donc strictement rien.
  //
  // La liste peut ne pas être encore chargée au moment du saut : l'effet
  // dépend aussi de `prospects` et s'exécutera de nouveau à l'arrivée des
  // données. `navDoneRef` garantit qu'on n'ouvre la fiche qu'une fois, sinon
  // toute modification de la liste rouvrirait le prospect par-dessus la saisie
  // en cours.
  const navDoneRef = useRef(null);
  useEffect(() => {
    if (!initialFilter) { navDoneRef.current = null; return; }
    const cible = readNavTarget(initialFilter);
    if (cible.action !== "open" || !cible.id) return;
    const jeton = `${cible.id}:${initialFilter._ts || ""}`;
    if (navDoneRef.current === jeton) return;
    const cherche = prospects.find(x => String(x.id) === String(cible.id));
    if (!cherche) return;               // pas encore chargé : on retentera
    navDoneRef.current = jeton;
    selectProspect(cherche);
  }, [initialFilter, prospects]);

  const newProspect = () => {
    setIsCreating(true);
    setSelected(null);
    const fresh = {
      ...EMPTY_FORM,
      responsable: profil?.prenom || profil?.nom || "",
      prochaine_action: "Appeler",
      date_prochaine_action: todayIso(),
    };
    formSnapRef.current = JSON.stringify(fresh);
    setForm(loadDraft("invest-prospect-new") || fresh);
    setActions([]);
    setActionForm({ ...EMPTY_ACTION });
    setMsg("");
    setError("");
    setMailNotice(null);
  };

  const importParsedProspects = async (parsed, originLabel = "import") => {
    if (!parsed.length) {
      setError("Import impossible : aucun prospect reconnu.");
      return [];
    }

    if (parsed.length > 1) {
      const ok = window.confirm(`${parsed.length} prospects détectés. Souhaites-tu les importer ?`);
      if (!ok) return [];
    }

    const payloads = parsed.map((p) => {
      const merged = {
        ...EMPTY_FORM,
        ...p,
        statut: p.statut || "nouveau",
        responsable: p.responsable || profil?.prenom || profil?.nom || "",
        prochaine_action: p.prochaine_action || "Appeler",
        date_prochaine_action: p.date_prochaine_action || todayIso(),
      };

      const payload = formToPayload(merged, profil, true);

      if (!payload.nom && !payload.prenom && !payload.societe) {
        payload.nom = "Prospect importé";
      }

      payload.donnees = {
        import_source: originLabel,
        import_date: new Date().toISOString(),
      };

      return payload;
    });

    // Doublons : les personnes déjà connues (ou répétées dans la liste) sont écartées.
    const connus = await lireConnus();
    if (connus.erreur) {
      setError(`Impossible de vérifier les doublons (${connus.erreur}) : rien n'a été importé.`);
      return [];
    }
    const gardes = [];
    let ecartes = 0;
    for (const pl of payloads) {
      if (chercherDoublon(pl, { prospects: [...connus.prospects, ...gardes], clients: connus.clients })) { ecartes += 1; continue; }
      gardes.push(pl);
    }
    if (!gardes.length) {
      setError(`Import annulé : les ${ecartes} personne(s) existent déjà (CRM Clients ou Prospection).`);
      return [];
    }

    const { data, error: err } = await supabase
      .from("invest_prospects")
      .insert(gardes)
      .select("*");

    if (err) {
      setError(err.message || "Erreur pendant l'import.");
      return [];
    }

    await loadProspects();

    const notificationResults = await Promise.allSettled((data || []).map((p) => notifyNewProspectByEmail(p, originLabel)));
    const notificationValues = notificationResults.map((r) => r.status === "fulfilled" ? r.value : { ok: false, message: r.reason?.message || String(r.reason) });
    const notifiedCount = notificationValues.filter((r) => r?.ok).length;
    const firstNotificationError = notificationValues.find((r) => !r?.ok)?.message;
    const totalImported = data?.length || 0;

    if (data?.length === 1) {
      setIsCreating(false);
      setSelected(data[0]);
      setForm(prospectToForm(data[0]));
    }

    if (totalImported > 0 && notifiedCount === totalImported) {
      showMailNotice(
        "success",
        totalImported > 1
          ? `${notifiedCount} mails de notification envoyés à ${NEW_PROSPECT_NOTIFICATION_EMAIL}.`
          : `Mail de notification envoyé à ${NEW_PROSPECT_NOTIFICATION_EMAIL}.`
      );
    } else if (totalImported > 0) {
      showMailNotice(
        "warning",
        `${totalImported} prospect(s) importé(s), mais seulement ${notifiedCount} mail(s) confirmé(s). Détail : ${firstNotificationError || "fonction notify-new-prospect non confirmée"}`
      );
    }

    setMsg((data?.length > 1 ? `${data.length} prospects importés.` : "Prospect importé.") + (ecartes ? ` ${ecartes} déjà connu(s), non importé(s).` : ""));
    setTimeout(() => setMsg(""), 2600);

    return data || [];
  };

  const handleImportProspects = async (event) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setImporting(true);
    setError("");
    setMsg("");
    setMailNotice(null);

    try {
      const content = await file.text();
      const parsed = parseImportedProspects(content, file.name);
      await importParsedProspects(parsed, file.name || "import fichier");
    } catch (err) {
      setError(err?.message || "Erreur de lecture du fichier.");
    }

    setImporting(false);
    event.target.value = "";
  };

  const handleBulkImportProspects = async () => {
    const content = String(bulkImportText || "").trim();

    if (!content) {
      setError("Colle une liste de prospects avant d'importer.");
      return;
    }

    setImporting(true);
    setError("");
    setMsg("");
    setMailNotice(null);

    try {
      const parsed = parsePastedProspectList(content);

      if (!parsed.length) {
        setError("Aucun prospect reconnu dans la liste collée.");
        setImporting(false);
        return;
      }

      const imported = await importParsedProspects(parsed, "liste collée");

      if (imported.length) {
        setBulkImportText("");
        setBulkImportOpen(false);
      }
    } catch (err) {
      setError(err?.message || "Erreur pendant l'import de la liste.");
    }

    setImporting(false);
  };

  const saveProspect = async () => {
    setSaving(true);
    setMsg("");
    setError("");
    setMailNotice(null);

    const isNew = !selected?.id;
    const payload = formToPayload(form, profil, isNew);

    if (!payload.nom && !payload.prenom && !payload.societe) {
      setError("Renseigne au minimum un prénom, un nom ou une société.");
      setSaving(false);
      return;
    }

    // Un nouveau prospect saisi à la main part avec un conseiller et une source
    // (l'import en masse et la modification d'une fiche existante n'y passent pas).
    if (isNew) {
      const c = validerCreation(payload);
      if (!c.ok) {
        setError(c.erreur);
        setSaving(false);
        return;
      }
    }

    // Case « Prospect long terme » : cochée, elle exige une justification.
    const lt = validerLongTerme({ coche: form.long_terme, justification: form.justification_long_terme });
    if (!lt.ok) {
      setError(`${lt.erreur} (bloc « Prochaine action » de la fiche)`);
      setSaving(false);
      return;
    }
    const longTerme = Boolean(form.long_terme);

    // Un nouveau prospect actif part avec une prochaine action datée (31 jours au plus, sauf long terme).
    if (isNew && estActif(payload.statut)) {
      const v = validerSuite(payload, todayIso(), { longTerme });
      if (!v.ok) {
        setError(`${v.erreur} (bloc « Prochaine action » de la fiche)`);
        setSaving(false);
        return;
      }
    }

    if (isNew) {
      payload.donnees = donneesAvecSuivi(payload.donnees, {
        long_terme: longTermeAEcrire(null, { coche: form.long_terme, justification: form.justification_long_terme }, todayIso()),
      });
    } else {
      // Fiche existante : on repart de donnees lues en base (jamais d'une copie périmée)
      // et on n'y remplace que les clés de suivi de la fiche.
      const lu = await lireDonnees(selected.id);
      if (lu.erreur) {
        setError(lu.erreur);
        setSaving(false);
        return;
      }
      const patchSuivi = {
        prochain_point_etape: payload.donnees.suivi.prochain_point_etape,
        date_prochain_point_etape: payload.donnees.suivi.date_prochain_point_etape,
        long_terme: longTermeAEcrire(lu.donnees?.suivi?.long_terme, { coche: form.long_terme, justification: form.justification_long_terme }, todayIso()),
      };
      const dateChangee = dateOnly(payload.date_prochaine_action) !== dateOnly(selected.date_prochaine_action);
      if (dateChangee && !selected._depuisCrm && estActif(payload.statut)
        && depasseHorizon(payload.date_prochaine_action, todayIso(), { longTerme })) {
        setError(`${MESSAGE_TROP_LOIN} (bloc « Prochaine action » de la fiche)`);
        setSaving(false);
        return;
      }
      // Repousser la date sans changer d'étape = un report sans échange ; refusé au 3e.
      if (!selected._depuisCrm && estUnReport(selected, payload)) {
        const autorise = reportAutorise(lu.donnees);
        if (!autorise.ok) {
          setError(`Date de la prochaine action non repoussée : ${autorise.raison}. Rien n'a été enregistré.`);
          setSaving(false);
          return;
        }
        patchSuivi.reports_sans_echange = reportsSansEchange(lu.donnees) + 1;
      }
      payload.donnees = donneesAvecSuivi(lu.donnees, patchSuivi);
    }

    if (isNew) {
      // Jamais deux lignes pour la même personne : e-mail, téléphone ou nom + prénom.
      const connus = await lireConnus();
      if (connus.erreur) {
        setError(`Impossible de vérifier les doublons (${connus.erreur}) : rien n'a été créé.`);
        setSaving(false);
        return;
      }
      const doublon = chercherDoublon(payload, connus);
      if (doublon) {
        const phrase = messageDoublon(doublon);
        setSaving(false);
        if (doublon.fort) {
          if (window.confirm(`${phrase}\n\nOn ne crée pas de doublon. Ouvrir la fiche existante ?`)) ouvrirExistant(doublon);
          else setError(`${phrase} Rien n'a été créé.`);
          return;
        }
        if (window.confirm(`${phrase}\n\nOK : ouvrir la fiche existante.\nAnnuler : créer quand même (si c'est un homonyme).`)) {
          ouvrirExistant(doublon);
          return;
        }
        setSaving(true);
      }
    }

    let res;

    if (isNew) {
      res = await supabase
        .from("invest_prospects")
        .insert(payload)
        .select("*")
        .single();
    } else {
      res = await supabase
        .from("invest_prospects")
        .update(payload)
        .eq("id", selected.id)
        .select("*")
        .single();
    }

    if (res.error) {
      setError(res.error.message || "Erreur de sauvegarde.");
      setSaving(false);
      return;
    }

    const historyEntries = [];

    if (isNew) {
      historyEntries.push({
        prospectId: res.data.id,
        type_action: "création",
        resume: "Prospect créé dans le CRM Prospection.",
        resultat: "Création prospect",
        prochaine_action: res.data.prochaine_action || "",
        date_prochaine_action: res.data.date_prochaine_action || null,
        donnees: { creation_prospect: true },
      });
    } else {
      const before = prospectToForm(selected);
      const after = prospectToForm(res.data);

      const beforeNextAction = txt(before.prochaine_action);
      const afterNextAction = txt(after.prochaine_action);
      const beforeNextDate = dateOnly(before.date_prochaine_action);
      const afterNextDate = dateOnly(after.date_prochaine_action);

      if (beforeNextAction !== afterNextAction || beforeNextDate !== afterNextDate) {
        historyEntries.push({
          prospectId: res.data.id,
          type_action: "suivi",
          resume: `Prochaine action mise à jour : ${afterNextAction || "Action non renseignée"}${afterNextDate ? ` · ${fmtDate(afterNextDate)}` : " · date non renseignée"}`,
          resultat: "Suivi commercial mis à jour",
          prochaine_action: afterNextAction,
          date_prochaine_action: afterNextDate || null,
          donnees: {
            suivi_modifie: true,
            champ: "prochaine_action",
            ancienne_action: beforeNextAction,
            ancienne_date: beforeNextDate || null,
            nouvelle_action: afterNextAction,
            nouvelle_date: afterNextDate || null,
          },
        });
      }

      const beforeStep = txt(before.prochain_point_etape);
      const afterStep = txt(after.prochain_point_etape);
      const beforeStepDate = dateOnly(before.date_prochain_point_etape);
      const afterStepDate = dateOnly(after.date_prochain_point_etape);

      if (beforeStep !== afterStep || beforeStepDate !== afterStepDate) {
        historyEntries.push({
          prospectId: res.data.id,
          type_action: "point étape",
          resume: `Point d’étape mis à jour : ${afterStep || "Point d’étape non renseigné"}${afterStepDate ? ` · ${fmtDate(afterStepDate)}` : " · date non renseignée"}`,
          resultat: "Point d’étape mis à jour",
          prochaine_action: res.data.prochaine_action || "",
          date_prochaine_action: res.data.date_prochaine_action || null,
          donnees: {
            suivi_modifie: true,
            champ: "point_etape",
            ancien_point_etape: beforeStep,
            ancienne_date_point_etape: beforeStepDate || null,
            nouveau_point_etape: afterStep,
            nouvelle_date_point_etape: afterStepDate || null,
          },
        });
      }
    }

    for (const entry of historyEntries) {
      await addHistoryEntry(entry);
    }

    setIsCreating(false);
    setSelected(res.data);
    formSnapRef.current = JSON.stringify(prospectToForm(res.data));
    setForm(prospectToForm(res.data));
    // Envoi réussi → les brouillons de cette fiche n'ont plus lieu d'être.
    clearDraft("invest-prospect-new");
    clearDraft("invest-prospect-" + res.data.id);
    await loadActions(res.data.id);
    await loadProspects();

    if (isNew) {
      const notificationResult = await notifyNewProspectByEmail(res.data, "création manuelle");

      showMailNotice(
        notificationResult.ok ? "success" : "warning",
        notificationResult.ok
          ? `Mail de notification envoyé à ${NEW_PROSPECT_NOTIFICATION_EMAIL}.`
          : `Prospect créé, mais le mail de notification n'a pas été confirmé. Détail : ${notificationResult.message || "fonction notify-new-prospect non confirmée"}`
      );
    } else if (!isSignedStatus(selected?.statut) && isSignedStatus(res.data?.statut)) {
      await notifySignedProspectByEmail(res.data, res.data?.statut === "converti" ? "conversion client" : "passage en signé");
    }

    setSaving(false);
    setMsg(isNew ? "Prospect créé." : "Prospect sauvegardé.");
    setTimeout(() => setMsg(""), 2200);
  };

  // Changement d'étape : « Perdu » demande un motif, une étape active demande
  // la suite (« Et ensuite ? ») ; Signé / converti s'applique directement.
  const updateProspectStatus = async (prospectId, newStatus) => {
    const prospect = prospects.find((p) => p.id === prospectId);
    if (!prospect) return;
    if (prospect._depuisCrm) { setMsg("Cette personne est une fiche du CRM Clients : son statut se change dans le CRM."); return; }
    newStatus = statutCible(prospect.statut, newStatus);
    if (prospect.statut === newStatus) return;
    if (newStatus === "perdu") { setDemandePerte({ prospect }); return; }
    if (estActif(newStatus)) { setDemandeSuite({ prospect, nouveauStatut: newStatus }); return; }
    await appliquerStatut(prospectId, newStatus);
  };

  // Écrit le statut (et les champs liés : suite, motif de perte) puis l'historique.
  // Renvoie { erreur } en cas d'échec, pour que la fenêtre appelante l'affiche.
  // options.suivi : clés de donnees.suivi à écrire en plus (ex. long_terme) ;
  // options.resultat : résultat à noter dans l'historique (remise à plat) ;
  // options.typeHistorique : type de l'entrée d'historique (« appel » depuis « Ma journée »).
  const appliquerStatut = async (prospectId, newStatus, extra = {}, resumeExtra = "", options = {}) => {
    const prospect = prospects.find((p) => p.id === prospectId);
    if (!prospect) return { erreur: "Prospect introuvable : actualise la page." };
    newStatus = statutCible(prospect.statut, newStatus);
    // Un prospect qui revient dans le pipe perd son ancien motif de perte (il reste dans l'historique).
    if (prospect.statut === "perdu" && newStatus !== "perdu") extra = { raison_perte: null, date_perte: null, ...extra };
    // Changer d'étape est une vraie décision : le compteur de reports sans échange repart à 0.
    const lu = await lireDonnees(prospectId);
    if (lu.erreur) return { erreur: lu.erreur };
    extra = { ...extra, donnees: donneesAvecSuivi(lu.donnees, { ...(options.suivi || {}), reports_sans_echange: 0 }) };

    setError("");
    setMsg("");

    setProspects((prev) =>
      prev.map((p) =>
        p.id === prospectId
          ? { ...p, ...extra, statut: newStatus, updated_at: new Date().toISOString() }
          : p
      )
    );

    if (selected?.id === prospectId) {
      setSelected((prev) => (prev ? { ...prev, ...extra, statut: newStatus } : prev));
      setForm((prev) => ({
        ...prev,
        statut: newStatus,
        ...("prochaine_action" in extra ? { prochaine_action: extra.prochaine_action || "" } : {}),
        ...("date_prochaine_action" in extra ? { date_prochaine_action: extra.date_prochaine_action || "" } : {}),
      }));
    }

    const { data, error: err } = await supabase
      .from("invest_prospects")
      .update({
        ...extra,
        statut: newStatus,
        updated_by: auteur(profil),
      })
      .eq("id", prospectId)
      .select("*")
      .single();

    if (err) {
      setError(err.message || "Impossible de déplacer le prospect.");
      await loadProspects();
      return { erreur: `Non enregistré : ${err.message || "erreur inconnue"}` };
    }

    if (selected?.id === prospectId) {
      setSelected(data);
      setForm(prospectToForm(data));
    }

    await addHistoryEntry({
      prospectId,
      type_action: options.typeHistorique || "changement statut",
      resume: `Statut mis à jour : ${libelleStatut(prospect.statut, statusOf(prospect.statut).label)} → ${libelleStatut(newStatus, statusOf(newStatus).label)}${resumeExtra}`,
      resultat: options.resultat || "Statut modifié",
      prochaine_action: data.prochaine_action || "",
      date_prochaine_action: data.date_prochaine_action || null,
      donnees: {
        changement_statut: true,
        ancien_statut: prospect.statut,
        nouveau_statut: newStatus,
        ...(extra.raison_perte ? { raison_perte: extra.raison_perte } : {}),
      },
    });

    if (selected?.id === prospectId) {
      await loadActions(prospectId);
    }

    if (!isSignedStatus(prospect.statut) && isSignedStatus(newStatus)) {
      await notifySignedProspectByEmail(data, newStatus === "converti" ? "conversion client" : "passage en signé");
    }

    setMsg(`Prospect déplacé dans “${statusOf(newStatus).label}”.`);
    setTimeout(() => setMsg(""), 1600);
  };

  const quickStatus = async (statut) => {
    statut = statutCible(form.statut, statut);
    // Fiche pas encore enregistrée : on change seulement le formulaire. Sinon le
    // statut affiché ne change qu'une fois enregistré (fenêtre annulable).
    if (!selected?.id) { setField("statut", statut); return; }
    await updateProspectStatus(selected.id, statut);
  };

  // ── Suivi : « Et ensuite ? », « Classer perdu », remise à plat ──
  const jourSuivi = todayIso();
  const remiseAPlat = useMemo(() => fileRemiseAPlat(prospects, jourSuivi), [prospects, jourSuivi]);

  // ── Écran « À mettre à jour » (rôle commercial seulement, période d'essai) ──
  // S'ouvre une fois à l'arrivée sur la page si le commercial est responsable
  // d'au moins un prospect en retard ou sans suite. « Plus tard » le referme
  // pour la journée, dans cette session du navigateur. Aucun effet pour les
  // autres rôles (etatMiseAJour renvoie « non_concerne »).
  const etatMaj = useMemo(
    () => etatMiseAJour({ role: profil?.role, nom: profil?.nom, prospects, jour: jourSuivi, chargement: chargementListe }),
    [profil?.role, profil?.nom, prospects, jourSuivi, chargementListe],
  );
  // « Ma journée » : prospects dont la personne (ou le conseiller choisi par
  // un admin / la direction) est responsable, en trois blocs triés.
  const choixConseillerJournee = peutChoisirConseillerJournee(profil?.role);
  const nomJournee = (choixConseillerJournee && conseillerJournee) || profil?.nom || "";
  const journee = useMemo(
    () => journeeConseiller({ prospects, jour: jourSuivi, nom: nomJournee, chargement: chargementListe, score: priorityScore }),
    [prospects, jourSuivi, nomJournee, chargementListe],
  );
  // ── Blocage réel (tâche 3b) : à partir de la date de bascule ──
  // Même file que l'écran « À mettre à jour » (etatMiseAJour → fileMiseAJourCommercial).
  const etatBlocage = useMemo(
    () => etatBlocageInvest({ role: profil?.role, nom: profil?.nom, prospects, jour: jourSuivi, chargement: chargementListe, dateBascule }),
    [profil?.role, profil?.nom, prospects, jourSuivi, chargementListe, dateBascule],
  );
  useEffect(() => {
    if (onEtatBlocage) onEtatBlocage({ etat: etatBlocage.etat, bloque: etatBlocage.bloque, jour: jourSuivi });
  }, [etatBlocage.etat, etatBlocage.bloque, jourSuivi]); // eslint-disable-line react-hooks/exhaustive-deps
  // Séance de l'écran bloquant : file figée à l'ouverture (comme la remise à plat),
  // renouvelée après « Continuer » si des prospects restent à mettre à jour.
  const [seanceBlocage, setSeanceBlocage] = useState(null); // { n, file, explication }
  const [urgenceOuverte, setUrgenceOuverte] = useState(false);
  const seancesBlocageRef = useRef(0);
  useEffect(() => {
    if (!modeBlocage || etatBlocage.etat !== "bloque" || seanceBlocage) return;
    seancesBlocageRef.current += 1;
    setSeanceBlocage({ n: seancesBlocageRef.current, file: etatBlocage.file, explication: texteMiseAJour(etatBlocage.file, jourSuivi) });
  }, [modeBlocage, etatBlocage, seanceBlocage, jourSuivi]);
  const continuerBlocage = () => { setSeanceBlocage(null); loadProspects(); };
  const boutonUrgence = (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 12 }}>
      <span style={{ color: "#9CA3AF" }}>Besoin urgent d'une fiche (client au téléphone…) ?</span>
      <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setUrgenceOuverte(true)}>Consultation d'urgence (lecture seule)</button>
    </div>
  );

  const [miseAJourOuverte, setMiseAJourOuverte] = useState(null); // { etat, file, explication } figé à l'ouverture
  const miseAJourVueRef = useRef(false);
  useEffect(() => {
    if (miseAJourVueRef.current || !etatMaj.ouvrir) return;
    // À partir de la date de bascule, l'écran fermable de la période d'essai ne
    // s'ouvre plus : c'est l'écran de blocage (PageInvest) qui prend le relais.
    if (etatBlocage.etat !== "essai") return;
    let repousse = false;
    try { repousse = miseAJourRepoussee(sessionStorage.getItem(CLE_MISE_A_JOUR_PLUS_TARD), jourSuivi); } catch { /* stockage indisponible */ }
    if (repousse) return;
    miseAJourVueRef.current = true;
    setMiseAJourOuverte({ ...etatMaj, explication: etatMaj.file.length ? texteMiseAJour(etatMaj.file, jourSuivi) : "" });
  }, [etatMaj, jourSuivi, etatBlocage.etat]);
  const fermerMiseAJour = (recharger = true) => {
    try { sessionStorage.setItem(CLE_MISE_A_JOUR_PLUS_TARD, jourSuivi); } catch { /* stockage indisponible */ }
    setMiseAJourOuverte(null);
    if (recharger) loadProspects();
  };

  const libelleSuite = (suite) => ` · prochaine action : ${suite.prochaine_action} le ${fmtDate(suite.date_prochaine_action)}`;

  // Valeur à jour de donnees (lue en base juste avant d'écrire) : on ne réécrit
  // jamais donnees à partir d'une copie périmée gardée à l'écran.
  const lireDonnees = async (prospectId) => {
    const { data, error: err } = await supabase.from("invest_prospects").select("donnees").eq("id", prospectId).single();
    if (err) return { erreur: `Non enregistré : lecture du suivi impossible (${err.message || "erreur inconnue"}).` };
    return { donnees: data?.donnees || {} };
  };

  // Case « long terme » des champs de suite → clé donnees.suivi.long_terme.
  const suiviLongTerme = (donnees, suite) => ({
    long_terme: longTermeAEcrire(donnees?.suivi?.long_terme, { coche: suite.long_terme, justification: suite.justification_long_terme }, jourSuivi),
  });

  const validerEtEnsuite = async (suite) => {
    const d = demandeSuite;
    if (!d) return null;
    const champs = { prochaine_action: suite.prochaine_action.trim(), date_prochaine_action: suite.date_prochaine_action };
    if (d.nouveauStatut) {
      const r = await appliquerStatut(d.prospect.id, d.nouveauStatut, champs, libelleSuite(champs), { suivi: suiviLongTerme(d.prospect.donnees, suite) });
      if (r?.erreur) return r;
    } else if (d.echange) {
      setDemandeSuite(null);
      await addAction({ ...d.echange, ...champs }, { suivi: suiviLongTerme(d.prospect.donnees, suite) });
      return null;
    }
    setDemandeSuite(null);
    return null;
  };

  const validerPerteFenetre = async (raison) => {
    const d = demandePerte;
    if (!d) return null;
    // d.apresAppel = { resultat, note } : « Pas intéressé » choisi dans la saisie rapide d'un appel.
    const r = await appliquerStatut(d.prospect.id, "perdu",
      { raison_perte: raison, date_perte: jourSuivi, prochaine_action: null, date_prochaine_action: null },
      ` · motif : ${libelleMotifPerte(raison)}${d.apresAppel ? ` · ${resumeAppel(d.apresAppel.resultat, d.apresAppel.note)}` : ""}`,
      d.apresAppel ? { resultat: d.apresAppel.resultat, typeHistorique: "appel" } : {});
    if (r?.erreur) return r;
    setDemandePerte(null);
    return null;
  };

  // Report dans la remise à plat : même action, nouvelle date, trace dans
  // l'historique. Compte un report sans échange ; refusé au 3e.
  const reporterSuite = async (prospect, date) => {
    const lu = await lireDonnees(prospect.id);
    if (lu.erreur) return { erreur: lu.erreur };
    const autorise = reportAutorise(lu.donnees);
    if (!autorise.ok) return { erreur: `Report refusé : ${autorise.raison}.` };
    if (depasseHorizon(date, jourSuivi, { longTerme: estLongTerme(lu.donnees) })) return { erreur: MESSAGE_TROP_LOIN };
    const reports = reportsSansEchange(lu.donnees) + 1;
    const { data, error: err } = await supabase
      .from("invest_prospects")
      .update({ date_prochaine_action: date, donnees: donneesAvecSuivi(lu.donnees, { reports_sans_echange: reports }), updated_by: auteur(profil) })
      .eq("id", prospect.id)
      .select("*")
      .single();
    if (err) return { erreur: `Report non enregistré : ${err.message}` };
    setProspects((prev) => prev.map((p) => (p.id === prospect.id ? { ...p, ...data } : p)));
    await addHistoryEntry({
      prospectId: prospect.id,
      type_action: "relance",
      resume: `Remise à plat : « ${prospect.prochaine_action} » reportée${prospect.date_prochaine_action ? ` du ${fmtDate(prospect.date_prochaine_action)}` : ""} au ${fmtDate(date)}`,
      resultat: "Suite reportée",
      prochaine_action: data.prochaine_action || "",
      date_prochaine_action: date,
      donnees: { remise_a_plat: true, ancienne_date: prospect.date_prochaine_action || null, reports_sans_echange: reports },
    });
    return null;
  };

  // « Fait, prochaine étape » : résultat obligatoire (écrit dans l'historique).
  // Un échange, un RDV… remet le compteur de reports à 0 ; un répondeur compte
  // comme un report ; un changement d'étape remet toujours à 0.
  // options.appel = { note } : même chemin pour la saisie rapide « Appelé » de
  // « Ma journée » ; l'historique est alors une entrée de type « appel ».
  const faitSuite = async (prospect, suite, nouveauStatut, resultatId, options = {}) => {
    const appel = options.appel || null;
    const champs = { prochaine_action: suite.prochaine_action.trim(), date_prochaine_action: suite.date_prochaine_action };
    const changement = Boolean(nouveauStatut && statutCible(prospect.statut, nouveauStatut) !== prospect.statut);
    const lu = await lireDonnees(prospect.id);
    if (lu.erreur) return { erreur: lu.erreur };
    const f = validerFait({ resultat: resultatId, changementEtape: changement }, lu.donnees);
    if (!f.ok) return { erreur: f.erreur };
    const v = validerSuiteEtLongTerme(suite, jourSuivi);
    if (!v.ok) return { erreur: v.erreur };
    if (changement) {
      return appliquerStatut(prospect.id, nouveauStatut, champs,
        appel ? ` · ${resumeAppel(f.resultat, appel.note)}${libelleSuite(champs)}` : ` (remise à plat) · résultat : ${f.resultat}${libelleSuite(champs)}`,
        { suivi: suiviLongTerme(lu.donnees, suite), resultat: f.resultat, ...(appel ? { typeHistorique: "appel" } : {}) });
    }
    const donnees = donneesAvecSuivi(lu.donnees, { ...suiviLongTerme(lu.donnees, suite), reports_sans_echange: f.reports });
    const { data, error: err } = await supabase
      .from("invest_prospects")
      .update({ ...champs, donnees, updated_by: auteur(profil) })
      .eq("id", prospect.id)
      .select("*")
      .single();
    if (err) return { erreur: `Non enregistré : ${err.message}` };
    setProspects((prev) => prev.map((p) => (p.id === prospect.id ? { ...p, ...data } : p)));
    if (selected?.id === prospect.id) { setSelected(data); setForm(prospectToForm(data)); }
    const historique = await addHistoryEntry({
      prospectId: prospect.id,
      type_action: appel ? "appel" : "note",
      resume: appel
        ? `${resumeAppel(f.resultat, appel.note)}${libelleSuite(champs)}`
        : `Remise à plat : « ${prospect.prochaine_action || "aucune action"} » faite · résultat : ${f.resultat}${libelleSuite(champs)}`,
      resultat: f.resultat,
      ...champs,
      donnees: {
        ...(appel ? { saisie_rapide_appel: true, note: String(appel.note || "").trim() || null } : { remise_a_plat: true }),
        resultat_fait: resultatId, ancienne_action: prospect.prochaine_action || null, ancienne_date: prospect.date_prochaine_action || null, reports_sans_echange: f.reports,
      },
    });
    if (selected?.id === prospect.id) await loadActions(prospect.id);
    // Suite enregistrée mais historique refusé : on le dit (l'appel ne serait pas tracé).
    if (appel && !historique) setError("Suite enregistrée, mais l'appel n'a pas pu être noté dans l'historique : note-le depuis la fiche du prospect.");
    return null;
  };

  const perduRemiseAPlat = (prospect, raison) => appliquerStatut(prospect.id, "perdu",
    { raison_perte: raison, date_perte: jourSuivi, prochaine_action: null, date_prochaine_action: null },
    ` (remise à plat) · motif : ${libelleMotifPerte(raison)}`);

  // Saisie rapide « Appelé » (Ma journée) : même chemin que « Fait, prochaine
  // étape » (résultat, compteur de reports, suite, changement d'étape via
  // appliquerStatut), historique de type « appel ».
  const enregistrerAppel = async ({ resultat, note, suite, nouveauStatut }) => {
    const p = appelEnCours;
    if (!p) return null;
    const r = await faitSuite(p, suite, nouveauStatut, resultat, { appel: { note } });
    if (r?.erreur) return r;
    setAppelEnCours(null);
    setMsg(`Appel noté pour ${prospectName(p)}.`);
    setTimeout(() => setMsg(""), 2200);
    return null;
  };
  const appelVersPerdu = ({ resultat, note }) => {
    const p = appelEnCours;
    setAppelEnCours(null);
    if (p) setDemandePerte({ prospect: p, apresAppel: { resultat, note } });
  };

  const handleDragStart = (e, prospect) => {
    setDraggingId(prospect.id);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", prospect.id);
  };

  const handleDragEnd = () => {
    setDraggingId(null);
    setDragOverStatus(null);
  };

  const handleDragOver = (e, statutId) => {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
    setDragOverStatus(statutId);
  };

  const handleDragLeave = () => {
    setDragOverStatus(null);
  };

  const handleDrop = async (e, statutId) => {
    e.preventDefault();

    const idFromData = e.dataTransfer.getData("text/plain");
    const prospectId = idFromData || draggingId;

    setDraggingId(null);
    setDragOverStatus(null);

    if (!prospectId) return;
    await updateProspectStatus(prospectId, statutId);
  };

  const setQuickFollowUp = (label, days) => {
    setField("prochaine_action", label);
    setField("date_prochaine_action", addDays(days));
  };

  const addHistoryEntry = async ({
    prospectId,
    type_action = "note",
    resume = "",
    resultat = "",
    prochaine_action = "",
    date_prochaine_action = null,
    donnees = {},
  }) => {
    if (!prospectId || !String(resume || "").trim()) return null;

    const payload = {
      prospect_id: prospectId,
      created_by: auteur(profil),
      date_action: new Date().toISOString(),
      type_action,
      resume: String(resume || "").trim(),
      resultat,
      prochaine_action: prochaine_action || null,
      date_prochaine_action: date_prochaine_action || null,
      donnees: {
        source: "CRM Prospection",
        auteur: auteur(profil),
        historique_automatique: true,
        ...donnees,
      },
    };

    const { data, error: err } = await supabase
      .from("invest_prospect_actions")
      .insert(payload)
      .select("*")
      .single();

    if (err) {
      console.warn("Historique non ajouté", err);
      return null;
    }

    return data;
  };

  // options.suivi : clés de donnees.suivi à écrire avec l'échange (ex. long_terme).
  const addAction = async (override = {}, options = {}) => {
    if (!selected?.id) {
      setError("Sauvegarde d'abord le prospect avant d'ajouter une action.");
      return;
    }

    const currentActionForm = {
      ...actionForm,
      ...override,
    };

    const isAssignedTask = Boolean(
      currentActionForm.tache_collaborateur ||
      currentActionForm.tache_email ||
      currentActionForm.tache_date ||
      currentActionForm.type_action === "tache"
    );

    const resume = String(
      isAssignedTask
        ? (currentActionForm.tache_resume || currentActionForm.resume || "")
        : (currentActionForm.resume || "")
    ).trim();

    if (!resume) {
      setError(isAssignedTask ? "Écris l'objet ou la description de la tâche." : "Écris une courte note d'échange.");
      return;
    }

    const nextAction = currentActionForm.prochaine_action || form.prochaine_action || selected.prochaine_action || "";
    const nextDate = currentActionForm.date_prochaine_action || form.date_prochaine_action || selected.date_prochaine_action || null;

    // Un échange avec un prospect actif repart toujours avec une suite datée.
    if (!isAssignedTask && !selected._depuisCrm && estActif(selected.statut)
      && !suiteAJour({ prochaine_action: nextAction, date_prochaine_action: nextDate }, todayIso())) {
      setDemandeSuite({ prospect: { ...selected, prochaine_action: nextAction, date_prochaine_action: nextDate }, echange: { ...override, resume } });
      return;
    }

    // Une nouvelle date à plus de 31 jours (prospect non « long terme ») passe par « Et ensuite ? ».
    if (!isAssignedTask && !selected._depuisCrm && estActif(selected.statut)
      && dateOnly(nextDate) !== dateOnly(selected.date_prochaine_action)
      && depasseHorizon(nextDate, todayIso(), { longTerme: estLongTerme(selected.donnees) || Boolean(options.suivi?.long_terme) })) {
      setDemandeSuite({ prospect: { ...selected, prochaine_action: nextAction, date_prochaine_action: nextDate }, echange: { ...override, resume } });
      return;
    }

    setSaving(true);
    setError("");
    setMsg("");

    if (isAssignedTask && !currentActionForm.tache_collaborateur) {
      setError("Pour assigner une tâche, renseigne le nom du collaborateur.");
      setSaving(false);
      return;
    }

    if (isAssignedTask && !currentActionForm.tache_email) {
      setError("Pour assigner une tâche, renseigne l'email du collaborateur.");
      setSaving(false);
      return;
    }

    if (isAssignedTask && !currentActionForm.tache_date) {
      setError("Pour assigner une tâche, renseigne une date d'échéance.");
      setSaving(false);
      return;
    }

    const actionPayload = {
      prospect_id: selected.id,
      created_by: auteur(profil),
      date_action: new Date().toISOString(),
      type_action: isAssignedTask ? "tache" : (currentActionForm.type_action || "note"),
      resume,
      resultat: isAssignedTask ? "Tâche assignée" : "",
      prochaine_action: nextAction,
      date_prochaine_action: nextDate || null,
      donnees: {
        source: "CRM Prospection",
        auteur: auteur(profil),
        tache_assignee: isAssignedTask,
        collaborateur: currentActionForm.tache_collaborateur || "",
        collaborateur_email: currentActionForm.tache_email || "",
        date_echeance: currentActionForm.tache_date || null,
        statut_tache: isAssignedTask ? "à faire" : "",
      },
    };

    const { data: insertedAction, error: err } = await supabase
      .from("invest_prospect_actions")
      .insert(actionPayload)
      .select("*")
      .single();

    if (err) {
      setError(`Action non ajoutée : ${err.message}`);
      setSaving(false);
      return;
    }

    const prospectPatch = {
      prochaine_action: nextAction,
      date_prochaine_action: nextDate || null,
      updated_by: auteur(profil),
    };

    // Un échange noté remet à 0 le compteur de reports sans échange (pas une tâche assignée).
    if (!isAssignedTask && !selected._depuisCrm) {
      const lu = await lireDonnees(selected.id);
      if (!lu.erreur) prospectPatch.donnees = donneesAvecSuivi(lu.donnees, { ...(options.suivi || {}), reports_sans_echange: 0 });
    }

    const { data: updatedProspect, error: updateErr } = await supabase
      .from("invest_prospects")
      .update(prospectPatch)
      .eq("id", selected.id)
      .select("*")
      .single();

    if (updateErr) {
      setError(`Action ajoutée, mais la prochaine relance n'a pas été mise à jour : ${updateErr.message}`);
    }

    if (updatedProspect) {
      setSelected(updatedProspect);
      setForm(prospectToForm(updatedProspect));
    }

    setActions((prev) => [insertedAction, ...prev].filter(Boolean).slice(0, 50));

    let taskMailResult = null;
    if (isAssignedTask) {
      taskMailResult = await notifyAssignedTaskByEmail({
        prospect: updatedProspect || selected,
        task: {
          title: resume,
          type: actionPayload.type_action,
          collaborator: currentActionForm.tache_collaborateur || currentActionForm.tache_email,
          email: currentActionForm.tache_email,
          date: currentActionForm.tache_date,
          assigned_by: auteur(profil),
        },
      });

      showMailNotice(
        taskMailResult.ok ? "success" : "warning",
        taskMailResult.ok
          ? `Tâche assignée et mail envoyé à ${currentActionForm.tache_email}.`
          : `Tâche assignée, mais le mail n'a pas été confirmé. Détail : ${taskMailResult.message}`
      );
    }

    setActionForm({ ...EMPTY_ACTION });

    await loadActions(selected.id);
    await loadProspects();

    setSaving(false);
    setMsg(isAssignedTask ? "Tâche assignée au collaborateur." : "Échange ajouté à l'historique.");
    setTimeout(() => setMsg(""), 1800);
  };

  const softDelete = async () => {
    if (!selected?.id) return;
    if (!window.confirm("Masquer ce prospect ?")) return;

    const { error: err } = await supabase
      .from("invest_prospects")
      .update({
        is_deleted: true,
        updated_by: auteur(profil),
      })
      .eq("id", selected.id);

    if (err) {
      setError(err.message);
      return;
    }

    clearDraft("invest-prospect-" + selected.id);
    clearDraft("invest-prospect-action-" + selected.id);
    setIsCreating(false);
    setSelected(null);
    setForm({ ...EMPTY_FORM });
    setActions([]);
    await loadProspects();
  };

  const isMissingClientColumnError = (err) => {
    const raw = [err?.code, err?.message, err?.details, err?.hint]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();

    return (
      err?.code === "42703" ||
      err?.code === "PGRST204" ||
      raw.includes("schema cache") ||
      raw.includes("could not find") ||
      raw.includes("column")
    );
  };

  const findExistingClient = async (prospect) => {
    const email = normaliserEmail(prospect.email);
    const telephone = normaliserTelephone(prospect.telephone);

    if (email) {
      // E-mail : comparaison insensible à la casse (ilike sans joker : % et _ échappés).
      const { data, error: err } = await supabase
        .from("invest_clients")
        .select("id, nom, prenom, email, telephone")
        .ilike("email", motifIlikeExact(email))
        .limit(1)
        .maybeSingle();

      if (!err && data?.id) return data;
    }

    if (telephone) {
      // Téléphone : les numéros sont saisis sous des formes très variées
      // (espaces, points, +33…), qu'une requête ne sait pas comparer. On lit
      // les clients qui ont un téléphone et on compare les numéros normalisés
      // ici : la table des clients est petite (quelques centaines de lignes au
      // plus), la lecture reste légère.
      const { data, error: err } = await supabase
        .from("invest_clients")
        .select("id, nom, prenom, email, telephone")
        .not("telephone", "is", null)
        .neq("telephone", "");

      if (!err) {
        const trouve = trouverParTelephone(data || [], telephone);
        if (trouve?.id) return trouve;
      }
    }

    return null;
  };

  // Message sur les intérêts rattachés à la conversion (null = rien à dire).
  const infoRattachement = useRef(null);
  const avecRattachement = (texte) => (infoRattachement.current ? `${texte} ${infoRattachement.current}` : texte);

  const markProspectAsConverted = async (clientId, prospect, mode = "créé") => {
    const convertedAt = new Date().toISOString();

    const { data, error: err } = await supabase
      .from("invest_prospects")
      .update({
        statut: "converti",
        converted_client_id: clientId,
        converted_at: convertedAt,
        date_signature: selected?.date_signature || todayIso(),
        updated_by: auteur(profil),
      })
      .eq("id", selected.id)
      .select("*")
      .single();

    if (err) {
      setError(err.message);
      return null;
    }

    await supabase
      .from("invest_prospect_actions")
      .insert({
        prospect_id: selected.id,
        created_by: auteur(profil),
        type_action: "conversion",
        resume: `Prospect converti en client CRM (${mode}). Client ID : ${clientId}`,
        prochaine_action: "",
        date_prochaine_action: null,
      });

    // Opportunités (tâche 15) : les intérêts du prospect passent au client. Un
    // échec n'annule pas la conversion : il est dit à l'écran, jamais en silence.
    // Sans le droit « opportunités », la lecture est vide : rien n'est tenté.
    infoRattachement.current = null;
    if (peutOpportunites) {
      const r = await rattacherInteretsAuClient(supabase, { prospectId: selected.id, clientId, auteur: auteur(profil) });
      infoRattachement.current = messageRattachement(r);
    }

    setSelected(data);
    setForm(prospectToForm(data));
    await loadActions(selected.id);
    await loadProspects();

    if (!isSignedStatus(prospect?.statut) && isSignedStatus(data?.statut)) {
      await notifySignedProspectByEmail(data, mode === "créé" ? "conversion client" : `conversion client - ${mode}`);
    }

    return data;
  };

  const convertClient = async () => {
    if (!selected?.id) return;

    const payloadProspect = formToPayload(form, profil, false);
    const prospect = { ...selected, ...payloadProspect };

    if (!prospect.nom && !prospect.prenom) {
      setError("Conversion impossible : renseigne au minimum prénom ou nom.");
      return;
    }

    if (!prospect.telephone && !prospect.email) {
      setError("Conversion impossible : renseigne au minimum téléphone ou email.");
      return;
    }

    if (!prospect.responsable) {
      setError("Conversion impossible : renseigne le responsable du dossier.");
      return;
    }

    if (!window.confirm("Convertir ce prospect en client ?")) return;

    setSaving(true);
    setError("");
    setMsg("");

    // 1. On sauvegarde d'abord les dernières informations du prospect.
    const { data: savedProspect, error: saveErr } = await supabase
      .from("invest_prospects")
      .update(payloadProspect)
      .eq("id", selected.id)
      .select("*")
      .single();

    if (saveErr) {
      setSaving(false);
      setError(saveErr.message || "Impossible de sauvegarder le prospect avant conversion.");
      return;
    }

    const cleanProspect = { ...prospect, ...savedProspect };

    // 2. Détection de doublon CRM client par email ou téléphone.
    const existingClient = await findExistingClient(cleanProspect);

    if (existingClient?.id) {
      const existingName = `${existingClient.prenom || ""} ${existingClient.nom || ""}`.trim() || existingClient.email || existingClient.telephone || "client existant";
      const confirmLink = window.confirm(
        `Un client existe déjà dans le CRM : ${existingName}.\n\nSouhaites-tu lier ce prospect à cette fiche client au lieu de créer un doublon ?`
      );

      if (!confirmLink) {
        setSaving(false);
        setMsg("Conversion annulée pour éviter un doublon.");
        setTimeout(() => setMsg(""), 2200);
        return;
      }

      const lie = await markProspectAsConverted(existingClient.id, cleanProspect, "lié à un client existant");
      setSaving(false);
      if (!lie) return;   // markProspectAsConverted a déjà posé le message d'erreur
      setMsg(avecRattachement("Prospect lié au client existant."));
      setTimeout(() => setMsg(""), infoRattachement.current ? 9000 : 2400);
      return;
    }

    // 3. Création du client CRM avec plusieurs niveaux de compatibilité selon les colonnes disponibles.
    const clientPayloads = [
      {
        nom: cleanProspect.nom || "",
        prenom: cleanProspect.prenom || "",
        telephone: cleanProspect.telephone || "",
        email: cleanProspect.email || "",
        source: cleanProspect.source || "CRM Prospection",
        statut: "actif",
        // Tranche 2b : plus d'ancienne étape écrite ; l'avancement vit dans le Dossier Invest.
        budget: cleanProspect.budget_global || null,
        date_signature: todayIso(),
        strategie_data: {
          origine: "CRM Prospection",
          prospect_id: selected.id,
          objectif: cleanProspect.objectif || "",
          budget_max: cleanProspect.budget_global || null,
          zones: cleanProspect.zone_recherche || "",
          honoraires_estimes_ht: cleanProspect.honoraires_estimes_ht || null,
          responsable: cleanProspect.responsable || "",
          remarques: cleanProspect.commentaire || "",
        },
        notes: [
          "Créé depuis le CRM Prospection.",
          cleanProspect.objectif ? `Objectif : ${cleanProspect.objectif}` : null,
          cleanProspect.zone_recherche ? `Zone : ${cleanProspect.zone_recherche}` : null,
          cleanProspect.commentaire ? `Note prospection : ${cleanProspect.commentaire}` : null,
        ].filter(Boolean).join("\n"),
        created_by: auteur(profil),
      },
      {
        nom: cleanProspect.nom || "",
        prenom: cleanProspect.prenom || "",
        telephone: cleanProspect.telephone || "",
        email: cleanProspect.email || "",
        source: cleanProspect.source || "CRM Prospection",
        budget: cleanProspect.budget_global || null,
      },
      {
        nom: cleanProspect.nom || "",
        prenom: cleanProspect.prenom || "",
        telephone: cleanProspect.telephone || "",
        email: cleanProspect.email || "",
      },
      {
        nom: cleanProspect.nom || "",
        prenom: cleanProspect.prenom || "",
      },
    ];

    let client = null;
    let lastError = null;
    let niveauUtilise = 0;

    for (let i = 0; i < clientPayloads.length; i++) {
      const clientPayload = clientPayloads[i];
      const { data, error: err } = await supabase
        .from("invest_clients")
        .insert(clientPayload)
        .select("id")
        .single();

      if (!err) {
        client = data;
        lastError = null;
        niveauUtilise = i;
        break;
      }

      lastError = err;

      // Supabase/PostgREST renvoie parfois PGRST204, et non 42703,
      // quand une colonne n'existe pas dans le cache de schéma.
      // Exemple rencontré : colonne created_by absente de invest_clients.
      // Dans ce cas, on tente automatiquement le payload suivant, plus minimal.
      if (isMissingClientColumnError(err)) continue;

      break;
    }

    if (!client?.id) {
      setSaving(false);
      setError(
        lastError?.message
          ? `Conversion impossible : ${lastError.message}`
          : "Conversion impossible : aucune version compatible avec la table invest_clients."
      );
      return;
    }

    // Le client est créé, mais le prospect n'est pas encore marqué converti :
    // les deux écritures ne sont pas dans une transaction. Si la seconde
    // échoue, la fiche client existe déjà — le dire, plutôt que d'annoncer un
    // succès qui laisserait un client orphelin et un prospect toujours ouvert.
    const marque = await markProspectAsConverted(client.id, cleanProspect, "créé");
    setSaving(false);

    if (!marque) {
      setError(
        "Le client a bien été créé dans le CRM, mais le prospect n'a pas pu être " +
        "marqué comme converti. Vérifie sa fiche avant de relancer la conversion, " +
        "sous peine de créer un doublon."
      );
      return;
    }

    // La table invest_clients n'a pas de schéma versionné : la création
    // retombe sur des charges utiles de plus en plus pauvres quand une colonne
    // manque. Tant que ce n'est pas corrigé côté base, on dit au moins ce qui
    // a été perdu au lieu d'annoncer une conversion complète.
    if (niveauUtilise > 0) {
      const perdus = CHAMPS_PERDUS_PAR_NIVEAU[niveauUtilise] || "certaines informations";
      setError(
        `Client créé, mais la base n'a pas accepté toutes les colonnes : ${perdus} ` +
        "n'ont pas été enregistrés. À compléter à la main dans la fiche client."
      );
      if (infoRattachement.current) setError((e) => `${e} ${infoRattachement.current}`);
      setMsg("");
      return;
    }

    setMsg(avecRattachement("Prospect converti en nouveau client CRM."));
    setTimeout(() => setMsg(""), infoRattachement.current ? 9000 : 2400);
  };

  const copyText = async (text, label) => {
    try {
      await navigator.clipboard.writeText(text);
      setMsg(`${label} copié.`);
      setTimeout(() => setMsg(""), 1800);
    } catch {
      setError("Impossible de copier le message.");
    }
  };

  const callLink = form.telephone ? `tel:${form.telephone}` : null;
  const mailLink = form.email ? `mailto:${form.email}` : null;
  const waLink = form.telephone ? `https://wa.me/${String(form.telephone).replace(/\D/g, "")}` : null;
  const currentProspect = selected ? { ...selected, ...formToPayload(form, profil, false) } : form;

  // ── Écran de blocage (tâche 3b) : rien d'autre que la mise à jour obligatoire ──
  // « verification » et « impossible » gardent la partie Invest fermée : on ne
  // débloque jamais sans avoir pu vérifier, et on dit toujours pourquoi.
  if (modeBlocage) {
    return (
      <div style={{ padding: "32px 18px", maxWidth: 640, margin: "0 auto", display: "grid", gap: 14 }}>
        <div style={{ fontSize: 22, fontWeight: 900, color: T.text }}>À mettre à jour</div>
        <div style={{ fontSize: 13.5, color: T.textSub }}>
          Depuis le {fmtDate(dateBascule)}, la partie Invest s'ouvre une fois tes prospects en retard ou sans prochaine action mis à jour.
          La partie Rénovation n'est pas concernée.
        </div>
        {etatBlocage.etat === "verification" && (
          <div className="inv-card" style={{ padding: 14, fontSize: 13 }}>Vérification de tes prospects en retard…</div>
        )}
        {etatBlocage.etat === "impossible" && (
          <div className="inv-card" style={{ padding: 14, display: "grid", gap: 8, fontSize: 13 }}>
            <div style={{ color: DA, fontWeight: 800 }}>Impossible de vérifier tes prospects en retard : {etatBlocage.raison}.</div>
            <div style={{ color: "#9CA3AF" }}>
              Par sécurité, la partie Invest reste fermée tant que la vérification n'a pas abouti : cela ne veut pas dire que tout est à jour.
              Réessaie dans un instant ; si cela persiste, préviens Matthieu.
            </div>
            {error && <div style={{ color: "#9CA3AF", fontSize: 12 }}>Détail : {error}</div>}
            <div><button className="inv-btn inv-btn-gold" type="button" onClick={loadProspects}>Réessayer</button></div>
            {boutonUrgence}
          </div>
        )}
        {(etatBlocage.etat === "libre" || etatBlocage.etat === "essai" || etatBlocage.etat === "non_concerne") && (
          <div className="inv-card" style={{ padding: 14, fontSize: 13 }}>Tout est à jour : ouverture de la partie Invest…</div>
        )}
        {etatBlocage.etat === "bloque" && !seanceBlocage && (
          <div className="inv-card" style={{ padding: 14, fontSize: 13 }}>Préparation de la liste…</div>
        )}
        {seanceBlocage && (
          <FenetreRemiseAPlat
            key={seanceBlocage.n}
            obligatoire
            bloquant
            urgence={boutonUrgence}
            explication={seanceBlocage.explication}
            file={seanceBlocage.file}
            crmEnRetard={0}
            jour={jourSuivi}
            onReporter={reporterSuite}
            onFait={faitSuite}
            onPerdu={perduRemiseAPlat}
            onFermer={continuerBlocage}
          />
        )}
        {urgenceOuverte && <ConsultationUrgence profil={profil} onFermer={() => setUrgenceOuverte(false)} />}
      </div>
    );
  }

  // Téléphone : vues de la page (les mêmes que sur ordinateur, aucune retirée)
  // et filtres rapides (mêmes compteurs), présentés autrement.
  const vuesTelephone = [
    { id: VUE_JOURNEE, icon: Clock, aide: "Mes prospects : en retard, aujourd'hui, 7 prochains jours" },
    { id: "pipeline", icon: Target, aide: "Les prospects rangés par étape" },
    { id: "liste", icon: ListChecks, aide: "Tous les prospects, un par carte" },
    { id: "planning", icon: CalendarDays, aide: "Relances à 7j, 14j, 30j et 3 mois" },
    { id: "conseillers", icon: Users, aide: "Une colonne par conseiller, entrants à attribuer" },
    { id: "analyse", icon: BarChart3, aide: "Graphiques, sources et Fluidify" },
    ...(peutVoirTableauDiscipline(profil?.role)
      ? [{ id: VUE_DISCIPLINE, icon: ListChecks, aide: "Par commercial et par semaine : échanges, reports, RDV, retards" }]
      : []),
  ];
  const { barre: vuesBarre, autres: vuesAutres } = repartirVues(vuesTelephone);
  const vueAutreActive = vuesAutres.find((v) => v.id === viewMode) || null;
  const filtresSansEffet = viewMode === VUE_JOURNEE || viewMode === VUE_DISCIPLINE;
  const nbFiltres = nombreFiltresActifs({ conseiller: advisorFilter, rapide: quickFilter });
  const filtresRapidesTelephone = [
    { id: "all", icon: Users, label: "Tous", color: T.accent },
    { id: "today", icon: Clock, label: "À traiter", count: stats.today, color: WA },
    { id: "late", icon: AlertTriangle, label: "En retard", count: stats.relances, color: DA },
    { id: "rdv", icon: Calendar, label: "RDV", count: stats.rdv, color: "#8B5CF6" },
    { id: "hot", icon: Flame, label: "Chauds", count: stats.hot, color: DA },
  ];
  // Fiche modifiée et pas encore sauvegardée : noter un appel la rechargerait
  // depuis la base et ferait perdre la saisie — on le dit au lieu de le faire.
  const ficheModifiee = Boolean(telephone && selected?.id) && JSON.stringify(form) !== JSON.stringify(prospectToForm(selected));
  const liensFiche = liensContact(form);

  return (
    <TelephoneProspection.Provider value={contexteTelephone}>
    <div style={{ padding: "16px 18px", maxWidth: 1680, margin: "0 auto" }}>
      <style>{`
        .inv-prospection-kanban {
          display: grid;
          grid-template-columns: var(--inv-cols);
          gap: 8px;
          overflow-x: auto;
          padding: 2px 2px 12px;
          -webkit-overflow-scrolling: touch;
          overscroll-behavior-x: contain;
        }
        .inv-prosp-actions { display: flex; gap: 8px; flex-wrap: wrap; }
        .inv-prosp-tuiles { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
        .inv-prosp-barre-vues { display: flex; gap: 6px; flex-wrap: wrap; }
        .inv-prosp-barre-filtres { display: grid; grid-template-columns: minmax(200px, 1fr) 220px auto; gap: 10px; align-items: center; }
        @media (max-width: 1100px) {
          .inv-prosp-tuiles { grid-template-columns: repeat(2, minmax(0, 1fr)); }
        }
        @media (max-width: 767px) {
          .inv-prospection-kanban {
            grid-template-columns: var(--inv-cols-tel);
            scroll-snap-type: x proximity;
            touch-action: pan-x pan-y;
            padding-bottom: 8px;
          }
          .inv-prospection-kanban > * { scroll-snap-align: start; }
          .inv-prosp-actions { width: 100%; }
          .inv-prosp-actions button { flex: 1 1 calc(50% - 4px); justify-content: center; min-width: 0; }
          .inv-prosp-tuiles { gap: 8px; }
          .inv-prosp-barre-vues { flex-wrap: nowrap; overflow-x: auto; -webkit-overflow-scrolling: touch; padding-bottom: 2px; }
          .inv-prosp-barre-filtres { grid-template-columns: 1fr; }
          .inv-prosp-filtres-rapides { justify-content: flex-start !important; }
          .inv-prosp-filtres-tel button { min-height: 40px; }
          /* Pied de fiche : les boutons de contact sur leur propre ligne (ils étaient écrasés dans une colonne étroite). */
          .inv-prospect-footer-actions { grid-template-columns: minmax(0, 1fr) !important; }
        }
        .inv-prospection-kanban::-webkit-scrollbar { height: 10px; }
        .inv-prospection-kanban::-webkit-scrollbar-thumb { background: rgba(201,163,74,.35); border-radius: 999px; }
        .inv-prospection-kanban::-webkit-scrollbar-track { background: rgba(255,255,255,.04); border-radius: 999px; }

        .inv-prospect-modal {
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }

        .inv-prospect-modal-body {
          overflow-y: auto;
          padding: 16px;
        }

        .inv-prospect-modal-body::-webkit-scrollbar { width: 10px; }
        .inv-prospect-modal-body::-webkit-scrollbar-thumb { background: rgba(201,163,74,.28); border-radius: 999px; }
        .inv-prospect-modal-body::-webkit-scrollbar-track { background: rgba(255,255,255,.035); border-radius: 999px; }

        .inv-prospect-section-grid {
          display: grid;
          grid-template-columns: minmax(0, 1.05fr) minmax(380px, .95fr);
          gap: 12px;
          align-items: start;
        }

        .inv-prospect-actions-grid {
          display: grid;
          grid-template-columns: repeat(auto-fit, minmax(360px, 1fr));
          gap: 12px;
        }

        .inv-prospect-footer-actions {
          position: sticky;
          bottom: -16px;
          z-index: 4;
          margin: 12px -16px -16px;
          border-radius: 0;
          padding: 10px 16px;
          border-top: 1px solid rgba(148,163,184,.28);
          background: var(--inv-fiche-fond, #0f172a);
          box-shadow: 0 -8px 18px rgba(2,6,23,.18);
        }

        @media (max-width: 1080px) {
          .inv-prospect-section-grid,
          .inv-prospect-actions-grid {
            grid-template-columns: 1fr;
          }
        }

        @media (max-width: 1180px) {
          .inv-prospect-modal-body > div[style*="grid-template-columns: minmax(260px"] {
            grid-template-columns: 1fr !important;
          }
        }
      `}</style>
      <div style={{ marginBottom: telephone ? 8 : 12 }}>
        <input
          ref={importInputRef}
          type="file"
          accept=".csv,.json,.txt,.vcf,text/csv,application/json,text/plain"
          onChange={handleImportProspects}
          style={{ display: "none" }}
        />
        {telephone ? (
          // En-tête compact du téléphone : titre court, « Nouveau » et les
          // autres actions (remise à plat, actualiser, imports) à la demande.
          <div data-entete-telephone="oui">
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: 18, fontWeight: 900, color: T.text }}>Prospection</div>
              <button className="inv-btn inv-btn-out" type="button" aria-expanded={actionsOuvertes} data-bouton-actions="oui" onClick={() => setActionsOuvertes((v) => !v)}>
                <Icon as={MoreHorizontal} size={14} />
                Actions
              </button>
              <button className="inv-btn inv-btn-blue" type="button" onClick={newProspect} style={{ background: MARQUE.or500, borderColor: MARQUE.or500, color: MARQUE.marine900, fontWeight: 700 }}>
                <Icon as={UserPlus} size={14} />
                Nouveau
              </button>
            </div>
            {actionsOuvertes && (
              <div className="inv-prosp-actions" data-actions-telephone="oui" style={{ marginTop: 8 }}>
                <button className="inv-btn inv-btn-out" type="button" onClick={() => setRemiseAPlatOuverte(remiseAPlat)} disabled={loading} style={remiseAPlat.file.length ? { borderColor: WA, color: WA } : undefined}>
                  <Icon as={ListChecks} size={14} />
                  Remise à plat{remiseAPlat.file.length ? ` (${remiseAPlat.file.length})` : ""}
                </button>
                <button className="inv-btn inv-btn-out" type="button" onClick={loadProspects} disabled={loading}>
                  <Icon as={RefreshCw} size={14} />
                  Actualiser
                </button>
                <button className="inv-btn inv-btn-out" type="button" onClick={() => setImportAideOpen(true)} disabled={importing}>
                  <Icon as={Upload} size={14} />
                  {importing ? "Import..." : "Importer"}
                </button>
                <button className="inv-btn inv-btn-out" type="button" onClick={() => setBulkImportOpen(true)} disabled={importing}>
                  <Icon as={ListChecks} size={14} />
                  Coller une liste
                </button>
              </div>
            )}
          </div>
        ) : (
        <BandeauAccueil
          titre="CRM Prospection"
          sous="Pipeline commercial, relances, planning et analyse des leads entrants."
          icone={Target}
          actions={(
            <div className="inv-prosp-actions">
              <button
                className="inv-btn inv-btn-out"
                type="button"
                onClick={() => setRemiseAPlatOuverte(remiseAPlat)}
                disabled={loading}
                title="Passer en revue, un par un, les prospects dont la prochaine action est dépassée ou absente"
                style={{ background: remiseAPlat.file.length ? `${WA}33` : "rgba(255,255,255,0.10)", border: `1px solid ${remiseAPlat.file.length ? WA : "rgba(247,241,229,0.30)"}`, color: MARQUE.creme }}
              >
                <Icon as={ListChecks} size={14} />
                Remise à plat{remiseAPlat.file.length ? ` (${remiseAPlat.file.length})` : ""}
              </button>
              <button className="inv-btn inv-btn-out" type="button" onClick={loadProspects} disabled={loading} style={{ background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme }}>
                <Icon as={RefreshCw} size={14} />
                Actualiser
              </button>
              <button
                className="inv-btn inv-btn-out"
                type="button"
                onClick={() => setImportAideOpen(true)}
                disabled={importing}
                style={{ background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme }}
              >
                <Icon as={Upload} size={14} />
                {importing ? "Import..." : "Importer"}
              </button>
              <button
                className="inv-btn inv-btn-out"
                type="button"
                onClick={() => setBulkImportOpen(true)}
                disabled={importing}
                style={{ background: "rgba(255,255,255,0.10)", border: "1px solid rgba(247,241,229,0.30)", color: MARQUE.creme }}
              >
                <Icon as={ListChecks} size={14} />
                Coller une liste
              </button>
              <button
                className="inv-btn inv-btn-blue"
                type="button"
                onClick={newProspect}
                style={{ background: MARQUE.or500, borderColor: MARQUE.or500, color: MARQUE.marine900, fontWeight: 700 }}
              >
                <Icon as={UserPlus} size={14} />
                Nouveau prospect
              </button>
            </div>
          )}
        />
        )}
      </div>

      {error && (
        <div style={{ background: `${DA}12`, color: DA, borderRadius: RADIUS.md, padding: 10, marginBottom: 10, fontWeight: 800 }}>
          {error}
        </div>
      )}

      {msg && (
        <div style={{ background: `${SU}12`, color: SU, borderRadius: RADIUS.md, padding: 10, marginBottom: 10, fontWeight: 900 }}>
          {msg}
        </div>
      )}

      {mailNotice && (
        <div
          style={{
            background: `${mailNotice.type === "success" ? SU : WA}12`,
            color: mailNotice.type === "success" ? SU : WA,
            border: `1px solid ${(mailNotice.type === "success" ? SU : WA)}35`,
            borderRadius: RADIUS.md,
            padding: 10,
            marginBottom: 10,
            fontWeight: 900,
            display: "flex",
            alignItems: "center",
            gap: 8,
          }}
        >
          <Icon as={Bell} size={15} />
          {mailNotice.text}
        </div>
      )}

      {telephone ? <TuilesTelephone valeurs={tuiles} T={T} /> : (
      <div className="inv-prosp-tuiles">
        <TuileChiffre T={T} libelle="Prospects actifs" valeur={tuiles.actifs} ton="bleu" icone={Users} explication={EXPLICATIONS_TUILES.actifs} />
        <TuileChiffre T={T} libelle="En relance" valeur={tuiles.relance} ton="orange" icone={RefreshCw} explication={EXPLICATIONS_TUILES.relance} />
        <TuileChiffre T={T} libelle="À traiter" valeur={tuiles.atraiter} ton={tuiles.atraiter > 0 ? "rouge" : "vert"} icone={Clock} explication={EXPLICATIONS_TUILES.atraiter} />
        <TuileChiffre T={T} libelle="CA potentiel" valeur={tuiles.ca === null ? null : fmtDashboardEur(tuiles.ca)} ton="vert" icone={Euro} explication={EXPLICATIONS_TUILES.ca} />
      </div>
      )}

      {/* Téléphone : recherche toujours visible, filtres repliés derrière un
          bouton qui dit combien sont actifs. Sans effet sur « Ma journée » et
          « Discipline CRM » (listes propres), comme sur ordinateur. */}
      {telephone && !filtresSansEffet && (
        <div data-recherche-telephone="oui" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", gap: 8 }}>
            <div style={{ position: "relative", flex: 1, minWidth: 0 }}>
              <Icon as={Search} size={14} style={{ position: "absolute", left: 10, top: 13, color: T.textMuted }} />
              <input
                className="inv-inp"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Rechercher un prospect..."
                aria-label="Rechercher un prospect"
                style={{ width: "100%", paddingLeft: 32, textAlign: "left" }}
              />
            </div>
            <button
              className="inv-btn inv-btn-out"
              type="button"
              data-bouton-filtres="oui"
              data-filtres-actifs={nbFiltres}
              aria-expanded={filtresOuverts}
              onClick={() => setFiltresOuverts((v) => !v)}
              style={nbFiltres > 0 ? { borderColor: T.accent, color: T.accent, background: T.accentBg, fontWeight: 900 } : undefined}
            >
              <Icon as={SlidersHorizontal} size={14} />
              {libelleBoutonFiltres(nbFiltres)}
            </button>
          </div>
          {filtresOuverts && (
            <div data-filtres-telephone="oui" style={{ marginTop: 8, padding: 10, border: `1px solid ${T.border}`, borderRadius: 12, background: T.card, display: "grid", gap: 8 }}>
              <select className="inv-sel" value={advisorFilter} onChange={(e) => setAdvisorFilter(e.target.value)} aria-label="Filtrer par conseiller" style={{ width: "100%" }}>
                <option value="all">Tous les conseillers</option>
                {conseillerOptions.map((advisor) => (
                  <option key={advisor.key} value={advisor.key}>{advisor.label}</option>
                ))}
              </select>
              <div className="inv-prosp-filtres-tel" style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                {filtresRapidesTelephone.map((f) => (
                  <QuickFilterButton
                    key={f.id}
                    active={quickFilter === f.id}
                    icon={f.icon}
                    label={f.label}
                    count={f.count}
                    color={f.color}
                    onClick={() => setQuickFilter(f.id === "all" || quickFilter === f.id ? "all" : f.id)}
                    T={T}
                  />
                ))}
              </div>
              {nbFiltres > 0 && (
                <button className="inv-btn inv-btn-out" type="button" onClick={() => { setAdvisorFilter("all"); setQuickFilter("all"); }}>
                  <Icon as={X} size={14} />
                  Effacer les filtres
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {!telephone && (
      <div style={{ marginBottom: 14 }}>
        <BlocCarte T={T} titre="Vues et filtres" icone={Target} ton="bleu" padding="12px 14px">
          <div style={{ display: "grid", gap: 10 }}>
            <div className="inv-prosp-barre-vues" data-barre-outils="vues">
              <ViewButton
            active={viewMode === VUE_JOURNEE}
            icon={Clock}
            label="Ma journée"
            helper="Mes prospects : en retard, aujourd'hui, 7 prochains jours"
            onClick={() => setViewMode(VUE_JOURNEE)}
            T={T}
          />
              <ViewButton
            active={viewMode === "pipeline"}
            icon={Target}
            label="Pipeline"
            helper="Drag & drop par statut"
            onClick={() => setViewMode("pipeline")}
            T={T}
          />
              <ViewButton
            active={viewMode === "conseillers"}
            icon={Users}
            label="Par conseiller"
            helper="Une colonne par conseiller, entrants à attribuer"
            onClick={() => setViewMode("conseillers")}
            T={T}
          />
              <ViewButton
            active={viewMode === "liste"}
            icon={ListChecks}
            label="Liste"
            helper="Lecture détaillée et rapide"
            onClick={() => setViewMode("liste")}
            T={T}
          />
              <ViewButton
            active={viewMode === "planning"}
            icon={CalendarDays}
            label="Planning"
            helper="Relances à 7j, 14j, 30j et 3 mois"
            onClick={() => setViewMode("planning")}
            T={T}
          />
              <ViewButton
            active={viewMode === "analyse"}
            icon={BarChart3}
            label="Analyse"
            helper="Graphiques, sources et Fluidify"
            onClick={() => setViewMode("analyse")}
            T={T}
          />
              {/* Tableau de discipline CRM (direction, tâche 6) : rôle testé à l'affichage, aucun droit modifié. */}
              {peutVoirTableauDiscipline(profil?.role) && (
              <ViewButton
            active={viewMode === VUE_DISCIPLINE}
            icon={ListChecks}
            label="Discipline CRM"
            helper="Par commercial et par semaine : échanges, reports, RDV, retards"
            onClick={() => setViewMode(VUE_DISCIPLINE)}
            T={T}
          />
              )}
            </div>
            {/* Filtres sans effet sur « Ma journée » et « Discipline CRM » (listes propres) : masqués dans ces vues. */}
            <div className="inv-prosp-barre-filtres" data-barre-outils="filtres" style={viewMode === VUE_JOURNEE || viewMode === VUE_DISCIPLINE ? { display: "none" } : undefined}>
              <div style={{ position: "relative" }}>
                <Icon as={Search} size={14} style={{ position: "absolute", left: 10, top: 10, color: T.textMuted }} />
                <input
                  className="inv-inp"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Rechercher un prospect..."
                  style={{ width: "100%", height: 34, paddingLeft: 32, textAlign: "left" }}
                />
              </div>

              <select
                className="inv-sel"
                value={advisorFilter}
                onChange={(e) => setAdvisorFilter(e.target.value)}
                style={{ height: 34, fontSize: 13 }}
                title="Filtrer par conseiller"
              >
                <option value="all">Tous les conseillers</option>
                {conseillerOptions.map((advisor) => (
                  <option key={advisor.key} value={advisor.key}>{advisor.label}</option>
                ))}
              </select>

              <div className="inv-prosp-filtres-rapides" style={{ display: "flex", gap: 7, flexWrap: "wrap", justifyContent: "flex-end" }}>
            <QuickFilterButton
              active={quickFilter === "all"}
              icon={Users}
              label="Tous"
              color={T.accent}
              onClick={() => setQuickFilter("all")}
              T={T}
            />
            <QuickFilterButton
              active={quickFilter === "today"}
              icon={Clock}
              label="À traiter"
              count={stats.today}
              color={WA}
              onClick={() => setQuickFilter(quickFilter === "today" ? "all" : "today")}
              T={T}
            />
            <QuickFilterButton
              active={quickFilter === "late"}
              icon={AlertTriangle}
              label="En retard"
              count={stats.relances}
              color={DA}
              onClick={() => setQuickFilter(quickFilter === "late" ? "all" : "late")}
              T={T}
            />
            <QuickFilterButton
              active={quickFilter === "rdv"}
              icon={Calendar}
              label="RDV"
              count={stats.rdv}
              color="#8B5CF6"
              onClick={() => setQuickFilter(quickFilter === "rdv" ? "all" : "rdv")}
              T={T}
            />
            <QuickFilterButton
              active={quickFilter === "hot"}
              icon={Flame}
              label="Chauds"
              count={stats.hot}
              color={DA}
              onClick={() => setQuickFilter(quickFilter === "hot" ? "all" : "hot")}
              T={T}
            />
          </div>
            </div>
          </div>
        </BlocCarte>
      </div>
      )}

      <div style={{ marginBottom: 14 }}>
          {viewMode === VUE_JOURNEE ? (
            <VueMaJournee
              journee={journee}
              nomAffiche={conseillerDisplayName(nomJournee) || "toi"}
              autrePersonne={Boolean(choixConseillerJournee && conseillerJournee)}
              peutChoisir={choixConseillerJournee}
              conseillerChoisi={conseillerJournee}
              options={conseillerOptions}
              onChoisirConseiller={setConseillerJournee}
              onOuvrir={selectProspect}
              onAppele={(p) => setAppelEnCours(p)}
              onRecharger={loadProspects}
              role={profil?.role}
              T={T}
            />
          ) : viewMode === VUE_DISCIPLINE && peutVoirTableauDiscipline(profil?.role) ? (
            <TableauDisciplineCrm
              jour={jourSuivi}
              prospects={prospects}
              chargementProspects={chargementListe}
              T={T}
            />
          ) : viewMode === "analyse" ? (
            <KpiAnalysisView
              prospects={filtered}
              stats={stats}
              T={T}
            />
          ) : viewMode === "planning" ? (
            <PlanningPanel
              buckets={planningBuckets}
              onSelect={selectProspect}
              selectedId={selected?.id}
              T={T}
            />
          ) : viewMode === "conseillers" ? (
            <ConseillerBoardView
              glisser={!telephone}
              columns={conseillerColumns}
              selectedId={selected?.id}
              dragOverKey={dragOverKey}
              onSelect={selectProspect}
              onDragStart={handleDragStart}
              onDragEnd={() => { handleDragEnd(); setDragOverKey(null); }}
              onDragOverKey={(e, key) => { e.preventDefault(); e.dataTransfer.dropEffect = "move"; setDragOverKey(key); }}
              onDragLeave={() => setDragOverKey(null)}
              onDropKey={handleDropConseiller}
              T={T}
            />
          ) : viewMode === "liste" ? (
            <ListView
              prospects={filtered}
              selectedId={selected?.id}
              onSelect={selectProspect}
              onStatusChange={updateProspectStatus}
              T={T}
            />
          ) : (
            <PipelineView
              glisser={!telephone}
              grouped={grouped}
              afficherTerminees={afficherTerminees}
              onBasculerTerminees={basculerTerminees}
              selectedId={selected?.id}
              dragOverStatus={dragOverStatus}
              onSelect={selectProspect}
              onDragStart={handleDragStart}
              onDragEnd={handleDragEnd}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              T={T}
            />
          )}
      </div>

      {/* Téléphone : barre des vues collée en bas de l'écran, au-dessus du menu
          (à portée de pouce). Les quatre vues de liste, et « Autres » pour le
          reste : aucune vue n'est retirée. Au-dessus, la proposition de noter
          l'appel qu'on vient de lancer — qu'on peut ignorer ou fermer. */}
      {telephone && (
        <div data-barre-vues-telephone="oui" style={{ position: "sticky", bottom: 0, zIndex: 5, display: "grid", gap: 6, paddingBottom: 6 }}>
          {appelANoter && !appelEnCours && (
            <div data-appel-a-noter="oui" style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 8px 8px 12px", borderRadius: 12, background: MARQUE.marine900, border: `1px solid ${MARQUE.or500}`, color: MARQUE.creme, boxShadow: "0 6px 18px rgba(0,0,0,.35)" }}>
              <div style={{ flex: 1, minWidth: 0, fontSize: 13, fontWeight: 700, lineHeight: 1.3, overflowWrap: "anywhere" }}>
                Appel à {prospectName(appelANoter)} : noter le résultat ?
              </div>
              {!appelANoter._depuisCrm && estActif(appelANoter.statut) ? (
                <button type="button" className="inv-btn inv-btn-gold" style={{ flexShrink: 0 }} onClick={() => contexteTelephone.onAppele(appelANoter)}>
                  <Icon as={CheckCircle2} size={14} /> Noter
                </button>
              ) : (
                <span style={{ fontSize: 12, fontStyle: "italic", flexShrink: 0 }}>{appelANoter._depuisCrm ? "à noter dans le CRM" : "suivi terminé"}</span>
              )}
              <button type="button" className="inv-btn inv-btn-out" aria-label="Ne pas noter cet appel" style={{ flexShrink: 0, color: MARQUE.creme, borderColor: "rgba(247,241,229,0.30)", background: "transparent", minWidth: 40, justifyContent: "center" }} onClick={() => setAppelANoter(null)}>
                <Icon as={X} size={14} />
              </button>
            </div>
          )}
          {autresVuesOuvertes && vuesAutres.length > 0 && (
            <div data-autres-vues="oui" style={{ borderRadius: 12, background: T.card, border: `1px solid ${T.border}`, boxShadow: "0 6px 18px rgba(0,0,0,.35)", overflow: "hidden" }}>
              {vuesAutres.map((v) => (
                <button
                  key={v.id}
                  type="button"
                  data-vue-telephone={v.id}
                  aria-pressed={viewMode === v.id}
                  onClick={() => { setViewMode(v.id); setAutresVuesOuvertes(false); }}
                  style={{ all: "unset", boxSizing: "border-box", width: "100%", minHeight: 52, padding: "8px 12px", cursor: "pointer", display: "flex", alignItems: "center", gap: 10, borderBottom: `1px solid ${T.border}`, color: viewMode === v.id ? T.accent : T.text, background: viewMode === v.id ? T.accentBg : "transparent" }}
                >
                  <Icon as={v.icon} size={18} />
                  <span style={{ display: "grid", gap: 2, minWidth: 0 }}>
                    <span style={{ fontSize: 14, fontWeight: 800 }}>{LIBELLES_COURTS_VUES[v.id]}</span>
                    <span style={{ fontSize: 12, color: T.textMuted }}>{v.aide}</span>
                  </span>
                </button>
              ))}
            </div>
          )}
          <div role="tablist" aria-label="Vues de la prospection" style={{ display: "grid", gridTemplateColumns: `repeat(${vuesBarre.length + (vuesAutres.length ? 1 : 0)}, minmax(0, 1fr))`, gap: 2, padding: 4, borderRadius: 14, background: T.card, border: `1px solid ${T.border}`, boxShadow: "0 6px 18px rgba(0,0,0,.35)" }}>
            {vuesBarre.map((v) => (
              <button
                key={v.id}
                type="button"
                role="tab"
                aria-selected={viewMode === v.id}
                data-vue-telephone={v.id}
                title={v.aide}
                onClick={() => { setViewMode(v.id); setAutresVuesOuvertes(false); }}
                style={{ all: "unset", boxSizing: "border-box", minHeight: 48, minWidth: 0, cursor: "pointer", borderRadius: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, fontSize: 11, fontWeight: 800, textAlign: "center", lineHeight: 1.1, color: viewMode === v.id ? T.accent : T.textSub, background: viewMode === v.id ? T.accentBg : "transparent" }}
              >
                <Icon as={v.icon} size={17} />
                {LIBELLES_COURTS_VUES[v.id]}
              </button>
            ))}
            {vuesAutres.length > 0 && (
              <button
                type="button"
                data-vue-telephone="autres"
                aria-expanded={autresVuesOuvertes}
                aria-label={vueAutreActive ? `Vue affichée : ${LIBELLES_COURTS_VUES[vueAutreActive.id]}. Autres vues` : "Autres vues"}
                onClick={() => setAutresVuesOuvertes((v) => !v)}
                style={{ all: "unset", boxSizing: "border-box", minHeight: 48, minWidth: 0, cursor: "pointer", borderRadius: 10, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 2, fontSize: 11, fontWeight: 800, textAlign: "center", lineHeight: 1.1, color: vueAutreActive || autresVuesOuvertes ? T.accent : T.textSub, background: vueAutreActive ? T.accentBg : "transparent" }}
              >
                <Icon as={vueAutreActive ? vueAutreActive.icon : MoreHorizontal} size={17} />
                {vueAutreActive ? LIBELLES_COURTS_VUES[vueAutreActive.id] : "Autres"}
              </button>
            )}
          </div>
        </div>
      )}

      {(isCreating || selected) && (
        <div className="inv-fenetre-fond"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) {
              setIsCreating(false);
              setSelected(null);
              setForm({ ...EMPTY_FORM });
              setActions([]);
            }
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9999,
            background: "rgba(2,6,23,.72)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <div className="inv-card inv-prospect-modal inv-fenetre" onMouseDown={(e) => e.stopPropagation()} style={{ padding: 0, width: "min(1240px, 97vw)", height: "min(92vh, 940px)", boxShadow: "0 30px 90px rgba(0,0,0,.45)" }}>
          <div
            className="inv-card-hd blue"
            style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexShrink: 0 }}
          >
            <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              <Icon as={selected?.id ? Pencil : UserPlus} size={13} />
              {selected?.id ? prospectName(selected) : isCreating ? "Nouveau prospect" : "Fiche prospect"}
            </span>

            <div style={{ display: "flex", gap: 6 }}>
              {selected?.id && <Badge color={temperature(selected).color} T={T}>{temperature(selected).label}</Badge>}
              <button
                className="inv-btn inv-btn-out inv-btn-sm"
                type="button"
                onClick={() => {
                  setIsCreating(false);
                  setSelected(null);
                  setForm({ ...EMPTY_FORM });
                  setActions([]);
                }}
              >
                <Icon as={X} size={12} />
              </button>
            </div>
          </div>

          <div className="inv-card-bd inv-prospect-modal-body">
            {!selected && !isCreating ? (
              <div style={{ textAlign: "center", padding: 50, color: T.textMuted }}>
                Sélectionne un prospect ou clique sur “Nouveau prospect”.
              </div>
            ) : (
              <>
                {selected?.id && <ScoreTransformationCard prospect={{ ...selected, ...form }} T={T} />}

                <div style={{ marginBottom: 12 }}>
                  <StatusPills value={form.statut} onChange={quickStatus} />
                  {selected?.statut === "perdu" && (
                    <div style={{ fontSize: 12, fontWeight: 800, color: "#94A3B8", marginTop: 6 }}>
                      Motif de perte : {libelleMotifPerte(selected.raison_perte) || "non renseigné (classé avant la règle)"}
                      {selected.date_perte ? ` · le ${fmtDate(selected.date_perte)}` : ""}
                    </div>
                  )}
                </div>

                <ProspectSummaryCard prospect={currentProspect} T={T} />

                <div className="inv-prospect-section-grid">
                  <div>
                    <FicheSection
                      T={T}
                      icon={UserPlus}
                      title="Identité & contact"
                      helper="Les informations minimales pour retrouver, contacter et qualifier le prospect."
                    >
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                          gap: 10,
                        }}
                      >
                        <Field label="Prénom">
                          <Input value={form.prenom} onChange={(v) => setField("prenom", v)} />
                        </Field>

                        <Field label="Nom">
                          <Input value={form.nom} onChange={(v) => setField("nom", v)} />
                        </Field>

                        <Field label="Téléphone">
                          <Input value={form.telephone} onChange={(v) => setField("telephone", v)} />
                        </Field>

                        <Field label="Email">
                          <Input value={form.email} onChange={(v) => setField("email", v)} />
                        </Field>

                        <Field label="Source">
                          <Select value={form.source} onChange={(v) => setField("source", v)} options={sourcesPourFiche(form.source)} />
                        </Field>

                        <Field label="Conseiller / responsable">
                          <Input value={form.responsable} onChange={(v) => setField("responsable", v)} placeholder="Ex : Matthieu Fumoleau" />
                        </Field>
                      </div>
                    </FicheSection>

                    <FicheSection
                      T={T}
                      icon={Target}
                      title="Projet & potentiel commercial"
                      helper="Les critères qui permettent d’évaluer l’intérêt commercial du prospect."
                      accent="#22C55E"
                    >
                      <div
                        style={{
                          display: "grid",
                          gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
                          gap: 10,
                        }}
                      >
                        <Field label="Objectif">
                          <Select value={form.objectif} onChange={(v) => setField("objectif", v)} options={OBJECTIFS} />
                        </Field>

                        <Field label="Budget">
                          <Input type="number" value={form.budget_global} onChange={(v) => setField("budget_global", v)} placeholder="Budget libre" />
                        </Field>

                        <Field label="Zone">
                          <Input value={form.zone_recherche} onChange={(v) => setField("zone_recherche", v)} placeholder="Angers, 49..." />
                        </Field>

                        <Field label="Honoraires HT">
                          <Input type="number" value={form.honoraires_estimes_ht} onChange={(v) => setField("honoraires_estimes_ht", v)} />
                        </Field>

                        <Field label="RDV">
                          <Input type="date" value={form.date_rdv} onChange={(v) => setField("date_rdv", v)} />
                        </Field>
                      </div>
                    </FicheSection>                  </div>

                  <div>
                    {selected?.id && <FluidifyDetailCard prospect={selected} T={T} />}

                    
                  </div>
                </div>


                <FicheSection
                  T={T}
                  icon={CalendarDays}
                  title="Suivi des actions"
                  helper="Lecture horizontale : action commerciale, point d’étape et tâche collaborateur au même endroit."
                  accent={WA}
                >
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
                      gap: 12,
                      alignItems: "stretch",
                    }}
                  >
                    <div
                      style={{
                        border: `1px solid ${WA}35`,
                        background: `linear-gradient(135deg, ${WA}12, rgba(255,255,255,.025))`,
                        borderRadius: 18,
                        padding: 12,
                      }}
                    >
                      <div style={{ color: T.text, fontSize: 13.5, fontWeight: 950, marginBottom: 8, display: "flex", alignItems: "center", gap: 7 }}>
                        <Icon as={Clock} size={14} />
                        Prochaine action
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px", gap: 8, alignItems: "end" }}>
                        <Field label="Action à réaliser">
                          <Input
                            value={form.prochaine_action}
                            onChange={(v) => setField("prochaine_action", v)}
                            placeholder="Écris librement l’action à réaliser..."
                          />
                        </Field>

                        <Field label="Date">
                          <Input type="date" value={form.date_prochaine_action} onChange={(v) => setField("date_prochaine_action", v)}
                            max={form.long_terme ? undefined : dateMaxSuite(todayIso())} />
                        </Field>
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                        {PROCHAINES_ACTIONS.filter(Boolean).map((action) => (
                          <button
                            key={action}
                            type="button"
                            className="inv-btn inv-btn-out inv-btn-sm"
                            onClick={() => setField("prochaine_action", action)}
                            style={{
                              opacity: form.prochaine_action === action ? 1 : .82,
                              borderColor: form.prochaine_action === action ? T.accent : T.border,
                            }}
                          >
                            {action}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
                        <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setQuickFollowUp(form.prochaine_action || "Relancer", 0)}>J</button>
                        <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setQuickFollowUp(form.prochaine_action || "Relancer", 2)}>J+2</button>
                        <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setQuickFollowUp(form.prochaine_action || "Relancer", 7)}>J+7</button>
                        <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setQuickFollowUp(form.prochaine_action || "Relancer", 15)}>J+15</button>
                      </div>

                      <div style={{ marginTop: 10 }}>
                        <CaseLongTerme
                          coche={form.long_terme}
                          justification={form.justification_long_terme}
                          onChange={({ coche, justification }) => { setField("long_terme", coche); setField("justification_long_terme", justification); }}
                        />
                        {!form.long_terme && (
                          <div style={{ fontSize: 11, color: "#9CA3AF", marginTop: 4 }}>
                            Prochaine action au plus tard le {fmtDate(dateMaxSuite(todayIso()))} (31 jours), sauf prospect long terme.
                          </div>
                        )}
                        {selected?.id && reportsSansEchange(selected.donnees) > 0 && (
                          <div style={{ fontSize: 11.5, fontWeight: 800, color: reportAutorise(selected.donnees).ok ? WA : DA, marginTop: 4 }}>
                            {libelleReports(selected.donnees)}
                            {!reportAutorise(selected.donnees).ok && ` : la date ne peut plus être repoussée (${reportAutorise(selected.donnees).raison}).`}
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      style={{
                        border: `1px solid #8B5CF635`,
                        background: "linear-gradient(135deg, rgba(139,92,246,.12), rgba(255,255,255,.025))",
                        borderRadius: 18,
                        padding: 12,
                      }}
                    >
                      <div style={{ color: T.text, fontSize: 13.5, fontWeight: 950, marginBottom: 8, display: "flex", alignItems: "center", gap: 7 }}>
                        <Icon as={CalendarDays} size={14} />
                        Prochain point d’étape
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 150px", gap: 8, alignItems: "end" }}>
                        <Field label="Point d’étape client / prospect">
                          <Input
                            value={form.prochain_point_etape}
                            onChange={(v) => setField("prochain_point_etape", v)}
                            placeholder="Ex : décision, validation budget, retour proposition..."
                          />
                        </Field>

                        <Field label="Date">
                          <Input type="date" value={form.date_prochain_point_etape} onChange={(v) => setField("date_prochain_point_etape", v)} />
                        </Field>
                      </div>

                      <div style={{ color: T.textMuted, fontSize: 11.5, lineHeight: 1.35, marginTop: 9 }}>
                        Sert à identifier le prochain vrai jalon de suivi, différent de la simple action à réaliser.
                      </div>
                    </div>

                    <div
                      style={{
                        border: `1px solid ${T.accent}40`,
                        background: "linear-gradient(135deg, rgba(201,163,74,.13), rgba(255,255,255,.025))",
                        borderRadius: 18,
                        padding: 12,
                      }}
                    >
                      <div style={{ color: T.text, fontSize: 13.5, fontWeight: 950, marginBottom: 8, display: "flex", alignItems: "center", gap: 7 }}>
                        <Icon as={CheckCircle2} size={14} />
                        Tâche collaborateur
                      </div>

                      <input
                        className="inv-inp"
                        value={actionForm.tache_resume}
                        onChange={(e) => setActionForm((p) => ({ ...p, tache_resume: e.target.value }))}
                        placeholder="Objet de la tâche : ex. Rappeler le prospect..."
                        style={{ height: 34, marginBottom: 7 }}
                      />

                      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 7 }}>
                        <input
                          className="inv-inp"
                          value={actionForm.tache_collaborateur}
                          onChange={(e) => setActionForm((p) => ({ ...p, tache_collaborateur: e.target.value }))}
                          placeholder="Collaborateur"
                          style={{ height: 34 }}
                        />
                        <input
                          className="inv-inp"
                          type="email"
                          value={actionForm.tache_email}
                          onChange={(e) => setActionForm((p) => ({ ...p, tache_email: e.target.value }))}
                          placeholder="Email"
                          style={{ height: 34 }}
                        />
                        <input
                          className="inv-inp"
                          type="date"
                          value={actionForm.tache_date}
                          onChange={(e) => setActionForm((p) => ({ ...p, tache_date: e.target.value }))}
                          style={{ height: 34, fontSize: 12 }}
                        />
                      </div>

                      <div style={{ display: "grid", gridTemplateColumns: "1fr auto", gap: 8, alignItems: "center", marginTop: 8 }}>
                        <div style={{ color: T.textMuted, fontSize: 11.2, lineHeight: 1.35 }}>
                          Mail envoyé au collaborateur à la validation.
                        </div>

                        <button
                          className="inv-btn inv-btn-gold inv-btn-sm"
                          type="button"
                          onClick={() => addAction({ type_action: "tache" })}
                          disabled={saving || !selected?.id}
                        >
                          Assigner
                        </button>
                      </div>
                    </div>
                  </div>
                </FicheSection>

                <div
                  className="inv-prospect-footer-actions"
                  style={{
                    "--inv-fiche-fond": T.card,
                    display: "grid",
                    gridTemplateColumns: "minmax(0, 1fr) auto",
                    gap: 10,
                    alignItems: "center",
                  }}
                >
                  <div style={{ display: "flex", gap: 7, flexWrap: "wrap" }}>
                    {callLink && (
                      <a className="inv-btn inv-btn-out inv-btn-sm" href={callLink} onClick={telephone && selected?.id ? () => setAppelANoter(selected) : undefined}>
                        <Icon as={Phone} size={12} />
                        Appeler
                      </a>
                    )}
                    {/* Téléphone : SMS à côté de l'appel, et « Appelé » (la saisie rapide de « Ma journée »). */}
                    {telephone && liensFiche.sms && (
                      <a className="inv-btn inv-btn-out inv-btn-sm" href={liensFiche.sms} data-fiche-sms="oui">
                        <Icon as={MessageSquare} size={12} />
                        SMS
                      </a>
                    )}
                    {telephone && !liensFiche.appel && (
                      <span data-fiche-sans-numero="oui" style={{ fontSize: 12, fontStyle: "italic", color: T.textMuted, alignSelf: "center" }}>{TEXTE_SANS_NUMERO} : ni appel ni SMS</span>
                    )}
                    {telephone && selected?.id && estActif(selected.statut) && (
                      <button
                        className="inv-btn inv-btn-gold inv-btn-sm"
                        type="button"
                        data-fiche-appele="oui"
                        disabled={ficheModifiee}
                        onClick={() => contexteTelephone.onAppele(selected)}
                        style={appelANoter?.id === selected.id && !ficheModifiee ? { boxShadow: `0 0 0 3px ${MARQUE.or500}66` } : undefined}
                      >
                        <Icon as={CheckCircle2} size={12} />
                        Appelé
                      </button>
                    )}
                    {telephone && selected?.id && estActif(selected.statut) && ficheModifiee && (
                      <span style={{ flexBasis: "100%", fontSize: 12, color: WA, fontWeight: 700 }}>
                        Fiche modifiée : sauvegarde-la avant de noter l'appel (sinon la saisie en cours serait perdue).
                      </span>
                    )}
                    {mailLink && (
                      <a className="inv-btn inv-btn-out inv-btn-sm" href={mailLink}>
                        <Icon as={Mail} size={12} />
                        Email
                      </a>
                    )}
                    {waLink && (
                      <a className="inv-btn inv-btn-out inv-btn-sm" href={waLink} target="_blank" rel="noreferrer">
                        <Icon as={MessageCircle} size={12} />
                        WhatsApp
                      </a>
                    )}

                    <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => copyText(messageRelance(currentProspect), "Relance")}>
                      <Icon as={Copy} size={12} />
                      Relance
                    </button>

                    <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => copyText(messageConfirmationRdv(currentProspect), "Confirmation RDV")}>
                      <Icon as={Copy} size={12} />
                      RDV
                    </button>

                    <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => copyText(messageProposition(currentProspect), "Message proposition")}>
                      <Icon as={Copy} size={12} />
                      Proposition
                    </button>
                  </div>

                  <div style={{ display: "flex", gap: 7 }}>
                    <button className="inv-btn inv-btn-blue" type="button" onClick={saveProspect} disabled={saving}>
                      <Icon as={Save} size={14} />
                      {saving ? "..." : "Sauvegarder"}
                    </button>

                    {selected?.id && (
                      <button className="inv-btn inv-btn-gold" type="button" onClick={convertClient} disabled={saving || form.statut === "converti"}>
                        <Icon as={ArrowRight} size={14} />
                        Client
                      </button>
                    )}

                    {selected?.id && (
                      <button className="inv-btn inv-btn-out" type="button" onClick={softDelete}>
                        <Icon as={Trash2} size={14} />
                      </button>
                    )}
                  </div>
                </div>



                <FicheSection
                  T={T}
                  icon={MessageCircle}
                  title="Note de synthèse"
                  helper="À lire juste avant l’historique : besoin, freins, décision, suite à donner."
                  accent="#8B5CF6"
                >
                  <textarea
                    className="inv-textarea"
                    value={form.commentaire || ""}
                    onChange={(e) => setField("commentaire", e.target.value)}
                    rows={4}
                    placeholder="Résumé rapide : besoin, échange, frein, suite à donner..."
                    style={{ width: "100%", fontSize: 14, lineHeight: 1.5 }}
                  />
                </FicheSection>

                {selected?.id && peutOpportunites && (
                  <FicheSection
                    T={T}
                    icon={Target}
                    title="Opportunités"
                    helper="Les opportunités auxquelles cette personne s'intéresse, et celles qu'on peut lui proposer."
                    accent="#C9A34A"
                  >
                    <CarteOpportunitesCrm
                      T={T}
                      personne={{ type: "prospect", id: selected.id }}
                      profil={profil}
                      clientConvertiId={selected.converted_client_id || null}
                      onChange={() => loadActions(selected.id)}
                    />
                  </FicheSection>
                )}

                {selected?.id && (
                  <div
                    className="inv-prospect-actions-grid"
                    style={{
                      borderTop: `1px solid ${T.border}`,
                      paddingTop: 12,
                      marginTop: 8,
                    }}
                  >
                    <div>
                      <div style={{ color: T.text, fontSize: 14, fontWeight: 950, marginBottom: 7, display: "flex", alignItems: "center", gap: 7 }}>
                        <Icon as={MessageSquare} size={15} />
                        Ajouter un échange à l’historique
                      </div>
                      <div style={{ color: T.textMuted, fontSize: 11, marginTop: -4, marginBottom: 8 }}>
                        À utiliser pour garder une trace d’un appel, email, WhatsApp, RDV ou retour client.
                      </div>

                      <div
                        style={{
                          border: `1px solid ${T.accent}35`,
                          background: "linear-gradient(135deg, rgba(201,163,74,.09), rgba(255,255,255,.025))",
                          borderRadius: 16,
                          padding: 10,
                          marginBottom: 14,
                        }}
                      >
                        <div style={{ display: "grid", gridTemplateColumns: "130px 1fr 118px", gap: 7 }}>
                          <select
                            className="inv-sel"
                            value={actionForm.type_action === "tache" ? "note" : actionForm.type_action}
                            onChange={(e) => setActionForm((p) => ({ ...p, type_action: e.target.value }))}
                            style={{ height: 34 }}
                          >
                            <option value="note">Note</option>
                            <option value="appel">Appel</option>
                            <option value="email">Email</option>
                            <option value="whatsapp">WhatsApp</option>
                            <option value="rdv">RDV</option>
                            <option value="relance">Relance</option>
                          </select>

                          <input
                            className="inv-inp"
                            value={actionForm.resume}
                            onChange={(e) => setActionForm((p) => ({ ...p, resume: e.target.value }))}
                            placeholder="Ex : Appel effectué, échange WhatsApp, retour client..."
                            style={{ height: 34 }}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") {
                                e.preventDefault();
                                addAction({ type_action: actionForm.type_action === "tache" ? "note" : actionForm.type_action });
                              }
                            }}
                          />

                          <button
                            className="inv-btn inv-btn-gold inv-btn-sm"
                            type="button"
                            onClick={() => addAction({ type_action: actionForm.type_action === "tache" ? "note" : actionForm.type_action })}
                            disabled={saving}
                          >
                            Ajouter
                          </button>
                        </div>
                      </div>

                      <ProspectHistoryCard actions={actions} T={T} />
                    </div>

                  </div>
                )}
              </>
            )}
          </div>
        </div>
        </div>
      )}

      {demandeSuite && (
        <FenetreEtEnsuite demande={demandeSuite} jour={jourSuivi} onValider={validerEtEnsuite} onAnnuler={() => setDemandeSuite(null)} />
      )}
      {appelEnCours && (
        <FenetreAppel prospect={appelEnCours} jour={jourSuivi} onEnregistrer={enregistrerAppel} onClasserPerdu={appelVersPerdu} onAnnuler={() => setAppelEnCours(null)} />
      )}
      {demandePerte && (
        <FenetrePerte prospect={demandePerte.prospect} onValider={validerPerteFenetre} onAnnuler={() => setDemandePerte(null)} />
      )}
      {miseAJourOuverte?.etat === "a_mettre_a_jour" && (
        <FenetreRemiseAPlat
          obligatoire
          explication={miseAJourOuverte.explication}
          file={miseAJourOuverte.file}
          crmEnRetard={0}
          jour={jourSuivi}
          onReporter={reporterSuite}
          onFait={faitSuite}
          onPerdu={perduRemiseAPlat}
          onFermer={() => fermerMiseAJour()}
        />
      )}
      {miseAJourOuverte?.etat === "impossible" && (
        <FenetreSuivi titre="À mettre à jour — vérification impossible" onFermer={() => fermerMiseAJour(false)}>
          <div style={{ fontSize: 13, display: "grid", gap: 6 }}>
            <div style={{ color: DA, fontWeight: 800 }}>Impossible de vérifier tes prospects en retard : {miseAJourOuverte.raison}.</div>
            <div style={{ color: "#9CA3AF" }}>Cela ne veut pas dire que tout est à jour.</div>
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 14 }}>
            <button className="inv-btn inv-btn-out" type="button" onClick={() => fermerMiseAJour(false)}>Plus tard</button>
            <button className="inv-btn inv-btn-gold" type="button" onClick={() => { miseAJourVueRef.current = false; setMiseAJourOuverte(null); loadProspects(); }}>Réessayer</button>
          </div>
        </FenetreSuivi>
      )}
      {remiseAPlatOuverte && (
        <FenetreRemiseAPlat
          file={remiseAPlatOuverte.file}
          crmEnRetard={remiseAPlatOuverte.crmEnRetard}
          jour={jourSuivi}
          onReporter={reporterSuite}
          onFait={faitSuite}
          onPerdu={perduRemiseAPlat}
          onFermer={() => { setRemiseAPlatOuverte(null); loadProspects(); }}
        />
      )}

      {importAideOpen && (
        <div className="inv-fenetre-fond"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => { if (e.target === e.currentTarget) setImportAideOpen(false); }}
          style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(2,6,23,.72)", display: "flex", alignItems: "center", justifyContent: "center", padding: 18 }}
        >
          <div className="inv-card inv-fenetre" onMouseDown={(e) => e.stopPropagation()} style={{ width: "min(520px, 96vw)", padding: 0 }}>
            <div className="inv-card-hd blue" style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon as={Upload} size={14} />
                Importer des prospects
              </span>
              <button className="inv-btn inv-btn-out inv-btn-sm" type="button" onClick={() => setImportAideOpen(false)}>
                <Icon as={X} size={12} />
              </button>
            </div>
            <div className="inv-card-bd" style={{ padding: 14 }}>
              <div data-aide-import="oui" style={{ color: T.textSub, fontSize: 13, lineHeight: 1.5, marginBottom: 12 }}>
                {TEXTE_AIDE_IMPORT}
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
                <button className="inv-btn inv-btn-out" type="button" onClick={() => setImportAideOpen(false)}>Annuler</button>
                <button
                  className="inv-btn inv-btn-blue"
                  type="button"
                  onClick={() => { setImportAideOpen(false); importInputRef.current?.click(); }}
                >
                  <Icon as={Upload} size={14} />
                  Choisir un fichier
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {bulkImportOpen && (
        <div className="inv-fenetre-fond"
          role="dialog"
          aria-modal="true"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setBulkImportOpen(false);
          }}
          style={{
            position: "fixed",
            inset: 0,
            zIndex: 9998,
            background: "rgba(2,6,23,.72)",
            backdropFilter: "blur(6px)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 18,
          }}
        >
          <div
            className="inv-card inv-fenetre"
            onMouseDown={(e) => e.stopPropagation()}
            style={{
              width: "min(960px, 96vw)",
              maxHeight: "90vh",
              overflowY: "auto",
              padding: 0,
              boxShadow: "0 30px 90px rgba(0,0,0,.45)",
            }}
          >
            <div
              className="inv-card-hd blue"
              style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}
            >
              <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <Icon as={ListChecks} size={14} />
                Intégrer une liste de prospects
              </span>

              <button
                className="inv-btn inv-btn-out inv-btn-sm"
                type="button"
                onClick={() => setBulkImportOpen(false)}
              >
                <Icon as={X} size={12} />
              </button>
            </div>

            <div className="inv-card-bd" style={{ padding: 14 }}>
              <div style={{ color: T.textSub, fontSize: 13, lineHeight: 1.5, marginBottom: 10 }}>
                {TEXTE_AIDE_IMPORT}
                <br />
                Colle une liste de prospects. Tu peux utiliser un CSV avec en-têtes, ou une ligne par prospect au format simple :
                <br />
                <strong style={{ color: T.text }}>Nom complet ; Téléphone ; Email ; Source ; Objectif ; Budget ; Zone ; Note</strong>
              </div>

              <textarea
                className="inv-textarea"
                value={bulkImportText}
                onChange={(e) => setBulkImportText(e.target.value)}
                placeholder={`prenom;nom;telephone;email;source;responsable;objectif;budget;zone;note\nJean;Dupont;0600000000;jean@email.fr;Fluidify;Matthieu;Créer du patrimoine;250000;Angers;Lead entrant qualifié\nMarie Martin;0611111111;marie@email.fr;Instagram;Cash-flow;200000;Saumur;À rappeler rapidement`}
                rows={12}
                style={{ width: "100%", fontSize: 13, fontVariantNumeric: "tabular-nums" }}
              />

              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  gap: 10,
                  marginTop: 12,
                }}
              >
                <div style={{ color: T.textMuted, fontSize: 12 }}>
                  Formats acceptés : CSV avec en-têtes, liste au séparateur point-virgule, blocs texte avec Téléphone / Email / Budget. Les leads API Fluidify sont reçus automatiquement avec source = Fluidify et statut = Nouveau.
                </div>

                <div style={{ display: "flex", gap: 8 }}>
                  <button className="inv-btn inv-btn-out" type="button" onClick={() => setBulkImportOpen(false)}>
                    Annuler
                  </button>
                  <button className="inv-btn inv-btn-blue" type="button" onClick={handleBulkImportProspects} disabled={importing}>
                    <Icon as={Upload} size={14} />
                    {importing ? "Import..." : "Importer la liste"}
                  </button>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

    </div>
    </TelephoneProspection.Provider>
  );
}
