import React, { useState, useEffect, useRef, useMemo, useCallback, useLayoutEffect, memo } from "react";
import { supabase } from "../supabase";
import { chargerTousLesMateriaux } from "./chargerMateriaux";
// BIBLIOTHEQUE_INITIALE n'est plus importée ici : elle servait uniquement à
// l'amorçage automatique retiré de loadOuvrages. La constante reste définie
// dans src/constants.js, elle n'est simplement plus branchée sur ce chemin.
import { FONT, RADIUS, getBranchAccent, LOTS_DEFAUT, loadLots, loadGroupesTypes } from "../constants";
import { Icon, InputNombre } from "../ui";
import { useDirtyGuard } from "../hooks";
import {
  DEPENDANCE_MODES, dupliquerSousTachesV2, estOuvrageV2, maturiteOuvrageV2,
  normaliserOuvrageV2, nouvelIdSousTache,
} from "./planningModelV1";
import { calculerOuvrage, indexerMateriaux, validerValeurCoefficient, validerTauxHoraire } from "./chiffragePricing.mjs";
import { valeurParDefautReferentiel } from "./conditionsChiffrage.mjs";
import {
  expliquerPrixMateriaux, formaterCoefficient, diagnostiquerCoefficients, coefficientParDefaut,
} from "./coefficientsVente.mjs";
import {
  expliquerPrixMainOeuvre, formaterTauxHT, diagnostiquerListe, tauxParDefaut,
} from "./tauxHorairesVente.mjs";
// Échantillon de cadences (chantier 08) : LECTURE SEULE. Il dit de combien
// d'ouvrages terminés on dispose pour chaque type, et rien de plus. Il ne
// calcule aucune cadence corrigée et n'offre aucun bouton d'application.
import {
  echantillonCadencesV1, indexEchantillonParBibliothequeV1,
  libelleEchantillonV1, libelleEcartEchantillonV1,
  NIVEAU_INSUFFISANT, NIVEAU_INDICATIF, NIVEAU_FIABLE,
} from "./echantillonCadencesV1.js";
// Usage d'un ouvrage de bibliothèque : garde-fou AVANT toute suppression.
// 63 ouvrages de bibliothèque supprimés ont déjà laissé 153 ouvrages de
// chantier avec un lien mort, irrécupérable. Lecture seule, aucune écriture.
import {
  usageOuvrageBibliothequeV1, usageIndetermineV1, suppressionAutoriseeV1,
  lectureExploitableV1, messageUsageBloquantV1,
} from "./usageBibliothequeV1.js";
// Archives de la bibliothèque : « Archiver » retire un ouvrage des listes de
// CHOIX sans rien supprimer. La ligne bibliotheque_ratios n'est jamais touchée :
// l'id reste valide, les chantiers restent reliés, l'échantillon continue de
// compter. Stocké dans planning_config, comme les catégories personnalisées.
import {
  CLE_ARCHIVES_BIBLIOTHEQUE, lireArchivesV1, estArchiveV1,
  ajouterArchiveV1, retirerArchiveV1, valeurAEcrireV1,
  libelleFiltreArchivesV1, messageVoiesAlternativesV1,
  MESSAGE_ARCHIVES_INDISPONIBLES,
} from "./archivesBibliothequeV1.js";
import OuvrageProgbatSync from "./OuvrageProgbatSync";
import { tachesSouventAjouteesV2, ressemblanceNomsV2 } from "./horsDevisV2";
import { chantierRepris } from "../chantierFinance";
// Report automatique sur les chantiers (décision du 16/10/2026) : la cadence et
// la répartition en % d'un ouvrage enregistré s'appliquent à tous les chantiers
// qui l'utilisent, terminés compris.
import { reporterOuvrageSurChantiers, appliquerBibliothequeATousLesChantiers } from "./reportRatiosChantiers";
import {
  Library, Plus, Search, X, Trash2, Check, Clock, ChevronDown, ChevronUp,
  AlertTriangle, FolderPlus, FolderOpen, Hammer, Box, Package, Copy, Euro, ArrowLeft, FlaskConical,
  Archive, ArchiveRestore,
} from "lucide-react";

// LOTS dynamiques (phasage v2) : init avec les défauts, remplacement async au mount
let LOTS = [...LOTS_DEFAUT];
loadLots().then(l => { LOTS = l; });

// Format monétaire des prix calculés (2 décimales, fr-FR)
const fmtEur2 = (n) => n == null ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
// Colonnes de prix écrites par la page (valeurs saisies : migration 20260917090000)
// Colonnes de prix écrites par la page. bibliotheque_ratios.coef_vente et taux_marge_pct
// sont OBSOLÈTES (figées en base par trigger) : elles ne sont plus jamais envoyées.
const COLONNES_PRIX = ["main_oeuvre_seule", "cout_direct_unitaire", "taux_horaire_vente_valeur", "coefficient_vente_valeur"];
const fmtCoef = (k) => k == null ? "—" : `× ${Number(k).toLocaleString("fr-FR", { maximumFractionDigits: 3 })}`;
const erreurColonnesPrix = (error) => !!error && COLONNES_PRIX.some(c => (error.message || "").includes(c));

// (exporté : le Chiffrage s'en sert pour classer les ouvrages repris de la bibliothèque)
export const CATEGORIES_BASE = [
  { label: "Plâtrerie",                   ids: ["cloison", "doublage", "plafond", "lainage", "faux_plafond", "double"] },
  { label: "Électricité",                 ids: ["install_elec", "tableau", "radiateur", "vmc", "prise", "mise_a_terre"] },
  { label: "Plomberie / Sanitaire",       ids: ["chauffe_eau", "wc", "meuble_vasque", "receveur"] },
  { label: "Menuiserie / Gros œuvre",     ids: ["porte", "escalier", "plancher"] },
  { label: "Finitions",                   ids: ["peinture", "parquet", "ragreage"] },
];

// ─── SOUS-TÂCHE ROW ──────────────────────────────────────────────────────────
// Le ratio (%) détermine la répartition des heures ESTIMÉES de l'ouvrage.
// Pour les Ouvrages_V2, la ligne porte aussi son groupe d'exécution et sa
// dépendance technique. Les ouvrages historiques gardent leur affichage sans
// imposer ces nouvelles métadonnées.
function SousTacheRow({ st, idx, editData, ouvrage, setOuvrages, groupesTypes, T }) {
  const lotId = st.lotId ?? st.phaseId ?? "";
  const lot = LOTS.find(l => l.id === lotId);
  const total = (editData.sous_taches || []).length;
  const isV2 = estOuvrageV2(editData);
  const groupeTypeId = st.groupe_type_id || "";
  const groupeType = (groupesTypes || []).find(g => g.id === groupeTypeId);
  const mode = st.dependance_mode || DEPENDANCE_MODES.PARALLEL;
  const candidates = (editData.sous_taches || []).slice(0, idx).filter(x => x?.id);

  function update(field, value) {
    const next = [...(editData.sous_taches || [])];
    next[idx] = { ...next[idx], [field]: value };
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  function updatePatch(patch) {
    const next = [...(editData.sous_taches || [])];
    next[idx] = { ...next[idx], ...patch };
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  function remove() {
    const removedId = st.id;
    const next = (editData.sous_taches || [])
      .filter((_, i) => i !== idx)
      .map(x => removedId && Array.isArray(x.predecesseur_ids)
        ? { ...x, predecesseur_ids: x.predecesseur_ids.filter(id => id !== removedId) }
        : x);
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  function move(delta) {
    const j = idx + delta;
    if (j < 0 || j >= total) return;
    const next = [...(editData.sous_taches || [])];
    [next[idx], next[j]] = [next[j], next[idx]];
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  function setMode(nextMode) {
    updatePatch({
      dependance_mode: nextMode,
      ...(nextMode === DEPENDANCE_MODES.EXPLICIT ? {} : { predecesseur_ids: [] }),
      ...(nextMode === DEPENDANCE_MODES.PARALLEL ? { delai_min_calendaire: 0 } : {}),
    });
  }

  function togglePred(id) {
    const cur = Array.isArray(st.predecesseur_ids) ? st.predecesseur_ids : [];
    update("predecesseur_ids", cur.includes(id) ? cur.filter(x => x !== id) : [...cur, id]);
  }

  const arrowStyle = (disabled) => ({
    display: "inline-flex", alignItems: "center", justifyContent: "center",
    background: "transparent", border: "none", padding: 0, lineHeight: 1,
    color: T.textMuted, cursor: disabled ? "default" : "pointer",
    opacity: disabled ? 0.2 : 1, height: 13,
  });
  const fieldStyle = {
    padding: "6px 8px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
    background: T.inputBg, color: T.text, fontFamily: "inherit", fontSize: FONT.xs.size + 1,
    outline: "none",
  };

  return (
    <div className="biblio-row" style={{
      padding: "8px 12px", borderRadius: RADIUS.md,
      background: T.card, border: `1px solid ${T.border}`,
    }}>
      <div className="biblio-task-grid" style={{
        display: "grid",
        gridTemplateColumns: "20px minmax(220px,1.4fr) 150px 190px 72px 26px",
        gap: 8, alignItems: "center",
      }}>
        <div className="biblio-reorder" style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <button onClick={() => move(-1)} disabled={idx === 0} title="Monter" style={arrowStyle(idx === 0)}>
            <Icon as={ChevronUp} size={13}/>
          </button>
          <button onClick={() => move(1)} disabled={idx === total - 1} title="Descendre" style={arrowStyle(idx === total - 1)}>
            <Icon as={ChevronDown} size={13}/>
          </button>
        </div>

        <input
          value={st.nom || ""}
          onChange={e => update("nom", e.target.value)}
          placeholder="ex: Pose des rails, Vis et joints…"
          style={{ ...fieldStyle, padding: "6px 10px", fontSize: FONT.sm.size }}
        />

        <select
          value={lotId}
          onChange={e => update("lotId", e.target.value)}
          style={{ ...fieldStyle, color: lotId ? (lot?.couleur || T.text) : T.textMuted, cursor: "pointer", fontWeight: lotId ? 700 : 400 }}
        >
          <option value="">Lot automatique…</option>
          {LOTS.map(l => <option key={l.id} value={l.id}>{l.label}</option>)}
        </select>

        {isV2 ? (
          <select
            value={groupeTypeId}
            onChange={e => update("groupe_type_id", e.target.value || null)}
            title="Moment d'exécution de cette sous-tâche dans le chantier"
            style={{ ...fieldStyle, color: groupeTypeId ? (groupeType?.couleur || T.text) : T.textMuted, cursor: "pointer", fontWeight: groupeTypeId ? 700 : 400 }}
          >
            <option value="">Groupe d'exécution…</option>
            {[...(groupesTypes || [])].sort((a,b) => (a.ordre ?? 0) - (b.ordre ?? 0)).map(g => (
              <option key={g.id} value={g.id}>{g.nom}</option>
            ))}
          </select>
        ) : (
          <div style={{ ...fieldStyle, color: T.textMuted, fontStyle: "italic" }}>— historique —</div>
        )}

        <div style={{ position: "relative" }}>
          <InputNombre
            min="0" max="100"
            valeur={st.ratio ?? ""}
            onValeur={n => update("ratio", n)}
            placeholder="—"
            style={{ ...fieldStyle, width: "100%", padding: "6px 20px 6px 8px", fontSize: FONT.sm.size, textAlign: "center", fontWeight: 700 }}
          />
          <span style={{ position: "absolute", right: 6, top: "50%", transform: "translateY(-50%)", color: T.textMuted, fontSize: FONT.xs.size, pointerEvents: "none" }}>%</span>
        </div>

        <button onClick={remove} title="Supprimer cette sous-tâche" style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          background: "transparent", border: "none", color: "#e15a5a", cursor: "pointer", padding: 0, lineHeight: 1,
        }}>
          <Icon as={X} size={14}/>
        </button>
      </div>

      {isV2 && (
        <div style={{
          margin: "8px 0 0 28px", padding: "7px 9px", borderRadius: RADIUS.sm,
          background: T.inputBg, border: `1px solid ${T.sectionDivider}`,
          display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap",
        }}>
          <div style={{ minWidth: 190 }}>
            <div style={{ fontSize: 9, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: .7, marginBottom: 4 }}>Dépendance</div>
            <select value={mode} onChange={e => setMode(e.target.value)} style={{ ...fieldStyle, width: "100%", cursor: "pointer" }}>
              <option value={DEPENDANCE_MODES.SEQUENCE}>{idx === 0 ? "Début de séquence" : "Suit la tâche précédente"}</option>
              <option value={DEPENDANCE_MODES.PARALLEL}>Peut être réalisée en parallèle</option>
              <option value={DEPENDANCE_MODES.EXPLICIT}>Dépend de tâches spécifiques</option>
            </select>
          </div>

          {mode === DEPENDANCE_MODES.EXPLICIT && (
            <div style={{ flex: "1 1 260px", minWidth: 220 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: .7, marginBottom: 4 }}>Prédécesseurs</div>
              <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
                {candidates.length === 0 ? (
                  <span style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>Aucune tâche précédente disponible</span>
                ) : candidates.map(c => {
                  const checked = (st.predecesseur_ids || []).includes(c.id);
                  return (
                    <label key={c.id} style={{
                      display: "inline-flex", alignItems: "center", gap: 5, padding: "4px 7px",
                      borderRadius: RADIUS.sm, border: `1px solid ${checked ? "#5b8af5" : T.border}`,
                      background: checked ? "rgba(91,138,245,.12)" : "transparent",
                      color: checked ? "#5b8af5" : T.textSub, fontSize: FONT.xs.size, cursor: "pointer",
                    }}>
                      <input type="checkbox" checked={checked} onChange={() => togglePred(c.id)} style={{ margin: 0 }}/>
                      {c.nom || "(sans nom)"}
                    </label>
                  );
                })}
              </div>
            </div>
          )}

          {mode !== DEPENDANCE_MODES.PARALLEL && (
            <div style={{ minWidth: 170 }}>
              <div style={{ fontSize: 9, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: .7, marginBottom: 4 }}>Attente technique mini.</div>
              <div style={{ display: "flex", gap: 5 }}>
                <InputNombre
                  min="0" valeur={st.delai_min_calendaire ?? 0}
                  onValeur={n => update("delai_min_calendaire", Math.max(0, n || 0))} vide={0}
                  style={{ ...fieldStyle, width: 75, textAlign: "center" }}
                />
                <select value={st.unite_delai || "heures"} onChange={e => update("unite_delai", e.target.value)} style={{ ...fieldStyle, cursor: "pointer" }}>
                  <option value="heures">heures</option>
                  <option value="jours">jours</option>
                </select>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ─── MATÉRIAU LIÉ ROW ────────────────────────────────────────────────────────
// Un lien matériau ↔ ouvrage : { materiau_id, quantite }. La quantité est
// exprimée pour 1 unité d'ouvrage (ex : 4 vis par porte posée).
function MateriauLienRow({ ml, idx, editData, ouvrage, setOuvrages, materiaux, T, acc }) {
  const [search, setSearch] = useState("");
  const [open, setOpen]     = useState(false);
  const mat = materiaux.find(m => m.id === ml.materiau_id);

  function update(field, value) {
    const next = [...(editData.materiaux_liens || [])];
    next[idx] = { ...next[idx], [field]: value };
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, materiaux_liens: next }));
  }

  function remove() {
    const next = (editData.materiaux_liens || []).filter((_, i) => i !== idx);
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, materiaux_liens: next }));
  }

  function pick(materiau) {
    update("materiau_id", materiau.id);
    setOpen(false);
    setSearch("");
  }

  const q = search.trim().toLowerCase();
  const filtered = !q ? [] : materiaux
    .filter(m =>
      (m.nom || "").toLowerCase().includes(q) ||
      (m.reference || "").toLowerCase().includes(q) ||
      (m.fournisseur || "").toLowerCase().includes(q)
    )
    .slice(0, 8);

  const prixLigne = mat && ml.quantite != null
    ? (parseFloat(mat.prix_unitaire) || 0) * (parseFloat(ml.quantite) || 0)
    : null;

  return (
    <div className="biblio-row" style={{
      display: "grid",
      gridTemplateColumns: "1fr 100px 60px 80px 26px",
      gap: 8, alignItems: "center",
      padding: "8px 12px", borderRadius: RADIUS.md,
      background: T.card, border: `1px solid ${T.border}`,
    }}>
      {/* Sélecteur matériau */}
      {mat ? (
        <div style={{
          display: "flex", alignItems: "center", gap: 8, padding: "5px 10px",
          background: T.inputBg, borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
          minWidth: 0,
        }}>
          <Icon as={Package} size={11} color={acc.accent}/>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{
              fontSize: FONT.sm.size, fontWeight: 600, color: T.text,
              overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
            }}>{mat.nom}</div>
            {(mat.reference || mat.fournisseur) && (
              <div style={{
                fontSize: FONT.xs.size, color: T.textMuted, marginTop: 1,
                overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
              }}>
                {mat.reference}{mat.reference && mat.fournisseur ? " · " : ""}{mat.fournisseur}
              </div>
            )}
          </div>
          <button onClick={() => update("materiau_id", null)} title="Changer le matériau" style={{
            background: "transparent", border: "none", color: T.textMuted,
            cursor: "pointer", padding: 0, lineHeight: 1,
          }}>
            <Icon as={X} size={11}/>
          </button>
        </div>
      ) : (
        <div style={{ position: "relative" }}>
          <input
            value={search}
            onChange={e => { setSearch(e.target.value); setOpen(true); }}
            onFocus={() => setOpen(true)}
            onBlur={() => setTimeout(() => setOpen(false), 180)}
            placeholder="Rechercher un matériau…"
            style={{
              width: "100%", padding: "6px 10px", borderRadius: RADIUS.sm,
              border: `1px solid ${T.border}`, background: T.inputBg, color: T.text,
              fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none",
            }}
          />
          {open && filtered.length > 0 && (
            <div style={{
              position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0,
              background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
              maxHeight: 240, overflowY: "auto", zIndex: 20,
              boxShadow: "0 10px 24px rgba(0,0,0,0.30)",
            }}>
              {filtered.map(m => (
                <div key={m.id} onMouseDown={() => pick(m)}
                  style={{
                    padding: "7px 10px", cursor: "pointer",
                    borderBottom: `1px solid ${T.sectionDivider}`, fontSize: FONT.sm.size, color: T.text,
                  }}>
                  <div style={{ fontWeight: 600 }}>{m.nom}</div>
                  {(m.reference || m.fournisseur || m.unite) && (
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>
                      {m.reference}{m.reference && m.fournisseur ? " · " : ""}{m.fournisseur}
                      {m.unite ? <span style={{ marginLeft: m.reference || m.fournisseur ? 6 : 0 }}>· {m.unite}</span> : null}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
          {open && q && filtered.length === 0 && (
            <div style={{
              position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0,
              background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md,
              padding: "8px 12px", zIndex: 20, fontSize: FONT.xs.size + 1, color: T.textMuted,
              boxShadow: "0 10px 24px rgba(0,0,0,0.30)",
            }}>
              Aucun matériau trouvé pour « {search} »
            </div>
          )}
        </div>
      )}

      {/* Quantité par unité d'ouvrage */}
      <InputNombre
        min="0"
        valeur={ml.quantite ?? ""}
        onValeur={n => update("quantite", n)}
        placeholder="Qté / u"
        style={{
          padding: "6px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
          background: T.inputBg, color: T.text, fontFamily: "inherit",
          fontSize: FONT.sm.size, outline: "none", textAlign: "center",
        }}
      />

      {/* Unité (depuis matériau, read-only) */}
      <div style={{
        padding: "6px 4px", color: T.textMuted,
        fontSize: FONT.xs.size + 1, textAlign: "center", fontWeight: 600,
      }}>
        {mat?.unite || "—"}
      </div>

      {/* Prix calculé */}
      <div style={{
        padding: "6px 4px", color: prixLigne != null ? T.text : T.textMuted,
        fontSize: FONT.xs.size + 1, textAlign: "right", fontWeight: prixLigne != null ? 700 : 400,
      }}>
        {prixLigne != null ? `${prixLigne.toFixed(2)} €` : "—"}
      </div>

      <button onClick={remove} title="Retirer ce matériau" style={{
        display: "inline-flex", alignItems: "center", justifyContent: "center",
        background: "transparent", border: "none", color: "#e15a5a",
        cursor: "pointer", padding: 0, lineHeight: 1,
      }}>
        <Icon as={X} size={14}/>
      </button>
    </div>
  );
}

// ─── OUVRAGE CARD ─────────────────────────────────────────────────────────────
// ── Échantillon de cadences (chantier 08) — AFFICHAGE EN LECTURE SEULE ──────
// Ce bloc répond à une seule question : « sur combien d'ouvrages réellement
// terminés cette cadence pourrait-elle être jugée ? ». La réponse est le plus
// souvent « pas encore assez », et c'est l'information utile : elle empêche de
// corriger une cadence sur une coïncidence.
// Aucun bouton d'application n'est proposé, à aucun niveau — y compris
// « fiable » : le désaccord entre le découpage par tâche (+39 %) et par
// ouvrage (−12 %) n'est pas tranché, donc aucun écart ne peut piloter une
// écriture dans bibliotheque_ratios.
const COULEURS_ECHANTILLON = {
  [NIVEAU_INSUFFISANT]: { texte: "#8a8a8a", fond: "rgba(138,138,138,.10)", bord: "rgba(138,138,138,.28)" },
  [NIVEAU_INDICATIF]:   { texte: "#f5a623", fond: "rgba(245,166,35,.10)",  bord: "rgba(245,166,35,.28)" },
  [NIVEAU_FIABLE]:      { texte: "#22c55e", fond: "rgba(34,197,94,.10)",   bord: "rgba(34,197,94,.28)" },
};

/**
 * Puce compacte de l'en-tête de carte.
 * TROIS états, jamais confondus : pas encore lu / lu mais aucun ouvrage
 * comparable / un échantillon. Afficher « aucun ouvrage terminé » pendant le
 * chargement ferait passer une donnée qui arrive pour une donnée qui n'existe
 * pas — c'est exactement le genre d'erreur que ce module doit éviter.
 */
function PuceEchantillon({ entree, pret, T }) {
  if (!pret) {
    return (
      <span title="Lecture des phasages et des pointages en cours."
        style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size,
          fontWeight: 700, color: T.textMuted, background: T.card,
          border: `1px solid ${T.border}`, padding: "2px 8px", borderRadius: RADIUS.pill }}>
        <Icon as={FlaskConical} size={10}/>
        Échantillon : lecture en cours…
      </span>
    );
  }
  const c = entree ? COULEURS_ECHANTILLON[entree.niveau] : COULEURS_ECHANTILLON[NIVEAU_INSUFFISANT];
  const ecart = libelleEcartEchantillonV1(entree);
  return (
    <span title={[libelleEchantillonV1(entree), ecart].filter(Boolean).join(" · ")}
      style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size,
        fontWeight: 700, color: c.texte, background: c.fond, border: `1px solid ${c.bord}`,
        padding: "2px 8px", borderRadius: RADIUS.pill }}>
      <Icon as={FlaskConical} size={10}/>
      {entree
        ? `Échantillon ${entree.nOuvrages} ouvrage${entree.nOuvrages > 1 ? "s" : ""} / ${entree.nChantiers} chantier${entree.nChantiers > 1 ? "s" : ""} · ${entree.niveau}`
        : "Échantillon : aucun ouvrage terminé"}
    </span>
  );
}

/** Encart détaillé, visible quand la fiche est dépliée. */
function EncartEchantillon({ entree, pret, T }) {
  if (!pret) {
    return (
      <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg,
        padding: "10px 12px", marginTop: 10, fontSize: FONT.xs.size + 1, color: T.textMuted }}>
        <Icon as={FlaskConical} size={12}/> Échantillon : lecture des phasages et des pointages en cours…
      </div>
    );
  }
  const c = entree ? COULEURS_ECHANTILLON[entree.niveau] : COULEURS_ECHANTILLON[NIVEAU_INSUFFISANT];
  const ecart = libelleEcartEchantillonV1(entree);
  return (
    <div style={{ background: T.card, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg,
      padding: "10px 12px", marginTop: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 4 }}>
        <Icon as={FlaskConical} size={12}/>
        <span style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: T.text }}>
          {libelleEchantillonV1(entree)}
        </span>
        {entree && (
          <span style={{ fontSize: FONT.xs.size, fontWeight: 700, color: c.texte,
            background: c.fond, border: `1px solid ${c.bord}`, padding: "1px 7px", borderRadius: RADIUS.pill }}>
            {entree.niveau}
          </span>
        )}
      </div>
      {/* L'écart n'apparaît qu'à partir de « indicatif ». En « insuffisant »
          il vaut null dans le module — un écart calculé sur un ou deux
          ouvrages se lirait comme une mesure alors qu'il n'en est pas une. */}
      {ecart ? (
        <div style={{ fontSize: FONT.xs.size + 1, color: T.text, fontWeight: 600 }}>
          {ecart}
          <span style={{ color: T.textMuted, fontWeight: 500 }}>
            {" "}— {entree.heuresVendues} h prévues, {entree.heuresReelles} h pointées sur les ouvrages terminés.
          </span>
        </div>
      ) : (
        <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
          {entree
            ? "Écart réel/vendu non affiché : l'échantillon est trop petit pour qu'il veuille dire quelque chose."
            : "Aucun ouvrage de phasage entièrement terminé ne référence cet ouvrage de bibliothèque avec des heures prévues et des heures pointées."}
        </div>
      )}
      <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 6, fontStyle: "italic" }}>
        Information de lecture seule. La cadence ci-dessus reste saisie à la main :
        aucune correction n'est calculée ni proposée à partir de cet échantillon.
      </div>
    </div>
  );
}

// Rappel d'identité stable qui appelle toujours la dernière version de `fn`
// (réservé aux gestionnaires d'évènements, jamais appelé pendant le rendu).
function useRappelStable(fn) {
  const ref = useRef(fn);
  useLayoutEffect(() => { ref.current = fn; });
  return useCallback((...args) => ref.current(...args), []);
}

// Fiche mémoïsée : une frappe dans UNE fiche ne redessine que celle-ci. Pour
// que la mémoïsation tienne, la page ne lui passe que des valeurs stables
// (rappels stables, prix et catégorie calculés par la page) et la fiche ne
// lit jamais la liste complète des ouvrages : elle met à jour SON ouvrage par
// setOuvrages(prev => …).
const OuvrageCard = memo(function OuvrageCard({ ouvrage, prix, categorie: currentCat, isEdit, onToggleEdit, onSave, onDelete, onDuplicate, saving, setOuvrages, categories, changerCategorie, materiaux, groupesTypes, tauxHoraires = [], coefficients = [], echantillon = null, echantillonPret = false, souventAjoutees = null, estArchive = false, onArchiver = null, archivageEnCours = false, T, acc }) {
  // L'ouvrage reçu EST la saisie en cours (il vient de `ouvrages`).
  const editData = ouvrage;
  const cadence = parseFloat(ouvrage.cadence) || null;
  const isV2 = estOuvrageV2(editData);
  const maturite = isV2 ? maturiteOuvrageV2(editData) : null;
  // `prix` : calculerOuvrage (module pur chiffragePricing), calculé par la page
  // avec l'index des matériaux — matériaux × coefficient (+ coût direct ×
  // coefficient) + cadence × taux horaire de VENTE. Le coût horaire chargé ne
  // sert plus qu'à la marge.
  // Coefficient et taux horaire : VALEURS SAISIES sur la fiche (aucune liste).
  // Les référentiels (Réglages) ne servent qu'à proposer une valeur de départ.
  const defautCoef = valeurParDefautReferentiel(coefficients, "valeur");
  const defautTaux = valeurParDefautReferentiel(tauxHoraires, "taux_ht");
  const patchOuvrage = (patch) => setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, ...patch }));

  // Bloque l'auto-reload pendant l'édition d'un ouvrage (sauvegarde au clic).
  useDirtyGuard("ouvrage-edit-" + ouvrage.id, isEdit);

  function addSousTache() {
    const next = [...(editData.sous_taches || []), isV2
      ? { id: nouvelIdSousTache(), nom: "", lotId: "", groupe_type_id: null, ratio: null, dependance_mode: DEPENDANCE_MODES.PARALLEL, predecesseur_ids: [], delai_min_calendaire: 0, unite_delai: "heures" }
      : { nom: "", lotId: "", ratio: null }];
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  // Étape 4 : « tâches souvent ajoutées » en cours de chantier sur ce modèle →
  // ajoutée comme étape à 0 % (la répartition existante ne bouge pas ; à
  // ajuster puis enregistrer).
  function addSousTacheNommee(nom) {
    const deja = (editData.sous_taches || []).some(st => String(st?.nom || "").trim().toLowerCase() === String(nom).trim().toLowerCase());
    if (deja) return;
    const next = [...(editData.sous_taches || []), isV2
      ? { id: nouvelIdSousTache(), nom, lotId: "", groupe_type_id: null, ratio: 0, dependance_mode: DEPENDANCE_MODES.PARALLEL, predecesseur_ids: [], delai_min_calendaire: 0, unite_delai: "heures" }
      : { nom, lotId: "", ratio: 0 }];
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, sous_taches: next }));
  }

  function addMateriauLien() {
    const next = [...(editData.materiaux_liens || []), { materiau_id: null, quantite: null }];
    setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, materiaux_liens: next }));
  }

  const liens = editData.materiaux_liens || [];
  // Affiché seulement fiche ouverte : inutile de parcourir les 12 000+
  // matériaux pour chaque fiche fermée.
  const coutTotalParUnite = !isEdit ? 0 : liens.reduce((s, ml) => {
    const m = materiaux.find(x => x.id === ml.materiau_id);
    if (!m || ml.quantite == null) return s;
    return s + (parseFloat(m.prix_unitaire) || 0) * (parseFloat(ml.quantite) || 0);
  }, 0);

  return (
    <div style={{
      background: T.surface, border: `1px solid ${isEdit ? acc.accent : T.border}`,
      borderRadius: RADIUS.xl, overflow: "hidden", transition: "border .2s",
    }}>
      {/* En-tête cliquable */}
      <div
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "12px 14px", cursor: "pointer" }}
        onClick={() => onToggleEdit(ouvrage.id)}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", flex: 1, minWidth: 0 }}>
          <span style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T.text, letterSpacing: -.1 }}>{ouvrage.libelle}</span>
          <span style={{ fontSize: FONT.xs.size, color: T.textMuted, background: T.card,
            padding: "2px 8px", borderRadius: RADIUS.sm, fontWeight: 600 }}>{ouvrage.unite}</span>
          {cadence
            ? <span style={{ display: "inline-flex", alignItems: "center", gap: 4,
                fontSize: FONT.xs.size + 1, fontWeight: 700, color: acc.accent,
                background: `${acc.accent}18`, padding: "2px 9px",
                borderRadius: RADIUS.pill, border: `1px solid ${acc.accent}33` }}>
                <Icon as={Clock} size={10}/>
                {cadence}h / {ouvrage.unite}
                {ouvrage.cadence_source === "progbat_import" && (
                  <span title={`Cadence initialisée par l'import ponctuel ProGBat${ouvrage.cadence_imported_at ? ` du ${new Date(ouvrage.cadence_imported_at).toLocaleDateString("fr-FR")}` : ""}. Profero est la source de vérité : toute modification ici fait foi.`}
                    style={{ fontSize: FONT.xs.size - 1, fontWeight: 600, color: T.textMuted, marginLeft: 2 }}>· import ProGBat</span>
                )}
              </span>
            : <span style={{ fontSize: FONT.xs.size + 1, color: T.textMuted, fontStyle: "italic" }}>Pas de cadence</span>
          }
          {prix.complet ? (
            <span title={`Matériaux ${fmtEur2(prix.coutMateriauxUnitaire)} ${fmtCoef(prix.coefVente)} = ${fmtEur2(prix.prixMateriauxUnitaire)}${prix.prixDirectUnitaire ? ` + coût direct ${fmtEur2(prix.prixDirectUnitaire)}` : ""} + main-d'œuvre ${expliquerPrixMainOeuvre(prix.mainOeuvre.heures, prix.mainOeuvre.tauxVente) || "—"} (${prix.tauxHoraire.libelle || "taux"})${prix.margeUnitaire != null ? ` · marge ${fmtEur2(prix.margeUnitaire)} soit ${prix.tauxMargePct} % du prix de vente` : " · marge non calculable (coût horaire chargé non réglé)"}`}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size + 1, fontWeight: 800, color: "#22c55e",
                background: "rgba(34,197,94,.10)", border: "1px solid rgba(34,197,94,.28)", padding: "2px 9px", borderRadius: RADIUS.pill }}>
              <Icon as={Euro} size={10}/>
              {fmtEur2(prix.prixVenteUnitaire)} HT / {prix.unite} · MO {prix.mainOeuvre.tauxVente} €/h{prix.tauxHoraire.actif === false ? " (désactivé)" : ""}
            </span>
          ) : (
            <span title={prix.erreurs.join(" · ")}
              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700, color: "#e15a5a",
                background: "rgba(225,90,90,.10)", border: "1px solid rgba(225,90,90,.28)", padding: "2px 8px", borderRadius: RADIUS.pill }}>
              <Icon as={AlertTriangle} size={10}/>
              Prix incalculable ({prix.erreurs.length})
            </span>
          )}
          {maturite && (
            <span title={[...(maturite.erreurs || []), ...(maturite.warnings || [])].join(" · ")} style={{
              display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700,
              color: maturite.planifiable ? "#22c55e" : "#f5a623",
              background: maturite.planifiable ? "rgba(34,197,94,.10)" : "rgba(245,166,35,.10)",
              border: `1px solid ${maturite.planifiable ? "rgba(34,197,94,.28)" : "rgba(245,166,35,.28)"}`,
              padding: "2px 8px", borderRadius: RADIUS.pill,
            }}>
              <Icon as={maturite.planifiable ? Check : AlertTriangle} size={10}/>
              {maturite.planifiable ? "Prêt planning" : "Planning à compléter"}
            </span>
          )}
          {/* Un ouvrage archivé reste PARFAITEMENT visible ici : il n'a
              disparu que des listes où l'on CHOISIT un ouvrage à ajouter. */}
          {estArchive && (
            <span title="Archivé : cet ouvrage n'est plus proposé à l'ajout sur un chantier ou un devis. Rien n'a été supprimé : son historique et ses liens avec les chantiers sont conservés."
              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size,
                fontWeight: 800, color: "#8a8a8a", background: "rgba(138,138,138,.12)",
                border: "1px solid rgba(138,138,138,.35)", padding: "2px 9px", borderRadius: RADIUS.pill }}>
              <Icon as={Archive} size={10}/>
              Archivé
            </span>
          )}
          {/* Échantillon de cadences (chantier 08) : combien d'ouvrages
              terminés documentent cette cadence. Lecture seule, toujours
              visible — y compris quand il n'y en a aucun, car « pas de
              donnée » et « donnée à zéro » ne se ressemblent pas. */}
          <PuceEchantillon entree={echantillon} pret={echantillonPret} T={T}/>
          {/* Liaison ProGBat : visible d'un coup d'œil, détail dans la fiche */}
          {!isEdit && !editData.progbat_id && (
            <span title="Cet ouvrage n'existe pas encore dans ProGBat : ouvrir la fiche pour l'y créer."
              style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: FONT.xs.size, fontWeight: 700,
                color: T.textMuted, background: T.card, border: `1px solid ${T.border}`, padding: "2px 8px", borderRadius: RADIUS.pill }}>
              Pas sur ProGBat
            </span>
          )}
          {/* Aperçu des sous-tâches */}
          {!isEdit && (ouvrage.sous_taches || []).length > 0 && (
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {(ouvrage.sous_taches || []).slice(0, 4).map((st, i) => {
                const lo = LOTS.find(l => l.id === (st.lotId ?? st.phaseId));
                return (
                  <span key={i} style={{
                    fontSize: FONT.xs.size, padding: "2px 7px", borderRadius: RADIUS.sm,
                    background: lo ? `${lo.couleur}22` : T.card,
                    color: lo ? lo.couleur : T.textMuted,
                    border: `1px solid ${lo ? lo.couleur + "44" : T.border}`,
                    fontWeight: 600,
                  }}>{st.nom || "—"}</span>
                );
              })}
              {(ouvrage.sous_taches || []).length > 4 && (
                <span style={{ fontSize: FONT.xs.size, color: T.textMuted, padding: "2px 6px" }}>+{ouvrage.sous_taches.length - 4}</span>
              )}
            </div>
          )}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
          <span style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>{(ouvrage.sous_taches || []).length} sous-tâche{(ouvrage.sous_taches || []).length > 1 ? "s" : ""}</span>
          <Icon as={isEdit ? ChevronUp : ChevronDown} size={14} color={isEdit ? acc.accent : T.textMuted}/>
        </div>
      </div>

      {/* Zone édition */}
      {isEdit && (
        <div style={{ padding: "0 16px 16px", borderTop: `1px solid ${T.sectionDivider}` }}>

          {/* Propriétés principales */}
          <div className="biblio-proprietes" style={{
            display: "grid", gridTemplateColumns: "2fr 1fr 1fr 1fr", gap: 12,
            marginTop: 14, marginBottom: 14, padding: "14px 16px",
            background: T.card, borderRadius: 10, border: `1px solid ${T.border}`,
          }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>Nom</label>
              <input
                value={editData.libelle}
                onChange={e => setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, libelle: e.target.value }))}
                onClick={e => e.stopPropagation()}
                style={{ padding: "8px 12px", background: T.inputBg, borderRadius: 8, border: `1px solid ${T.border}`, color: T.text, fontFamily: "inherit", fontSize: 14, fontWeight: 700, outline: "none" }}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>Unité</label>
              <input
                value={editData.unite}
                onChange={e => setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, unite: e.target.value }))}
                onClick={e => e.stopPropagation()}
                style={{ padding: "8px 10px", background: T.inputBg, borderRadius: 8, border: `1px solid ${T.border}`, color: T.text, fontFamily: "inherit", fontSize: 13, outline: "none", textAlign: "center" }}
              />
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>Catégorie</label>
              <select
                value={currentCat}
                onChange={e => { e.stopPropagation(); changerCategorie(ouvrage.id, e.target.value); }}
                onClick={e => e.stopPropagation()}
                style={{ padding: "8px 10px", background: T.inputBg, borderRadius: 8, border: `1px solid ${T.accent}55`, color: T.accent, fontFamily: "inherit", fontSize: 13, fontWeight: 600, outline: "none", cursor: "pointer" }}
              >
                {categories.map(c => <option key={c.label} value={c.label}>{c.label}</option>)}
                <option value="Autre">Autre</option>
              </select>
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
              <label style={{ fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1 }}>Cadence (h/{editData.unite || "u"})</label>
              <InputNombre
                min="0.01"
                valeur={editData.cadence ?? ""}
                onValeur={n => setOuvrages(prev => prev.map(o => o.id !== ouvrage.id ? o : { ...o, cadence: n }))}
                onClick={e => e.stopPropagation()}
                placeholder="ex: 0.5"
                style={{ padding: "8px 10px", background: T.inputBg, borderRadius: 8, border: `1px solid ${T.accent}55`, color: T.accent, fontFamily: "inherit", fontSize: 15, fontWeight: 800, outline: "none", textAlign: "center" }}
              />
            </div>
          </div>

          {/* ── Ce que l'échantillon permet de dire de cette cadence ──────────
              Placé juste sous le champ Cadence, car c'est la seule décision
              que cette information éclaire — et elle l'éclaire souvent en
              disant « on ne sait pas encore ». Rien n'est modifiable ici. */}
          <EncartEchantillon entree={echantillon} pret={echantillonPret} T={T}/>

          {/* ── Tâches souvent ajoutées en cours de chantier (étape 4) ── */}
          {(() => {
            const restantes = (souventAjoutees || []).filter(s => !(editData.sous_taches || []).some(st => ressemblanceNomsV2(st?.nom, s.nom) >= 0.8));
            return restantes.length > 0 && (
            <div style={{ marginTop: 8, padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.card }}>
              <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 700, color: T.text }}>Tâches souvent ajoutées en cours de chantier</div>
              <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginBottom: 4 }}>
                Ajoutées (cas « imprévu ») sur au moins 2 chantiers, chantiers repris exclus. « Ajouter au modèle » crée l'étape à 0 % : ajustez la répartition puis enregistrez.
              </div>
              {restantes.map(s => (
                <div key={s.nom} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.xs.size + 1, color: T.text, padding: "2px 0" }}>
                  <span style={{ flex: 1 }}><strong>{s.nom}</strong> <span style={{ color: T.textMuted }}>· {s.nbChantiers} chantiers</span></span>
                  <button type="button" onClick={() => addSousTacheNommee(s.nom)} style={{
                    padding: "3px 9px", borderRadius: RADIUS.md, border: `1px solid ${acc.accent}`, background: "transparent",
                    color: acc.accent, fontFamily: "inherit", fontSize: FONT.xs.size, fontWeight: 700, cursor: "pointer",
                  }}>Ajouter au modèle</button>
                </div>
              ))}
            </div>
            );
          })()}

          {/* ── Prix de vente calculé (Profero = source de vérité du prix) ──
              Formule v2 : matériaux × coefficient + coût direct × coefficient
              (traitement historique conservé) + cadence × taux horaire de VENTE. */}
          {(() => {
            const cellLbl = { fontSize: 10, fontWeight: 700, color: T.textMuted, textTransform: "uppercase", letterSpacing: 1 };
            const cellVal = (ok = true) => ({ fontSize: FONT.sm.size + 1, fontWeight: 800, color: ok ? T.text : T.textMuted, marginTop: 4 });
            const inputS = { padding: "8px 10px", background: T.inputBg, borderRadius: 8, border: `1px solid ${T.border}`, color: T.text, fontFamily: "inherit", fontSize: 14, fontWeight: 700, outline: "none", textAlign: "center", width: "100%" };
            const coefRequis = (editData.materiaux_liens || []).some(l => l && l.materiau_id != null) || (parseFloat(editData.cout_direct_unitaire) || 0) > 0;
            const coefOk = prix.coefficient.valide;
            const tauxOk = prix.tauxHoraire.valide;
            const explicationMO = expliquerPrixMainOeuvre(prix.mainOeuvre.heures, prix.mainOeuvre.tauxVente);
            const explicationMat = expliquerPrixMateriaux(prix.coutMateriauxUnitaire, prix.coefVente);
            return (
              <div style={{ marginBottom: 14, padding: "14px 16px", background: T.card, borderRadius: 10, border: `1px solid ${prix.complet ? "rgba(34,197,94,.35)" : T.border}` }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 12, flexWrap: "wrap" }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7, flexWrap: "wrap" }}>
                    <Icon as={Euro} size={12} color={acc.accent}/>
                    <div style={cellLbl}>Prix de vente calculé</div>
                    <span style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>
                      matériaux × coefficient + main-d'œuvre (cadence × taux horaire de vente){prix.coutDirectUnitaire ? " + coût direct × coefficient" : ""}
                    </span>
                  </div>
                  <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "2px 9px", borderRadius: RADIUS.pill,
                    color: prix.complet ? "#22c55e" : "#e15a5a", background: prix.complet ? "rgba(34,197,94,.10)" : "rgba(225,90,90,.10)",
                    border: `1px solid ${prix.complet ? "rgba(34,197,94,.28)" : "rgba(225,90,90,.28)"}` }}>
                    {prix.complet ? "Complet — prix figé à l'ajout dans un chiffrage" : "Incomplet — l'ouvrage ne peut pas être chiffré"}
                  </span>
                </div>

                {/* Ligne 1 : matériaux */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12 }}>
                  <div>
                    <div style={cellLbl}>Coût matériaux HT / {prix.unite}</div>
                    <div style={cellVal(prix.coutMateriauxUnitaire != null)}>{fmtEur2(prix.coutMateriauxUnitaire)}</div>
                  </div>
                  <div style={{ gridColumn: "span 2" }}>
                    <label style={cellLbl}>Coefficient de vente *</label>
                    <InputNombre min="0.0001" step="0.01"
                      valeur={editData.coefficient_vente_valeur ?? ""}
                      placeholder={defautCoef != null ? String(defautCoef) : "1,50"}
                      onClick={e => e.stopPropagation()}
                      onValeur={n => patchOuvrage({ coefficient_vente_valeur: n })}
                      title="Valeur libre : le coefficient appliqué aux matériaux (et au coût direct) de cet ouvrage."
                      style={{ ...inputS, marginTop: 4, border: `1px solid ${coefOk || !coefRequis ? T.accent + "55" : "rgba(225,90,90,.6)"}`, color: coefOk ? T.accent : coefRequis ? "#e15a5a" : T.textMuted }}/>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>{coefRequis ? "appliqué aux matériaux (et au coût direct) seulement" : "aucun matériau : sans effet sur le prix"}</span>
                      {defautCoef != null && editData.coefficient_vente_valeur == null && (
                        <button type="button" onClick={e => { e.stopPropagation(); patchOuvrage({ coefficient_vente_valeur: defautCoef }); }}
                          style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.sm, padding: "1px 7px", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size, cursor: "pointer" }}>
                          Défaut {formaterCoefficient(defautCoef)}
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <div style={cellLbl}>Prix matériaux HT / {prix.unite}</div>
                    <div style={cellVal(prix.prixMateriauxUnitaire != null)}>{fmtEur2(prix.prixMateriauxUnitaire)}</div>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>{explicationMat ? `Matériaux : ${explicationMat}` : "coût matériaux × coefficient"}</div>
                  </div>
                  <div>
                    <label style={cellLbl}>Coût direct compl. / {prix.unite}</label>
                    <InputNombre min="0" valeur={editData.cout_direct_unitaire ?? ""} placeholder="0"
                      onClick={e => e.stopPropagation()}
                      onValeur={n => patchOuvrage({ cout_direct_unitaire: n })}
                      style={{ ...inputS, marginTop: 4 }}/>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3 }}>{prix.coutDirectUnitaire ? `vendu ${fmtEur2(prix.prixDirectUnitaire)} (× coefficient)` : "location, évacuation… (× coefficient)"}</div>
                  </div>
                </div>

                {/* Ligne 2 : main-d'œuvre */}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 12, marginTop: 12, paddingTop: 12, borderTop: `1px solid ${T.sectionDivider || T.border}` }}>
                  <div style={{ gridColumn: "span 2" }}>
                    <label style={cellLbl}>Taux horaire de main-d'œuvre * (€ HT/h)</label>
                    <InputNombre min="0.01" step="0.5"
                      valeur={editData.taux_horaire_vente_valeur ?? ""}
                      placeholder={defautTaux != null ? String(defautTaux) : "80"}
                      onClick={e => e.stopPropagation()}
                      onValeur={n => patchOuvrage({ taux_horaire_vente_valeur: n })}
                      title="Valeur libre : le taux horaire de vente appliqué à la main-d'œuvre de cet ouvrage (prix MO = cadence × taux)."
                      style={{ ...inputS, marginTop: 4, border: `1px solid ${tauxOk ? T.accent + "55" : "rgba(225,90,90,.6)"}`, color: tauxOk ? T.accent : "#e15a5a" }}/>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span>prix MO = cadence × taux</span>
                      {defautTaux != null && editData.taux_horaire_vente_valeur == null && (
                        <button type="button" onClick={e => { e.stopPropagation(); patchOuvrage({ taux_horaire_vente_valeur: defautTaux }); }}
                          style={{ background: "transparent", border: `1px solid ${T.border}`, borderRadius: RADIUS.sm, padding: "1px 7px", color: T.textSub, fontFamily: "inherit", fontSize: FONT.xs.size, cursor: "pointer" }}>
                          Défaut {formaterTauxHT(defautTaux)}
                        </button>
                      )}
                    </div>
                  </div>
                  <div>
                    <div style={cellLbl}>Prix main-d'œuvre HT / {prix.unite}</div>
                    <div style={cellVal(prix.prixMainOeuvreUnitaire != null)}>{fmtEur2(prix.prixMainOeuvreUnitaire)}</div>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>{explicationMO ? `Main-d'œuvre : ${explicationMO}` : "cadence × taux horaire"}</div>
                  </div>
                  <div>
                    <div style={cellLbl}>Prix de vente HT / {prix.unite}</div>
                    <div style={{ ...cellVal(prix.prixVenteUnitaire != null), color: prix.prixVenteUnitaire != null ? "#22c55e" : T.textMuted, fontSize: FONT.md.size }}>{fmtEur2(prix.prixVenteUnitaire)}</div>
                    {prix.prixVenteUnitaire != null && <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 2 }}>Prix de vente calculé : {fmtEur2(prix.prixMateriauxUnitaire)}{prix.prixDirectUnitaire ? ` + ${fmtEur2(prix.prixDirectUnitaire)}` : ""} + {fmtEur2(prix.prixMainOeuvreUnitaire)} = {fmtEur2(prix.prixVenteUnitaire)} HT/{prix.unite}</div>}
                  </div>
                </div>

                {/* Ligne 3 : coût et marge (coût horaire chargé de référence) */}
                <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12, paddingTop: 10, borderTop: `1px solid ${T.sectionDivider || T.border}`, fontSize: FONT.xs.size + 1, color: T.textSub }}>
                  <span>Coût MO {fmtEur2(prix.coutMainOeuvreUnitaire)}{prix.mainOeuvre.heures != null && prix.mainOeuvre.coutHoraire != null ? ` (${prix.mainOeuvre.heures} h × ${prix.mainOeuvre.coutHoraire} €/h chargé)` : ""}</span>
                  <span>Coût total {fmtEur2(prix.coutTotalUnitaire)}</span>
                  <span style={{ fontWeight: 700, color: prix.margeUnitaire != null ? T.text : T.textMuted }}>
                    {prix.margeUnitaire != null ? `Marge ${fmtEur2(prix.margeUnitaire)} · ${prix.tauxMargeReel} % du prix de vente` : "Marge non calculable"}
                  </span>
                </div>

                <label onClick={e => e.stopPropagation()} style={{ display: "inline-flex", alignItems: "center", gap: 8, marginTop: 12, fontSize: FONT.xs.size + 1, color: T.textSub, cursor: "pointer" }}>
                  <input type="checkbox" checked={editData.main_oeuvre_seule === true}
                    onChange={e => patchOuvrage({ main_oeuvre_seule: e.target.checked })} style={{ accentColor: acc.accent, width: 15, height: 15 }}/>
                  Ouvrage <strong style={{ color: T.text }}>main-d'œuvre seule</strong> (volontairement sans matériau — dépose, démolition, forfait de pose…)
                </label>
                {(prix.erreurs.length > 0 || prix.avertissements.length > 0) && (
                  <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 4 }}>
                    {prix.erreurs.map((e, i) => (
                      <div key={`e${i}`} style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: FONT.xs.size + 1, color: "#e15a5a" }}>
                        <Icon as={AlertTriangle} size={11} style={{ marginTop: 2, flexShrink: 0 }}/>{e}
                      </div>
                    ))}
                    {prix.avertissements.map((a, i) => (
                      <div key={`a${i}`} style={{ display: "flex", gap: 6, alignItems: "flex-start", fontSize: FONT.xs.size + 1, color: "#f5a623" }}>
                        <Icon as={AlertTriangle} size={11} style={{ marginTop: 2, flexShrink: 0 }}/>{a}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {maturite && isEdit && (
            <div style={{
              display: "flex", gap: 9, alignItems: "flex-start", padding: "10px 12px", marginBottom: 12,
              borderRadius: RADIUS.md,
              background: maturite.planifiable ? "rgba(34,197,94,.08)" : "rgba(245,166,35,.08)",
              border: `1px solid ${maturite.planifiable ? "rgba(34,197,94,.25)" : "rgba(245,166,35,.25)"}`,
            }}>
              <Icon as={maturite.planifiable ? Check : AlertTriangle} size={14} color={maturite.planifiable ? "#22c55e" : "#f5a623"} style={{ marginTop: 1, flexShrink: 0 }}/>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: maturite.planifiable ? "#22c55e" : "#f5a623" }}>
                  {maturite.planifiable ? "Ouvrage prêt pour la planification automatique" : "Référentiel planning incomplet"}
                </div>
                {!maturite.planifiable && (
                  <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, marginTop: 3, lineHeight: 1.5 }}>
                    {(maturite.erreurs || []).join(" · ")}
                  </div>
                )}
                {(maturite.warnings || []).length > 0 && (
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3 }}>
                    {(maturite.warnings || []).join(" · ")}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* En-tête colonnes sous-tâches + total ratios */}
          {(editData.sous_taches || []).length > 0 && (() => {
            const sumRatios = (editData.sous_taches || [])
              .reduce((s, st) => s + (parseFloat(st.ratio) || 0), 0);
            const ratioOk = sumRatios === 100;
            const ratioColor = sumRatios === 0
              ? T.textMuted
              : ratioOk ? "#22c55e" : "#f5a623";
            return (
              <>
                <div style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  marginBottom: 6, paddingLeft: 2,
                }}>
                  <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                    <div style={{
                      fontSize: 10, fontWeight: 700, color: T.textMuted,
                      textTransform: "uppercase", letterSpacing: 1,
                    }}>Sous-tâches</div>
                    <div style={{
                      fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 600,
                      background: T.card, borderRadius: RADIUS.pill, padding: "1px 7px",
                    }}>{(editData.sous_taches || []).length}</div>
                    <div style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>
                      L'ordre est repris dans le phasage
                    </div>
                  </div>
                  <div title="Le total des ratios doit faire 100 % pour répartir correctement les heures estimées de l'ouvrage entre les sous-tâches."
                    style={{
                      display: "inline-flex", alignItems: "center", gap: 5,
                      fontSize: FONT.xs.size + 1, fontWeight: 700, color: ratioColor,
                    }}>
                    Σ ratios = {sumRatios.toFixed(0)} %
                    {!ratioOk && sumRatios > 0 && <Icon as={AlertTriangle} size={11}/>}
                  </div>
                </div>
                <div className="biblio-grid-entete" style={{
                  display: "grid", gridTemplateColumns: "20px minmax(220px,1.4fr) 150px 190px 72px 26px",
                  gap: 8, padding: "0 12px 6px",
                }}>
                  {["", "Nom de la sous-tâche", "Lot", "Groupe d’exécution", "Ratio", ""].map((h, i) => (
                    <div key={i} style={{
                      fontSize: 10, fontWeight: 700, color: T.textMuted,
                      textTransform: "uppercase", letterSpacing: 0.8,
                      textAlign: i === 4 ? "center" : "left",
                    }}>{h}</div>
                  ))}
                </div>
              </>
            );
          })()}

          {/* Liste des sous-tâches */}
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {(editData.sous_taches || []).map((st, idx) => (
              <SousTacheRow
                key={st.id || idx}
                st={st} idx={idx}
                editData={editData} ouvrage={ouvrage}
                setOuvrages={setOuvrages}
                groupesTypes={groupesTypes}
                T={T}
              />
            ))}
          </div>

          {/* Bouton ajout sous-tâche */}
          <button
            onClick={addSousTache}
            style={{
              display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
              marginTop: 8, width: "100%", padding: "9px",
              border: `1.5px dashed ${T.border}`, borderRadius: RADIUS.md,
              background: "transparent", color: T.textMuted,
              fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600, cursor: "pointer",
            }}>
            <Icon as={Plus} size={12}/>
            Ajouter une sous-tâche
          </button>

          {/* ── Matériaux liés ─────────────────────────────────────────────── */}
          <div style={{
            marginTop: 22, paddingTop: 14, borderTop: `1px dashed ${T.sectionDivider}`,
          }}>
            <div style={{
              display: "flex", alignItems: "center", justifyContent: "space-between",
              marginBottom: 10, paddingLeft: 2,
            }}>
              <div style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                <Icon as={Package} size={12} color={acc.accent}/>
                <div style={{
                  fontSize: 10, fontWeight: 700, color: T.textMuted,
                  textTransform: "uppercase", letterSpacing: 1,
                }}>Matériaux liés</div>
                <div style={{
                  fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 600,
                  background: T.card, borderRadius: RADIUS.pill, padding: "1px 7px",
                }}>{liens.length}</div>
              </div>
              {coutTotalParUnite > 0 && (
                <div style={{ fontSize: FONT.xs.size + 1, color: T.text, fontWeight: 700 }}>
                  {coutTotalParUnite.toFixed(2)} € / {editData.unite || "u"}
                </div>
              )}
            </div>

            {liens.length > 0 && (
              <div className="biblio-grid-entete" style={{
                display: "grid", gridTemplateColumns: "1fr 100px 60px 80px 26px",
                gap: 8, padding: "0 12px 6px",
              }}>
                {["Matériau", "Qté / u", "Unité", "Prix", ""].map((h, i) => (
                  <div key={i} style={{
                    fontSize: 10, fontWeight: 700, color: T.textMuted,
                    textTransform: "uppercase", letterSpacing: 0.8,
                    textAlign: i === 0 ? "left" : i === 3 ? "right" : "center",
                  }}>{h}</div>
                ))}
              </div>
            )}

            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              {liens.map((ml, idx) => (
                <MateriauLienRow
                  key={idx}
                  ml={ml} idx={idx}
                  editData={editData} ouvrage={ouvrage}
                  setOuvrages={setOuvrages}
                  materiaux={materiaux}
                  T={T} acc={acc}
                />
              ))}
            </div>

            <button
              onClick={addMateriauLien}
              style={{
                display: "flex", alignItems: "center", justifyContent: "center", gap: 5,
                marginTop: 8, width: "100%", padding: "9px",
                border: `1.5px dashed ${T.border}`, borderRadius: RADIUS.md,
                background: "transparent", color: T.textMuted,
                fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600, cursor: "pointer",
              }}>
              <Icon as={Plus} size={12}/>
              Ajouter un matériau
            </button>
          </div>

          {/* Envoi vers ProGBat : un ouvrage à la fois, aperçu puis confirmation */}
          <div style={{ marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.sectionDivider}` }}>
            <OuvrageProgbatSync
              ouvrage={editData}
              categorieLabel={currentCat}
              T={T}
              acc={acc}
              onLie={(progbatId) => patchOuvrage({ progbat_id: progbatId, progbat_sync_at: new Date().toISOString() })}
            />
          </div>

          {/* Footer */}
          <div style={{
            display: "flex", alignItems: "center", justifyContent: "space-between",
            marginTop: 16, paddingTop: 16, borderTop: `1px solid ${T.sectionDivider}`,
            flexWrap: "wrap", gap: 10,
          }}>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <button
                onClick={() => onDelete(ouvrage.id)}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  background: "transparent", border: "1px solid rgba(224,92,92,0.3)",
                  borderRadius: RADIUS.md, padding: "8px 14px", color: "#e15a5a",
                  fontFamily: "inherit", fontSize: FONT.xs.size + 1, cursor: "pointer",
                }}>
                <Icon as={Trash2} size={12}/>
                Supprimer
              </button>
              <button
                onClick={() => onDuplicate(editData)}
                title="Créer une copie de cet ouvrage (sous-tâches et matériaux inclus) pour en faire une déclinaison"
                style={{
                  display: "inline-flex", alignItems: "center", gap: 5,
                  background: "transparent", border: `1px solid ${T.border}`,
                  borderRadius: RADIUS.md, padding: "8px 14px", color: T.textSub,
                  fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600, cursor: "pointer",
                }}>
                <Icon as={Copy} size={12}/>
                Dupliquer
              </button>
              {/* « Archiver » : le ménage sans la destruction. Ne modifie pas
                  la ligne bibliotheque_ratios — voir archivesBibliothequeV1. */}
              {onArchiver && (
                <button
                  onClick={() => onArchiver(ouvrage, !estArchive)}
                  disabled={archivageEnCours}
                  title={estArchive
                    ? "Reproposer cet ouvrage à l'ajout sur les chantiers et les devis."
                    : "Retirer cet ouvrage des listes de choix, sans rien supprimer : son historique et ses liens avec les chantiers sont conservés."}
                  style={{
                    display: "inline-flex", alignItems: "center", gap: 5,
                    background: "transparent", border: `1px solid ${T.border}`,
                    borderRadius: RADIUS.md, padding: "8px 14px", color: T.textSub,
                    fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: 600,
                    cursor: archivageEnCours ? "default" : "pointer", opacity: archivageEnCours ? .6 : 1,
                  }}>
                  <Icon as={estArchive ? ArchiveRestore : Archive} size={12}/>
                  {archivageEnCours ? "…" : (estArchive ? "Désarchiver" : "Archiver")}
                </button>
              )}
            </div>
            <button
              onClick={() => onSave(editData)}
              disabled={saving === ouvrage.id}
              style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "8px 18px", borderRadius: RADIUS.md, border: "none",
                background: acc.accent, color: acc.onAccent,
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
                opacity: saving === ouvrage.id ? .6 : 1,
              }}>
              <Icon as={Check} size={13}/>
              {saving === ouvrage.id ? "Sauvegarde…" : "Sauvegarder"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
});

// ─── PAGE BIBLIOTHÈQUE (refonte) ─────────────────────────────────────────────
// `initialOuvrageId` / `onRetourChiffrage` : arrivée depuis « Modifier matériaux »
// d'une ligne du Chiffrage. La fiche de l'ouvrage s'ouvre directement et un
// bandeau propose de revenir sur le chiffrage d'origine.
// Compte rendu du report d'un ouvrage sur les chantiers. Les tâches que le
// report n'a pas pu reconnaître sont listées : laissées telles quelles, elles
// ne doivent pas passer pour corrigées.
function PanneauReport({ report, T, onFermer, onReessayer }) {
  const { etat, ouvrage, chantiers, erreur } = report;
  const modifies = chantiers.filter(c => c.modifie);
  const aJour = chantiers.length - modifies.length;
  const totalTaches = modifies.reduce((s, c) => s + c.tachesRealignees, 0);
  const avecNonReconnues = chantiers.filter(c => c.nonReconnues.length > 0);
  const couleur = etat === "erreur" ? "#e15a5a" : etat === "encours" ? T.textMuted : "#22c55e";
  const pluriel = (n, s, p) => `${n} ${n > 1 ? p : s}`;

  let titre;
  if (etat === "encours") titre = `Report de « ${ouvrage.libelle} » sur les chantiers…`;
  else if (etat === "erreur") titre = `« ${ouvrage.libelle} » est enregistré, mais le report sur les chantiers a échoué : ${erreur}. Les chantiers gardent leurs anciens ratios.`;
  else if (chantiers.length === 0) titre = `« ${ouvrage.libelle} » : aucun chantier n'utilise cet ouvrage, rien à reporter.`;
  else if (modifies.length === 0) titre = `« ${ouvrage.libelle} » : ${pluriel(chantiers.length, "chantier utilise", "chantiers utilisent")} cet ouvrage, déjà à jour.`;
  else titre = `« ${ouvrage.libelle} » reporté sur ${pluriel(modifies.length, "chantier", "chantiers")} (${pluriel(totalTaches, "tâche réalignée", "tâches réalignées")})${aJour > 0 ? ` — ${aJour} déjà à jour` : ""}.`;

  return (
    <div style={{
      padding: "10px 14px", borderRadius: RADIUS.md, marginBottom: 14,
      fontSize: FONT.sm.size, background: T.surface,
      border: `1px solid ${T.border}`, borderLeft: `3px solid ${couleur}`, color: T.text,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
        <Icon as={etat === "erreur" ? AlertTriangle : etat === "encours" ? Clock : Check} size={14} style={{ color: couleur, marginTop: 2 }}/>
        <div style={{ flex: 1, fontWeight: 600 }}>{titre}</div>
        {etat === "erreur" && (
          <button onClick={onReessayer} style={{
            padding: "3px 10px", borderRadius: RADIUS.sm, border: `1px solid ${T.border}`,
            background: "transparent", color: T.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size,
          }}>Réessayer</button>
        )}
        {etat !== "encours" && (
          <button onClick={onFermer} title="Fermer" style={{ border: "none", background: "transparent", color: T.textMuted, cursor: "pointer" }}>
            <Icon as={X} size={14}/>
          </button>
        )}
      </div>
      {etat === "ok" && modifies.length > 0 && (
        <ul style={{ margin: "8px 0 0 22px", padding: 0, color: T.textSub, lineHeight: 1.6 }}>
          {modifies.map(c => (
            <li key={c.chantier_id}>
              {c.chantier_nom} — avancement {c.avancementAvant === c.avancementApres
                ? `inchangé (${c.avancementApres} %)`
                : `${c.avancementAvant} % → ${c.avancementApres} %`}
            </li>
          ))}
        </ul>
      )}
      {etat === "ok" && modifies.some(c => c.avancementAvant !== c.avancementApres) && (
        <div style={{ marginTop: 6, marginLeft: 22, color: T.textMuted, fontSize: FONT.xs.size + 1 }}>
          Ces écarts d'avancement sont une correction, pas du travail fait : le Bilan Semaine les affiche à part, hors progression et hors marge générée.
        </div>
      )}
      {etat === "ok" && avecNonReconnues.length > 0 && (
        <div style={{ marginTop: 8, marginLeft: 22, color: "#f59e0b" }}>
          Tâches non reconnues, laissées telles quelles (nom différent de la bibliothèque, ou en double) :
          <ul style={{ margin: "4px 0 0 18px", padding: 0, lineHeight: 1.6 }}>
            {avecNonReconnues.map(c => (
              <li key={c.chantier_id}>{c.chantier_nom} : {c.nonReconnues.map(n => `${n.tache} (${n.ouvrage})`).join(", ")}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function PageBibliotheque({ T,branch = "renovation", initialOuvrageId = null, onOuvrageConsumed = null, onRetourChiffrage = null }) {
  const acc = getBranchAccent(branch);
  const [ouvrages, setOuvrages] = useState([]);
  const [materiaux, setMateriaux] = useState([]);
  const [groupesTypes, setGroupesTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(null);
  // Compte rendu du dernier report sur les chantiers : reste affiché jusqu'à
  // fermeture (un report raté ou partiel ne doit pas disparaître en 2 s).
  const [report, setReport] = useState(null); // { etat, ouvrage, chantiers, erreur }
  const [search, setSearch] = useState("");
  const [editId, setEditId] = useState(null);
  const [msg, setMsg] = useState(null);
  const [filterCat, setFilterCat] = useState("Toutes");

  const [showNew, setShowNew] = useState(false);
  const [newLibelle, setNewLibelle] = useState("");
  const [newUnite, setNewUnite] = useState("U");
  const [newCatPrefix, setNewCatPrefix] = useState("autre");

  const [categoriesCustom, setCategoriesCustom] = useState([]);
  const [showNewCat, setShowNewCat] = useState(false);
  const [newCatLabel, setNewCatLabel] = useState("");
  const [newCatId, setNewCatId] = useState("");

  const [toDelete, setToDelete] = useState(null);       // ouvrage à supprimer
  // Usage de l'ouvrage visé : null = comptage en cours. Tant qu'il n'a pas
  // répondu, la suppression reste interdite — on ne détruit pas sur une
  // non-réponse.
  const [usageToDelete, setUsageToDelete] = useState(null);
  // Lecture de la bibliothèque en échec (erreur, ou zéro ouvrage reçu).
  // Un état à part, parce qu'une liste vide à l'écran ne doit JAMAIS pouvoir
  // se lire comme « il n'y a aucun ouvrage » : ici on ne sait pas.
  const [lectureEchouee, setLectureEchouee] = useState(false);
  // Archives : état { disponible, ids, raison } produit par le module pur.
  // Au départ « indisponible » : tant que la lecture n'a pas répondu, on
  // n'en cache aucun — on ne masque jamais un ouvrage sur une non-réponse.
  const [archives, setArchives] = useState({ disponible: false, ids: [], raison: null });
  const [afficherArchives, setAfficherArchives] = useState(false);
  const [archivageEnCours, setArchivageEnCours] = useState(null);
  const [catToDelete, setCatToDelete] = useState(null); // catégorie à supprimer
  const [deleting, setDeleting] = useState(false);
  // Coût horaire chargé de référence (planning_config.taux_mo_previsionnel,
  // Admin → Taux). null = non réglé ⇒ aucun prix calculable (état bloquant).
  const [coutHoraire, setCoutHoraire] = useState(null);
  // Taux horaires de VENTE (table taux_horaires_vente) : prix MO = cadence × taux
  // sélectionné sur l'ouvrage. Liste vide = aucun prix calculable (bloquant).
  const [tauxHoraires, setTauxHoraires] = useState([]);
  const [newTaux, setNewTaux] = useState(null);       // valeur saisie (pré-remplie au défaut)
  // Coefficients de VENTE (table coefficients_vente) : prix matériaux = coût × coefficient
  // sélectionné sur l'ouvrage. bibliotheque_ratios.coef_vente est obsolète (jamais lu ni écrit).
  const [coefficients, setCoefficients] = useState([]);
  const [newCoef, setNewCoef] = useState(null);       // valeur saisie (pré-remplie au défaut)
  // Colonnes de prix absentes en base (migration 20260917090000 pas lancée)
  const [schemaPrixManquant, setSchemaPrixManquant] = useState(false);
  // Échantillon de cadences (chantier 08) : { bibliotheque_id → entrée }.
  // null tant que la lecture n'a pas répondu — à distinguer de {}, qui veut
  // dire « lu, et aucun ouvrage terminé comparable ».
  const [echantillon, setEchantillon] = useState(null);
  const [souventAjoutees, setSouventAjoutees] = useState(null);   // Map bibliotheque_id → [{ nom, nbChantiers }]

  const categories = useMemo(() => [...CATEGORIES_BASE, ...categoriesCustom], [categoriesCustom]);

  // ── Prix des ouvrages, sans latence à la frappe ─────────────────────────────
  // Plus de 12 000 matériaux : passé en tableau, calculerOuvrage reconstruit
  // son index à CHAQUE appel. On le construit une fois ici. Et comme un
  // ouvrage non modifié garde le même objet dans `ouvrages`, son prix est mis
  // en cache par objet : une frappe ne recalcule que l'ouvrage en cours.
  const indexMateriaux = useMemo(() => indexerMateriaux(materiaux), [materiaux]);
  const cachePrix = useMemo(() => new WeakMap(), [indexMateriaux, coutHoraire, tauxHoraires, coefficients]);
  function prixDe(o) {
    let p = cachePrix.get(o);
    if (!p) {
      p = calculerOuvrage(o, { materiaux: indexMateriaux, coutHoraire, tauxHoraires, coefficientsVente: coefficients });
      cachePrix.set(o, p);
    }
    return p;
  }

  // ── Arrivée depuis le Chiffrage (« Modifier matériaux ») ────────────────────
  // On lève les filtres (l'ouvrage visé peut être hors recherche/catégorie),
  // on ouvre sa fiche en édition et on la fait défiler à l'écran.
  const ouvrageOuvertRef = useRef(null);
  useEffect(() => {
    if (!initialOuvrageId || loading) return;
    if (ouvrageOuvertRef.current === initialOuvrageId) return;
    if (!ouvrages.some(o => o.id === initialOuvrageId)) return;
    ouvrageOuvertRef.current = initialOuvrageId;
    setSearch("");
    setFilterCat("Toutes");
    setEditId(initialOuvrageId);
    onOuvrageConsumed?.();
    setTimeout(() => {
      document.getElementById(`biblio-ouvrage-${initialOuvrageId}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
    }, 80);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialOuvrageId, loading, ouvrages]);

  // Une fiche ouvrage ouverte en édition contient la saisie en cours (libellé,
  // unité, sous-tâches, matériaux…) : elle vit dans `ouvrages`. Un rechargement
  // temps réel remplacerait tout le tableau et ferait disparaître la frappe.
  // Tant qu'une fiche est ouverte, on diffère donc le rechargement ; il part
  // dès la fermeture de la fiche.
  const editIdRef = useRef(null);
  const rechargementEnAttente = useRef(false);
  useEffect(() => {
    editIdRef.current = editId;
    if (!editId && rechargementEnAttente.current) {
      rechargementEnAttente.current = false;
      loadOuvrages({ silencieux: true });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editId]);

  const rechargerOuvragesTempsReel = () => {
    if (editIdRef.current) { rechargementEnAttente.current = true; return; }
    loadOuvrages({ silencieux: true });
  };

  useEffect(() => {
    loadOuvrages();
    loadCategoriesCustom();
    loadMateriaux();
    loadCoutHoraire();
    loadTauxHoraires();
    loadCoefficients();
    loadEchantillon();
    loadArchives();
    loadGroupesTypes().then(setGroupesTypes);
    const chTaux = supabase.channel("biblio-taux-rt")
      .on("postgres_changes",
          { event: "*", schema: "public", table: "planning_config", filter: "key=eq.taux_mo_previsionnel" },
          () => loadCoutHoraire())
      .on("postgres_changes", { event: "*", schema: "public", table: "taux_horaires_vente" },
          () => loadTauxHoraires())
      .on("postgres_changes", { event: "*", schema: "public", table: "coefficients_vente" },
          () => loadCoefficients())
      .subscribe();
    // Realtime : tout changement de la bibliothèque ou des catégories custom
    // est propagé en direct chez tous les utilisateurs connectés.
    const chOuvr = supabase.channel("biblio-ouvrages-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "bibliotheque_ratios" },
          () => rechargerOuvragesTempsReel())
      .subscribe();
    const chCat = supabase.channel("biblio-cats-rt")
      .on("postgres_changes",
          { event: "*", schema: "public", table: "planning_config", filter: "key=eq.bibliotheque_categories_custom" },
          () => loadCategoriesCustom())
      .subscribe();
    // Même mécanisme temps réel que les catégories : un archivage fait par un
    // collègue se propage immédiatement.
    const chArch = supabase.channel("biblio-archives-rt")
      .on("postgres_changes",
          { event: "*", schema: "public", table: "planning_config", filter: `key=eq.${CLE_ARCHIVES_BIBLIOTHEQUE}` },
          () => loadArchives())
      .subscribe();
    const chMat = supabase.channel("biblio-materiaux-rt")
      .on("postgres_changes", { event: "*", schema: "public", table: "materiaux_bibliotheque" },
          () => loadMateriaux())
      .subscribe();
    return () => {
      supabase.removeChannel(chOuvr);
      supabase.removeChannel(chCat);
      supabase.removeChannel(chArch);
      supabase.removeChannel(chMat);
      supabase.removeChannel(chTaux);
    };
  }, []);

  // ── Échantillon de cadences (chantier 08) ─────────────────────────────────
  // Lecture seule, une fois au montage. Les heures réelles ne sont PAS dans le
  // phasage : elles vivent dans `pointages` et se rapprochent par
  // (chantier_id, tache_id). On charge donc les deux, et le module pur fait
  // tout le reste — y compris décider ce qu'on a le droit d'en dire.
  async function loadEchantillon() {
    // plan_travaux : la case « chantier repris » (exclu des cadences, étape 2).
    const { data: phasages, error: errPh } = await supabase
      .from("phasages").select("chantier_id, ouvrages, plan_travaux");
    const { data: pointages, error: errPt } = await supabase
      .from("pointages").select("chantier_id, tache_id, heures, type_pointage")
      .eq("type_pointage", "tache");
    // Une lecture qui échoue laisse l'index VIDE, jamais partiel : un
    // échantillon calculé sur la moitié des pointages afficherait « 2
    // ouvrages » là où il y en a 5, ce qui est pire que de ne rien afficher.
    if (errPh || errPt) { setEchantillon({}); return; }
    const resultat = echantillonCadencesV1({ phasages, pointages });
    // Étape 4 : tâches ajoutées en cours de chantier (cas B), par modèle.
    // Les étapes déjà présentes dans un modèle sont écartées à l'affichage.
    setSouventAjoutees(tachesSouventAjouteesV2({ phasages, exclus: (phasages || []).filter(p => chantierRepris(p)).map(p => p.chantier_id) }));
    setEchantillon(indexEchantillonParBibliothequeV1(resultat));
  }

  async function loadTauxHoraires() {
    const { data, error } = await supabase.from("taux_horaires_vente").select("*").order("libelle");
    if (error) {
      if (/taux_horaires_vente/.test(error.message || "")) setSchemaPrixManquant(true);
      return;
    }
    setTauxHoraires(data || []);
  }
  // Pré-remplissage du champ « taux horaire » du formulaire « Nouvel ouvrage »
  // avec la valeur par défaut des Réglages (modifiable librement ensuite).
  useEffect(() => {
    const d = tauxParDefaut(tauxHoraires);
    if (d && newTaux == null) setNewTaux(parseFloat(d.taux_ht));
  }, [tauxHoraires]);   // eslint-disable-line react-hooks/exhaustive-deps
  async function loadCoefficients() {
    const { data, error } = await supabase.from("coefficients_vente").select("*").order("libelle");
    if (error) {
      if (/coefficients_vente/.test(error.message || "")) setSchemaPrixManquant(true);
      return;
    }
    setCoefficients(data || []);
  }
  // Pré-remplissage du champ « coefficient » du formulaire « Nouvel ouvrage »
  // avec la valeur par défaut des Réglages (modifiable librement ensuite).
  useEffect(() => {
    const d = coefficientParDefaut(coefficients);
    if (d && newCoef == null) setNewCoef(parseFloat(d.valeur));
  }, [coefficients]);   // eslint-disable-line react-hooks/exhaustive-deps

  async function loadCoutHoraire() {
    const { data } = await supabase.from("planning_config").select("value").eq("key", "taux_mo_previsionnel").maybeSingle();
    const v = parseFloat(data?.value);
    setCoutHoraire(Number.isFinite(v) && v > 0 ? v : null);
  }

  async function loadMateriaux() {
    // Plus de 1 000 articles : lecture par tranches (chargerMateriaux.js).
    // Une lecture incomplète ne remplace pas la liste en place : des matériaux
    // liés « introuvables » fausseraient les prix d'ouvrages affichés.
    const { data, error } = await chargerTousLesMateriaux("id,nom,reference,unite,prix_unitaire,fournisseur,categorie", { tri: "nom" });
    if (error) {
      flash("error", "La bibliothèque matériaux n'a pas pu être lue en entier : les prix des ouvrages affichés peuvent être incomplets. Rechargez la page.");
      return;
    }
    setMateriaux(data || []);
  }

  // ATTENTION — NE JAMAIS RÉINTRODUIRE D'ÉCRITURE ICI.
  // Ce chemin amorçait autrefois la table avec BIBLIOTHEQUE_INITIALE quand la
  // lecture revenait vide. C'était dangereux pour une raison précise : une
  // lecture bloquée par RLS renvoie une liste VIDE **sans erreur**. Sur une
  // base qui contient déjà 119 ouvrages, ce « vide » déclenchait un insert
  // massif de doublons — et chaque doublon crée un nouvel id, donc de
  // nouveaux liens morts côté phasages.
  // L'amorçage automatique n'a plus lieu d'être : la table est pleine.
  // Zéro ouvrage reçu = un problème de lecture, PAS une base vide. On le dit,
  // et on ne touche à rien.
  //
  // silencieux : rechargement de fond (temps réel) — pas d'écran de chargement,
  // qui démonterait la fiche en cours et ferait perdre le curseur.
  async function loadOuvrages({ silencieux = false } = {}) {
    if (!silencieux) setLoading(true);
    const { data, error } = await supabase.from("bibliotheque_ratios").select("*").order("libelle");
    if (error || !data || data.length === 0) {
      setLectureEchouee(true);
      flash("error", "La bibliothèque n'a pas pu être lue (0 ouvrage reçu). Rien n'a été modifié. "
        + "Rechargez la page ; si le problème persiste, vérifiez la connexion.");
      // On NE vide PAS la liste déjà affichée : sur un rechargement de fond
      // raté, l'écran doit garder ce qu'il montrait plutôt que de se vider
      // et de faire croire à une bibliothèque perdue.
      if (!silencieux) setLoading(false);
      return;
    }
    setLectureEchouee(false);
    setOuvrages(data.map(o => estOuvrageV2(o) ? normaliserOuvrageV2(o, { assignIds: true }) : o));
    if (!silencieux) setLoading(false);
  }

  // ── Archives de la bibliothèque ──────────────────────────────────────────
  // Même mécanisme que les catégories personnalisées ci-dessous : une clé
  // planning_config dont la valeur est { items: [...] }. AUCUNE écriture sur
  // bibliotheque_ratios : archiver ne modifie pas l'ouvrage, seulement cette
  // liste à part.
  async function loadArchives() {
    const { data, error } = await supabase.from("planning_config")
      .select("value").eq("key", CLE_ARCHIVES_BIBLIOTHEQUE).maybeSingle();
    // Le module décide seul de ce qui est exploitable. Clé absente = aucun
    // archivé (légitime) ; erreur ou valeur illisible = indisponible, et on
    // affichera tout.
    setArchives(lireArchivesV1(error, data));
  }

  /**
   * Archive ou désarchive un ouvrage.
   * SÉQUENCE OBLIGATOIRE : relire, modifier, réécrire. On ne part JAMAIS de
   * l'état affiché : si la lecture échoue, la liste en mémoire vaut [], et
   * l'écrire effacerait les archivages faits par les autres. Le module renvoie
   * null dans ce cas, et on s'arrête.
   */
  async function basculerArchive(ouvrage, archiver) {
    if (!ouvrage?.id) return;
    setArchivageEnCours(ouvrage.id);
    const { data, error } = await supabase.from("planning_config")
      .select("value").eq("key", CLE_ARCHIVES_BIBLIOTHEQUE).maybeSingle();
    const frais = lireArchivesV1(error, data);
    const ids = archiver ? ajouterArchiveV1(frais, ouvrage.id) : retirerArchiveV1(frais, ouvrage.id);
    if (ids === null) {
      setArchives(frais);
      setArchivageEnCours(null);
      flash("error", "La liste des archivés n'a pas pu être relue : rien n'a été modifié. Réessayez.");
      return;
    }
    const { error: errEcriture } = await supabase.from("planning_config").upsert(
      { key: CLE_ARCHIVES_BIBLIOTHEQUE, value: valeurAEcrireV1(ids) },
      { onConflict: "key" }
    );
    setArchivageEnCours(null);
    if (errEcriture) {
      flash("error", "L'enregistrement a échoué : rien n'a été modifié.");
      return;
    }
    setArchives({ disponible: true, ids, raison: null });
    flash("ok", archiver
      ? `« ${ouvrage.libelle} » est archivé : il ne sera plus proposé à l'ajout. Rien n'a été supprimé.`
      : `« ${ouvrage.libelle} » est de nouveau proposé à l'ajout.`);
  }

  // Catégories custom : stockées dans planning_config (partagées entre tous les
  // utilisateurs). Migration douce depuis l'ancien localStorage : si Supabase
  // n'a pas encore de données mais que localStorage en a, on les remonte.
  async function loadCategoriesCustom() {
    const { data } = await supabase.from("planning_config")
      .select("value").eq("key", "bibliotheque_categories_custom").maybeSingle();
    if (data?.value && Array.isArray(data.value.items)) {
      setCategoriesCustom(data.value.items);
      return;
    }
    // Pas en base : on tente la migration depuis localStorage si présent
    try {
      const stored = localStorage.getItem("bibliotheque_categories_custom");
      if (stored) {
        const parsed = JSON.parse(stored);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setCategoriesCustom(parsed);
          // Push vers Supabase pour partager avec l'équipe (one-shot migration)
          await supabase.from("planning_config").upsert(
            { key: "bibliotheque_categories_custom", value: { items: parsed } },
            { onConflict: "key" }
          );
        }
      }
    } catch (_) {}
  }

  async function saveCategoriesCustom(cats) {
    setCategoriesCustom(cats);
    await supabase.from("planning_config").upsert(
      { key: "bibliotheque_categories_custom", value: { items: cats } },
      { onConflict: "key" }
    );
  }

  function creerCategorie() {
    const label = newCatLabel.trim();
    const id = newCatId.trim() || label.toLowerCase().replace(/[^a-z0-9]/g, "_");
    if (!label || !id) return;
    if (categories.some(c => c.label === label)) { setMsg({ type: "error", text: "Une catégorie avec ce nom existe déjà" }); return; }
    saveCategoriesCustom([...categoriesCustom, { label, ids: [id], custom: true }]);
    setShowNewCat(false); setNewCatLabel(""); setNewCatId("");
    flash("ok", `Catégorie « ${label} » créée`);
  }

  async function confirmSupprimerCategorie() {
    if (!catToDelete) return;
    const catLabel = catToDelete;
    setDeleting(true);
    const cat = categoriesCustom.find(c => c.label === catLabel);
    if (!cat?.custom) { setDeleting(false); setCatToDelete(null); return; }
    const affected = ouvrages.filter(o => cat.ids.some(k => o.identifiant?.startsWith(k)));
    if (affected.length > 0) {
      await Promise.all(affected.map(o => supabase.from("bibliotheque_ratios").update({ identifiant: `autre_${o.id}` }).eq("id", o.id)));
      setOuvrages(prev => prev.map(o => affected.find(a => a.id === o.id) ? { ...o, identifiant: `autre_${o.id}` } : o));
    }
    saveCategoriesCustom(categoriesCustom.filter(c => c.label !== catLabel));
    if (filterCat === catLabel) setFilterCat("Toutes");
    setDeleting(false);
    setCatToDelete(null);
    flash("ok", "Catégorie supprimée.");
  }

  async function changerCategorie(ouvrageId, newCatLabel) {
    const cat = categories.find(c => c.label === newCatLabel);
    const prefix = cat ? cat.ids[0] : "autre";
    const newId = `${prefix}_${ouvrageId}`;
    await supabase.from("bibliotheque_ratios").update({ identifiant: newId }).eq("id", ouvrageId);
    setOuvrages(prev => prev.map(o => o.id === ouvrageId ? { ...o, identifiant: newId } : o));
  }

  async function creerOuvrage() {
    if (!newLibelle.trim()) return;
    // Taux horaire et coefficient : VALEURS SAISIES, obligatoires et > 0.
    const ctrl = validerTauxHoraire(newTaux);
    if (!ctrl.valide) { flash("error", `Taux horaire de vente : ${ctrl.erreur.toLowerCase()}.`); return; }
    const ctrlCoef = validerValeurCoefficient(newCoef);
    if (!ctrlCoef.valide) { flash("error", `Coefficient de vente : ${ctrlCoef.erreur.toLowerCase()}.`); return; }
    const newO = { identifiant: `${newCatPrefix}_${Date.now()}`, libelle: newLibelle.trim(), unite: newUnite, cadence: null, sous_taches: [], taux_horaire_vente_valeur: ctrl.valeur, coefficient_vente_valeur: ctrlCoef.valeur };
    const { data, error } = await supabase.from("bibliotheque_ratios").insert([newO]).select();
    if (error || !data?.[0]) { flash("error", "Création impossible : " + (error?.message || "insertion vide")); return; }
    setOuvrages(prev => [...prev, data[0]]);
    setShowNew(false); setNewLibelle(""); setNewUnite("U");
    setEditId(data[0].id);
  }

  // Clone complet d'un ouvrage (état affiché, y compris modifs non sauvegardées)
  // pour créer une déclinaison : sous-tâches et matériaux liés copiés, même
  // catégorie (préfixe d'identifiant conservé), et ouverture directe en édition.
  async function dupliquerOuvrage(ouvrage) {
    let prefix = "autre";
    for (const cat of categories) {
      const match = cat.ids.find(k => ouvrage.identifiant?.startsWith(k));
      if (match) { prefix = match; break; }
    }
    const clone = {
      identifiant: `${prefix}_${Date.now()}`,
      libelle: `${ouvrage.libelle} (copie)`,
      unite: ouvrage.unite || "",
      cadence: ouvrage.cadence ?? null,
      sous_taches: estOuvrageV2(ouvrage)
        ? dupliquerSousTachesV2(ouvrage.sous_taches || [])
        : JSON.parse(JSON.stringify(ouvrage.sous_taches || [])),
      materiaux_liens: JSON.parse(JSON.stringify(ouvrage.materiaux_liens || [])),
    };
    // Le taux et le coefficient SAISIS sur la source sont recopiés tels quels
    // (à défaut, la valeur par défaut des Réglages). coef_vente / taux_marge_pct
    // (obsolètes) ne sont pas copiés.
    const prixClone = {
      main_oeuvre_seule: ouvrage.main_oeuvre_seule === true,
      cout_direct_unitaire: ouvrage.cout_direct_unitaire ?? null,
      taux_horaire_vente_valeur: ouvrage.taux_horaire_vente_valeur ?? valeurParDefautReferentiel(tauxHoraires, "taux_ht"),
      coefficient_vente_valeur: ouvrage.coefficient_vente_valeur ?? valeurParDefautReferentiel(coefficients, "valeur"),
    };
    let { data, error } = await supabase.from("bibliotheque_ratios").insert([{ ...clone, ...prixClone }]).select();
    if (erreurColonnesPrix(error)) {
      // Colonnes de prix absentes (SQL pas lancé) : on duplique sans elles
      setSchemaPrixManquant(true);
      ({ data, error } = await supabase.from("bibliotheque_ratios").insert([clone]).select());
    }
    if (error || !data?.[0]) {
      flash("error", "Erreur lors de la duplication : " + (error?.message || "insertion vide"));
      return;
    }
    setOuvrages(prev => [...prev, data[0]]);
    setEditId(data[0].id);
    flash("ok", `Copie créée : « ${clone.libelle} » — renommez-la et ajustez les différences`);
  }

  // ── Suppression d'un ouvrage : compter son usage AVANT de proposer quoi
  // que ce soit ────────────────────────────────────────────────────────────
  // Lecture seule des phasages. Le comptage lui-même est fait par le module
  // pur usageBibliothequeV1 ; ici on ne s'occupe que d'aller chercher les
  // données et de traduire une lecture douteuse en « on ne sait pas ».
  async function demanderSuppressionOuvrage(ouvrage) {
    if (!ouvrage) return;
    setUsageToDelete(null); // comptage en cours : la modale attend
    setToDelete(ouvrage);
    const { data, error } = await supabase
      .from("phasages").select("chantier_id, chantier_nom, ouvrages");
    // Une lecture bloquée par RLS renvoie [] SANS erreur. Zéro phasage ne
    // peut donc pas être lu comme « cet ouvrage n'est utilisé nulle part ».
    const lecture = lectureExploitableV1(error, data);
    if (!lecture.exploitable) {
      setUsageToDelete(usageIndetermineV1(lecture.raison));
      return;
    }
    setUsageToDelete(usageOuvrageBibliothequeV1(data, ouvrage.id));
  }

  function annulerSuppressionOuvrage() {
    setToDelete(null);
    setUsageToDelete(null);
  }

  async function confirmSupprimerOuvrage() {
    if (!toDelete) return;
    // Double garde : le bouton est déjà masqué quand la suppression n'est pas
    // autorisée, mais cette fonction ne doit pas pouvoir détruire sur la foi
    // de l'affichage seul.
    if (!suppressionAutoriseeV1(usageToDelete)) return;
    setDeleting(true);
    await supabase.from("bibliotheque_ratios").delete().eq("id", toDelete.id);
    setOuvrages(prev => prev.filter(o => o.id !== toDelete.id));
    if (editId === toDelete.id) setEditId(null);
    setDeleting(false);
    setToDelete(null);
    setUsageToDelete(null);
  }

  async function saveOuvrage(ouvrage) {
    setSaving(ouvrage.id);
    const ouvrageClean = estOuvrageV2(ouvrage) ? normaliserOuvrageV2(ouvrage, { assignIds: true }) : ouvrage;
    // Note : la validation "somme ratios = 100 %" a été retirée avec le refactor
    // des heures vendues (elles vivent désormais au niveau ouvrage uniquement).
    // Conserver cette validation bloquait silencieusement la sauvegarde des
    // sous-tâches saisies via la nouvelle UI (sans ratio).
    // Nettoyage : on ne persiste que les liens valides (matériau sélectionné).
    const liensClean = (ouvrageClean.materiaux_liens || [])
      .filter(ml => ml && ml.materiau_id != null)
      .map(ml => ({
        materiau_id: ml.materiau_id,
        quantite: ml.quantite == null ? null : parseFloat(ml.quantite),
      }));
    // Prix : le coefficient et le taux horaire sont des VALEURS SAISIES sur la
    // fiche ; le prix de vente n'est JAMAIS stocké dans la bibliothèque : il est
    // recalculé, puis figé sur chaque ligne de chiffrage.
    const ctrlCoef = validerValeurCoefficient(ouvrageClean.coefficient_vente_valeur);
    if (!ctrlCoef.valide) {
      flash("error", `Coefficient de vente : ${ctrlCoef.erreur.toLowerCase()}.`);
      setSaving(null);
      return;
    }
    const ctrlTaux = validerTauxHoraire(ouvrageClean.taux_horaire_vente_valeur);
    if (!ctrlTaux.valide) {
      flash("error", `Taux horaire de main-d'œuvre : ${ctrlTaux.erreur.toLowerCase()}.`);
      setSaving(null);
      return;
    }
    const base = {
      libelle: ouvrageClean.libelle, unite: ouvrageClean.unite,
      cadence: ouvrageClean.cadence ?? null,
      sous_taches: ouvrageClean.sous_taches,
      materiaux_liens: liensClean,
      updated_at: new Date().toISOString(),
    };
    // coef_vente et taux_marge_pct (obsolètes, figés en base) ne sont volontairement pas envoyés.
    const prixPatch = {
      coefficient_vente_valeur: ctrlCoef.valeur,
      main_oeuvre_seule: ouvrageClean.main_oeuvre_seule === true,
      cout_direct_unitaire: ouvrageClean.cout_direct_unitaire == null || ouvrageClean.cout_direct_unitaire === "" ? null : parseFloat(ouvrageClean.cout_direct_unitaire),
      taux_horaire_vente_valeur: ctrlTaux.valeur,
    };
    let { error } = await supabase.from("bibliotheque_ratios").update({ ...base, ...prixPatch }).eq("id", ouvrage.id);
    let prixIgnores = false;
    if (erreurColonnesPrix(error)) {
      setSchemaPrixManquant(true);
      prixIgnores = true;
      ({ error } = await supabase.from("bibliotheque_ratios").update(base).eq("id", ouvrage.id));
    }
    if (error) {
      flash("error", "Erreur lors de la sauvegarde : " + error.message);
    } else {
      setOuvrages(prev => prev.map(o => o.id === ouvrage.id ? { ...o, ...ouvrageClean, ...(prixIgnores ? {} : prixPatch), materiaux_liens: liensClean } : o));
      flash(prixIgnores ? "error" : "ok", prixIgnores
        ? "Ouvrage sauvegardé SANS le coefficient ni le taux : lancer la migration 20260917090000_conditions_vente_valeurs_libres.sql dans Supabase"
        : "Ouvrage sauvegardé");
    }
    setSaving(null);
    setEditId(null);
    if (!error) {
      lancerReport({ id: ouvrage.id, libelle: base.libelle, cadence: base.cadence, sous_taches: base.sous_taches });
    }
  }

  async function lancerToutAppliquer() {
    if (!window.confirm(
      "Appliquer la bibliothèque à tous les chantiers ?\n\n"
      + "Pour chaque ouvrage utilisé : % des étapes, heures estimées et heures prévues = cadence × quantité. "
      + "Les heures du devis restent visibles pour information. L'avancement saisi, les heures pointées et les prix ne changent pas."
    )) return;
    const global = { libelle: "Toute la bibliothèque" };
    setReport({ etat: "encours", ouvrage: global, global: true, chantiers: [], erreur: null });
    let res;
    try {
      res = await appliquerBibliothequeATousLesChantiers(ouvrages);
    } catch (e) {
      res = { ok: false, erreur: e?.message || String(e), chantiers: [] };
    }
    setReport({ etat: res.ok ? "ok" : "erreur", ouvrage: global, global: true, chantiers: res.chantiers || [], erreur: res.erreur || null });
  }

  async function lancerReport(ouvrageBiblio) {
    setReport({ etat: "encours", ouvrage: ouvrageBiblio, chantiers: [], erreur: null });
    let res;
    try {
      res = await reporterOuvrageSurChantiers(ouvrageBiblio);
    } catch (e) {
      res = { ok: false, erreur: e?.message || String(e), chantiers: [] };
    }
    setReport({ etat: res.ok ? "ok" : "erreur", ouvrage: ouvrageBiblio, chantiers: res.chantiers || [], erreur: res.erreur || null });
  }

  function flash(type, text) {
    setMsg({ type, text });
    setTimeout(() => setMsg(null), 2500);
  }

  function getCat(identifiant) {
    for (const cat of categories) {
      if (cat.ids.some(k => identifiant && identifiant.startsWith(k))) return cat.label;
    }
    return "Autre";
  }

  const uniqueCats = ["Toutes", ...categories.map(c => c.label), "Autre"];
  const filtered = ouvrages.filter(o => {
    const matchSearch = !search || o.libelle?.toLowerCase().includes(search.toLowerCase());
    const matchCat = filterCat === "Toutes" || getCat(o.identifiant) === filterCat;
    // Les archivés sont masqués tant que la case n'est pas cochée. Si la liste
    // des archives est indisponible, estArchiveV1 rend false pour tout le
    // monde : on affiche TOUT plutôt que de risquer de cacher un ouvrage actif.
    const matchArchive = afficherArchives || !estArchiveV1(archives, o.id);
    return matchSearch && matchCat && matchArchive;
  });
  const nbArchivesMasques = afficherArchives
    ? 0
    : ouvrages.filter(o => estArchiveV1(archives, o.id)).length;
  const grouped = {};
  filtered.forEach(o => { const cat = getCat(o.identifiant); if (!grouped[cat]) grouped[cat] = []; grouped[cat].push(o); });
  const catCounts = {};
  ouvrages.forEach(o => { const cat = getCat(o.identifiant); catCounts[cat] = (catCounts[cat] || 0) + 1; });

  // ── Stats globales ──────────────────────────────────────────────────────────
  const v2 = ouvrages.filter(estOuvrageV2);
  const v2Planifiables = v2.filter(o => maturiteOuvrageV2(o).planifiable).length;
  const prixCalculables = ouvrages.filter(o => prixDe(o).complet).length;

  // Rappels passés aux fiches : identité stable (sinon chaque frappe
  // redessinerait toutes les fiches), mais ils appellent toujours la version
  // à jour de la fonction, avec l'état courant.
  const onToggleEdit = useCallback(id => setEditId(cur => cur === id ? null : id), []);
  const onSaveStable = useRappelStable(saveOuvrage);
  const onDeleteStable = useRappelStable(id => demanderSuppressionOuvrage(ouvrages.find(o => o.id === id)));
  const onDuplicateStable = useRappelStable(dupliquerOuvrage);
  const changerCategorieStable = useRappelStable(changerCategorie);
  const onArchiverStable = useRappelStable(basculerArchive);
  const diagTaux = diagnostiquerListe(tauxHoraires);
  const diagCoef = diagnostiquerCoefficients(coefficients);
  const stats = {
    total: ouvrages.length,
    categories: Object.keys(catCounts).length,
    avecCadence: ouvrages.filter(o => parseFloat(o.cadence) > 0).length,
    sansCadence: ouvrages.filter(o => !o.cadence).length,
    v2Total: v2.length,
    v2Planifiables,
    prixCalculables,
  };

  return (
    <div className="page-padding biblio-page" style={{ flex: 1, minHeight: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", padding: "24px 28px", background: T.bg }}>
      <style>{`
        @media(max-width:767px){
          .biblio-page .biblio-actions{width:100%}
          .biblio-page .biblio-actions input{flex:1 1 100%;width:100%!important}
          .biblio-page .biblio-actions button{flex:1}
          .biblio-page .biblio-row{grid-template-columns:1fr!important;gap:8px!important;padding:10px 12px!important}
          .biblio-page .biblio-task-grid{grid-template-columns:1fr!important}
          .biblio-page .biblio-reorder{flex-direction:row!important;gap:16px!important}
          /* Téléphone (tâche 13c) — affichage ordinateur inchangé.
             En-têtes de colonnes : les lignes passent en une colonne, l'en-tête
             devient une légende sur une ligne (ordre des champs de chaque carte)
             au lieu d'une grille de 680 px qui débordait. */
          .biblio-page .biblio-grid-entete{display:flex!important;flex-wrap:wrap;gap:2px 12px!important;padding:0 2px 6px!important}
          .biblio-page .biblio-grid-entete>div:empty{display:none}
          .biblio-page .biblio-proprietes{grid-template-columns:1fr!important;padding:12px!important}
          .biblio-page .biblio-proprietes>*{min-width:0}
          /* Cibles du doigt ≥ 40 px */
          .biblio-page button{min-height:40px}
          .biblio-page input:not([type=checkbox]):not([type=radio]):not([type=range]),.biblio-page select{min-height:40px}
          .biblio-page .biblio-reorder button{min-width:40px}
          /* Textes ≥ 12 px (page et ses fenêtres) */
          .biblio-page [style*="font-size: 9px"],
          .biblio-page [style*="font-size: 10px"],
          .biblio-page [style*="font-size: 10.5px"],
          .biblio-page [style*="font-size: 11px"]{font-size:12px!important}
        }
      `}</style>
      <div style={{ maxWidth: 1100, margin: "0 auto" }}>

        {/* ── Retour au chiffrage (arrivée via « Modifier matériaux ») ── */}
        {onRetourChiffrage && (
          <div style={{
            display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
            marginBottom: 16, padding: "10px 14px", borderRadius: RADIUS.lg,
            background: acc.bg10, border: `1px solid ${acc.border || acc.accent + "55"}`,
          }}>
            <Icon as={Library} size={14} color={acc.accent}/>
            <div style={{ flex: 1, minWidth: 180, fontSize: FONT.xs.size + 1, color: T.textSub, fontWeight: 600 }}>
              Modification des matériaux depuis un chiffrage. <strong style={{ color: T.text }}>Enregistre la fiche</strong>, puis reviens :
              les lignes du chiffrage issues de cet ouvrage seront réactualisées (sauf si le chiffrage est terminé).
            </div>
            <button onClick={onRetourChiffrage} style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: acc.accent, color: acc.onAccent, border: "none",
              borderRadius: RADIUS.md, padding: "9px 16px",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
            }}>
              <Icon as={ArrowLeft} size={13}/> Revenir au chiffrage
            </button>
          </div>
        )}

        {/* ── Header ── */}
        <div className="biblio-header" style={{
          display: "flex", alignItems: "center", justifyContent: "space-between",
          marginBottom: 20, flexWrap: "wrap", gap: 12,
        }}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <div style={{
              width: 36, height: 36, borderRadius: RADIUS.md,
              background: acc.bg10, color: acc.accent,
              display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0,
            }}>
              <Icon as={Library} size={20} strokeWidth={2}/>
            </div>
            <div>
              <div style={{ fontSize: FONT.xl.size + 4, fontWeight: 800, color: T.text, letterSpacing: -0.3, marginBottom: 2 }}>
                Bibliothèque de ratios
              </div>
              <div style={{ fontSize: FONT.xs.size + 1, color: T.textMuted }}>
                Ouvrages, sous-tâches, cadences, matériaux et taux horaire · prix = matériaux × coefficient + cadence × taux horaire de vente (valeurs saisies sur chaque fiche), repris par le Chiffrage
                {diagTaux.defaut && <span> · taux proposé par défaut <strong style={{ color: T.text }}>{formaterTauxHT(diagTaux.defaut.taux_ht)}</strong></span>}
                {diagCoef.defaut && <span> · coefficient proposé par défaut <strong style={{ color: T.text }}>× {formaterCoefficient(diagCoef.defaut.valeur)}</strong></span>}
                {coutHoraire != null && <span> · coût horaire chargé (marge) <strong style={{ color: T.text }}>{coutHoraire} €/h</strong></span>}
              </div>
            </div>
          </div>
          <div className="biblio-actions" style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button onClick={lancerToutAppliquer} disabled={report?.etat === "encours"}
              title="Reporte la cadence et les % de TOUS les ouvrages sur tous les chantiers qui les utilisent (heures prévues = cadence × quantité). Même résultat que d'enregistrer chaque ouvrage."
              style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: T.surface, color: T.textSub, border: `1px solid ${T.border}`,
              borderRadius: RADIUS.md, padding: "9px 14px",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700,
              cursor: report?.etat === "encours" ? "default" : "pointer", opacity: report?.etat === "encours" ? 0.6 : 1,
            }}>
              <Icon as={Hammer} size={13}/>
              Appliquer à tous les chantiers
            </button>
            <button onClick={() => setShowNew(true)} style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: acc.accent, color: acc.onAccent, border: "none",
              borderRadius: RADIUS.md, padding: "9px 16px",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800, cursor: "pointer",
            }}>
              <Icon as={Plus} size={14}/>
              Nouvel ouvrage
            </button>
            <button onClick={() => setShowNewCat(true)} style={{
              display: "inline-flex", alignItems: "center", gap: 6,
              background: T.surface, color: T.textSub, border: `1px solid ${T.border}`,
              borderRadius: RADIUS.md, padding: "9px 14px",
              fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, cursor: "pointer",
            }}>
              <Icon as={FolderPlus} size={13}/>
              Catégorie
            </button>
          </div>
        </div>

        {/* ── Valeurs par défaut (Réglages) / coût horaire chargé (marge) ──
            Le coefficient et le taux horaire se SAISISSENT sur chaque fiche :
            un référentiel vide n'empêche plus de chiffrer, il prive seulement
            les champs d'une valeur proposée par défaut. ── */}
        {!loading && (!diagTaux.ok || !diagCoef.ok || coutHoraire == null || schemaPrixManquant) && (
          <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 14 }}>
            {(!diagCoef.ok || !diagTaux.ok) && !schemaPrixManquant && (
              <div style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "10px 14px", borderRadius: RADIUS.md, background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", color: "#f5a623", fontSize: FONT.sm.size, fontWeight: 600 }}>
                <Icon as={AlertTriangle} size={14} style={{ marginTop: 2, flexShrink: 0 }}/>
                <div>
                  Aucune valeur par défaut à proposer pour {[!diagCoef.ok ? "le coefficient de vente" : null, !diagTaux.ok ? "le taux horaire de main-d'œuvre" : null].filter(Boolean).join(" ni pour ")}.
                  <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, fontWeight: 500, marginTop: 3 }}>
                    Réglages → Taux horaires : y définir un défaut ne fait que pré-remplir les champs. Sur chaque fiche, les deux valeurs se saisissent librement (prix matériaux = coût × coefficient, prix main-d'œuvre = cadence × taux horaire).
                  </div>
                </div>
              </div>
            )}
            {coutHoraire == null && (
              <div style={{ display: "flex", gap: 9, alignItems: "flex-start", padding: "10px 14px", borderRadius: RADIUS.md, background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", color: "#f5a623", fontSize: FONT.sm.size, fontWeight: 600 }}>
                <Icon as={AlertTriangle} size={14} style={{ marginTop: 2, flexShrink: 0 }}/>
                <div>
                  Coût horaire chargé de référence non configuré : les prix de vente sont calculés, mais la marge ne peut pas l'être.
                  <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, fontWeight: 500, marginTop: 3 }}>
                    Réglages → onglet Taux → « Taux horaire moyen (prévisionnel) » (€/h chargé) : sert au coût de main-d'œuvre (cadence × coût horaire), donc à la marge.
                  </div>
                </div>
              </div>
            )}
            {schemaPrixManquant && (
              <div style={{ display: "flex", gap: 9, alignItems: "center", padding: "9px 14px", borderRadius: RADIUS.md, background: "rgba(245,166,35,.12)", border: "1px solid rgba(245,166,35,.4)", color: "#f5a623", fontSize: FONT.xs.size + 1, fontWeight: 600 }}>
                <Icon as={AlertTriangle} size={13}/>
                Base non à jour : lancer la migration <code style={{ fontFamily: "monospace" }}>20260917090000_conditions_vente_valeurs_libres.sql</code> dans Supabase pour enregistrer le coefficient et le taux horaire saisis sur la fiche.
              </div>
            )}
          </div>
        )}

        {/* ── Stats ── */}
        {!loading && ouvrages.length > 0 && (
          <div style={{
            display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(160px,1fr))",
            gap: 10, marginBottom: 14,
          }}>
            {[
              { label: "Total ouvrages", value: stats.total,       icon: Hammer,     color: acc.accent },
              { label: "Catégories",     value: stats.categories,  icon: FolderOpen, color: "#5b9cf6" },
              { label: "Avec cadence",   value: stats.avecCadence, icon: Clock,      color: "#22c55e" },
              { label: "Sans cadence",   value: stats.sansCadence, icon: Box,        color: stats.sansCadence > 0 ? "#f5a623" : T.textMuted },
              { label: "Prix calculables", value: `${stats.prixCalculables}/${stats.total}`, icon: Euro, color: stats.prixCalculables === stats.total && stats.total > 0 ? "#22c55e" : "#e15a5a" },
              { label: "V2 prêts planning", value: `${stats.v2Planifiables}/${stats.v2Total}`, icon: Check, color: stats.v2Planifiables === stats.v2Total && stats.v2Total > 0 ? "#22c55e" : "#f5a623" },
            ].map((s, i) => (
              <div key={i} style={{
                background: T.surface, border: `1px solid ${T.border}`,
                borderRadius: RADIUS.lg, padding: "12px 14px",
                display: "flex", alignItems: "center", gap: 10,
              }}>
                <div style={{
                  width: 32, height: 32, borderRadius: RADIUS.md, flexShrink: 0,
                  background: s.color + "18", color: s.color,
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <Icon as={s.icon} size={16} strokeWidth={2}/>
                </div>
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: FONT.xl.size, fontWeight: 800, color: T.text, letterSpacing: -.5, lineHeight: 1 }}>{s.value}</div>
                  <div style={{ fontSize: FONT.xs.size, color: T.textMuted, marginTop: 3, fontWeight: 600, letterSpacing: .3 }}>{s.label}</div>
                </div>
              </div>
            ))}
          </div>
        )}

        {/* ── Recherche + filtres ── */}
        {!loading && ouvrages.length > 0 && (
          <div style={{
            background: T.surface, border: `1px solid ${T.border}`,
            borderRadius: RADIUS.lg, padding: "10px 12px", marginBottom: 16,
          }}>
            <div style={{ position: "relative", marginBottom: 10 }}>
              <Icon as={Search} size={13} color={T.textMuted}
                style={{ position: "absolute", left: 10, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}/>
              <input
                value={search} onChange={e => setSearch(e.target.value)}
                placeholder="Rechercher un ouvrage…"
                style={{
                  width: "100%", padding: "8px 10px 8px 30px",
                  borderRadius: RADIUS.md, border: `1px solid ${T.fieldBorder || T.border}`,
                  background: T.fieldBg || T.card, color: T.text,
                  fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none",
                }}/>
            </div>
            {/* Archives : désactivé par défaut. Le compte dit combien d'ouvrages
                sont actuellement masqués, pour qu'une liste courte ne passe
                jamais pour une bibliothèque complète. */}
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, cursor: "pointer",
                fontSize: FONT.xs.size + 1, fontWeight: 600, color: T.textSub }}>
                <input type="checkbox" checked={afficherArchives}
                  onChange={e => setAfficherArchives(e.target.checked)}
                  style={{ cursor: "pointer", accentColor: acc.accent }}/>
                <Icon as={Archive} size={11}/>
                {libelleFiltreArchivesV1(archives)}
              </label>
              {nbArchivesMasques > 0 && (
                <span style={{ fontSize: FONT.xs.size, color: T.textMuted, fontStyle: "italic" }}>
                  {nbArchivesMasques} ouvrage{nbArchivesMasques > 1 ? "s" : ""} archivé{nbArchivesMasques > 1 ? "s" : ""} masqué{nbArchivesMasques > 1 ? "s" : ""}
                </span>
              )}
            </div>
            {/* Liste des archives illisible : on le DIT, et on affiche tout.
                Mieux vaut montrer un ouvrage archivé que cacher un actif. */}
            {archives.disponible === false && archives.raison && (
              <div style={{ display: "flex", alignItems: "center", gap: 7, marginBottom: 10,
                padding: "7px 10px", borderRadius: RADIUS.md,
                background: "rgba(245,166,35,0.08)", border: "1px solid rgba(245,166,35,0.35)",
                fontSize: FONT.xs.size + 1, color: T.textSub }}>
                <Icon as={AlertTriangle} size={12} color="#f5a623"/>
                {MESSAGE_ARCHIVES_INDISPONIBLES}
              </div>
            )}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {uniqueCats.map(cat => {
                const count = cat === "Toutes" ? ouvrages.length : (catCounts[cat] || 0);
                const isActive = filterCat === cat;
                const isCustom = categoriesCustom.some(c => c.label === cat);
                return (
                  <div key={cat} style={{ display: "flex", alignItems: "center" }}>
                    <button onClick={() => setFilterCat(cat)} style={{
                      padding: "5px 12px", borderRadius: isCustom ? `${RADIUS.md}px 0 0 ${RADIUS.md}px` : RADIUS.md,
                      border: `1px solid ${isActive ? acc.accent : T.border}`, borderRight: isCustom ? "none" : undefined,
                      background: isActive ? `${acc.accent}22` : "transparent", color: isActive ? acc.accent : T.textMuted,
                      fontFamily: "inherit", fontSize: FONT.xs.size + 1, fontWeight: isActive ? 700 : 600, cursor: "pointer",
                      display: "flex", alignItems: "center", gap: 5,
                    }}>
                      {cat}
                      {count > 0 && <span style={{
                        background: isActive ? acc.accent : T.border,
                        color: isActive ? acc.onAccent : T.textMuted,
                        borderRadius: RADIUS.pill, padding: "1px 7px", fontSize: FONT.xs.size, fontWeight: 700,
                      }}>{count}</span>}
                    </button>
                    {isCustom && (
                      <button onClick={() => setCatToDelete(cat)} title="Supprimer cette catégorie"
                        style={{
                          display: "inline-flex", alignItems: "center", justifyContent: "center",
                          padding: "5px 8px", borderRadius: `0 ${RADIUS.md}px ${RADIUS.md}px 0`,
                          border: `1px solid ${T.border}`, borderLeft: "none",
                          background: "transparent", color: "#e15a5a", cursor: "pointer",
                        }}>
                        <Icon as={X} size={10}/>
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ── Notification ── */}
        {msg && (
          <div style={{
            display: "flex", alignItems: "center", gap: 8,
            padding: "10px 14px", borderRadius: RADIUS.md, marginBottom: 14,
            fontSize: FONT.sm.size, fontWeight: 600,
            background: msg.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(224,92,92,0.12)",
            color: msg.type === "ok" ? "#22c55e" : "#e15a5a",
            border: `1px solid ${msg.type === "ok" ? "rgba(34,197,94,0.3)" : "rgba(224,92,92,0.3)"}`,
          }}>
            <Icon as={msg.type === "ok" ? Check : AlertTriangle} size={14}/>
            {msg.text}
          </div>
        )}

        {/* ── Report sur les chantiers ── */}
        {report && <PanneauReport report={report} T={T} onFermer={() => setReport(null)} onReessayer={() => report.global ? lancerToutAppliquer() : lancerReport(report.ouvrage)}/>}

        {/* ── Form nouvelle catégorie ── */}
        {showNewCat && (
          <div style={{
            background: T.surface, border: `1px solid ${T.border}`,
            borderRadius: RADIUS.xl, padding: "18px 22px", marginBottom: 18,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Icon as={FolderPlus} size={14} color={acc.accent}/>
              <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, color: T.text }}>Créer une catégorie</div>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <input value={newCatLabel} onChange={e => setNewCatLabel(e.target.value)} autoFocus
                placeholder="Nom de la catégorie"
                style={{ flex: 2, minWidth: 200, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.fieldBorder || T.border}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none" }}/>
              <input value={newCatId} onChange={e => setNewCatId(e.target.value)}
                placeholder="Préfixe identifiant (optionnel)"
                style={{ flex: 1, minWidth: 160, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.fieldBorder || T.border}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none" }}/>
              <button onClick={creerCategorie} disabled={!newCatLabel.trim()} style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "9px 18px", borderRadius: RADIUS.md, border: "none",
                background: newCatLabel.trim() ? acc.accent : T.border, color: acc.onAccent,
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                cursor: newCatLabel.trim() ? "pointer" : "default", opacity: newCatLabel.trim() ? 1 : .6,
              }}>
                <Icon as={Check} size={13}/>
                Créer
              </button>
              <button onClick={() => setShowNewCat(false)} style={{
                padding: "9px 14px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
                background: "transparent", color: T.textMuted,
                fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
              }}>Annuler</button>
            </div>
          </div>
        )}

        {/* ── Form nouvel ouvrage ── */}
        {showNew && (
          <div style={{
            background: T.surface, border: `1px solid ${acc.accent}`,
            borderRadius: RADIUS.xl, padding: "18px 22px", marginBottom: 18,
          }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
              <Icon as={Hammer} size={14} color={acc.accent}/>
              <div style={{ fontSize: FONT.sm.size + 1, fontWeight: 700, color: T.text }}>Créer un nouvel ouvrage</div>
            </div>
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
              <input value={newLibelle} onChange={e => setNewLibelle(e.target.value)} autoFocus
                placeholder="Nom de l'ouvrage"
                style={{ flex: 2, minWidth: 200, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.fieldBorder || T.border}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none" }}/>
              <select value={newCatPrefix} onChange={e => setNewCatPrefix(e.target.value)}
                style={{ flex: 1, minWidth: 140, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.fieldBorder || T.border}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none", cursor: "pointer" }}>
                {categories.map(c => <option key={c.label} value={c.ids[0]}>{c.label}</option>)}
                <option value="autre">Autre</option>
              </select>
              <input value={newUnite} onChange={e => setNewUnite(e.target.value)} placeholder="Unité"
                style={{ width: 80, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${T.fieldBorder || T.border}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, outline: "none", textAlign: "center" }}/>
              <InputNombre valeur={newTaux ?? ""} onValeur={setNewTaux} min="0.01" step="0.5"
                placeholder="Taux horaire € HT/h"
                title="Taux horaire de main-d'œuvre (obligatoire) — pré-rempli avec la valeur par défaut des Réglages, modifiable librement"
                style={{ flex: 1, minWidth: 170, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${newTaux > 0 ? (T.fieldBorder || T.border) : "rgba(225,90,90,.6)"}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, outline: "none", textAlign: "center" }}/>
              <InputNombre valeur={newCoef ?? ""} onValeur={setNewCoef} min="0.0001" step="0.01"
                placeholder="Coefficient ×"
                title="Coefficient de vente (obligatoire) — pré-rempli avec la valeur par défaut des Réglages, modifiable librement"
                style={{ flex: 1, minWidth: 150, padding: "9px 12px", borderRadius: RADIUS.md,
                  border: `1px solid ${newCoef > 0 ? (T.fieldBorder || T.border) : "rgba(225,90,90,.6)"}`, background: T.fieldBg || T.card,
                  color: T.text, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700, outline: "none", textAlign: "center" }}/>
              <button onClick={creerOuvrage} disabled={!newLibelle.trim() || !(newTaux > 0) || !(newCoef > 0)} style={{
                display: "inline-flex", alignItems: "center", gap: 5,
                padding: "9px 18px", borderRadius: RADIUS.md, border: "none",
                background: newLibelle.trim() && newTaux > 0 && newCoef > 0 ? acc.accent : T.border, color: acc.onAccent,
                fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                cursor: newLibelle.trim() && newTaux > 0 && newCoef > 0 ? "pointer" : "default", opacity: newLibelle.trim() && newTaux > 0 && newCoef > 0 ? 1 : .6,
              }}>
                <Icon as={Check} size={13}/>
                Créer
              </button>
              <button onClick={() => setShowNew(false)} style={{
                padding: "9px 14px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
                background: "transparent", color: T.textMuted,
                fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer",
              }}>Annuler</button>
            </div>
          </div>
        )}

        {/* ── Modale confirmation suppression ouvrage ── */}
        {toDelete && (
          <div className="fenetre-mobile-fond" onClick={() => !deleting && annulerSuppressionOuvrage()} style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 500,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)",
          }}>
            <div className="fenetre-mobile" onClick={e => e.stopPropagation()} style={{
              background: T.modal, borderRadius: RADIUS.xl, padding: 24,
              width: "100%", maxWidth: 420, border: `1px solid ${T.border}`,
              boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
            }}>
              {/* QUATRE états, jamais confondus :
                  1. comptage en cours  -> on attend, rien n'est proposé ;
                  2. usage indéterminé  -> suppression REFUSÉE (dans le doute) ;
                  3. ouvrage utilisé    -> suppression REFUSÉE, avec la liste
                                          des chantiers concernés ;
                  4. ouvrage inutilisé  -> confirmation d'origine, inchangée. */}
              {(() => {
                const enCours = usageToDelete === null;
                const autorisee = suppressionAutoriseeV1(usageToDelete);
                const indetermine = !enCours && usageToDelete.determine === false;
                const bloqueParUsage = !enCours && usageToDelete.determine === true && usageToDelete.nOuvrages > 0;
                return (<>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: RADIUS.md, flexShrink: 0,
                      background: autorisee ? "rgba(224,92,92,0.12)" : "rgba(245,166,35,0.12)",
                      color: autorisee ? "#e15a5a" : "#f5a623",
                      display: "flex", alignItems: "center", justifyContent: "center",
                    }}>
                      <Icon as={AlertTriangle} size={20} strokeWidth={2}/>
                    </div>
                    <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>
                      {enCours ? "Vérification en cours…"
                        : autorisee ? <>Supprimer cet ouvrage&nbsp;?</>
                        : "Suppression impossible"}
                    </div>
                  </div>

                  <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 20 }}>
                    {enCours && <>Recherche des chantiers qui utilisent <strong style={{ color: T.text }}>« {toDelete.libelle} »</strong>…</>}

                    {indetermine && (<>
                      Impossible de vérifier si <strong style={{ color: T.text }}>« {toDelete.libelle} »</strong> est utilisé
                      sur des chantiers ({usageToDelete.raison}).
                      <br/><span style={{ color: T.textMuted, fontSize: FONT.xs.size + 1 }}>
                        Rien n'a été supprimé. Rechargez la page et réessayez : tant que cette
                        vérification ne répond pas, la suppression reste bloquée.
                      </span>
                    </>)}

                    {bloqueParUsage && (<>
                      {messageUsageBloquantV1(usageToDelete)}
                      {/* Sans une alternative concrète, l'utilisateur contourne
                          le blocage en recréant l'ouvrage — ce qui recrée
                          exactement le problème qu'on vient de colmater. */}
                      <div style={{ marginTop: 10, fontSize: FONT.xs.size + 1, color: T.textSub }}>
                        {messageVoiesAlternativesV1()}
                      </div>
                      <div style={{ marginTop: 12, padding: "10px 12px", background: T.card,
                        border: `1px solid ${T.border}`, borderRadius: RADIUS.md }}>
                        <div style={{ fontSize: FONT.xs.size, fontWeight: 800, color: T.textMuted,
                          textTransform: "uppercase", letterSpacing: 1, marginBottom: 6 }}>
                          Chantiers concernés
                        </div>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          {usageToDelete.chantiers.map((nom, i) => (
                            <span key={i} style={{ fontSize: FONT.xs.size + 1, fontWeight: 600,
                              color: T.text, background: T.surface, border: `1px solid ${T.border}`,
                              padding: "3px 9px", borderRadius: RADIUS.pill }}>{nom}</span>
                          ))}
                        </div>
                      </div>
                    </>)}

                    {autorisee && (<>
                      L'ouvrage <strong style={{ color: T.text }}>« {toDelete.libelle} »</strong> et toutes ses sous-tâches seront définitivement supprimés.
                      <br/><span style={{ color: T.textMuted, fontSize: FONT.xs.size + 1 }}>
                        Aucun chantier ne l'utilise : aucun historique ne sera perdu. Cette action est irréversible.
                      </span>
                    </>)}
                  </div>

                  <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                    <button onClick={annulerSuppressionOuvrage} disabled={deleting}
                      style={{ background: "transparent", border: `1px solid ${T.border}`,
                        borderRadius: RADIUS.md, padding: "9px 18px", color: T.textSub,
                        fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer", opacity: deleting ? .5 : 1 }}>
                      {autorisee ? "Annuler" : "Fermer"}
                    </button>
                    {/* Le bouton de suppression n'existe QUE si l'usage est
                        déterminé et nul. Ni pendant le comptage, ni sur une
                        vérification qui n'a pas abouti. */}
                    {autorisee && (
                      <button onClick={confirmSupprimerOuvrage} disabled={deleting}
                        style={{ display: "inline-flex", alignItems: "center", gap: 6,
                          background: "#e15a5a", color: "#fff", border: "none",
                          borderRadius: RADIUS.md, padding: "9px 18px",
                          fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                          cursor: "pointer", opacity: deleting ? .6 : 1 }}>
                        <Icon as={Trash2} size={13}/>
                        {deleting ? "Suppression…" : "Supprimer"}
                      </button>
                    )}
                  </div>
                </>);
              })()}
            </div>
          </div>
        )}

        {/* ── Modale confirmation suppression catégorie ── */}
        {catToDelete && (
          <div className="fenetre-mobile-fond" onClick={() => !deleting && setCatToDelete(null)} style={{
            position: "fixed", inset: 0, background: "rgba(0,0,0,0.75)", zIndex: 500,
            display: "flex", alignItems: "center", justifyContent: "center", padding: 16, backdropFilter: "blur(4px)",
          }}>
            <div className="fenetre-mobile" onClick={e => e.stopPropagation()} style={{
              background: T.modal, borderRadius: RADIUS.xl, padding: 24,
              width: "100%", maxWidth: 460, border: `1px solid ${T.border}`,
              boxShadow: "0 24px 60px rgba(0,0,0,0.5)",
            }}>
              <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14 }}>
                <div style={{
                  width: 40, height: 40, borderRadius: RADIUS.md, flexShrink: 0,
                  background: "rgba(245,166,35,0.12)", color: "#f5a623",
                  display: "flex", alignItems: "center", justifyContent: "center",
                }}>
                  <Icon as={AlertTriangle} size={20} strokeWidth={2}/>
                </div>
                <div style={{ fontSize: FONT.lg.size, fontWeight: 800, color: T.text }}>Supprimer cette catégorie&nbsp;?</div>
              </div>
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.6, marginBottom: 20 }}>
                La catégorie <strong style={{ color: T.text }}>« {catToDelete} »</strong> sera supprimée.
                {(() => {
                  const cat = categoriesCustom.find(c => c.label === catToDelete);
                  if (!cat) return null;
                  const affected = ouvrages.filter(o => cat.ids.some(k => o.identifiant?.startsWith(k))).length;
                  return affected > 0
                    ? <><br/><span style={{ color: "#f5a623", fontWeight: 600 }}>{affected} ouvrage{affected > 1 ? "s" : ""}</span> sera{affected > 1 ? "ont" : ""} déplacé{affected > 1 ? "s" : ""} dans <em>Autre</em>.</>
                    : null;
                })()}
              </div>
              <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                <button onClick={() => setCatToDelete(null)} disabled={deleting}
                  style={{ background: "transparent", border: `1px solid ${T.border}`,
                    borderRadius: RADIUS.md, padding: "9px 18px", color: T.textSub,
                    fontFamily: "inherit", fontSize: FONT.sm.size, cursor: "pointer", opacity: deleting ? .5 : 1 }}>
                  Annuler
                </button>
                <button onClick={confirmSupprimerCategorie} disabled={deleting}
                  style={{ display: "inline-flex", alignItems: "center", gap: 6,
                    background: "#e15a5a", color: "#fff", border: "none",
                    borderRadius: RADIUS.md, padding: "9px 18px",
                    fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 800,
                    cursor: "pointer", opacity: deleting ? .6 : 1 }}>
                  <Icon as={Trash2} size={13}/>
                  {deleting ? "Suppression…" : "Supprimer"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── Liste ── */}
        {loading
          ? <div style={{ color: T.textMuted, textAlign: "center", padding: 60, fontSize: FONT.sm.size }}>Chargement…</div>
          : lectureEchouee
            ? (
              /* Une lecture en échec n'est PAS une bibliothèque vide. Le dire
                 explicitement, sinon « aucun ouvrage » se lit comme un résultat
                 alors que c'est une absence de réponse. */
              <div style={{
                background: "rgba(245,166,35,0.08)", border: "1px solid rgba(245,166,35,0.35)",
                borderRadius: RADIUS.xl, padding: "24px",
                textAlign: "center", color: T.textSub, fontSize: FONT.sm.size, lineHeight: 1.6,
              }}>
                <Icon as={AlertTriangle} size={20} color="#f5a623"/>
                <div style={{ fontWeight: 800, color: T.text, marginTop: 8, marginBottom: 6 }}>
                  La bibliothèque n'a pas pu être lue
                </div>
                0 ouvrage reçu. <strong style={{ color: T.text }}>Rien n'a été modifié.</strong>
                <br/>Rechargez la page ; si le problème persiste, vérifiez la connexion.
              </div>
            )
            : filtered.length === 0
            ? (
              <div style={{
                background: T.card, border: `1px dashed ${T.border}`,
                borderRadius: RADIUS.xl, padding: "32px 24px",
                textAlign: "center", color: T.textSub, fontSize: FONT.sm.size,
              }}>
                Aucun ouvrage ne correspond à ces filtres.
              </div>
            )
            : Object.entries(grouped).map(([cat, items]) => (
              <div key={cat} style={{ marginBottom: 24 }}>
                <div style={{
                  display: "inline-flex", alignItems: "center", gap: 8,
                  marginBottom: 10, paddingLeft: 2,
                }}>
                  <Icon as={FolderOpen} size={12} color={acc.accent}/>
                  <div style={{
                    fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 2.5,
                    textTransform: "uppercase", color: acc.accent,
                  }}>{cat}</div>
                  <div style={{
                    fontSize: FONT.xs.size, color: T.textMuted, fontWeight: 600,
                    background: T.card, borderRadius: RADIUS.pill, padding: "1px 8px",
                  }}>{items.length}</div>
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {items.map(ouvrage => (
                    <div key={ouvrage.id} id={`biblio-ouvrage-${ouvrage.id}`} style={{ scrollMarginTop: 16 }}>
                    <OuvrageCard
                      ouvrage={ouvrage}
                      prix={prixDe(ouvrage)}
                      categorie={getCat(ouvrage.identifiant)}
                      isEdit={editId === ouvrage.id}
                      onToggleEdit={onToggleEdit}
                      onSave={onSaveStable}
                      onDelete={onDeleteStable}
                      onDuplicate={onDuplicateStable}
                      saving={saving}
                      setOuvrages={setOuvrages}
                      categories={categories}
                      changerCategorie={changerCategorieStable}
                      materiaux={materiaux}
                      groupesTypes={groupesTypes}
                      tauxHoraires={tauxHoraires}
                      coefficients={coefficients}
                      echantillon={echantillon ? (echantillon[ouvrage.id] || null) : null}
                      echantillonPret={echantillon !== null}
                      souventAjoutees={souventAjoutees ? (souventAjoutees.get(String(ouvrage.id)) || null) : null}
                      estArchive={estArchiveV1(archives, ouvrage.id)}
                      onArchiver={onArchiverStable}
                      archivageEnCours={archivageEnCours === ouvrage.id}
                      T={T} acc={acc}
                    />
                    </div>
                  ))}
                </div>
              </div>
            ))
        }
      </div>
    </div>
  );
}

export default PageBibliotheque;
