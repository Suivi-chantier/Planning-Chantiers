import React, { useState, useEffect, useCallback, useRef } from "react";
import { supabase } from "../supabase";
import { FONT, RADIUS, getBranchAccent } from "../constants";
import { Icon } from "../ui";
import { MobileHero, MobileTabs, HERO } from "../mobileUI";
import TableauAvancementSituation from "./TableauAvancementSituation.jsx";
import OngletAnalyseFinancierePrr from "./OngletAnalyseFinancierePrr.jsx";
import { cssMobileAchatsFinance } from "./mobileAchatsFinance.js";
import { fraisGenerauxReelsParMois, messageLectureFg, libelleCategorieReelle } from "./fraisGenerauxFactures.js";
import {
  Calculator,
  Euro,
  Clock,
  TrendingUp,
  Info,
  Save,
  Plus,
  Trash2,
  CalendarPlus,
  GripVertical,
  FileText,
  AlertTriangle,
  CreditCard,
} from "lucide-react";

const KEY = "etats_financiers";

const MOIS = [
  { id: "01", label: "Janvier"   },
  { id: "02", label: "Février"   },
  { id: "03", label: "Mars"      },
  { id: "04", label: "Avril"     },
  { id: "05", label: "Mai"       },
  { id: "06", label: "Juin"      },
  { id: "07", label: "Juillet"   },
  { id: "08", label: "Août"      },
  { id: "09", label: "Septembre" },
  { id: "10", label: "Octobre"   },
  { id: "11", label: "Novembre"  },
  { id: "12", label: "Décembre"  },
];

const ACHAT_TYPOLOGIES = [
  { value: "materiaux", label: "Matériaux" },
  { value: "sous_traitance", label: "Sous-traitance" },
  { value: "outillage", label: "Outillage" },
  { value: "location_materiel", label: "Location matériel" },
  { value: "carburant_deplacement", label: "Carburant / déplacement" },
  { value: "fournitures_chantier", label: "Fournitures chantier" },
  { value: "frais_generaux", label: "Frais généraux" },
  { value: "assurance_banque", label: "Assurance / banque" },
  { value: "honoraires", label: "Honoraires" },
  { value: "autre", label: "Autre" },
];

const ACHAT_CONTROLES = [
  { value: "a_controler", label: "À contrôler" },
  { value: "conforme", label: "Conforme" },
  { value: "ecart", label: "Écart détecté" },
  { value: "doublon_possible", label: "Doublon possible" },
];

const ACHAT_REGLEMENTS = [
  { value: "a_regler", label: "À régler" },
  { value: "regle", label: "Réglée" },
  { value: "partiel", label: "Partiel" },
  { value: "litige", label: "Litige" },
];

const ACHAT_ACCEPTED_FILES = ".pdf,.png,.jpg,.jpeg,.webp";
const ACHAT_ACCEPTED_EXTENSIONS = ACHAT_ACCEPTED_FILES.split(",").map(ext => ext.trim().toLowerCase());

function isAchatAcceptedFile(file) {
  const name = String(file?.name || "").toLowerCase();
  return ACHAT_ACCEPTED_EXTENSIONS.some(ext => name.endsWith(ext));
}

function getAchatPeriodIdFromDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  return `${year}-${month}`;
}

function getAchatPeriodLabelFromDate(date = new Date()) {
  const label = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric" }).format(date);
  return label.charAt(0).toUpperCase() + label.slice(1);
}

function createAchatPeriodFromDate(date = new Date()) {
  return {
    id: getAchatPeriodIdFromDate(date),
    label: getAchatPeriodLabelFromDate(date),
  };
}

const DEFAULT_ACHAT_PERIODS = [createAchatPeriodFromDate()];

const DEFAULT_ACHAT = {
  periods: DEFAULT_ACHAT_PERIODS,
  invoicesByPeriod: {
    [DEFAULT_ACHAT_PERIODS[0].id]: [],
  },
};


function createId(prefix = "item") {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
}

function emptyMonths() {
  return MOIS.reduce((acc, m) => ({ ...acc, [m.id]: { fg: "", heures: "" } }), {});
}


function createEmptyAchatInvoice(file = null) {
  const draft = file ? extractAchatDraftFromFile(file) : {};

  return {
    id: createId("facture"),
    fileName: file?.name ?? "",
    fileSize: file?.size ?? 0,
    fileType: file?.type ?? "",
    importedAt: new Date().toISOString(),
    fournisseur: draft.fournisseur ?? "",
    typologie: draft.typologie ?? "",
    date: draft.date ?? "",
    numeroFacture: draft.numeroFacture ?? "",
    montantHT: draft.montantHT ?? "0",
    montantTTC: draft.montantTTC ?? "0",
    controle: "a_controler",
    reglement: "a_regler",
    analysisStatus: file ? "importee" : "saisie_manuelle",
    confidence: "",
    note: "",
  };
}

function normalizeAchatInvoice(invoice) {
  return {
    id: invoice?.id || createId("facture"),
    fileName: invoice?.fileName ?? "",
    fileSize: invoice?.fileSize ?? 0,
    fileType: invoice?.fileType ?? "",
    importedAt: invoice?.importedAt ?? "",
    fournisseur: invoice?.fournisseur ?? "",
    typologie: invoice?.typologie ?? "",
    date: invoice?.date ?? "",
    numeroFacture: invoice?.numeroFacture ?? "",
    montantHT: invoice?.montantHT ?? "0",
    montantTTC: invoice?.montantTTC ?? "0",
    controle: invoice?.controle ?? "a_controler",
    reglement: invoice?.reglement ?? "a_regler",
    analysisStatus: invoice?.analysisStatus ?? "importee",
    confidence: invoice?.confidence ?? "",
    note: invoice?.note ?? "",
  };
}

function normalizeAchat(raw) {
  const rawPeriods = Array.isArray(raw?.periods) && raw.periods.length
    ? raw.periods
    : DEFAULT_ACHAT_PERIODS;

  const periods = rawPeriods.map((period, index) => ({
    id: period?.id || (index === 0 ? DEFAULT_ACHAT_PERIODS[0].id : createId("achat_mois")),
    label: period?.label || `Mois ${index + 1}`,
  }));

  const invoicesByPeriod = {};

  if (raw?.invoicesByPeriod && typeof raw.invoicesByPeriod === "object") {
    Object.entries(raw.invoicesByPeriod).forEach(([periodId, invoices]) => {
      invoicesByPeriod[periodId] = Array.isArray(invoices)
        ? invoices.map(normalizeAchatInvoice)
        : [];
    });
  } else if (Array.isArray(raw?.invoices)) {
    // Compatibilité avec l'ancienne version : les factures non classées
    // sont automatiquement placées dans le premier mois disponible.
    invoicesByPeriod[periods[0].id] = raw.invoices.map(normalizeAchatInvoice);
  }

  periods.forEach(period => {
    if (!Array.isArray(invoicesByPeriod[period.id])) {
      invoicesByPeriod[period.id] = [];
    }
  });

  return {
    periods,
    invoicesByPeriod,
  };
}

function extractAchatDraftFromFile(file) {
  const fileName = file?.name || "";
  const cleanName = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const dateMatch = cleanName.match(/(20\d{2})[ .-]?(0[1-9]|1[0-2])[ .-]?([0-2]\d|3[01])/) ||
    cleanName.match(/([0-2]\d|3[01])[ .-]?(0[1-9]|1[0-2])[ .-]?(20\d{2})/);

  let date = "";
  if (dateMatch) {
    if (dateMatch[1]?.startsWith("20")) {
      date = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
    } else {
      date = `${dateMatch[3]}-${dateMatch[2]}-${dateMatch[1]}`;
    }
  }

  const invoiceMatch = cleanName.match(/(?:facture|fac|invoice|fa|f)[\s-]*([a-z0-9-]{3,})/i);
  const amountMatch = cleanName.match(/(\d+[,.]\d{2})\s*(?:eur|€)?/i);
  const supplier = cleanName
    .replace(/facture|invoice|fac|devis/gi, "")
    .replace(/20\d{2}[ .-]?(0[1-9]|1[0-2])[ .-]?([0-2]\d|3[01])/g, "")
    .replace(/([0-2]\d|3[01])[ .-]?(0[1-9]|1[0-2])[ .-]?(20\d{2})/g, "")
    .replace(/\d+[,.]\d{2}\s*(eur|€)?/gi, "")
    .replace(/[0-9]{3,}/g, "")
    .trim();

  return {
    fournisseur: supplier.slice(0, 60),
    date,
    numeroFacture: invoiceMatch?.[1] ?? "",
    montantTTC: amountMatch ? amountMatch[1].replace(",", ".") : "0",
    typologie: "",
  };
}

function formatFileSize(bytes) {
  const n = Number(bytes) || 0;
  if (n <= 0) return "";
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} Ko`;
  return `${(n / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
}

const parseNumber = (value) => {
  if (value === null || value === undefined || value === "") return 0;
  const cleaned = String(value)
    .replace(/\s/g, "")
    .replace("€", "")
    .replace(",", ".");
  return parseFloat(cleaned) || 0;
};

const fmtEur = (n) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n) + " €";

const fmtH = (n) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 0, maximumFractionDigits: 0 }).format(n) + " h";

const fmtTaux = (n) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " €/h";


export default function PageEtatsFinanciers({ T, branch = "renovation" }) {
  const acc = getBranchAccent(branch);

  const [activeTab, setActiveTab] = useState("frais_generaux");
  const [activeAchatPeriodId, setActiveAchatPeriodId] = useState(DEFAULT_ACHAT_PERIODS[0].id);
  const [months, setMonths] = useState(emptyMonths());
  // Frais généraux réels enregistrés (projet banque-et-factures, tâche 12) :
  // factures et tickets de frais généraux + frais de factures fournisseurs
  // imputés en frais généraux. Calcul : fraisGenerauxReelsParMois (seule
  // source). Lecture seule ; n'entre dans aucun autre calcul de la page.
  const anneeFg = new Date().getFullYear();
  const [fgReels, setFgReels] = useState(null); // null = pas encore lu ; { erreurs: [] } si une lecture échoue
  useEffect(() => {
    let actif = true;
    Promise.all([
      supabase.from("factures")
        .select("id, nature, type_document, categorie_fg, numero, fournisseur_nom, date_facture, montant_ht, statut")
        .eq("nature", "frais_generaux").limit(5000),
      supabase.from("facture_frais")
        .select("montant_ht, libelle, facture:factures(numero, date_facture, statut, fournisseur_nom)")
        .eq("imputation", "frais_generaux").limit(5000),
    ]).then(([rF, rFrais]) => {
      if (!actif) return;
      const erreurs = [];
      if (rF.error) erreurs.push(`Factures et tickets de frais généraux — ${messageLectureFg(rF.error)}`);
      if (rFrais.error) erreurs.push(`Frais de factures fournisseurs — ${messageLectureFg(rFrais.error)}`);
      setFgReels(erreurs.length ? { erreurs } : fraisGenerauxReelsParMois({ factures: rF.data || [], fraisFactures: rFrais.data || [], annee: anneeFg }));
    }).catch((e) => { if (actif) setFgReels({ erreurs: [`Lecture impossible : ${e?.message || e}`] }); });
    return () => { actif = false; };
  }, [anneeFg]);
  const [achat, setAchat] = useState(() => normalizeAchat());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [lastSavedAt, setLastSavedAt] = useState(null);

  const tabs = [
    { id: "frais_generaux", label: "Frais généraux", icon: Calculator },
    // Tableau d'avancement des situations : le tableau calculé par
    // l'application. L'ancien onglet saisi à la main (« Avancement (ancien) »)
    // est retiré en tâche 6b ; son historique (clé `avancement` du bloc
    // etats_financiers, 31/12/25 → 31/05/26) reste en base, intact
    // (docs/projets/tableau-avancement-situations.md).
    { id: "avancement_situation", label: "Avancement de chantier", icon: Clock },
    { id: "achat", label: "Achat", icon: Euro },
    { id: "situation", label: "Situation", icon: Euro },
    { id: "analyse_financiere", label: "Analyse financière", icon: TrendingUp },
  ];

  // ── Chargement ──────────────────────────────────────────────────────────────
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await supabase
        .from("planning_config")
        .select("value")
        .eq("key", KEY)
        .maybeSingle();

      if (data?.value?.months) {
        setMonths({ ...emptyMonths(), ...data.value.months });
      }

      const nextAchat = normalizeAchat(data?.value?.achat);
      setAchat(nextAchat);
      setActiveAchatPeriodId(nextAchat.periods[0]?.id || DEFAULT_ACHAT_PERIODS[0].id);

      setDirty(false);
    } catch (e) {
      console.error("EtatsFinanciers load:", e);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // ── Sauvegarde manuelle ─────────────────────────────────────────────────────
  // Seules les clés `months` (Frais généraux) et `achat` (Achat) sont
  // remplacées. Le bloc est relu juste avant l'écriture et toutes ses autres
  // clés — dont l'historique `avancement` de l'ancien tableau saisi à la main
  // (tâche 6b) — sont réécrites telles qu'elles sont en base, sans
  // transformation. Si la relecture échoue, rien n'est écrit.
  const save = async () => {
    setSaving(true);

    const { data: blocEnBase, error: erreurLecture } = await supabase
      .from("planning_config")
      .select("value")
      .eq("key", KEY)
      .maybeSingle();

    if (erreurLecture) {
      setSaving(false);
      console.error("EtatsFinanciers save (relecture):", erreurLecture);
      alert("Sauvegarde annulée : lecture impossible des données existantes (" + erreurLecture.message + "). Rien n'a été modifié.");
      return;
    }

    const { error } = await supabase
      .from("planning_config")
      .upsert(
        {
          key: KEY,
          value: { ...(blocEnBase?.value || {}), months, achat },
          updated_at: new Date().toISOString(),
        },
        { onConflict: "key" }
      );

    setSaving(false);

    if (error) {
      console.error("EtatsFinanciers save:", error);
      alert("Erreur lors de la sauvegarde : " + error.message);
      return;
    }

    setDirty(false);
    setLastSavedAt(new Date());
  };

  const updateField = (moisId, field, raw) => {
    setMonths(prev => ({
      ...prev,
      [moisId]: {
        ...prev[moisId],
        [field]: raw,
      },
    }));

    setDirty(true);
  };

  const addAchatPeriod = () => {
    const label = window.prompt("Nom du nouveau mois d'achat", getAchatPeriodLabelFromDate(new Date()));
    if (!label || !label.trim()) return;

    const newPeriod = {
      id: createId("achat_mois"),
      label: label.trim(),
    };

    setAchat(prev => ({
      ...prev,
      periods: [newPeriod, ...(prev.periods || [])],
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [newPeriod.id]: [],
      },
    }));

    setActiveAchatPeriodId(newPeriod.id);
    setDirty(true);
  };

  const removeAchatPeriod = (periodId) => {
    if ((achat.periods || []).length <= 1) {
      alert("Impossible de supprimer le dernier mois d'achat.");
      return;
    }

    if (!window.confirm("Supprimer ce mois d'achat et toutes les factures associées ?")) return;

    setAchat(prev => {
      const nextPeriods = (prev.periods || []).filter(period => period.id !== periodId);
      const nextInvoicesByPeriod = { ...(prev.invoicesByPeriod || {}) };
      delete nextInvoicesByPeriod[periodId];

      setActiveAchatPeriodId(nextPeriods[0]?.id || DEFAULT_ACHAT_PERIODS[0].id);

      return {
        ...prev,
        periods: nextPeriods,
        invoicesByPeriod: nextInvoicesByPeriod,
      };
    });

    setDirty(true);
  };

  const reorderAchatPeriods = (sourcePeriodId, targetPeriodId) => {
    if (!sourcePeriodId || !targetPeriodId || sourcePeriodId === targetPeriodId) return;

    setAchat(prev => {
      const periods = [...(prev.periods || [])];
      const sourceIndex = periods.findIndex(period => period.id === sourcePeriodId);
      const targetIndex = periods.findIndex(period => period.id === targetPeriodId);

      if (sourceIndex === -1 || targetIndex === -1) return prev;

      const [movedPeriod] = periods.splice(sourceIndex, 1);
      periods.splice(targetIndex, 0, movedPeriod);

      return {
        ...prev,
        periods,
      };
    });

    setDirty(true);
  };

  const importAchatFiles = (fileList, periodId = activeAchatPeriodId) => {
    const files = Array.from(fileList || []).filter(file => file?.name && isAchatAcceptedFile(file));
    if (!files.length) {
      alert("Aucune facture compatible détectée. Formats acceptés : PDF, PNG, JPG, JPEG, WEBP.");
      return;
    }

    const safePeriodId = periodId || achat.periods?.[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;
    const nextInvoices = files.map(file => createEmptyAchatInvoice(file));

    setAchat(prev => ({
      ...prev,
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [safePeriodId]: [
          ...nextInvoices,
          ...((prev.invoicesByPeriod || {})[safePeriodId] || []),
        ],
      },
    }));
    setDirty(true);
  };

  const addAchatInvoice = (periodId = activeAchatPeriodId) => {
    const safePeriodId = periodId || achat.periods?.[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;

    setAchat(prev => ({
      ...prev,
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [safePeriodId]: [
          createEmptyAchatInvoice(),
          ...((prev.invoicesByPeriod || {})[safePeriodId] || []),
        ],
      },
    }));
    setDirty(true);
  };

  const updateAchatInvoice = (invoiceId, field, raw, periodId = activeAchatPeriodId) => {
    const safePeriodId = periodId || achat.periods?.[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;

    setAchat(prev => ({
      ...prev,
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [safePeriodId]: ((prev.invoicesByPeriod || {})[safePeriodId] || []).map(invoice => (
          invoice.id === invoiceId
            ? { ...invoice, [field]: raw }
            : invoice
        )),
      },
    }));
    setDirty(true);
  };

  const removeAchatInvoice = (invoiceId, periodId = activeAchatPeriodId) => {
    if (!window.confirm("Supprimer cette facture de l'onglet Achat ?")) return;

    const safePeriodId = periodId || achat.periods?.[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;

    setAchat(prev => ({
      ...prev,
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [safePeriodId]: ((prev.invoicesByPeriod || {})[safePeriodId] || []).filter(invoice => invoice.id !== invoiceId),
      },
    }));
    setDirty(true);
  };

  const preAnalyseAchatInvoices = (periodId = activeAchatPeriodId) => {
    // Pré-analyse front : exploite uniquement le nom des fichiers importés
    // du mois actif. Pour lire le contenu réel des PDF/images, il faudra
    // brancher ici une Edge Function avec OCR + IA.
    const safePeriodId = periodId || achat.periods?.[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;

    setAchat(prev => ({
      ...prev,
      invoicesByPeriod: {
        ...(prev.invoicesByPeriod || {}),
        [safePeriodId]: ((prev.invoicesByPeriod || {})[safePeriodId] || []).map(invoice => {
          if (!invoice.fileName) return invoice;
          const draft = extractAchatDraftFromFile({ name: invoice.fileName });

          return {
            ...invoice,
            fournisseur: invoice.fournisseur || draft.fournisseur || "",
            date: invoice.date || draft.date || "",
            numeroFacture: invoice.numeroFacture || draft.numeroFacture || "",
            montantTTC: parseNumber(invoice.montantTTC) > 0 ? invoice.montantTTC : draft.montantTTC || "0",
            typologie: invoice.typologie || draft.typologie || "",
            analysisStatus: "pre_analyse_nom_fichier",
            confidence: invoice.confidence || "35",
          };
        }),
      },
    }));
    setDirty(true);
  };

  // ── Avertir avant de quitter avec des modifs non sauvegardées ──────────────
  useEffect(() => {
    if (!dirty) return;

    const handler = (e) => {
      e.preventDefault();
      e.returnValue = "";
    };

    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [dirty]);

  // ── Calculs ─────────────────────────────────────────────────────────────────
  const parsed = MOIS.map(m => {
    const fg = parseNumber(months[m.id]?.fg);
    const heures = parseNumber(months[m.id]?.heures);

    return {
      ...m,
      fg,
      heures,
      hasData: fg > 0 || heures > 0,
    };
  });

  const nbMoisSaisis = parsed.filter(p => p.hasData).length;
  const totalFG = parsed.reduce((s, p) => s + p.fg, 0);
  const totalH = parsed.reduce((s, p) => s + p.heures, 0);
  const moyFG = nbMoisSaisis > 0 ? totalFG / nbMoisSaisis : 0;
  const moyH = nbMoisSaisis > 0 ? totalH / nbMoisSaisis : 0;
  const tauxHoraire = moyH > 0 ? moyFG / moyH : 0;

  // ── Export PDF : synthèse de toute la page ───────────────────────────────────
  const imprimerSynthese = () => {
    const esc = (s) =>
      String(s ?? "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;");

    const dateStr = new Date().toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "long",
      year: "numeric",
    });

    // — Achat : période active —
    const acPeriods = achat?.periods?.length ? achat.periods : DEFAULT_ACHAT_PERIODS;
    const acPeriod = acPeriods.find(p => p.id === activeAchatPeriodId) || acPeriods[0];
    const acPeriodId = acPeriod?.id;
    const acInvoices = achat?.invoicesByPeriod?.[acPeriodId] || [];
    const acTotalHT = acInvoices.reduce((s, inv) => s + parseNumber(inv.montantHT), 0);
    const acTotalTTC = acInvoices.reduce((s, inv) => s + parseNumber(inv.montantTTC), 0);
    const acNbControler = acInvoices.filter(inv => inv.controle === "a_controler").length;
    const acNbPayer = acInvoices.filter(inv => inv.reglement === "a_regler" || inv.reglement === "partiel").length;
    const typoLabel = (v) => ACHAT_TYPOLOGIES.find(o => o.value === v)?.label || "À classifier";
    const ctrlLabel = (v) => ACHAT_CONTROLES.find(o => o.value === v)?.label || "—";
    const reglLabel = (v) => ACHAT_REGLEMENTS.find(o => o.value === v)?.label || "—";

    const kpi = (label, val, cls = "") =>
      `<div class="kpi"><div class="kpi-label">${esc(label)}</div><div class="kpi-val ${cls}">${val}</div></div>`;

    const html = `
      <!DOCTYPE html>
      <html lang="fr">
      <head>
        <meta charset="UTF-8">
        <title>États financiers — Synthèse PROFERO</title>
        <style>
          * { margin: 0; padding: 0; box-sizing: border-box; }
          body { font-family: 'Segoe UI', system-ui, sans-serif; background: #f8f8f6; color: #1a1a1a; padding: 36px; }
          .page-header { display: flex; justify-content: space-between; align-items: flex-end; margin-bottom: 30px; padding-bottom: 18px; border-bottom: 2px solid #1a1a1a; }
          .logo { font-size: 26px; font-weight: 900; letter-spacing: -1px; color: #1a1a1a; }
          .logo span { color: #f5a623; }
          .date { font-size: 13px; color: #666; text-align: right; }
          .titre-rapport { font-size: 12px; font-weight: 700; text-transform: uppercase; letter-spacing: 2px; color: #666; margin-bottom: 4px; }
          .section { margin-bottom: 34px; page-break-inside: avoid; }
          .section-title { font-size: 14px; font-weight: 800; color: #1a1a1a; margin-bottom: 4px; }
          .section-sub { font-size: 12px; color: #888; margin-bottom: 14px; }
          .kpis { display: grid; grid-template-columns: repeat(3, 1fr); gap: 12px; margin-bottom: 16px; }
          .kpis.four { grid-template-columns: repeat(4, 1fr); }
          .kpi { background: white; border-radius: 10px; padding: 14px 16px; border: 1px solid #e8e8e4; }
          .kpi-label { font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: 1px; color: #888; margin-bottom: 6px; }
          .kpi-val { font-size: 21px; font-weight: 800; color: #1a1a1a; }
          .kpi-val.green { color: #1a7a4a; }
          .kpi-val.red { color: #c0392b; }
          .kpi-val.accent { color: #b9791a; }
          table { width: 100%; border-collapse: collapse; background: white; border-radius: 10px; overflow: hidden; border: 1px solid #e8e8e4; font-size: 12px; }
          thead th { background: #f1f1ed; text-align: left; padding: 9px 11px; font-size: 10.5px; font-weight: 700; text-transform: uppercase; letter-spacing: .6px; color: #777; border-bottom: 1px solid #e0e0db; }
          th.r, td.r { text-align: right; }
          tbody td { padding: 8px 11px; border-bottom: 1px solid #f0f0ec; }
          tbody tr:last-child td { border-bottom: none; }
          tr.done td { background: #fff7e3; }
          tfoot td { padding: 10px 11px; font-weight: 800; background: #f1f1ed; border-top: 2px solid #e0e0db; }
          .neg { color: #c0392b; }
          .pos { color: #1a7a4a; }
          .muted { color: #999; }
          .empty { padding: 18px; text-align: center; color: #aaa; font-size: 12px; background: white; border: 1px solid #e8e8e4; border-radius: 10px; }
          .footer { margin-top: 30px; padding-top: 14px; border-top: 1px solid #e8e8e4; display: flex; justify-content: space-between; font-size: 11px; color: #aaa; }
          @media print { body { background: white; padding: 16px; } @page { margin: 1cm; size: A4 landscape; } .section { page-break-inside: auto; } }
        </style>
      </head>
      <body>
        <div class="page-header">
          <div>
            <div class="titre-rapport">États financiers — Synthèse</div>
            <div class="logo">PRO<span>FERO</span></div>
          </div>
          <div class="date">${dateStr}</div>
        </div>

        <div class="section">
          <div class="section-title">Frais généraux</div>
          <div class="section-sub">Suivi mensuel · ${nbMoisSaisis} mois saisi${nbMoisSaisis > 1 ? "s" : ""}</div>
          <div class="kpis">
            ${kpi("Moyenne FG / mois", fmtEur(moyFG))}
            ${kpi("Moyenne heures / mois", fmtH(moyH))}
            ${kpi("Taux horaire FG", fmtTaux(tauxHoraire), "accent")}
          </div>
          <table>
            <thead><tr><th>Mois</th><th class="r">Frais généraux</th><th class="r">Heures</th></tr></thead>
            <tbody>
              ${parsed.map(p => `
                <tr>
                  <td${p.hasData ? "" : ' class="muted"'}>${esc(p.label)}</td>
                  <td class="r">${p.fg ? fmtEur(p.fg) : "—"}</td>
                  <td class="r">${p.heures ? fmtH(p.heures) : "—"}</td>
                </tr>`).join("")}
            </tbody>
            <tfoot><tr><td>Total</td><td class="r">${fmtEur(totalFG)}</td><td class="r">${fmtH(totalH)}</td></tr></tfoot>
          </table>
        </div>

        <div class="section">
          <div class="section-title">Achat</div>
          <div class="section-sub">Période : ${esc(acPeriod?.label || "—")}</div>
          <div class="kpis four">
            ${kpi("Factures", String(acInvoices.length))}
            ${kpi("Total HT", fmtEur(acTotalHT))}
            ${kpi("Total TTC", fmtEur(acTotalTTC))}
            ${kpi("À contrôler / payer", `${acNbControler} / ${acNbPayer}`, "accent")}
          </div>
          ${acInvoices.length === 0 ? '<div class="empty">Aucune facture importée sur cette période.</div>' : `
          <table>
            <thead><tr>
              <th>Fournisseur</th><th>Typologie</th><th>Date</th><th>N° facture</th>
              <th class="r">€ HT</th><th class="r">€ TTC</th><th>Contrôle</th><th>Règlement</th>
            </tr></thead>
            <tbody>
              ${acInvoices.map(inv => `
                <tr>
                  <td>${esc(inv.fournisseur || inv.fileName || "—")}</td>
                  <td>${esc(typoLabel(inv.typologie))}</td>
                  <td>${esc(inv.date || "—")}</td>
                  <td>${esc(inv.numeroFacture || "—")}</td>
                  <td class="r">${fmtEur(parseNumber(inv.montantHT))}</td>
                  <td class="r">${fmtEur(parseNumber(inv.montantTTC))}</td>
                  <td>${esc(ctrlLabel(inv.controle))}</td>
                  <td>${esc(reglLabel(inv.reglement))}</td>
                </tr>`).join("")}
            </tbody>
            <tfoot><tr>
              <td colspan="4">Total achats · ${esc(acPeriod?.label || "")}</td>
              <td class="r">${fmtEur(acTotalHT)}</td>
              <td class="r">${fmtEur(acTotalTTC)}</td>
              <td colspan="2"></td>
            </tr></tfoot>
          </table>`}
        </div>

        <div class="footer">
          <span>PROFERO — planning-chantiers.vercel.app</span>
          <span>Généré le ${dateStr}</span>
        </div>

        <script>window.onload = () => window.print();<\/script>
      </body>
      </html>
    `;

    const win = window.open("", "_blank", "width=1100,height=800");
    if (!win) {
      alert("Veuillez autoriser les fenêtres pop-up pour générer le PDF.");
      return;
    }
    win.document.write(html);
    win.document.close();
  };

  // ── Styles ──────────────────────────────────────────────────────────────────
  const card = T.surface;

  const cellInputStyle = {
    width: "100%",
    background: T.card,
    border: `1px solid ${T.border}`,
    borderRadius: RADIUS.md,
    padding: "8px 10px",
    color: T.text,
    fontFamily: "inherit",
    fontSize: 14,
    textAlign: "right",
    outline: "none",
    transition: "border-color .12s",
  };

  if (loading) {
    return (
      <div
        style={{
          flex: 1,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: T.textSub,
          padding: 40,
        }}
      >
        Chargement…
      </div>
    );
  }

  return (
    <div className="ef-page" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: T.bg, color: T.text }}>
      <style>{cssMobileAchatsFinance("ef-page") + `
        .ef-row:hover { background: ${T.cardHover}; }
        .ef-input:focus { border-color: ${acc.accent} !important; }
        .ef-tab:hover { background: ${T.cardHover}; }
        @media (max-width: 767px) {
          .ef-wrap { padding: 14px 12px !important; }
          .ef-kpis { grid-template-columns: 1fr !important; }
          .ef-tabs { overflow-x: auto; padding-bottom: 4px; }
          .ef-tab { white-space: nowrap; }
          .ef-actions { width: 100%; justify-content: flex-start !important; }
          /* Tâche 13d : PDF et Sauvegarder au doigt, côte à côte. */
          .ef-actions > button { flex: 1 1 120px; justify-content: center; min-height: 44px; }
          .ef-actions > span { margin-left: 0 !important; flex: 1 1 100%; }
        }
      `}</style>

      <div
        className="ef-wrap"
        style={{
          padding: activeTab === "avancement_situation" || activeTab === "achat" ? "24px 20px" : "24px 32px",
          maxWidth: activeTab === "avancement_situation" || activeTab === "achat" ? "none" : 1220,
          width: "100%",
          margin: "0 auto",
          boxSizing: "border-box",
        }}
      >
        {/* ─── Bandeau (demande de François du 05/12/2026) : même présentation
             que Banque / Bilan de semaine. Titre, état de la sauvegarde,
             boutons PDF et Sauvegarder, puis onglets en pastilles. ── */}
        <div style={{ marginBottom: 14 }}>
          <MobileHero accent={acc.accent}
            eyebrow={<span style={{ textTransform: "none" }}>Suivi mensuel · annuel</span>}
            title="États financiers">
            <div className="ef-actions" style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                onClick={imprimerSynthese}
                title="Générer une synthèse PDF de la page"
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 16px",
                  borderRadius: RADIUS.md,
                  border: "1px solid rgba(255,255,255,0.18)",
                  cursor: "pointer",
                  background: "rgba(255,255,255,0.1)",
                  color: "#fff",
                  fontFamily: "inherit",
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: 0.3,
                  textTransform: "uppercase",
                  transition: "background .12s",
                }}
              >
                <Icon as={FileText} size={14} />
                PDF
              </button>

              <button
                onClick={save}
                disabled={saving || !dirty}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "9px 18px",
                  borderRadius: RADIUS.md,
                  border: "none",
                  cursor: saving || !dirty ? "not-allowed" : "pointer",
                  background: saving || !dirty ? "rgba(255,255,255,0.08)" : acc.accent,
                  color: saving || !dirty ? "rgba(255,255,255,0.55)" : "#111",
                  fontFamily: "inherit",
                  fontSize: 13,
                  fontWeight: 800,
                  letterSpacing: 0.5,
                  textTransform: "uppercase",
                  opacity: saving || !dirty ? 0.6 : 1,
                  transition: "background .12s, opacity .12s",
                }}
              >
                <Icon as={Save} size={14} />
                {saving ? "Enregistrement…" : "Sauvegarder"}
              </button>
              <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center" }}>
                {dirty && (
                  <span
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 6,
                      padding: "4px 10px",
                      borderRadius: RADIUS.pill,
                      background: HERO.caseFond,
                      border: "1px solid rgba(245,166,35,0.6)",
                      color: HERO.tons.orange,
                      fontSize: 12.5,
                      fontWeight: 700,
                      letterSpacing: 0.3,
                    }}
                  >
                    ● Modifications non sauvegardées
                  </span>
                )}

                {!dirty && lastSavedAt && (
                  <span style={{ fontSize: 12.5, color: HERO.sous }}>
                    Enregistré à{" "}
                    {lastSavedAt.toLocaleTimeString("fr-FR", {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </span>
                )}
              </span>
            </div>
          </MobileHero>
        </div>

        {/* ─── Onglets internes ──────────────────────────────────────────────── */}
        <div className="ef-tabs" style={{ marginBottom: 20 }}>
          <MobileTabs T={T} accent={acc.accent} onAccent={acc.onAccent || "#111"}
            value={activeTab} onChange={setActiveTab}
            tabs={tabs.map(tab => ({ id: tab.id, label: tab.label, icon: tab.icon }))}/>
        </div>

        {/* ─── Contenu des onglets ───────────────────────────────────────────── */}
        {activeTab === "frais_generaux" && (
          <FraisGenerauxTab
            T={T}
            acc={acc}
            card={card}
            months={months}
            updateField={updateField}
            parsed={parsed}
            nbMoisSaisis={nbMoisSaisis}
            totalFG={totalFG}
            totalH={totalH}
            moyFG={moyFG}
            moyH={moyH}
            tauxHoraire={tauxHoraire}
            cellInputStyle={cellInputStyle}
            fgReels={fgReels}
            anneeFg={anneeFg}
          />
        )}

        {activeTab === "avancement_situation" && (
          <>
            <TableauAvancementSituation T={T} acc={acc} />
            <div data-ancien-avancement-historique style={{ marginTop: 10, fontSize: 12, color: T.textMuted }}>
              Historique 31/12/25 → 31/05/26 conservé en base (ancien tableau saisi à la main).
            </div>
          </>
        )}

        {activeTab === "achat" && (
          <AchatTab
            T={T}
            acc={acc}
            achat={achat}
            activePeriodId={activeAchatPeriodId}
            setActivePeriodId={setActiveAchatPeriodId}
            addPeriod={addAchatPeriod}
            removePeriod={removeAchatPeriod}
            reorderPeriods={reorderAchatPeriods}
            importFiles={importAchatFiles}
            addInvoice={addAchatInvoice}
            updateInvoice={updateAchatInvoice}
            removeInvoice={removeAchatInvoice}
          />
        )}

        {activeTab === "situation" && (
          <PlaceholderTab
            T={T}
            icon={Euro}
            title="Situation"
            description="Cet onglet servira à suivre les situations de travaux, les factures émises, les montants encaissés, les restes à facturer et les restes à encaisser."
          />
        )}

        {/* Analyse financière : reprise du classeur « Analyse financière PRR »
            (Besoin PRR), demande de Matthieu du 14/12/2026. Hypothèses
            enregistrées à part (planning_config, clé besoin_prr). */}
        {activeTab === "analyse_financiere" && (
          <OngletAnalyseFinancierePrr T={T} acc={acc} />
        )}
      </div>
    </div>
  );
}

// ─── ONGLET 1 : FRAIS GÉNÉRAUX ────────────────────────────────────────────────
function FraisGenerauxTab({
  T,
  acc,
  card,
  months,
  updateField,
  nbMoisSaisis,
  totalFG,
  totalH,
  moyFG,
  moyH,
  tauxHoraire,
  cellInputStyle,
  fgReels,
  anneeFg,
}) {
  return (
    <>
      {/* ─── KPI : moyennes + taux horaire ──────────────────────────────────── */}
      <div
        className="ef-kpis"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(3, 1fr)",
          gap: 14,
          marginBottom: 20,
        }}
      >
        <KpiCard
          T={T}
          icon={Euro}
          iconColor="#ff9a4d"
          label="Moyenne FG / mois"
          value={fmtEur(moyFG)}
        />

        <KpiCard
          T={T}
          icon={Clock}
          iconColor="#5b9cf6"
          label="Moyenne Heures / mois"
          value={fmtH(moyH)}
        />

        <KpiCard
          T={T}
          icon={Calculator}
          iconColor={acc.accent}
          label="Taux horaire FG"
          value={fmtTaux(tauxHoraire)}
          highlight
        />
      </div>

      {/* ─── Tableau mensuel ────────────────────────────────────────────────── */}
      <div
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: 16,
          boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
          padding: 18,
          marginBottom: 20,
        }}
      >
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 480 }}>
            <thead>
              <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                <th
                  style={{
                    textAlign: "left",
                    padding: "10px 12px",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 1.5,
                    textTransform: "uppercase",
                    color: T.textSub,
                  }}
                >
                  Mois
                </th>

                <th
                  style={{
                    textAlign: "right",
                    padding: "10px 12px",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 1.5,
                    textTransform: "uppercase",
                    color: T.textSub,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon as={Euro} size={12} /> Frais Généraux
                  </span>
                </th>

                <th
                  style={{
                    textAlign: "right",
                    padding: "10px 12px",
                    fontSize: 11,
                    fontWeight: 700,
                    letterSpacing: 1.5,
                    textTransform: "uppercase",
                    color: T.textSub,
                  }}
                >
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    <Icon as={Clock} size={12} /> Heures / mois
                  </span>
                </th>
              </tr>
            </thead>

            <tbody>
              {MOIS.map(m => (
                <tr
                  key={m.id}
                  className="ef-row"
                  style={{
                    borderBottom: `1px solid ${T.border}`,
                    transition: "background .12s",
                  }}
                >
                  <td style={{ padding: "8px 12px", fontSize: 14, fontWeight: 600, color: T.text }}>
                    {m.label}
                  </td>

                  <td style={{ padding: "6px 12px", width: "30%" }}>
                    <input
                      className="ef-input"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="0"
                      value={months[m.id]?.fg ?? ""}
                      onChange={e => updateField(m.id, "fg", e.target.value)}
                      style={cellInputStyle}
                    />
                  </td>

                  <td style={{ padding: "6px 12px", width: "30%" }}>
                    <input
                      className="ef-input"
                      type="number"
                      min="0"
                      step="1"
                      inputMode="decimal"
                      placeholder="0"
                      value={months[m.id]?.heures ?? ""}
                      onChange={e => updateField(m.id, "heures", e.target.value)}
                      style={cellInputStyle}
                    />
                  </td>
                </tr>
              ))}
            </tbody>

            <tfoot>
              <tr style={{ background: T.card }}>
                <td
                  style={{
                    padding: "12px",
                    fontSize: 12,
                    fontWeight: 700,
                    letterSpacing: 1,
                    textTransform: "uppercase",
                    color: T.textSub,
                  }}
                >
                  Total ({nbMoisSaisis} mois saisis)
                </td>

                <td style={{ padding: "12px", textAlign: "right", fontSize: 14, fontWeight: 700, color: T.text }}>
                  {fmtEur(totalFG)}
                </td>

                <td style={{ padding: "12px", textAlign: "right", fontSize: 14, fontWeight: 700, color: T.text }}>
                  {fmtH(totalH)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>

      {/* ─── Frais généraux réels enregistrés (pièces saisies) ──────────────── */}
      <FraisGenerauxReels T={T} acc={acc} fgReels={fgReels} anneeFg={anneeFg} months={months} />

      {/* ─── Note explicative ───────────────────────────────────────────────── */}
      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          padding: "12px 14px",
          borderRadius: RADIUS.md,
          background: T.card,
          border: `1px solid ${T.border}`,
          fontSize: 12.5,
          color: T.textSub,
          lineHeight: 1.55,
        }}
      >
        <Icon as={Info} size={14} style={{ marginTop: 2, flexShrink: 0, color: T.textMuted }} />

        <div>
          Le <strong style={{ color: T.text }}>taux horaire FG</strong> est calculé comme{" "}
          <em>moyenne FG / moyenne heures</em> sur les mois saisis. Cette valeur est indicative —
          Phasage v2 conserve sa propre saisie par chantier pour ne pas modifier les calculs passés.
        </div>
      </div>
    </>
  );
}

// ─── Frais généraux réels enregistrés (banque-et-factures, tâche 12) ────────
// Affichage seul : tous les chiffres viennent de fraisGenerauxReelsParMois
// (fraisGenerauxFactures.mjs). Le total saisi à la main est affiché à côté,
// tel quel, sans écart calculé ni « vrai » chiffre.
const fmtEur2 = (n) =>
  new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(n) + " €";
const pluriel = (n, un, plusieurs) => `${n} ${n > 1 ? plusieurs : un}`;
const LIBELLE_SOURCE_FG = { facture: "Facture", ticket: "Ticket", frais_facture: "Frais de facture" };

function FraisGenerauxReels({ T, acc, fgReels, anneeFg, months }) {
  const [ouvert, setOuvert] = useState(null);
  const thStyle = (align = "left") => ({
    textAlign: align, padding: "10px 12px", fontSize: 11, fontWeight: 700, letterSpacing: 1.2,
    textTransform: "uppercase", color: T.textSub, whiteSpace: "nowrap",
  });
  const muted = { fontSize: 12, color: T.textMuted || T.textSub, fontStyle: "italic" };
  const alerte = { fontSize: 11.5, color: "#b7791f", display: "flex", alignItems: "center", gap: 4, marginTop: 2 };
  const saisieMain = (id) => {
    const brut = months?.[id]?.fg;
    if (brut == null || String(brut).trim() === "") return <span style={muted}>non saisi</span>;
    const n = Number(String(brut).replace(/\s/g, "").replace(",", "."));
    return Number.isFinite(n) ? fmtEur2(n) : <span style={muted}>valeur illisible</span>;
  };

  return (
    <div
      style={{
        background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16,
        boxShadow: "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
        padding: 18, marginBottom: 20,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
        <Icon as={FileText} size={16} style={{ color: acc.accent }} />
        <div style={{ fontSize: 15, fontWeight: 800, color: T.text }}>
          Frais généraux réels enregistrés — {anneeFg}
        </div>
      </div>
      <div style={{ fontSize: 12.5, color: T.textSub, marginBottom: 12 }}>
        Par mois et par catégorie, en euros hors taxes, à partir des pièces saisies dans l'application.
        À côté : le total saisi à la main ci-dessus, inchangé.
      </div>

      {fgReels == null ? (
        <div style={{ fontSize: 12.5, color: T.textSub }}>Lecture en cours…</div>
      ) : fgReels.erreurs ? (
        <div style={{ fontSize: 12.5, color: T.danger || "#ef4444", display: "grid", gap: 4 }}>
          {fgReels.erreurs.map((e, i) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Icon as={AlertTriangle} size={13} style={{ marginTop: 2, flexShrink: 0 }} />
              <span>{e}</span>
            </div>
          ))}
          <div style={{ color: T.textSub }}>Le tableau n'est pas affiché : il serait incomplet.</div>
        </div>
      ) : (
        <>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", minWidth: 560 }}>
              <thead>
                <tr style={{ borderBottom: `1px solid ${T.border}` }}>
                  <th style={thStyle()}>Mois</th>
                  <th style={thStyle()}>Par catégorie (HT)</th>
                  <th style={thStyle("right")}>Enregistré (HT)</th>
                  <th style={thStyle("right")}>Saisi à la main</th>
                </tr>
              </thead>
              <tbody>
                {MOIS.map((m) => {
                  const g = fgReels.mois.find((x) => x.mois === m.id);
                  const estOuvert = ouvert === m.id;
                  return (
                    <React.Fragment key={m.id}>
                      <tr className="ef-row" style={{ borderBottom: `1px solid ${T.border}`, verticalAlign: "top" }}>
                        <td style={{ padding: "9px 12px", fontSize: 13.5, fontWeight: 600, color: T.text, whiteSpace: "nowrap" }}>
                          {m.label}
                          {g.nombre > 0 && (
                            <button
                              type="button"
                              onClick={() => setOuvert(estOuvert ? null : m.id)}
                              style={{
                                display: "block", marginTop: 2, padding: 0, border: "none", background: "none",
                                color: acc.accent, fontSize: 11.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
                              }}
                            >
                              {estOuvert ? "Masquer" : "Voir"} {pluriel(g.nombre, "pièce", "pièces")}
                            </button>
                          )}
                        </td>
                        <td style={{ padding: "9px 12px", fontSize: 12.5, color: T.text }}>
                          {g.aucunePiece ? (
                            <span style={muted}>aucune pièce enregistrée</span>
                          ) : (
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {g.parCategorie.map((c) => (
                                <span
                                  key={c.categorie || "sans"}
                                  style={{
                                    padding: "2px 8px", borderRadius: 999, background: T.card,
                                    border: `1px solid ${T.border}`, whiteSpace: "nowrap",
                                  }}
                                >
                                  {c.libelle} : <strong>{c.totalHt == null ? "HT inconnu" : fmtEur2(c.totalHt)}</strong>
                                  {c.totalHt != null && c.sansHt > 0 && <span style={{ color: "#b7791f" }}> + {c.sansHt} sans HT</span>}
                                </span>
                              ))}
                            </div>
                          )}
                          {g.nonValidees > 0 && (
                            <div style={alerte}>
                              <Icon as={AlertTriangle} size={11} />
                              {pluriel(g.nonValidees, "pièce", "pièces")} encore à valider, non comptée{g.nonValidees > 1 ? "s" : ""}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 13.5, fontWeight: 700, color: T.text, whiteSpace: "nowrap" }}>
                          {g.aucunePiece ? (
                            <span style={{ ...muted, fontWeight: 400 }}>—</span>
                          ) : g.totalHt == null ? (
                            <span style={{ color: "#b7791f", fontWeight: 600, fontSize: 12 }}>montant HT inconnu</span>
                          ) : (
                            fmtEur2(g.totalHt)
                          )}
                          {g.sansHt > 0 && (
                            <div style={{ ...alerte, justifyContent: "flex-end", fontWeight: 500 }}>
                              montant HT inconnu, {pluriel(g.sansHt, "pièce", "pièces")}
                            </div>
                          )}
                        </td>
                        <td style={{ padding: "9px 12px", textAlign: "right", fontSize: 13.5, color: T.textSub, whiteSpace: "nowrap" }}>
                          {saisieMain(m.id)}
                        </td>
                      </tr>
                      {estOuvert && (
                        <tr style={{ borderBottom: `1px solid ${T.border}`, background: T.card }}>
                          <td colSpan={4} style={{ padding: "6px 12px 10px 24px" }}>
                            {g.pieces.map((p, i) => (
                              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 12, fontSize: 12, color: T.textSub, padding: "3px 0" }}>
                                <span>
                                  {LIBELLE_SOURCE_FG[p.source] || p.source} — {p.fournisseur || "fournisseur non renseigné"}
                                  {p.numero ? ` — n° ${p.numero}` : ""}{p.libelle ? ` — ${p.libelle}` : ""} — {p.date.split("-").reverse().join("/")}
                                  {" "}({p.source === "frais_facture" ? "frais de facture" : libelleCourtCat(p)})
                                </span>
                                <span style={{ whiteSpace: "nowrap", color: p.montantHt == null ? "#b7791f" : T.text }}>
                                  {p.montantHt == null ? "HT inconnu" : fmtEur2(p.montantHt)}
                                </span>
                              </div>
                            ))}
                          </td>
                        </tr>
                      )}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot>
                <tr style={{ background: T.card, verticalAlign: "top" }}>
                  <td style={{ padding: "12px", fontSize: 12, fontWeight: 700, letterSpacing: 1, textTransform: "uppercase", color: T.textSub }}>
                    Total {anneeFg}
                  </td>
                  <td style={{ padding: "12px", fontSize: 12.5, color: T.text }}>
                    {fgReels.categories.length === 0 ? (
                      <span style={muted}>aucune pièce enregistrée cette année</span>
                    ) : (
                      fgReels.categories.map((c) => (
                        <div key={c.categorie || "sans"}>
                          {c.libelle} : <strong>{c.totalHt == null ? "HT inconnu" : fmtEur2(c.totalHt)}</strong>
                          {c.sansHt > 0 && <span style={{ color: "#b7791f" }}> ({c.sansHt} sans HT)</span>}
                        </div>
                      ))
                    )}
                  </td>
                  <td style={{ padding: "12px", textAlign: "right", fontSize: 14, fontWeight: 800, color: T.text, whiteSpace: "nowrap" }}>
                    {fgReels.totalHt == null ? <span style={{ ...muted, fontWeight: 400 }}>—</span> : fmtEur2(fgReels.totalHt)}
                  </td>
                  <td style={{ padding: "12px", textAlign: "right", fontSize: 12, color: T.textSub }}>
                    voir le tableau ci-dessus
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {(fgReels.sansHt > 0 || fgReels.nonValidees > 0 || fgReels.sansDate > 0) && (
            <div style={{ ...alerte, marginTop: 10, fontSize: 12 }}>
              <Icon as={AlertTriangle} size={12} />
              <span>
                {[
                  fgReels.sansHt > 0 && `montant HT inconnu : ${pluriel(fgReels.sansHt, "pièce validée", "pièces validées")}, non comptée${fgReels.sansHt > 1 ? "s" : ""} dans les totaux`,
                  fgReels.nonValidees > 0 && `${pluriel(fgReels.nonValidees, "pièce", "pièces")} encore à valider, non comptée${fgReels.nonValidees > 1 ? "s" : ""}`,
                  fgReels.sansDate > 0 && `${pluriel(fgReels.sansDate, "pièce", "pièces")} sans date de facture, rangée${fgReels.sansDate > 1 ? "s" : ""} dans aucun mois`,
                ].filter(Boolean).join(" · ")}
              </span>
            </div>
          )}
        </>
      )}

      {/* Explication obligatoire : d'où viennent les chiffres. */}
      <div
        style={{
          display: "flex", alignItems: "flex-start", gap: 10, marginTop: 14, padding: "12px 14px",
          borderRadius: RADIUS.md, background: T.card, border: `1px solid ${T.border}`,
          fontSize: 12.5, color: T.textSub, lineHeight: 1.55,
        }}
      >
        <Icon as={Info} size={14} style={{ marginTop: 2, flexShrink: 0, color: T.textMuted }} />
        <div>
          <strong style={{ color: T.text }}>D'où viennent ces chiffres.</strong> Ils additionnent, au mois de la date
          de facture et en montant <strong style={{ color: T.text }}>hors taxes</strong> : les factures de frais généraux
          et les tickets de caisse de frais généraux (Rapprochement factures → onglets « Frais généraux » et « Tickets de
          caisse »), et les frais des factures fournisseurs classés « frais généraux » (P.F.A., frais de facturation…).
          Seules les pièces <strong style={{ color: T.text }}>validées</strong> comptent, comme pour ces frais de
          facture jusqu'ici : une pièce encore à valider peut changer, elle est signalée sous son mois mais pas
          additionnée. Une pièce sans montant HT n'est jamais comptée 0 € : elle est signalée.
          <br />
          <strong style={{ color: T.text }}>Ils ne remplacent pas le total saisi à la main</strong>, qui reste celui
          des moyennes et du taux horaire FG ci-dessus ; ils n'y sont pas ajoutés. Les deux sont montrés côte à côte,
          sans calcul d'écart : le total saisi à la main ne précise pas s'il est hors taxes ou toutes taxes comprises,
          et il peut inclure des frais jamais saisis dans l'application (salaires du bureau, loyers payés sans facture
          enregistrée…).
          <br />
          <strong style={{ color: T.text }}>Un mois peut être incomplet</strong> : les factures et tickets de frais
          généraux s'enregistrent dans l'application depuis le 02/12/2026 ; les mois précédents n'en contiennent que ce
          qui a été saisi après coup. « Aucune pièce enregistrée » veut dire que rien n'a
          été saisi pour ce mois, pas qu'il n'y a eu aucun frais.
        </div>
      </div>
    </div>
  );
}

const libelleCourtCat = (p) => (p.categorie ? libelleCategorieReelle(p.categorie) : "sans catégorie");


// ─── ONGLET ACHAT ─────────────────────────────────────────────────────────────
function AchatTab({
  T,
  acc,
  achat,
  activePeriodId,
  setActivePeriodId,
  addPeriod,
  removePeriod,
  reorderPeriods,
  importFiles,
  addInvoice,
  updateInvoice,
  removeInvoice,
}) {
  const filesInputRef = useRef(null);
  const periods = achat?.periods?.length ? achat.periods : DEFAULT_ACHAT_PERIODS;
  const [draggedPeriodId, setDraggedPeriodId] = useState(null);
  const currentPeriodId = activePeriodId || periods[0]?.id || DEFAULT_ACHAT_PERIODS[0].id;
  const currentPeriod = periods.find(period => period.id === currentPeriodId) || periods[0] || DEFAULT_ACHAT_PERIODS[0];
  const invoicesByPeriod = achat?.invoicesByPeriod || {};
  const invoices = invoicesByPeriod[currentPeriodId] || [];
  const allInvoicesCount = Object.values(invoicesByPeriod).reduce((sum, list) => sum + (Array.isArray(list) ? list.length : 0), 0);
  const totalHT = invoices.reduce((sum, invoice) => sum + parseNumber(invoice.montantHT), 0);
  const totalTTC = invoices.reduce((sum, invoice) => sum + parseNumber(invoice.montantTTC), 0);
  const nbAControler = invoices.filter(invoice => invoice.controle === "a_controler").length;
  const nbAPayer = invoices.filter(invoice => invoice.reglement === "a_regler" || invoice.reglement === "partiel").length;

  const inputStyle = {
    width: "100%",
    background: T.card,
    border: `1px solid ${T.border}`,
    borderRadius: RADIUS.sm,
    padding: "7px 8px",
    color: T.text,
    fontFamily: "inherit",
    fontSize: 12.5,
    outline: "none",
    boxSizing: "border-box",
  };

  const selectStyle = {
    ...inputStyle,
    cursor: "pointer",
  };

  const buttonStyle = {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    padding: "9px 12px",
    borderRadius: RADIUS.md,
    border: `1px solid ${T.border}`,
    background: T.card,
    color: T.text,
    fontFamily: "inherit",
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
  };

  const activeTabStyle = {
    ...buttonStyle,
    background: `${acc.accent}14`,
    color: acc.accent,
    borderColor: `${acc.accent}66`,
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      <div
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: RADIUS.lg,
          padding: 12,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          {periods.map(period => {
            const isActive = period.id === currentPeriodId;
            const isDragged = draggedPeriodId === period.id;
            const count = (invoicesByPeriod[period.id] || []).length;

            return (
              <button
                key={period.id}
                type="button"
                draggable
                onClick={() => setActivePeriodId(period.id)}
                onDragStart={e => {
                  setDraggedPeriodId(period.id);
                  e.dataTransfer.effectAllowed = "move";
                  e.dataTransfer.setData("text/plain", period.id);
                }}
                onDragOver={e => {
                  e.preventDefault();
                  e.dataTransfer.dropEffect = "move";
                }}
                onDrop={e => {
                  e.preventDefault();
                  const sourcePeriodId = e.dataTransfer.getData("text/plain") || draggedPeriodId;
                  reorderPeriods(sourcePeriodId, period.id);
                  setDraggedPeriodId(null);
                }}
                onDragEnd={() => setDraggedPeriodId(null)}
                title="Glisser-déposer pour changer l'ordre des mois"
                style={{
                  ...(isActive ? activeTabStyle : buttonStyle),
                  opacity: isDragged ? 0.55 : 1,
                  cursor: "grab",
                  userSelect: "none",
                }}
              >
                <Icon as={GripVertical} size={14} style={{ opacity: 0.7 }} />
                <Icon as={CalendarPlus} size={14} />
                {period.label}
                <span
                  style={{
                    minWidth: 20,
                    height: 20,
                    padding: "0 6px",
                    borderRadius: RADIUS.pill,
                    background: isActive ? `${acc.accent}22` : T.surface,
                    border: `1px solid ${isActive ? `${acc.accent}44` : T.border}`,
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontSize: 11,
                    fontWeight: 900,
                  }}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" onClick={addPeriod} style={{ ...buttonStyle, background: acc.accent, borderColor: acc.accent, color: "#111" }}>
            <Icon as={Plus} size={14} />
            Ajouter un mois
          </button>

          <button
            type="button"
            onClick={() => removePeriod(currentPeriodId)}
            disabled={periods.length <= 1}
            style={{
              ...buttonStyle,
              color: periods.length <= 1 ? T.textMuted : "#ef4444",
              opacity: periods.length <= 1 ? 0.55 : 1,
              cursor: periods.length <= 1 ? "not-allowed" : "pointer",
            }}
          >
            <Icon as={Trash2} size={14} />
            Supprimer le mois
          </button>
        </div>
      </div>

      <div
        className="ef-grid-4"
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(180px, 1fr))",
          gap: 14,
        }}
      >
        <KpiCard T={T} icon={FileText} iconColor="#5b9cf6" label={`Factures ${currentPeriod.label}`} value={String(invoices.length)} />
        <KpiCard T={T} icon={Euro} iconColor="#ff9a4d" label="Total HT du mois" value={fmtEur(totalHT)} />
        <KpiCard T={T} icon={CreditCard} iconColor="#a78bfa" label="Total TTC du mois" value={fmtEur(totalTTC)} />
        <KpiCard T={T} icon={AlertTriangle} iconColor="#f5a623" label="À contrôler / payer" value={`${nbAControler} / ${nbAPayer}`} highlight />
      </div>

      <div
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: RADIUS.lg,
          padding: 16,
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 14,
          flexWrap: "wrap",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
          <div style={{ fontSize: 18, fontWeight: 900, color: T.text }}>
            Import et analyse des factures · {currentPeriod.label}
          </div>
          <div style={{ fontSize: 12.5, color: T.textSub, lineHeight: 1.5, maxWidth: 850 }}>
            Les factures sont classées par mois. Tu peux importer plusieurs factures dans le mois actif, déplacer les mois par glisser-déposer, puis modifier fournisseur, typologie, date, numéro, montants HT/TTC, contrôle et règlement. Total tous mois confondus : {allInvoicesCount} facture{allInvoicesCount > 1 ? "s" : ""}.
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <input
            ref={filesInputRef}
            type="file"
            multiple
            accept={ACHAT_ACCEPTED_FILES}
            onChange={e => {
              importFiles(e.target.files, currentPeriodId);
              e.target.value = "";
            }}
            style={{ position: "fixed", left: -9999, top: -9999, width: 1, height: 1, opacity: 0 }}
          />

          <button
            type="button"
            onClick={() => filesInputRef.current?.click()}
            style={{ ...buttonStyle, background: acc.accent, color: "#111", borderColor: acc.accent }}
          >
            <Icon as={FileText} size={14} />
            Importer des factures
          </button>

          <button type="button" onClick={() => addInvoice(currentPeriodId)} style={buttonStyle}>
            <Icon as={Plus} size={14} />
            Ajouter une ligne
          </button>
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "flex-start",
          gap: 10,
          padding: "12px 14px",
          borderRadius: RADIUS.md,
          background: `${acc.accent}10`,
          border: `1px solid ${acc.accent}33`,
          color: T.textSub,
          fontSize: 12.5,
          lineHeight: 1.55,
        }}
      >
        <Icon as={Info} size={14} style={{ marginTop: 2, color: acc.accent, flexShrink: 0 }} />
        <div>
          <strong style={{ color: T.text }}>Important :</strong> le mois actif est celui dans lequel les factures seront importées. Le navigateur peut créer les lignes depuis les fichiers sélectionnés, mais il ne lit pas encore le contenu des factures. Pour obtenir une vraie analyse automatique, il faudra ajouter une fonction serveur qui lit les PDF/images, extrait les champs, puis renvoie un JSON fiable avec un score de confiance.
        </div>
      </div>

      <div
        style={{
          background: T.surface,
          border: `1px solid ${T.border}`,
          borderRadius: RADIUS.lg,
          overflow: "hidden",
        }}
      >
        <div className="table-scroll" style={{ overflowX: "auto", maxHeight: "68vh" }}>
          <table style={{ width: "100%", minWidth: 1550, borderCollapse: "separate", borderSpacing: 0 }}>
            <thead>
              <tr>
                <AchatTh T={T}>Fichier</AchatTh>
                <AchatTh T={T}>Fournisseur</AchatTh>
                <AchatTh T={T}>Typologie de charge</AchatTh>
                <AchatTh T={T}>Date</AchatTh>
                <AchatTh T={T}>N° facture</AchatTh>
                <AchatTh T={T} align="right">€ HT</AchatTh>
                <AchatTh T={T} align="right">€ TTC</AchatTh>
                <AchatTh T={T}>Contrôle</AchatTh>
                <AchatTh T={T}>Règlement</AchatTh>
                <AchatTh T={T}>Analyse</AchatTh>
                <AchatTh T={T}>Actions</AchatTh>
              </tr>
            </thead>

            <tbody>
              {invoices.length === 0 && (
                <tr>
                  <td colSpan={11} style={{ padding: 28, textAlign: "center", color: T.textSub, fontSize: 13 }}>
                    Aucune facture importée sur le mois “{currentPeriod.label}”. Utilise “Importer des factures” ou “Ajouter une ligne”.
                  </td>
                </tr>
              )}

              {invoices.map((invoice, index) => (
                <tr key={invoice.id} style={{ background: index % 2 ? T.card : T.surface }}>
                  <AchatTd T={T} width={240}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                      <div style={{ fontSize: 12.5, fontWeight: 800, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 220 }} title={invoice.fileName}>
                        {invoice.fileName || "Saisie manuelle"}
                      </div>
                      <div style={{ fontSize: 11, color: T.textMuted }}>
                        {formatFileSize(invoice.fileSize)}
                      </div>
                    </div>
                  </AchatTd>

                  <AchatTd T={T} width={190}>
                    <input
                      value={invoice.fournisseur ?? ""}
                      onChange={e => updateInvoice(invoice.id, "fournisseur", e.target.value, currentPeriodId)}
                      placeholder="Fournisseur"
                      style={inputStyle}
                    />
                  </AchatTd>

                  <AchatTd T={T} width={190}>
                    <select
                      value={invoice.typologie ?? ""}
                      onChange={e => updateInvoice(invoice.id, "typologie", e.target.value, currentPeriodId)}
                      style={selectStyle}
                    >
                      <option value="">À classifier</option>
                      {ACHAT_TYPOLOGIES.map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </AchatTd>

                  <AchatTd T={T} width={140}>
                    <input
                      type="date"
                      value={invoice.date ?? ""}
                      onChange={e => updateInvoice(invoice.id, "date", e.target.value, currentPeriodId)}
                      style={inputStyle}
                    />
                  </AchatTd>

                  <AchatTd T={T} width={160}>
                    <input
                      value={invoice.numeroFacture ?? ""}
                      onChange={e => updateInvoice(invoice.id, "numeroFacture", e.target.value, currentPeriodId)}
                      placeholder="N° facture"
                      style={inputStyle}
                    />
                  </AchatTd>

                  <AchatTd T={T} width={130} align="right">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={invoice.montantHT ?? "0"}
                      onChange={e => updateInvoice(invoice.id, "montantHT", e.target.value, currentPeriodId)}
                      style={{ ...inputStyle, textAlign: "right" }}
                    />
                  </AchatTd>

                  <AchatTd T={T} width={130} align="right">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={invoice.montantTTC ?? "0"}
                      onChange={e => updateInvoice(invoice.id, "montantTTC", e.target.value, currentPeriodId)}
                      style={{ ...inputStyle, textAlign: "right" }}
                    />
                  </AchatTd>

                  <AchatTd T={T} width={170}>
                    <select
                      value={invoice.controle ?? "a_controler"}
                      onChange={e => updateInvoice(invoice.id, "controle", e.target.value, currentPeriodId)}
                      style={selectStyle}
                    >
                      {ACHAT_CONTROLES.map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </AchatTd>

                  <AchatTd T={T} width={160}>
                    <select
                      value={invoice.reglement ?? "a_regler"}
                      onChange={e => updateInvoice(invoice.id, "reglement", e.target.value, currentPeriodId)}
                      style={selectStyle}
                    >
                      {ACHAT_REGLEMENTS.map(option => (
                        <option key={option.value} value={option.value}>{option.label}</option>
                      ))}
                    </select>
                  </AchatTd>

                  <AchatTd T={T} width={170}>
                    <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                      <span style={{ fontSize: 11.5, color: T.textSub }}>
                        {invoice.analysisStatus === "pre_analyse_nom_fichier"
                          ? "Pré-analyse nom fichier"
                          : invoice.analysisStatus === "saisie_manuelle"
                            ? "Saisie manuelle"
                            : "Importée"}
                      </span>
                      {invoice.confidence && (
                        <span style={{ fontSize: 11, color: T.textMuted }}>
                          Confiance : {invoice.confidence} %
                        </span>
                      )}
                    </div>
                  </AchatTd>

                  <AchatTd T={T} width={90} align="center">
                    <button
                      type="button"
                      onClick={() => removeInvoice(invoice.id, currentPeriodId)}
                      title="Supprimer la facture"
                      style={{
                        width: 30,
                        height: 30,
                        borderRadius: 8,
                        border: `1px solid ${T.border}`,
                        background: T.card,
                        color: "#ef4444",
                        cursor: "pointer",
                      }}
                    >
                      <Icon as={Trash2} size={14} />
                    </button>
                  </AchatTd>
                </tr>
              ))}
            </tbody>

            {invoices.length > 0 && (
              <tfoot>
                <tr style={{ background: T.card }}>
                  <td colSpan={5} style={{ padding: "12px 10px", fontSize: 12, fontWeight: 900, color: T.textSub, textTransform: "uppercase", letterSpacing: 1 }}>
                    Total achats · {currentPeriod.label}
                  </td>
                  <td style={{ padding: "12px 10px", textAlign: "right", fontSize: 13, fontWeight: 900, color: T.text }}>
                    {fmtEur(totalHT)}
                  </td>
                  <td style={{ padding: "12px 10px", textAlign: "right", fontSize: 13, fontWeight: 900, color: T.text }}>
                    {fmtEur(totalTTC)}
                  </td>
                  <td colSpan={4}></td>
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      </div>
    </div>
  );
}

function AchatTh({ T, children, align = "left" }) {
  return (
    <th
      style={{
        position: "sticky",
        top: 0,
        zIndex: 2,
        padding: "11px 10px",
        background: T.card,
        borderBottom: `1px solid ${T.border}`,
        borderRight: `1px solid ${T.border}`,
        textAlign: align,
        fontSize: 11,
        fontWeight: 900,
        letterSpacing: 1.2,
        textTransform: "uppercase",
        color: T.textSub,
        whiteSpace: "nowrap",
      }}
    >
      {children}
    </th>
  );
}

function AchatTd({ T, children, width, align = "left" }) {
  return (
    <td
      style={{
        width,
        padding: "8px 10px",
        borderBottom: `1px solid ${T.border}`,
        borderRight: `1px solid ${T.border}`,
        textAlign: align,
        verticalAlign: "middle",
      }}
    >
      {children}
    </td>
  );
}

// ─── ONGLET EN ATTENTE DE STRUCTURATION ───────────────────────────────────────
function PlaceholderTab({ T, icon, title, description }) {
  return (
    <div
      style={{
        background: T.surface,
        border: `1px solid ${T.border}`,
        borderRadius: RADIUS.lg,
        padding: 24,
        minHeight: 220,
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        gap: 12,
      }}
    >
      <div
        style={{
          width: 42,
          height: 42,
          borderRadius: 12,
          background: T.card,
          border: `1px solid ${T.border}`,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: T.text,
        }}
      >
        <Icon as={icon} size={20} />
      </div>

      <div style={{ fontSize: 20, fontWeight: 800, color: T.text }}>
        {title}
      </div>

      <div style={{ fontSize: 14, color: T.textSub, lineHeight: 1.6, maxWidth: 700 }}>
        {description}
      </div>

      <div
        style={{
          display: "inline-flex",
          alignItems: "center",
          alignSelf: "flex-start",
          gap: 8,
          marginTop: 6,
          padding: "6px 10px",
          borderRadius: RADIUS.pill,
          background: T.card,
          border: `1px solid ${T.border}`,
          color: T.textMuted,
          fontSize: 12,
          fontWeight: 700,
          letterSpacing: 0.3,
        }}
      >
        <Icon as={Info} size={13} />
        Onglet prêt à structurer
      </div>
    </div>
  );
}

// ─── KPI CARD ─────────────────────────────────────────────────────────────────
function KpiCard({ T, icon, iconColor, label, value, highlight = false }) {
  return (
    <div
      style={{
        background: T.surface,
        border: `1px solid ${highlight ? iconColor + "55" : T.border}`,
        borderRadius: 16,
        padding: "16px 18px",
        display: "flex",
        flexDirection: "column",
        gap: 8,
        boxShadow: highlight
          ? `0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06), 0 0 0 1px ${iconColor}33`
          : "0 1px 2px rgba(16,24,40,0.04), 0 6px 18px rgba(16,24,40,0.06)",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <div
          style={{
            width: 28,
            height: 28,
            borderRadius: 8,
            background: iconColor + "1a",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            color: iconColor,
          }}
        >
          <Icon as={icon} size={15} />
        </div>

        <div
          style={{
            fontSize: 11,
            fontWeight: 700,
            letterSpacing: 1.5,
            textTransform: "uppercase",
            color: T.textSub,
          }}
        >
          {label}
        </div>
      </div>

      <div
        style={{
          fontSize: 22,
          fontWeight: 800,
          color: highlight ? iconColor : T.text,
          letterSpacing: 0.3,
        }}
      >
        {value}
      </div>
    </div>
  );
}
