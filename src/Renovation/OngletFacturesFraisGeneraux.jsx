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
import { Receipt, Loader2, Check, X, AlertTriangle, ChevronDown, Plus, CheckCircle2, FileText, Building2 } from "lucide-react";
import { MentionPaiement } from "./PaiementsBanque.jsx";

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
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: SPACING.lg, marginBottom: SPACING.md },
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
export function ListeFacturesFraisGeneraux({ T, acc, factures, chargement, erreur, onNouvelle, onRecharger, paiements = null }) {
  const s = styles(T, acc);
  const [filtres, setFiltres] = useState({ mois: "", categorie: "", fournisseurId: "" });
  const [detail, setDetail] = useState(null);
  const mois = useMemo(() => moisDisponiblesFg(factures), [factures]);
  const fournisseursListe = useMemo(() => {
    const m = new Map();
    (factures || []).forEach((f) => { if (f.fournisseur_id && !m.has(f.fournisseur_id)) m.set(f.fournisseur_id, f.fournisseur_nom || "Fournisseur ?"); });
    return [...m.entries()].map(([id, nom]) => ({ id, nom })).sort((a, b) => a.nom.localeCompare(b.nom));
  }, [factures]);
  const filtrees = filtrerFacturesFg(factures, filtres);
  const { groupes, totalHt, sansMontant, nombre } = regrouperFacturesFg(filtrees);
  const filtre = filtres.mois || filtres.categorie || filtres.fournisseurId;

  return (
    <>
      <button onClick={onNouvelle} style={{ ...s.btnPrimary(false), marginBottom: SPACING.md }}>
        <Icon as={Building2} size={20} strokeWidth={2.2} /> Nouvelle facture de frais généraux
      </button>
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.md }}>
        Loyer, assurances, téléphone, carburant, logiciels… : factures de l'entreprise sans BL ni chantier.
        Elles n'entrent jamais dans le coût d'un chantier. Le total mensuel des frais généraux saisi dans les États financiers n'est pas modifié.
      </div>

      <div className="responsive-grid-3" style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10, marginBottom: SPACING.md }}>
        <div>
          <label style={s.label}>Mois</label>
          <Selecteur T={T} style={s.input} value={filtres.mois} onChange={(v) => setFiltres((f) => ({ ...f, mois: v }))}>
            <option value="">Tous les mois</option>
            {mois.map((m) => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Catégorie</label>
          <Selecteur T={T} style={s.input} value={filtres.categorie} onChange={(v) => setFiltres((f) => ({ ...f, categorie: v }))}>
            <option value="">Toutes</option>
            {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Fournisseur</label>
          <Selecteur T={T} style={s.input} value={filtres.fournisseurId} onChange={(v) => setFiltres((f) => ({ ...f, fournisseurId: v }))}>
            <option value="">Tous</option>
            {fournisseursListe.map((f) => <option key={f.id} value={f.id}>{f.nom}</option>)}
          </Selecteur>
        </div>
      </div>

      {erreur ? (
        <div style={{ ...s.card, background: SEMANTIC.danger.bg, border: `1px solid ${SEMANTIC.danger.border}`, color: SEMANTIC.danger.color, fontSize: FONT.sm.size }}>
          Liste des factures de frais généraux illisible : {erreur}
          <button onClick={onRecharger} style={{ ...s.btnSecondaire(false), marginTop: SPACING.sm }}>Réessayer</button>
        </div>
      ) : chargement ? (
        <div style={{ textAlign: "center", padding: 30, color: T.textSub }}><Icon as={Loader2} size={22} className="spin" /> Chargement…</div>
      ) : nombre === 0 ? (
        <div style={{ ...s.card, textAlign: "center", color: T.textSub }}>
          {filtre ? "Aucune facture de frais généraux pour ces filtres." : "Aucune facture de frais généraux enregistrée pour l'instant."}
        </div>
      ) : (
        <>
          <div style={{ ...s.card, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{nombre} facture{nombre > 1 ? "s" : ""}{filtre ? " (filtrées)" : ""}</span>
            <span style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{eur(totalHt)} HT</span>
            {sansMontant > 0 && <span style={{ width: "100%", fontSize: FONT.xs.size, color: SEMANTIC.warning.color }}>{sansMontant} facture{sansMontant > 1 ? "s" : ""} sans montant HT, non comptée{sansMontant > 1 ? "s" : ""} dans le total.</span>}
          </div>
          {groupes.map((g) => (
            <div key={g.mois} style={{ marginBottom: SPACING.md }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "10px 2px 4px" }}>
                <span style={{ textTransform: "capitalize" }}>{libelleMoisFg(g.mois)}</span>
                <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.factures.length} facture{g.factures.length > 1 ? "s" : ""} · {eur(g.totalHt)} HT</span>
              </div>
              {g.parCategorie.length > 0 && (
                <div style={{ fontSize: FONT.xs.size, color: T.textSub, margin: "0 2px 8px" }}>
                  {g.parCategorie.map((c) => `${c.libelle} ${eur(c.totalHt)}`).join(" · ")}
                  {g.sansMontant > 0 ? ` · ${g.sansMontant} sans montant` : ""}
                </div>
              )}
              {g.factures.map((f) => (
                <div key={f.id} onClick={() => setDetail(f)}
                  style={{ ...s.card, marginBottom: SPACING.sm, display: "flex", gap: 12, alignItems: "center", cursor: "pointer" }}>
                  <div style={{ width: 34, height: 34, borderRadius: RADIUS.md, background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon as={Receipt} size={16} color={T.textSub} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: FONT.base.size, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{f.fournisseur_nom || "Fournisseur ?"}</div>
                    <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
                      {f.type_document === "ticket" ? "Ticket de caisse · " : ""}{libelleCategorieFg(f.categorie_fg)}{f.numero ? ` · N° ${f.numero}` : ""} · {dateFr(f.date_facture)} · {f.montant_ht != null ? `${eur(f.montant_ht)} HT` : "montant HT inconnu"}
                    </div>
                    <MentionPaiement T={T} paiements={paiements} type="facture" id={f.id} />
                  </div>
                  <span style={s.badge(semStatut(f.statut))}>{libelleStatutFg(f.statut)}</span>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {detail && <DetailFactureFg T={T} acc={acc} facture={detail} onClose={() => setDetail(null)} onModifiee={async () => { setDetail(null); await onRecharger(); }} />}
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
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.bg, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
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
export function RevueFactureFraisGeneraux({
  T, acc, valeurs, onChange, proposition, fournisseurs, fournSel, fournLecture, onChoisirFournisseur,
  onCreerFournisseur, creationFourn, iaErr, archivageErr, archivageEnCours, onReessayerArchivage,
  pretArchive, saving, saveErr, onEnregistrer,
}) {
  const s = styles(T, acc);
  const set = (k) => (v) => onChange({ ...valeurs, [k]: v });
  const controle = controlerFactureFg({ ...valeurs, fournisseur_id: fournSel?.id || "" });
  const bloque = saving || !controle.ok || !pretArchive;
  return (
    <>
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
                {" "}Choisis-le dans la liste{fournLecture.nom && onCreerFournisseur ? ", ou crée-le s'il est vraiment nouveau (bailleur, assureur, opérateur…)" : ""}.
                {fournLecture.nom && !onCreerFournisseur ? " S'il n'y est pas, crée-le depuis Rapprochement factures sur ordinateur." : ""}
              </span>
            </div>
            {fournLecture.nom && onCreerFournisseur && (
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
