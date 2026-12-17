// Page de la journée de la Validation (refonte CR-5) : en-tête avec flèches
// et rappel des jours en retard, résumé, regroupement par chantier ou par
// ouvrier, filtre « écarts seulement », légende des couleurs, une ligne par
// compte rendu lisible sans l'ouvrir (17/12/2026 : avec TOUT son contenu —
// toutes les photos et une visionneuse, remarques générale et par tâche,
// quantités posées, matériel demandé ; contenuCompteRenduV1.mjs), encart des tâches déclarées
// différemment par plusieurs ouvriers (avancement retenu appliqué à tous),
// encart des comptes rendus attendus mais non envoyés.
//
// Présentation seulement : la validation elle-même (garde-fou des heures,
// pointages, journal d'avancement) reste celle de Validation.jsx.
//
// Présentation (demande de François du 05/12/2026) : même langage que Banque,
// Rapprochement factures et Bilan de semaine — bandeau MobileHero (date,
// jours en retard, chiffres de la journée), regroupement en pastilles,
// chantiers en cartes, comptes rendus validés repliés. Cases du bandeau :
// accueilValidation.mjs (mêmes valeurs, mêmes textes qu'avant).
import React, { useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, CheckCircle2, Building2, Users, Inbox, Filter, X } from "lucide-react";
import { Icon, InputNombre } from "../ui";
import { RADIUS, SEMANTIC } from "../constants";
import { MobileHero, MobileTabs, MobileSection, MobileCard, MobileEmptyState, HeroTuile, HERO } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { tuilesValidationJournee, resumeValidesJournee, pourcentageJournee, TONS_VALIDATION } from "./accueilValidation.js";
import {
  grouperRapports, etiquettesRapport, heuresDeclarees, manquantsDuChantier, tachesDeclareesDifferemment,
} from "./validationJourneeV1";
import { contenuCompteRendu, legendePhoto } from "./contenuCompteRenduV1";
import { EXPLICATION_PRODUCTION_JOUR, EXPLICATION_PRODUCTION_SEMAINE } from "./productionJourneeV1";

const ORANGE = "#f5a623";
const ROUGE = "#e05c5c";
const VERT = "#22c55e";

const fmtH = (h) => {
  const v = Math.round((parseFloat(h) || 0) * 100) / 100;
  return (Number.isInteger(v) ? String(v) : v.toFixed(2).replace(/0$/, "")).replace(".", ",");
};
const jourCourt = (iso) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" });
const decalerJour = (iso, n) => {
  const d = new Date(`${iso}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
};

export function couleurNiveau(niveau, T) {
  return niveau === "arbitrer" ? ROUGE : niveau === "ecarts" ? ORANGE : T.textSub;
}

function Badge({ classement, T }) {
  const c = couleurNiveau(classement?.niveau, T);
  return (
    <span style={{
      padding: "2px 9px", borderRadius: 999, fontSize: 11, fontWeight: 800, letterSpacing: .3,
      background: `${c}22`, color: c, border: `1px solid ${c}55`, whiteSpace: "nowrap",
    }}>{classement?.badge || "Comme prévu"}</span>
  );
}

const ETIQ = { termine: VERT, en_cours: "#4db8ff", bloque: ROUGE, non_faite: ORANGE, inconnu: "#888" };

function Etiquette({ e, T }) {
  const c = ETIQ[e.etat?.code] || "#888";
  return (
    <span style={{
      display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 8px", borderRadius: 6,
      background: T.widgetBg || T.bg, border: `1px solid ${T.border}`, fontSize: 12, color: T.text, maxWidth: 320,
    }}>
      <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{e.nom}</span>
      <span style={{ color: c, fontWeight: 700, whiteSpace: "nowrap" }}>· {e.etat?.texte}</span>
    </span>
  );
}

// Toutes les photos du compte rendu (fin de journée, générales, par tâche),
// sans limite : un clic ouvre la visionneuse.
function Photos({ photos, T, isMobile, onVoir }) {
  if (photos.length === 0) return null;
  const taille = isMobile ? 64 : 72;
  return (
    <div data-validation-photos style={{ display: "flex", flexDirection: "column", gap: 4 }}>
      <div style={{ fontSize: 11.5, fontWeight: 700, color: T.textSub, textTransform: "uppercase", letterSpacing: .4 }}>
        Photos ({photos.length})
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {photos.map((p, i) => (
          <button key={p.url} type="button" onClick={() => onVoir(i)} title={legendePhoto(p)} aria-label={`Agrandir : ${legendePhoto(p)}`} style={{
            position: "relative", width: taille, height: taille, padding: 0, borderRadius: 8, overflow: "hidden", cursor: "zoom-in",
            border: `1px solid ${T.border}`, background: T.bg, flexShrink: 0,
          }}>
            <img src={p.url} alt="" loading="lazy" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}/>
            {(p.apres || p.origine === "fin_journee") && (
              <span style={{ position: "absolute", left: 3, bottom: 3, padding: "0 4px", borderRadius: 4, fontSize: 9.5, fontWeight: 800,
                background: "rgba(0,0,0,0.65)", color: "#fff" }}>{p.apres ? "après" : "soir"}</span>
            )}
          </button>
        ))}
      </div>
    </div>
  );
}

// Visionneuse plein écran : photo en grand, légende, précédente / suivante
// (flèches du clavier aussi), Échap ou clic sur le fond pour fermer.
function Visionneuse({ photos, index, titre, onIndex, onFermer }) {
  const n = photos.length;
  const p = photos[index];
  useEffect(() => {
    const clavier = (e) => {
      if (e.key === "Escape") onFermer();
      else if (e.key === "ArrowRight" && n > 1) onIndex((index + 1) % n);
      else if (e.key === "ArrowLeft" && n > 1) onIndex((index - 1 + n) % n);
    };
    window.addEventListener("keydown", clavier);
    return () => window.removeEventListener("keydown", clavier);
  }, [index, n, onIndex, onFermer]);
  if (!p) return null;
  const fleche = { width: 46, height: 46, borderRadius: 999, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(0,0,0,0.5)", color: "#fff",
    display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 };
  return (
    <div data-validation-visionneuse role="dialog" aria-modal="true" aria-label="Photo du compte rendu" onClick={onFermer} style={{
      position: "fixed", inset: 0, zIndex: 2000, background: "rgba(0,0,0,0.9)", display: "flex", flexDirection: "column",
      alignItems: "center", justifyContent: "center", gap: 10, padding: 12,
    }}>
      <div onClick={e => e.stopPropagation()} style={{ display: "flex", alignItems: "center", gap: 10, color: "#fff", fontSize: 13, maxWidth: "100%", flexWrap: "wrap", justifyContent: "center" }}>
        <strong>{titre}</strong>
        <span style={{ opacity: .8 }}>{legendePhoto(p)} · {index + 1} / {n}</span>
        <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ color: "#fff", opacity: .8 }}>Ouvrir l'original</a>
        <button type="button" onClick={onFermer} aria-label="Fermer" style={{ ...fleche, width: 38, height: 38 }}><Icon as={X} size={18}/></button>
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 10, maxWidth: "100%", minHeight: 0, flex: 1 }}>
        {n > 1 && <button type="button" aria-label="Photo précédente" onClick={e => { e.stopPropagation(); onIndex((index - 1 + n) % n); }} style={fleche}><Icon as={ChevronLeft} size={22}/></button>}
        <img src={p.url} alt={legendePhoto(p)} onClick={e => e.stopPropagation()} style={{ maxWidth: "calc(100vw - 140px)", maxHeight: "calc(100vh - 90px)", objectFit: "contain", borderRadius: 8 }}/>
        {n > 1 && <button type="button" aria-label="Photo suivante" onClick={e => { e.stopPropagation(); onIndex((index + 1) % n); }} style={fleche}><Icon as={ChevronRight} size={22}/></button>}
      </div>
    </div>
  );
}

// Ce que l'ouvrier a écrit : remarque générale, remarques des tâches,
// matériel demandé. Mêmes textes que l'écran détaillé et l'e-mail.
function Ecrits({ contenu, T }) {
  const { remarque, notes, materiel, materielInconnu } = contenu;
  if (!remarque && notes.length === 0 && materiel.length === 0 && !materielInconnu) return null;
  const bloc = { fontSize: 12.5, color: T.text, lineHeight: 1.45 };
  return (
    <div data-validation-ecrits style={{ display: "flex", flexDirection: "column", gap: 4, padding: "8px 10px", borderRadius: 8,
      background: T.surface, border: `1px solid ${T.border}` }}>
      {remarque && (
        <div style={bloc}>
          <strong>💬 {remarque.libelle} :</strong> <span style={{ whiteSpace: "pre-wrap" }}>{remarque.texte}</span>
          {remarque.origine && (
            <details style={{ marginTop: 2 }}>
              <summary style={{ cursor: "pointer", color: T.textSub, fontSize: 12 }}>Voir le texte dicté d'origine</summary>
              <div style={{ whiteSpace: "pre-wrap", color: T.textSub, fontStyle: "italic" }}>{remarque.origine}</div>
            </details>
          )}
        </div>
      )}
      {notes.map((n, i) => (
        <div key={i} style={bloc}>
          <strong>{n.nom} :</strong>{" "}
          {[n.texte, n.quantite, n.depassement, n.photoApresManquante ? "photo « après » manquante" : null].filter(Boolean).join(" · ")}
        </div>
      ))}
      {materiel.length > 0 && (
        <div style={bloc}>
          <strong>📦 Matériel demandé :</strong>{" "}
          {materiel.map(m => `${m.quantite ? `${m.quantite}${m.unite ? ` ${m.unite}` : ""} × ` : ""}${m.article}${m.statut ? ` (${m.statut})` : ""}`).join(" · ")}
        </div>
      )}
      {materielInconnu && <div style={{ ...bloc, color: T.textSub, fontStyle: "italic" }}>📦 Demandes de matériel illisibles pour le moment.</div>}
    </div>
  );
}

// Argent produit ce jour-là sur le chantier du compte rendu (relevé du soir).
// Montant inconnu : dit en toutes lettres, jamais « 0 € ».
function Production({ p, T }) {
  const connu = p.montant != null;
  const partage = p.nbComptesRendus > 1 ? ` · chantier entier, ${p.nbComptesRendus} comptes rendus` : "";
  return (
    <span title={EXPLICATION_PRODUCTION_JOUR} style={{
      padding: "2px 9px", borderRadius: 999, fontSize: 11.5, fontWeight: 800, whiteSpace: "nowrap", cursor: "help",
      background: connu ? `${VERT}18` : "transparent", color: connu ? T.text : T.textSub,
      border: `1px ${connu ? "solid" : "dashed"} ${connu ? `${VERT}66` : T.border}`,
    }}>
      {connu ? `${p.texte} produits` : `Argent produit : ${p.texte}`}{partage}
    </span>
  );
}

// Une ligne par compte rendu, lisible sans l'ouvrir.
function LigneRapport({ r, classement, T, acc, mode, direct, validating, onOuvrir, onValiderDirect, production = null, isMobile = false, besoins = [], jourISO = null }) {
  const c = couleurNiveau(classement?.niveau, T);
  const etiquettes = etiquettesRapport(r);
  const contenu = useMemo(() => contenuCompteRendu(r, { besoins, jourISO }), [r, besoins, jourISO]);
  const [photoOuverte, setPhotoOuverte] = useState(null);
  const titre = `${r.ouvrier} · ${r.chantier_nom || r.chantier_id}`;
  return (
    <div data-validation-ligne style={{
      display: "grid", gridTemplateColumns: isMobile ? "minmax(0,1fr)" : "minmax(0,1fr) auto", gap: isMobile ? 10 : 12, alignItems: "start",
      padding: "12px 14px", borderRadius: 12, background: T.widgetBg || T.bg,
      border: `1px solid ${T.border}`, borderLeft: `4px solid ${c}`,
    }}>
      <div style={{ minWidth: 0, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <strong style={{ fontSize: 14, color: T.text }}>{mode === "ouvrier" ? (r.chantier_nom || r.chantier_id)
            : mode === "chantier" ? r.ouvrier : `${r.ouvrier} · ${r.chantier_nom || r.chantier_id}`}</strong>
          <Badge classement={classement} T={T}/>
          <span style={{ fontSize: 12, color: T.textSub }}>{fmtH(heuresDeclarees(r))} h</span>
          {r.statut === "valide" && <span style={{ fontSize: 11, color: VERT, fontWeight: 700 }}>Validé{r.valide_par ? ` par ${r.valide_par}` : ""}</span>}
          {production && <Production p={production} T={T}/>}
        </div>
        {etiquettes.length > 0 && (
          <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
            {etiquettes.map((e, i) => <Etiquette key={i} e={e} T={T}/>)}
          </div>
        )}
        {(classement?.ecarts || []).length > 0 && (
          <ul style={{ margin: 0, paddingLeft: 18, display: "flex", flexDirection: "column", gap: 2 }}>
            {classement.ecarts.map((e, i) => (
              <li key={i} style={{ fontSize: 12.5, color: e.niveau === "rouge" ? ROUGE : ORANGE }}>
                <span style={{ color: T.text }}>{e.texte}</span>
              </li>
            ))}
          </ul>
        )}
        <Ecrits contenu={contenu} T={T}/>
        <Photos photos={contenu.photos} T={T} isMobile={isMobile} onVoir={setPhotoOuverte}/>
      </div>
      {photoOuverte != null && (
        <Visionneuse photos={contenu.photos} index={photoOuverte} titre={titre} onIndex={setPhotoOuverte} onFermer={() => setPhotoOuverte(null)}/>
      )}
      <div style={{ display: "flex", flexDirection: isMobile ? "row" : "column", alignItems: isMobile ? "center" : "flex-end", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <div style={{ display: "flex", gap: 6, flex: isMobile ? 1 : undefined, justifyContent: "flex-end" }}>
          {direct && (
            <button onClick={() => onValiderDirect(r)} disabled={validating} style={{
              minHeight: isMobile ? 44 : 38, padding: "0 16px", borderRadius: 11, border: "none", background: `linear-gradient(135deg, ${acc.accent}, ${acc.accentDark || acc.accent})`, color: acc.onAccent || "#111",
              fontFamily: "inherit", fontSize: 13, fontWeight: 800, cursor: validating ? "wait" : "pointer", opacity: validating ? .6 : 1,
              boxShadow: `0 4px 12px ${acc.accent}44`,
            }}>Valider</button>
          )}
          <button onClick={() => onOuvrir(r.id)} style={{
            minHeight: isMobile ? 44 : 38, padding: "0 14px", borderRadius: 11, border: `1px solid ${direct || r.statut === "valide" ? T.border : acc.accent}`,
            background: direct || r.statut === "valide" ? T.surface : acc.bg10 || "transparent", color: direct || r.statut === "valide" ? T.text : (acc.accentDark || acc.accent),
            fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer",
          }}>{r.statut === "valide" ? "Ouvrir" : direct ? "Ouvrir" : "Ouvrir et valider"}</button>
        </div>
      </div>
    </div>
  );
}

// Tâche faite à plusieurs, déclarée différemment : montrée une seule fois.
function EncartPlusieurs({ t, retenu, T, acc, verrouille, onAppliquer, isMobile = false }) {
  const valeurInit = retenu ?? Math.max(...t.declarations.map(d => d.avancement ?? 0));
  const [v, setV] = useState(valeurInit);
  return (
    <div style={{
      padding: "10px 12px", borderRadius: RADIUS.md, border: `1px solid ${ORANGE}66`, background: `${ORANGE}12`,
      display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
    }}>
      <div style={{ flex: 1, minWidth: isMobile ? "100%" : 220 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: T.text }}>« {t.nom} » déclarée différemment</div>
        <div style={{ fontSize: 12.5, color: T.textSub }}>{t.phrase}</div>
      </div>
      <label style={{ fontSize: 12, color: T.textSub }}>Avancement retenu</label>
      <InputNombre min="0" max="100" entier valeur={v} vide={""} onValeur={n => setV(n === null ? "" : n)} disabled={verrouille}
        style={{ width: 64, padding: "5px 8px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`, background: T.inputBg || T.surface, color: T.text, textAlign: "right", ...(isMobile ? { minHeight: 40, fontSize: 16, width: 72 } : null) }}/>
      <span style={{ fontSize: 12, color: T.textSub }}>%</span>
      <button disabled={verrouille || v === ""} onClick={() => onAppliquer(t.tache_id, v)} style={{
        padding: "6px 12px", borderRadius: RADIUS.md, border: "none", background: acc.accent, color: "#111",
        fontFamily: "inherit", fontSize: 12.5, fontWeight: 800, cursor: "pointer", opacity: verrouille || v === "" ? .5 : 1,
        ...(isMobile ? { minHeight: 40 } : null),
      }}>{t.declarations.length > 2 ? `Appliquer aux ${t.declarations.length}` : "Appliquer aux deux"}</button>
      {retenu != null && <span style={{ fontSize: 12, color: VERT, fontWeight: 700 }}>Retenu : {retenu} %</span>}
    </div>
  );
}

function EncartManquant({ manquants, T }) {
  if (manquants.length === 0) return null;
  return (
    <div style={{
      padding: "10px 12px", borderRadius: RADIUS.md, border: `2px dashed ${ROUGE}88`, color: T.text, fontSize: 13,
    }}>
      <strong style={{ color: ROUGE }}>Compte rendu attendu, non envoyé :</strong>{" "}
      {manquants.map(m => m.ouvrier).join(", ")}.{" "}
      <span style={{ color: T.textSub }}>La journée de ce chantier reste « incomplète » dans le bilan tant qu'il manque.</span>
    </div>
  );
}

export default function ValidationJournee({
  T, acc, dateFilter, setDateFilter, titreDate, actionsEntete = null,
  rapports = [], besoins = [], classements = {}, attendus = [], resume, joursRetard = [],
  avancementParChantier = {}, productionJour = null, productionSemaine = null, sousTraitanceJour = null, arbitrages = {}, onAppliquerArbitrage,
  peutDirect = () => false, onValiderDirect, onOuvrir, validating = false, journeeCloturee = false,
}) {
  const isMobile = useIsMobile();
  const [mode, setMode] = useState("chantier");
  const [ecartsSeulement, setEcartsSeulement] = useState(false);

  const enAttente = rapports.filter(r => r.statut !== "valide");
  const visibles = enAttente.filter(r => !ecartsSeulement || (classements[r.id]?.niveau || "comme_prevu") !== "comme_prevu");
  const valides = rapports.filter(r => r.statut === "valide");
  // Chantiers à afficher : ceux des comptes rendus à valider, plus ceux qui
  // ont un compte rendu attendu manquant (même sans aucun compte rendu reçu).
  const groupes = useMemo(() => {
    const gs = grouperRapports(visibles, mode);
    if (mode !== "chantier") return gs;
    const vus = new Set(gs.map(g => g.cle));
    // Un seul bloc par chantier, quel que soit le nombre d'ouvriers manquants.
    attendus.forEach(a => {
      if (a.statut !== "manquant" || vus.has(String(a.chantier_id))) return;
      vus.add(String(a.chantier_id));
      gs.push({ cle: String(a.chantier_id), titre: a.chantier_nom || String(a.chantier_id), rapports: [] });
    });
    return gs.sort((a, b) => a.titre.localeCompare(b.titre, "fr"));
  }, [visibles, mode, attendus]);

  const pct = pourcentageJournee(resume);
  const tuiles = tuilesValidationJournee({ resume, productionJour, productionSemaine, sousTraitanceJour, nbValides: valides.length });
  const INFOS = { production_jour: EXPLICATION_PRODUCTION_JOUR, production_semaine: EXPLICATION_PRODUCTION_SEMAINE };
  const couleurTuile = (ton) => ({ [TONS_VALIDATION.ATTENTION]: "#fbbf24", [TONS_VALIDATION.ALERTE]: "#f87171", [TONS_VALIDATION.OK]: "#4ade80" }[ton] || "#fff");
  // Téléphone : flèches de date et boutons d'au moins 40 px (doigt).
  const boutonHero = { width: isMobile ? 42 : 38, height: isMobile ? 42 : 38, borderRadius: 11, border: "1px solid rgba(255,255,255,0.18)", background: "rgba(255,255,255,0.08)", color: "#fff",
    display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", flexShrink: 0 };

  // ── Bandeau : date, jours en retard, chiffres de la journée ──
  const hero = (
    <MobileHero accent={acc.accent} eyebrow={<span style={{ textTransform: "none" }}>Comptes rendus des ouvriers · validation du conducteur</span>}
      title="Validation fin de journée" right={!isMobile && actionsEntete ? <div style={{ display: "flex", gap: 8 }}>{actionsEntete}</div> : null}>
      <div data-validation-date style={{ marginTop: 14, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => setDateFilter(decalerJour(dateFilter, -1))} title="Jour précédent" aria-label="Jour précédent" style={boutonHero}><Icon as={ChevronLeft} size={18}/></button>
        <div style={{ fontSize: isMobile ? 16 : 18, fontWeight: 800, color: "#fff", textTransform: "capitalize", minWidth: 0 }}>{titreDate}</div>
        <button onClick={() => setDateFilter(decalerJour(dateFilter, 1))} title="Jour suivant" aria-label="Jour suivant" style={boutonHero}><Icon as={ChevronRight} size={18}/></button>
        <input type="date" value={dateFilter} onChange={e => e.target.value && setDateFilter(e.target.value)} aria-label="Choisir une date" style={{
          height: isMobile ? 42 : 38, padding: "0 10px", borderRadius: 11, border: "1px solid rgba(255,255,255,0.22)", background: "rgba(255,255,255,0.08)",
          color: "#fff", fontSize: 13, fontFamily: "inherit", colorScheme: "dark",
        }}/>
      </div>
      {joursRetard.length > 0 && (
        <div data-validation-retard style={{ marginTop: 10, display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12.5, color: HERO.sous }}>
          Encore à valider :
          {joursRetard.map(j => (
            <button key={j.date} onClick={() => setDateFilter(j.date)} style={{
              minHeight: isMobile ? 40 : 32, padding: "0 11px", borderRadius: 999, border: "1px solid rgba(251,191,36,0.55)", background: "rgba(251,191,36,0.14)", color: "#fff",
              fontFamily: "inherit", fontSize: 12, fontWeight: 700, cursor: "pointer", textTransform: "capitalize",
            }}>{jourCourt(j.date)} · {j.nb} compte{j.nb > 1 ? "s" : ""} rendu{j.nb > 1 ? "s" : ""}</button>
          ))}
        </div>
      )}
      {tuiles.length > 0 && (
        <div data-validation-chiffres style={{ marginTop: 14, display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
          {tuiles.map(t => (
            <HeroTuile key={t.cle} data-validation-tuile={t.cle} title={t.info || INFOS[t.cle]} libelle={t.libelle} valeur={t.valeur}
              couleurValeur={couleurTuile(t.ton)} valeurStyle={{ whiteSpace: "nowrap" }} sous={t.sous || null}/>
          ))}
        </div>
      )}
      {pct != null && (
        <div style={{ marginTop: 14 }}>
          <div style={{ height: 8, borderRadius: 999, background: "rgba(255,255,255,0.14)", overflow: "hidden" }}>
            <div style={{ width: `${pct}%`, height: "100%", background: `linear-gradient(90deg, ${acc.accent}, ${acc.accentLight || acc.accent})`, borderRadius: 999 }}/>
          </div>
          <div style={{ fontSize: 12.5, color: HERO.sous, marginTop: 5 }}>Journée validée à {pct} % (comptes rendus reçus ou attendus)</div>
        </div>
      )}
      {isMobile && actionsEntete && <div style={{ marginTop: 14, display: "flex", gap: 8 }}>{actionsEntete}</div>}
    </MobileHero>
  );

  // ── Regroupement (pastilles), filtre, légende ──
  const nbChantiers = new Set(enAttente.map(r => String(r.chantier_id))).size;
  const nbOuvriers = new Set(enAttente.map(r => r.ouvrier)).size;
  const barreOutils = (
    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <MobileTabs T={T} accent={acc.accent} onAccent={acc.onAccent || "#111"} value={mode} onChange={setMode}
          tabs={[{ id: "chantier", label: "Par chantier", icon: Building2, count: nbChantiers }, { id: "ouvrier", label: "Par ouvrier", icon: Users, count: nbOuvriers }]}/>
        <button type="button" aria-pressed={ecartsSeulement} data-validation-ecarts onClick={() => setEcartsSeulement(v => !v)} style={{
          display: "inline-flex", alignItems: "center", gap: 6, minHeight: isMobile ? 40 : 38, padding: "0 13px", borderRadius: 999, fontFamily: "inherit",
          fontSize: 13, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap",
          background: ecartsSeulement ? acc.bg10 : T.surface, color: ecartsSeulement ? (acc.accentDark || acc.accent) : T.textSub,
          border: `1px solid ${ecartsSeulement ? acc.accent : T.border}`,
        }}><Icon as={Filter} size={14}/> Écarts seulement{resume ? <span style={{ fontSize: 11.5, fontWeight: 800, opacity: 0.85 }}>· {resume.dontEcarts}</span> : null}</button>
      </div>
      <div style={{ display: "flex", gap: 12, fontSize: 12, color: T.textSub, flexWrap: "wrap" }}>
        <span><Pastille c={T.textSub}/> comme prévu</span>
        <span><Pastille c={ORANGE}/> écarts à regarder</span>
        <span><Pastille c={ROUGE}/> à arbitrer (bloqué, hors devis, tâche créée, compte rendu manquant)</span>
      </div>
    </div>
  );

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {hero}
      {barreOutils}

      {/* Groupes */}
      {groupes.length === 0 && (
        <MobileCard T={T} style={{ border: `1px dashed ${T.border}` }}>
          <MobileEmptyState T={T} icon={rapports.length === 0 && attendus.length === 0 ? Inbox : CheckCircle2}
            title={rapports.length === 0 && attendus.length === 0 ? "Aucun compte rendu pour cette date."
              : ecartsSeulement && enAttente.length > 0 ? "Aucun compte rendu avec écart à valider."
              : "Tous les comptes rendus reçus sont validés."}/>
        </MobileCard>
      )}
      {groupes.map(g => {
        const manquants = mode === "chantier" ? manquantsDuChantier(attendus, g.cle) : [];
        const tousDuChantier = mode === "chantier" ? rapports.filter(r => String(r.chantier_id) === g.cle) : [];
        const plusieurs = mode === "chantier" ? tachesDeclareesDifferemment(tousDuChantier) : [];
        const heures = g.rapports.reduce((s, r) => s + heuresDeclarees(r), 0);
        const av = mode === "chantier" ? avancementParChantier[g.cle] : null;
        const pire = g.rapports.some(r => classements[r.id]?.niveau === "arbitrer") || manquants.length > 0 ? ROUGE
          : g.rapports.some(r => classements[r.id]?.niveau === "ecarts") ? ORANGE : acc.accent;
        return (
          <MobileCard key={g.cle} T={T} accent={pire} style={{ padding: isMobile ? 12 : 16 }}>
            <section data-validation-groupe style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <div style={{ width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: acc.bg20 || `${acc.accent}33`, color: acc.accentDark || acc.accent,
                  display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={mode === "chantier" ? Building2 : Users} size={17}/></div>
                <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800, letterSpacing: -0.2, color: T.text }}>{g.titre}</h3>
                <span style={{ fontSize: 12, fontWeight: 700, color: T.textSub, background: T.card || T.bg, padding: "4px 10px", borderRadius: 999 }}>
                  {g.rapports.length} compte{g.rapports.length > 1 ? "s" : ""} rendu{g.rapports.length > 1 ? "s" : ""} à valider · {fmtH(heures)} h
                  {av != null ? ` · avancement ${av} %` : ""}
                </span>
              </div>
              {plusieurs.map(t => (
                <EncartPlusieurs key={t.tache_id} t={t} T={T} acc={acc} verrouille={journeeCloturee} isMobile={isMobile}
                  retenu={arbitrages[g.cle]?.[t.tache_id] ?? null}
                  onAppliquer={(tacheId, v) => onAppliquerArbitrage(g.cle, tacheId, v)}/>
              ))}
              <EncartManquant manquants={manquants} T={T}/>
              {g.rapports.map(r => (
                <LigneRapport key={r.id} r={r} classement={classements[r.id]} T={T} acc={acc} mode={mode} isMobile={isMobile} besoins={besoins} jourISO={dateFilter}
                  direct={peutDirect(r)} validating={validating} onOuvrir={onOuvrir} onValiderDirect={onValiderDirect}/>
              ))}
            </section>
          </MobileCard>
        );
      })}

      {/* Comptes rendus déjà validés, repliés en bas */}
      {valides.length > 0 && (
        <div data-validation-valides>
          <MobileSection T={T} title="Comptes rendus validés" icon={CheckCircle2} accent={SEMANTIC.success.color}
            summary={resumeValidesJournee(valides.length, productionJour)} summaryTone={SEMANTIC.success.color}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {valides.map(r => (
                <LigneRapport key={r.id} r={r} classement={classements[r.id]} T={T} acc={acc} mode="ouvrier_et_chantier" isMobile={isMobile} besoins={besoins} jourISO={dateFilter}
                  direct={false} validating={validating} onOuvrir={onOuvrir} onValiderDirect={onValiderDirect}
                  production={productionJour == null ? null
                    : productionJour.erreur ? { montant: null, texte: "relevés illisibles", nbComptesRendus: 1 }
                    : productionJour.parChantier[String(r.chantier_id)] || null}/>
              ))}
            </div>
          </MobileSection>
        </div>
      )}
    </div>
  );
}

function Pastille({ c }) {
  return <span style={{ display: "inline-block", width: 9, height: 9, borderRadius: 999, background: c, marginRight: 4, verticalAlign: "middle" }}/>;
}
