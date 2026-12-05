// src/Renovation/ImportFacturesGroupe.jsx — import groupé de factures et liste
// « À attribuer » de Rapprochement factures (projet import-factures-groupe,
// tâche 1). Réservé aux administrateurs (contrôle dans RapprochementFactures).
//
// Un PDF = une facture : chaque PDF est archivé, lu (même service que la
// saisie unitaire) et rangé dans `factures_a_attribuer`. Ces factures ne
// comptent dans AUCUN chiffre tant qu'elles ne sont pas attribuées
// (l'attribution arrive à la tâche 2).
//
// Règles : importFacturesGroupe.mjs. Lectures / écritures : importFacturesGroupeDonnees.js.
import React, { useState, useEffect, useCallback, useRef } from "react";
import { FONT, RADIUS, SPACING, SEMANTIC } from "../constants";
import { Icon } from "../ui";
import { CARD_SHADOW } from "../mobileUI";
import { FileText, Loader2, AlertTriangle, RefreshCw, UploadCloud, Eye, Inbox } from "lucide-react";
import {
  MESSAGE_TABLE_ABSENTE, MESSAGE_ATTRIBUTION_A_VENIR,
  etatAffiche, montantAffiche, texteAvancement, texteBilanImport,
} from "./importFacturesGroupe.js";
import { lireFacturesAAttribuer, importerFactures, urlApercu } from "./importFacturesGroupeDonnees";

/**
 * Liste « À attribuer » relue depuis la base + import groupé.
 * `lignes` vaut null tant que la liste n'est pas lue (chargement, erreur,
 * table absente) : jamais une liste vide trompeuse.
 */
export function useFacturesAAttribuer({ fournisseurs = [], profil = null, actif = true } = {}) {
  const [lignes, setLignes] = useState(null);
  const [chargement, setChargement] = useState(true);
  const [erreur, setErreur] = useState("");
  const [absente, setAbsente] = useState(false);
  const [imp, setImp] = useState({ enCours: false, faits: 0, total: 0, bilan: null });

  const recharger = useCallback(async () => {
    if (!actif) return;
    setChargement(true);
    const { data, error, absente: abs } = await lireFacturesAAttribuer();
    setAbsente(!!abs);
    setErreur(error && !abs ? (error.message || String(error)) : "");
    setLignes(error ? null : data);
    setChargement(false);
  }, [actif]);
  useEffect(() => { recharger(); }, [recharger]);

  const importer = useCallback(async (fichiers) => {
    const liste = Array.from(fichiers || []);
    if (!liste.length || imp.enCours || absente || lignes == null) return;
    setImp({ enCours: true, faits: 0, total: 0, bilan: null });
    const bilan = await importerFactures(liste, {
      fournisseurs,
      saisiPar: profil?.nom || profil?.email || null,
      empreintesConnues: (lignes || []).map(l => l.empreinte_sha256),
      onAvancement: ({ faits, total }) => setImp(s => ({ ...s, faits, total })),
      onLigne: (l) => setLignes(prev => [l, ...(prev || []).filter(x => x.id !== l.id)]),
    });
    setImp(s => ({ ...s, enCours: false, bilan }));
    await recharger();
  }, [imp.enCours, absente, lignes, fournisseurs, profil, recharger]);

  return { lignes, chargement, erreur, absente, recharger, importer, imp, disponible: !absente && lignes != null };
}

const dateFr = (iso) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : "illisible");

export function ListeAAttribuer({ T, acc, isMobile = false, aa, fournisseurs = [], inputRef }) {
  const { lignes, chargement, erreur, absente, recharger, importer, imp, disponible } = aa;
  const [survol, setSurvol] = useState(false);
  const [apercu, setApercu] = useState({}); // id -> { enCours, erreur }
  const localRef = useRef(null);
  const ref = inputRef || localRef;
  const nomFournisseur = (l) => fournisseurs.find(f => f.id === l.fournisseur_id)?.nom || null;

  const carte = { background: T.surface, border: `1px solid ${T.border}`, borderRadius: 16, padding: "16px 18px", marginBottom: SPACING.md, boxShadow: CARD_SHADOW };
  const bouton = { display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 6, minHeight: 40, padding: "0 14px", borderRadius: 12, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13.5, fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" };
  const alerte = (sem, contenu, data) => (
    <div role="alert" {...data} style={{ ...carte, boxShadow: "none", borderColor: sem.border, borderLeft: `3px solid ${sem.color}`, background: sem.bg, display: "flex", gap: 10, alignItems: "flex-start" }}>
      <Icon as={AlertTriangle} size={18} color={sem.color} style={{ flexShrink: 0, marginTop: 2 }} />
      <div style={{ flex: 1, fontSize: FONT.sm.size, color: T.text }}>{contenu}</div>
    </div>
  );

  if (absente) return alerte(SEMANTIC.warning, <><strong>{MESSAGE_TABLE_ABSENTE}</strong> Le reste de Rapprochement factures fonctionne normalement.</>, { "data-import-groupe-indisponible": true });

  const ouvrirApercu = async (l) => {
    const chemin = Array.isArray(l.fichiers) ? l.fichiers[0] : null;
    if (!chemin) { setApercu(a => ({ ...a, [l.id]: { erreur: "Aucun fichier archivé." } })); return; }
    // Fenêtre ouverte tout de suite (sinon bloquée par le navigateur), remplie avec l'URL signée.
    const fenetre = window.open("", "_blank");
    setApercu(a => ({ ...a, [l.id]: { enCours: true } }));
    const r = await urlApercu(chemin);
    if (r.url) { if (fenetre) fenetre.location.href = r.url; else window.open(r.url, "_blank"); setApercu(a => ({ ...a, [l.id]: {} })); }
    else { fenetre?.close(); setApercu(a => ({ ...a, [l.id]: { erreur: r.erreur } })); }
  };

  const zoneDepot = (
    <div data-import-groupe-depot
      onDragOver={e => { e.preventDefault(); if (disponible && !imp.enCours) setSurvol(true); }}
      onDragLeave={() => setSurvol(false)}
      onDrop={e => { e.preventDefault(); setSurvol(false); if (disponible && !imp.enCours) importer(e.dataTransfer?.files); }}
      style={{ ...carte, borderStyle: "dashed", borderWidth: 2, borderColor: survol ? acc.accent : T.border, background: survol ? acc.bg10 : T.surface, textAlign: "center", padding: "22px 18px" }}>
      <input ref={ref} type="file" accept="application/pdf,.pdf" multiple hidden
        onChange={e => { importer(e.target.files); e.target.value = ""; }} />
      <Icon as={UploadCloud} size={28} color={acc.accent} />
      <div style={{ fontWeight: 800, fontSize: FONT.md.size, color: T.text, marginTop: 6 }}>Importer plusieurs factures</div>
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, margin: "4px 0 12px" }}>
        Glissez ici tous les PDF du mois, ou choisissez-les. Un PDF = une facture : chacune est archivée et lue automatiquement.
      </div>
      <button onClick={() => ref.current?.click()} disabled={!disponible || imp.enCours} style={{ ...bouton, background: acc.accent, color: acc.onAccent, border: "none", opacity: !disponible || imp.enCours ? 0.6 : 1, cursor: !disponible || imp.enCours ? "not-allowed" : "pointer" }}>
        <Icon as={FileText} size={16} /> Choisir les PDF
      </button>
    </div>
  );

  const pct = imp.total ? Math.round((imp.faits / imp.total) * 100) : 0;
  const avancement = (imp.enCours || imp.bilan) && (
    <div data-import-groupe-avancement style={carte}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, color: T.text, fontSize: FONT.sm.size }}>
        {imp.enCours && <Icon as={Loader2} size={16} className="spin" />}
        {imp.enCours ? (imp.total ? texteAvancement(imp) : "Préparation des fichiers…") : "Import terminé"}
      </div>
      {imp.total > 0 && (
        <div style={{ marginTop: 8, height: 8, borderRadius: 4, background: T.bg, overflow: "hidden" }} role="progressbar" aria-valuemin={0} aria-valuemax={imp.total} aria-valuenow={imp.faits}>
          <div style={{ width: `${pct}%`, height: "100%", background: acc.accent, transition: "width .2s" }} />
        </div>
      )}
      {imp.bilan && (
        <div style={{ marginTop: 8, fontSize: FONT.sm.size, color: T.textSub }}>
          <div>{texteBilanImport({ lues: imp.bilan.lues, illisibles: imp.bilan.illisibles, doublonsFichier: imp.bilan.doublonsFichier.length, erreurs: imp.bilan.erreurs.length, refuses: imp.bilan.refuses.length })}.</div>
          {imp.bilan.doublonsFichier.length > 0 && <div style={{ marginTop: 4 }}>Déjà importés, non renvoyés : {imp.bilan.doublonsFichier.join(", ")}.</div>}
          {imp.bilan.refuses.length > 0 && <div style={{ marginTop: 4 }}>Pas des PDF, ignorés : {imp.bilan.refuses.join(", ")}.</div>}
          {imp.bilan.erreurs.map((e, i) => <div key={i} style={{ marginTop: 4, color: SEMANTIC.danger.color }}>{e.nom} : {e.erreur}</div>)}
        </div>
      )}
    </div>
  );

  let contenu;
  if (chargement && lignes == null) {
    contenu = <div style={{ ...carte, textAlign: "center", color: T.textSub }}><Icon as={Loader2} size={18} className="spin" /> Chargement de la liste « À attribuer »…</div>;
  } else if (erreur && lignes == null) {
    contenu = alerte(SEMANTIC.danger, <>
      <div style={{ fontWeight: 800, marginBottom: 4 }}>La liste « À attribuer » n'a pas pu être lue.</div>
      <div style={{ marginBottom: 8 }}>Ce n'est pas une liste vide : la lecture a échoué ({erreur}).</div>
      <button onClick={recharger} style={bouton}><Icon as={RefreshCw} size={15} /> Réessayer</button>
    </>);
  } else if (lignes && lignes.length === 0) {
    contenu = <div style={{ ...carte, textAlign: "center", color: T.textSub }}><Icon as={Inbox} size={22} style={{ opacity: 0.55 }} /><div style={{ marginTop: 6 }}>Aucune facture en attente d'attribution.</div></div>;
  } else if (lignes) {
    contenu = (
      <div data-import-groupe-liste style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {lignes.map(l => {
          const e = etatAffiche(l);
          const sem = SEMANTIC[e.ton] || SEMANTIC.info;
          const nom = nomFournisseur(l);
          const ap = apercu[l.id] || {};
          return (
            <div key={l.id} data-import-groupe-ligne={e.cle} style={{ ...carte, marginBottom: 0, padding: "12px 14px", borderLeft: `3px solid ${sem.color}`, display: "flex", gap: 12, alignItems: isMobile ? "flex-start" : "center", flexDirection: isMobile ? "column" : "row" }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 800, color: T.text, fontSize: FONT.base.size }}>
                  {nom || (l.fournisseur_nom_lu ? `${l.fournisseur_nom_lu} (fournisseur non reconnu)` : l.etat_lecture === "illisible" ? "Fournisseur illisible" : "Fournisseur non lu")}
                </div>
                <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>
                  N° {l.numero || "illisible"} · {dateFr(l.date_facture)} · {montantAffiche(l.montant_ht)} HT
                </div>
                <div style={{ fontSize: FONT.xs.size, color: T.textSub, marginTop: 2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom_fichier}</div>
              </div>
              <span style={{ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, maxWidth: isMobile ? "100%" : 320 }}>{e.libelle}</span>
              <div style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                <button onClick={() => ouvrirApercu(l)} disabled={ap.enCours} style={bouton}>
                  <Icon as={ap.enCours ? Loader2 : Eye} size={15} className={ap.enCours ? "spin" : undefined} /> Aperçu
                </button>
                {ap.erreur && <span style={{ fontSize: FONT.xs.size, color: SEMANTIC.danger.color }}>{ap.erreur}</span>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  return (
    <div data-import-groupe>
      {zoneDepot}
      {avancement}
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.sm }}>{MESSAGE_ATTRIBUTION_A_VENIR}</div>
      {contenu}
    </div>
  );
}
