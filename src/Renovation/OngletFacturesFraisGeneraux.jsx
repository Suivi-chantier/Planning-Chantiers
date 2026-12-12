// Factures de FRAIS GÉNÉRAUX dans la page « Rapprochement factures »
// (projet banque-et-factures, tâche 6) : liste filtrable (mois, catégorie,
// fournisseur) et écran de saisie après lecture automatique. Pas de BL, pas
// de chantier : une facture de frais généraux n'entre jamais dans un coût
// chantier. Calculs : facturesFraisGeneraux.mjs ; lectures / écritures :
// facturesFraisGenerauxDonnees.js.
import React, { useEffect, useMemo, useState } from "react";
import {
  CATEGORIES_FG, libelleCategorieFg, libelleStatutFg, STATUT_FG,
  filtrerFacturesFg, regrouperFacturesFg, moisDisponiblesFg, controlerFactureFg,
} from "./facturesFraisGeneraux.js";
import { validerFactureFraisGeneraux, changerCategorieFraisGeneraux, liensFichiersFacture } from "./facturesFraisGenerauxDonnees";
import { normTva } from "../fournisseursNoms.js";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { Loader2, Check, X, AlertTriangle, ChevronDown, Plus, CheckCircle2, FileText, Building2, RefreshCw, Inbox, Search } from "lucide-react";
import { MentionPaiement } from "./PaiementsBanque.jsx";
import { CARD_SHADOW } from "../mobileUI";
import { useIsMobile } from "../hooks";
import { filtrerFgParStatut, trancherGroupes, TAILLE_TRANCHE } from "./accueilRapprochement.js";
import BoutonAfficherSuivants from "./BoutonAfficherSuivants.jsx";

const MOIS_FR = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export function libelleMoisFg(m) {
  if (!m || m === "sans_date") return "Sans date";
  const [a, mm] = m.split("-");
  return `${MOIS_FR[Number(mm) - 1] || mm} ${a}`;
}
const eur = (n) => (n == null || n === "" || !Number.isFinite(Number(n)) ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR") : "—");

function styles(T, acc) {
  return {
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: SPACING.lg, marginBottom: SPACING.md, boxShadow: CARD_SHADOW },
    input: { width: "100%", boxSizing: "border-box", padding: "10px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 15, fontFamily: "inherit", outline: "none" },
    label: { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 },
    btnPrimary: (disabled) => ({
      width: "100%", padding: "14px", border: "none", borderRadius: RADIUS.md,
      background: disabled ? T.border : acc.accent, color: disabled ? T.textSub : acc.onAccent,
      fontSize: 16, fontWeight: 800, cursor: disabled ? "not-allowed" : "pointer",
      fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    }),
    btnSecondaire: (disabled) => ({
      width: "100%", padding: "12px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
      background: "transparent", color: T.text, fontFamily: "inherit", fontWeight: 600, fontSize: 14,
      cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 6,
    }),
    badge: (sem) => ({ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap", flexShrink: 0 }),
  };
}

const semStatut = (statut) => (statut === STATUT_FG.validee ? SEMANTIC.success : statut === STATUT_FG.enregistree ? SEMANTIC.info : SEMANTIC.warning);

function Selecteur({ value, onChange, children, style, T }) {
  return (
    <div style={{ position: "relative" }}>
      <select value={value} onChange={(e) => onChange(e.target.value)}
        style={{ ...style, appearance: "none", WebkitAppearance: "none", MozAppearance: "none", paddingRight: 36, cursor: "pointer" }}>
        {children}
      </select>
      <Icon as={ChevronDown} size={18} color={T.textSub} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
    </div>
  );
}

// ════════════ LISTE (onglet « Frais généraux » de l'accueil) ════════════
// Présentation (04/12/2026, modèle « Scanner un document ») : tableau sur
// ordinateur, cartes compactes sur téléphone ; filtres mois / catégorie /
// fournisseur / statut. Mêmes données, mêmes regroupements et totaux
// (regrouperFacturesFg). `filtreStatut` : piloté par la page (case
// « Frais généraux à valider » du bandeau).
export function ListeFacturesFraisGeneraux({ T, acc, factures, chargement, erreur, onNouvelle, onRecharger, paiements = null, filtreStatut = "", onFiltreStatut = null }) {
  const s = styles(T, acc);
  const isMobile = useIsMobile();
  const [filtres, setFiltres] = useState({ mois: "", categorie: "", fournisseurId: "" });
  const [detail, setDetail] = useState(null);
  const mois = useMemo(() => moisDisponiblesFg(factures), [factures]);
  const fournisseursListe = useMemo(() => {
    const m = new Map();
    (factures || []).forEach((f) => { if (f.fournisseur_id && !m.has(f.fournisseur_id)) m.set(f.fournisseur_id, f.fournisseur_nom || "Fournisseur ?"); });
    return [...m.entries()].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [factures]);
  const filtrees = filtrerFacturesFg(filtrerFgParStatut(factures, filtreStatut), filtres);
  // Totaux (bandeau, mois) sur TOUTES les factures filtrées ; affichage par tranches.
  const { groupes: groupesComplets, totalHt, sansMontant, nombre } = regrouperFacturesFg(filtrees);
  const [nbAffiches, setNbAffiches] = useState(TAILLE_TRANCHE);
  useEffect(() => { setNbAffiches(TAILLE_TRANCHE); }, [filtres.mois, filtres.categorie, filtres.fournisseurId, filtreStatut]);
  const tranche = trancherGroupes(groupesComplets, nbAffiches, "factures");
  const groupes = tranche.groupes;
  const filtre = filtres.mois || filtres.categorie || filtres.fournisseurId || filtreStatut;
  const effacer = () => { setFiltres({ mois: "", categorie: "", fournisseurId: "" }); onFiltreStatut?.(""); };
  const hauteur = isMobile ? 44 : 40;
  const champFiltre = { ...s.input, height: hauteur, padding: "0 12px", fontSize: isMobile ? 16 : 14, borderRadius: 12, background: T.surface, boxShadow: CARD_SHADOW };
  const boutonOutil = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: hauteur, padding: "0 14px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", boxShadow: CARD_SHADOW, whiteSpace: "nowrap" };
  const carteEtat = (contenu, sem, data) => (
    <div {...data} style={{ ...s.card, borderRadius: 16, textAlign: sem ? "left" : "center", padding: sem ? "16px 18px" : "32px 20px", color: T.textSub, ...(sem ? { borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, boxShadow: "none" } : {}) }}>{contenu}</div>
  );
  const paiementDe = (f) => <MentionPaiement T={T} paiements={paiements} type="facture" id={f.id} />;
  const badge = (f) => <span style={s.badge(semStatut(f.statut))}>{libelleStatutFg(f.statut)}</span>;
  const typeDe = (f) => (f.type_document === "ticket" ? "Ticket de caisse" : "Facture");
  const montantDe = (f) => (f.montant_ht != null ? `${eur(f.montant_ht)} HT` : <span style={{ color: SEMANTIC.warning.color, fontWeight: 600, fontStyle: "italic" }}>montant HT inconnu</span>);
  const enTeteMois = (g) => (
    <>
      <span style={{ textTransform: "capitalize" }}>{libelleMoisFg(g.mois)}</span>
      <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.nbLignes} facture{g.nbLignes > 1 ? "s" : ""} · {eur(g.totalHt)} HT</span>
      {g.coupe && <span style={{ color: T.textSub, fontWeight: 600, fontStyle: "italic" }}> · {g.factures.length} affichée{g.factures.length > 1 ? "s" : ""}, suite avec « Afficher les suivants »</span>}
    </>
  );
  const detailCategories = (g) => g.parCategorie.length > 0 && (
    <div style={{ fontSize: FONT.xs.size, color: T.textSub, fontWeight: 500, marginTop: 2 }}>
      {g.parCategorie.map((c) => `${c.libelle} ${eur(c.totalHt)}`).join(" · ")}
      {g.sansMontant > 0 ? ` · ${g.sansMontant} sans montant` : ""}
    </div>
  );
  const enTetes = ["Fournisseur · n°", "Catégorie", "Date", "Montant HT", "Paiement banque", "Statut"];

  return (
    <>
      <div style={{ display: "flex", gap: 10, alignItems: isMobile ? "stretch" : "center", flexDirection: isMobile ? "column" : "row", marginBottom: SPACING.md }}>
        <div style={{ flex: 1, fontSize: FONT.sm.size, color: T.textSub, lineHeight: 1.45 }}>
          Loyer, assurances, téléphone, carburant, logiciels… : factures de l'entreprise sans BL ni chantier.
          Elles n'entrent jamais dans le coût d'un chantier. Le total mensuel des frais généraux saisi dans les États financiers n'est pas modifié.
        </div>
        <button onClick={onNouvelle} style={{ ...boutonOutil, background: acc.accent, color: acc.onAccent, border: "none", boxShadow: `0 5px 14px ${acc.accent}44` }}>
          <Icon as={Building2} size={17} strokeWidth={2.2} /> Nouvelle facture de frais généraux
        </button>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr 1fr" : "repeat(4, minmax(0, 1fr))", gap: 10, marginBottom: SPACING.sm }}>
        <div>
          <label style={s.label}>Mois</label>
          <Selecteur T={T} style={champFiltre} value={filtres.mois} onChange={(v) => setFiltres((f) => ({ ...f, mois: v }))}>
            <option value="">Tous les mois</option>
            {mois.map((m) => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Catégorie</label>
          <Selecteur T={T} style={champFiltre} value={filtres.categorie} onChange={(v) => setFiltres((f) => ({ ...f, categorie: v }))}>
            <option value="">Toutes</option>
            {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Fournisseur</label>
          <Selecteur T={T} style={champFiltre} value={filtres.fournisseurId} onChange={(v) => setFiltres((f) => ({ ...f, fournisseurId: v }))}>
            <option value="">Tous</option>
            {fournisseursListe.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Statut</label>
          <Selecteur T={T} style={champFiltre} value={filtreStatut} onChange={(v) => onFiltreStatut?.(v)}>
            <option value="">Tous</option>
            {[STATUT_FG.enregistree, STATUT_FG.validee].map((st) => <option key={st} value={st}>{libelleStatutFg(st)}</option>)}
          </Selecteur>
        </div>
      </div>
      {filtre && (
        <button onClick={effacer} style={{ minHeight: 36, padding: "0 4px", marginBottom: SPACING.sm, border: "none", background: "transparent", color: SEMANTIC.info.color, fontFamily: "inherit", fontSize: 13, fontWeight: 700, cursor: "pointer", textDecoration: "underline" }}>
          Effacer les filtres
        </button>
      )}

      {erreur ? carteEtat(
        <div role="alert">
          <div style={{ fontWeight: 800, color: SEMANTIC.danger.color, marginBottom: 4 }}>Liste des factures de frais généraux illisible : {erreur}</div>
          <div style={{ fontSize: FONT.sm.size, color: T.text, marginBottom: 12 }}>Ce n'est pas une liste vide : la lecture a échoué.</div>
          <button onClick={onRecharger} style={boutonOutil}><Icon as={RefreshCw} size={15} /> Réessayer</button>
        </div>, SEMANTIC.danger, { "data-fg-erreur": true }
      ) : chargement ? carteEtat(
        <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}><Icon as={Loader2} size={20} className="spin" /> Chargement…</span>
      ) : nombre === 0 ? carteEtat(
        <div>
          <div style={{ width: 52, height: 52, borderRadius: 16, margin: "0 auto 12px", background: T.card || T.bg, display: "flex", alignItems: "center", justifyContent: "center" }}>
            <Icon as={filtre ? Search : Inbox} size={24} style={{ opacity: 0.55 }} />
          </div>
          <div style={{ fontSize: FONT.md?.size || 15, fontWeight: 700 }}>{filtre ? "Aucune facture de frais généraux pour ces filtres." : "Aucune facture de frais généraux enregistrée pour l'instant."}</div>
          {filtre && <button onClick={effacer} style={{ ...boutonOutil, marginTop: 14 }}>Effacer les filtres</button>}
        </div>
      ) : (
        <>
          <div style={{ ...s.card, borderRadius: 16, boxShadow: CARD_SHADOW, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap", padding: "12px 16px" }}>
            <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{nombre} facture{nombre > 1 ? "s" : ""}{filtre ? " (filtrées)" : ""}</span>
            <span style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{eur(totalHt)} HT</span>
            {sansMontant > 0 && <span style={{ width: "100%", fontSize: FONT.xs.size, color: SEMANTIC.warning.color }}>{sansMontant} facture{sansMontant > 1 ? "s" : ""} sans montant HT, non comptée{sansMontant > 1 ? "s" : ""} dans le total.</span>}
          </div>
          {isMobile ? groupes.map((g) => (
            <div key={g.mois} style={{ marginBottom: SPACING.md }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "10px 2px 8px" }}>{enTeteMois(g)}{detailCategories(g)}</div>
              <div style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, boxShadow: CARD_SHADOW, overflow: "hidden" }}>
                {g.factures.map((f, i) => (
                  <div key={f.id} role="button" tabIndex={0} onClick={() => setDetail(f)} onKeyDown={(e) => { if (e.key === "Enter") setDetail(f); }}
                    style={{ display: "flex", flexDirection: "column", gap: 4, padding: "11px 14px", minHeight: 56, borderTop: i ? `1px solid ${T.border}` : "none", cursor: "pointer" }}>
                    <div style={{ display: "flex", alignItems: "baseline", gap: 8, minWidth: 0 }}>
                      <span style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 15, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.fournisseur_nom || "Fournisseur ?"}</span>
                      <span style={{ fontWeight: 800, fontSize: 14, whiteSpace: "nowrap", flexShrink: 0 }}>{montantDe(f)}</span>
                    </div>
                    <div style={{ fontSize: FONT.xs.size + 1, color: T.textSub, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {f.type_document === "ticket" ? "Ticket de caisse · " : ""}{libelleCategorieFg(f.categorie_fg)}{f.numero ? ` · N° ${f.numero}` : ""} · {dateFr(f.date_facture)}
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                      <div style={{ flex: 1, minWidth: 0 }}>{paiementDe(f)}</div>
                      {badge(f)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )) : (
            <div style={{ ...s.card, borderRadius: 16, boxShadow: CARD_SHADOW, padding: 0, overflow: "hidden" }}>
              <div style={{ overflowX: "auto" }}>
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: FONT.sm.size + 1, minWidth: 860 }}>
                  <thead>
                    <tr style={{ textAlign: "left", color: T.textSub, background: T.card || T.bg }}>
                      {enTetes.map((h, k) => (
                        <th key={h} style={{ padding: "10px 14px", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", borderBottom: `1px solid ${T.border}`, textAlign: k === 3 ? "right" : "left", whiteSpace: "nowrap" }}>{h}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {groupes.map((g) => (
                      <React.Fragment key={g.mois}>
                        <tr><td colSpan={enTetes.length} style={{ padding: "14px 14px 6px", fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, borderBottom: `1px solid ${T.border}` }}>{enTeteMois(g)}{detailCategories(g)}</td></tr>
                        {g.factures.map((f) => (
                          <tr key={f.id} className="fg-ligne" tabIndex={0} onClick={() => setDetail(f)} onKeyDown={(e) => { if (e.key === "Enter") setDetail(f); }}
                            style={{ borderBottom: `1px solid ${T.border}`, cursor: "pointer" }}>
                            <td style={{ padding: "9px 14px", minWidth: 220 }}>
                              <div style={{ fontWeight: 700, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", maxWidth: 300 }}>{f.fournisseur_nom || "Fournisseur ?"}</div>
                              <div style={{ fontSize: FONT.xs.size, color: T.textSub, whiteSpace: "nowrap" }}>{typeDe(f)}{f.numero ? ` · N° ${f.numero}` : ""}</div>
                            </td>
                            <td style={{ padding: "9px 14px", color: T.text }}>{libelleCategorieFg(f.categorie_fg)}</td>
                            <td style={{ padding: "9px 14px", whiteSpace: "nowrap", color: T.text }}>{dateFr(f.date_facture)}</td>
                            <td style={{ padding: "9px 14px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 700, color: T.text }}>{montantDe(f)}</td>
                            <td style={{ padding: "9px 14px", maxWidth: 280 }}>{paiementDe(f)}</td>
                            <td style={{ padding: "9px 14px" }}>{badge(f)}</td>
                          </tr>
                        ))}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
          <BoutonAfficherSuivants T={T} restants={tranche.restants} onClick={() => setNbAffiches((n) => n + TAILLE_TRANCHE)} />
        </>
      )}
      {detail && <DetailFactureFg T={T} acc={acc} facture={detail} onClose={() => setDetail(null)} onModifiee={async () => { setDetail(null); await onRecharger(); }} />}
      <style>{`.fg-ligne:hover > td{background:${T.card || T.bg}}`}</style>
    </>
  );
}

// ════════════ FICHE d'une facture de frais généraux ════════════
function DetailFactureFg({ T, acc, facture: f, onClose, onModifiee }) {
  const s = styles(T, acc);
  const [liens, setLiens] = useState([]);
  const [categorie, setCategorie] = useState(f.categorie_fg || "");
  const [enCours, setEnCours] = useState(false);
  const [erreur, setErreur] = useState("");
  useEffect(() => { let vivant = true; liensFichiersFacture(f.fichiers).then((l) => { if (vivant) setLiens(l); }); return () => { vivant = false; }; }, [f.fichiers]);
  const agir = async (action) => {
    setEnCours(true); setErreur("");
    const r = await action();
    setEnCours(false);
    if (r?.erreur) { setErreur(r.erreur); return; }
    await onModifiee();
  };
  const ligne = (libelle, valeur) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: FONT.sm.size }}>
      <span style={{ color: T.textSub }}>{libelle}</span><span style={{ fontWeight: 600, textAlign: "right" }}>{valeur}</span>
    </div>
  );
  return (
    <div onClick={onClose} className="fenetre-mobile-fond" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} className="fenetre-mobile" style={{ background: T.bg, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.md }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{f.fournisseur_nom || "Fournisseur ?"}</div>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>{f.type_document === "ticket" ? "Ticket de caisse (frais généraux)" : "Facture de frais généraux"}{f.numero ? ` · N° ${f.numero}` : ""}</div>
          </div>
          <span style={s.badge(semStatut(f.statut))}>{libelleStatutFg(f.statut)}</span>
          <button onClick={onClose} aria-label="Fermer" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer" }}><Icon as={X} size={18} /></button>
        </div>
        <div style={s.card}>
          {ligne("Catégorie", libelleCategorieFg(f.categorie_fg))}
          {ligne("Date", dateFr(f.date_facture))}
          {ligne("Échéance", f.date_echeance ? dateFr(f.date_echeance) : "non lue")}
          {ligne("Montant HT", f.montant_ht != null ? eur(f.montant_ht) : "inconnu")}
          {ligne("TVA", f.montant_tva != null ? eur(f.montant_tva) : "non lue")}
          {ligne("Montant TTC", f.montant_ttc != null ? eur(f.montant_ttc) : "non lu")}
          {ligne("Coût chantier", "aucun (frais généraux)")}
          {f.saisi_par && ligne("Saisie par", f.saisi_par)}
          {f.notes && <div style={{ marginTop: 8, fontSize: FONT.sm.size }}>{f.notes}</div>}
        </div>
        {liens.length > 0 && (
          <div style={{ ...s.card, display: "flex", flexWrap: "wrap", gap: 8 }}>
            {liens.map((l, i) => l.url
              ? <a key={i} href={l.url} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: acc.accent, fontWeight: 600, fontSize: FONT.sm.size }}><Icon as={FileText} size={16} /> Page {i + 1}</a>
              : <span key={i} style={{ fontSize: FONT.sm.size, color: SEMANTIC.warning.color }}>Page {i + 1} illisible</span>)}
          </div>
        )}
        <div style={s.card}>
          <label style={s.label}>Changer la catégorie</label>
          <Selecteur T={T} style={s.input} value={categorie} onChange={setCategorie}>
            {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </Selecteur>
          <button disabled={enCours || categorie === f.categorie_fg} onClick={() => agir(() => changerCategorieFraisGeneraux(f.id, categorie))}
            style={{ ...s.btnSecondaire(enCours || categorie === f.categorie_fg), marginTop: SPACING.sm }}>Enregistrer la catégorie</button>
        </div>
        {erreur && <div style={{ ...s.card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>{erreur}</div>}
        {f.statut === STATUT_FG.enregistree && (
          <button disabled={enCours} onClick={() => agir(() => validerFactureFraisGeneraux(f.id))} style={s.btnPrimary(enCours)}>
            {enCours ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />} Valider la facture
          </button>
        )}
      </div>
    </div>
  );
}

// ════════════ SAISIE après lecture (étape « revue » en frais généraux) ════════════
// `valeurs` : { fournisseur_id, numero, date_facture, date_echeance,
// montant_ht, montant_tva, montant_ttc, categorie_fg, notes } ; `proposition` :
// catégorie de la dernière facture de frais généraux du fournisseur, ou null.
// `blocCreationFournisseur` (Scanner un document) : formulaire « Créer ce
// fournisseur » (CreationFournisseurScan) affiché à la place du bouton direct.
// `encadreAvoir` / `avoirBloque` : document lu comme un avoir → encadré rouge en
// tête, boutons d'enregistrement désactivés (tâche 4 import-factures-groupe).
// `encadreDevise` / `deviseBloque` : facture en devise étrangère → encadré
// orange, boutons désactivés tant que « J'ai saisi les montants en euros »
// n'est pas coché (tâche 6).
export function RevueFactureFraisGeneraux({
  T, acc, valeurs, onChange, proposition, fournisseurs, fournSel, fournLecture, onChoisirFournisseur,
  onCreerFournisseur, creationFourn, iaErr, archivageErr, archivageEnCours, onReessayerArchivage,
  pretArchive, saving, saveErr, onEnregistrer, blocCreationFournisseur = null,
  encadreAvoir = null, avoirBloque = false, encadreDevise = null, deviseBloque = false,
}) {
  const s = styles(T, acc);
  const set = (k) => (v) => onChange({ ...valeurs, [k]: v });
  const controle = controlerFactureFg({ ...valeurs, fournisseur_id: fournSel?.id || "" });
  // Avoir détecté (EncadreAvoir, detectionAvoir.mjs) : jamais enregistré comme facture.
  const bloque = saving || !controle.ok || !pretArchive || avoirBloque || deviseBloque;
  return (
    <>
      {encadreAvoir}
      {encadreDevise}
      {iaErr && (
        <div style={{ ...s.card, display: "flex", gap: 10, alignItems: "flex-start", background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}` }}>
          <Icon as={AlertTriangle} size={18} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <span style={{ fontSize: FONT.sm.size }}>{iaErr}</span>
        </div>
      )}
      <div style={s.card}>
        <div className="responsive-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div>
            <label style={s.label}>Fournisseur</label>
            <Selecteur T={T} value={fournSel?.id || ""} onChange={onChoisirFournisseur} style={{ ...s.input, borderColor: fournSel ? T.border : SEMANTIC.warning.border }}>
              <option value="">Choisir le fournisseur…</option>
              {fournisseurs.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
            </Selecteur>
          </div>
          <div><label style={s.label}>N° facture</label><input value={valeurs.numero} onChange={(e) => set("numero")(e.target.value)} style={s.input} /></div>
        </div>
        {fournSel && (fournLecture.par === "tva" || fournLecture.par === "nom") && (
          <div style={{ marginBottom: 10, fontSize: FONT.sm.size, color: T.textSub, display: "flex", gap: 6, alignItems: "flex-start" }}>
            <Icon as={CheckCircle2} size={16} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
            <span>
              {fournLecture.par === "tva" ? <>Reconnu par son n° de TVA ({normTva(fournLecture.tva)}) : </> : <>Reconnu par son nom : </>}
              <strong style={{ color: T.text }}>{fournSel.nom}</strong>.
              {fournLecture.par === "nom" && " Vérifie qu'il s'agit bien du bon fournisseur."}
            </span>
          </div>
        )}
        {!fournSel && (
          <div style={{ marginBottom: 10, padding: "10px 12px", borderRadius: RADIUS.md, background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}`, fontSize: FONT.sm.size }}>
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start" }}>
              <Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} style={{ flexShrink: 0, marginTop: 2 }} />
              <span>
                {fournLecture.nom
                  ? <>Fournisseur « {fournLecture.nom} »{fournLecture.tva ? <> (TVA {normTva(fournLecture.tva)})</> : null} non reconnu.</>
                  : <>Fournisseur non lu sur la facture.</>}
                {" "}Choisis-le dans la liste{(fournLecture.nom && onCreerFournisseur) || blocCreationFournisseur ? ", ou crée-le s'il est vraiment nouveau (bailleur, assureur, opérateur…)" : ""}.
                {fournLecture.nom && !onCreerFournisseur && !blocCreationFournisseur ? " S'il n'y est pas, crée-le depuis Rapprochement factures sur ordinateur." : ""}
              </span>
            </div>
            {blocCreationFournisseur}
            {!blocCreationFournisseur && fournLecture.nom && onCreerFournisseur && (
              <button onClick={onCreerFournisseur} disabled={creationFourn.enCours} style={{ ...s.btnSecondaire(creationFourn.enCours), width: "auto", marginTop: SPACING.sm, display: "inline-flex", padding: "8px 12px" }}>
                <Icon as={creationFourn.enCours ? Loader2 : Plus} size={16} className={creationFourn.enCours ? "spin" : undefined} />
                Créer le fournisseur « {fournLecture.nom.trim()} »
              </button>
            )}
            {creationFourn?.erreur && <div style={{ marginTop: 6, color: SEMANTIC.danger.color }}>{creationFourn.erreur}</div>}
          </div>
        )}
        <div className="responsive-grid-2" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <div><label style={s.label}>Date</label><input type="date" value={valeurs.date_facture} onChange={(e) => set("date_facture")(e.target.value)} style={s.input} /></div>
          <div><label style={s.label}>Échéance</label><input type="date" value={valeurs.date_echeance} onChange={(e) => set("date_echeance")(e.target.value)} style={s.input} /></div>
        </div>
        <div className="responsive-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <div><label style={s.label}>Montant HT (€)</label><input inputMode="decimal" value={valeurs.montant_ht} onChange={(e) => set("montant_ht")(e.target.value)} style={s.input} /></div>
          <div><label style={s.label}>TVA (€)</label><input inputMode="decimal" value={valeurs.montant_tva} onChange={(e) => set("montant_tva")(e.target.value)} style={s.input} /></div>
          <div><label style={s.label}>TTC (€)</label><input inputMode="decimal" value={valeurs.montant_ttc} onChange={(e) => set("montant_ttc")(e.target.value)} style={s.input} /></div>
        </div>
      </div>

      <div style={s.card}>
        <label style={s.label}>Catégorie de frais généraux</label>
        <Selecteur T={T} value={valeurs.categorie_fg} onChange={set("categorie_fg")} style={{ ...s.input, borderColor: valeurs.categorie_fg ? T.border : SEMANTIC.warning.border }}>
          <option value="">Choisir la catégorie…</option>
          {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
        </Selecteur>
        {proposition && (
          <div style={{ marginTop: 8, fontSize: FONT.sm.size, color: T.textSub }}>
            {valeurs.categorie_fg === proposition.categorie
              ? <>Proposée d'après la dernière facture de ce fournisseur{proposition.numero ? ` (n° ${proposition.numero})` : ""} : vérifie qu'elle convient.</>
              : <>La dernière facture de ce fournisseur était en « {libelleCategorieFg(proposition.categorie)} ».</>}
          </div>
        )}
        <label style={{ ...s.label, marginTop: SPACING.md }}>Note (facultative)</label>
        <input value={valeurs.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="ex. loyer du dépôt, contrat n°…" style={s.input} />
      </div>

      <div style={{ ...s.card, fontSize: FONT.sm.size, color: T.textSub }}>
        Facture hors chantier : aucun BL à rapprocher, aucun coût ajouté à un chantier.
      </div>

      {controle.avertissements.length > 0 && (
        <div style={{ ...s.card, background: SEMANTIC.warning.bg, border: `1px solid ${SEMANTIC.warning.border}`, fontSize: FONT.sm.size }}>
          {controle.avertissements.map((a, i) => <div key={i}>{a}</div>)}
        </div>
      )}
      {archivageErr && (
        <div style={{ ...s.card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>
          <div>{archivageErr}</div>
          <button onClick={onReessayerArchivage} disabled={archivageEnCours} style={{ ...s.btnSecondaire(archivageEnCours), marginTop: SPACING.sm, color: SEMANTIC.danger.color }}>
            {archivageEnCours && <Icon as={Loader2} size={16} className="spin" />}
            {archivageEnCours ? "Archivage en cours…" : "Réessayer l’archivage"}
          </button>
        </div>
      )}
      {saveErr && <div style={{ ...s.card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>{saveErr}</div>}
      {!controle.ok && (
        <div style={{ marginBottom: 8, fontSize: FONT.sm.size, color: SEMANTIC.danger.color, textAlign: "center", fontWeight: 600 }}>
          {controle.erreurs.join(" ")}
        </div>
      )}

      <button onClick={() => onEnregistrer({ valider: true })} disabled={bloque} style={s.btnPrimary(bloque)}>
        {saving ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />}
        {saving ? "Enregistrement…" : "Enregistrer et valider"}
      </button>
      <button onClick={() => onEnregistrer({ valider: false })} disabled={bloque} style={{ ...s.btnSecondaire(bloque), marginTop: SPACING.sm }}>
        Enregistrer sans valider (à vérifier plus tard)
      </button>
    </>
  );
}
