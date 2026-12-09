// Saisie d'un TICKET DE FRAIS GÉNÉRAUX après la photo, dans « Scanner un
// document » (administrateurs seulement ; projet scanner-un-document,
// tâche 3). Ce code vient de l'onglet « Tickets de caisse » de Rapprochement
// factures, qui ne fait plus que la consultation : il n'existe donc qu'un seul
// circuit pour un ticket de frais généraux.
//
// Même circuit qu'avant (projet banque-et-factures, tâche 7) :
//   - photos archivées dans le bucket privé « factures-privees »
//     (archiverPhotoFg) ;
//   - lecture `analyse-facture` (analyserFactureAvecRepli, celle d'une
//     facture de frais généraux) ;
//   - règles ticketsCaisse.mjs : valeurs lues (illisible = vide, jamais 0),
//     contrôle (commerçant, date, TTC et catégorie obligatoires), catégorie
//     proposée, doublons ;
//   - enregistrement enregistrerTicketFg → `factures` (nature frais_generaux,
//     type ticket) : jamais dans l'encours fournisseurs ni un coût chantier.
//
// Commerçant non reconnu : gardé tel quel, aucun fournisseur créé. « Créer ce
// fournisseur » (CreationFournisseurScan, même création que Rapprochement
// factures) n'est qu'une option explicite, jamais automatique.
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  NATURE_FRAIS_GENERAUX, ticketVide, valeursDepuisLectureFg, champsIllisibles, libelleChamp,
  controlerTicket, categorieProposeeTicket, doublonsTicket, messageDoublonTicket, ticketsDepuisDonnees,
} from "./ticketsCaisse.js";
import { lireTickets, archiverPhotoFg, enregistrerTicketFg } from "./ticketsCaisseDonnees";
import { analyserFactureAvecRepli } from "./factureScanneeDonnees";
import { lireFacturesFraisGeneraux } from "./facturesFraisGenerauxDonnees";
import { CATEGORIES_FG, libelleCategorieFg } from "./facturesFraisGeneraux.js";
import { FONT, RADIUS, SPACING, SEMANTIC, reconnaitreFournisseur } from "../constants";
import { Icon } from "../ui";
import CreationFournisseurScan from "./CreationFournisseurScan.jsx";
import PropositionPaiementScan from "./PropositionPaiementScan.jsx";
import { Loader2, Check, AlertTriangle, ChevronDown, ChevronLeft, CheckCircle2 } from "lucide-react";

function styles(T, acc) {
  return {
    card: { background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.lg, padding: SPACING.lg, marginBottom: SPACING.md },
    input: { width: "100%", boxSizing: "border-box", padding: "10px 12px", background: T.bg, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: T.text, fontSize: 16, fontFamily: "inherit", outline: "none" },
    label: { display: "block", fontSize: FONT.xs.size, fontWeight: 700, letterSpacing: 0.6, textTransform: "uppercase", color: T.textSub, marginBottom: 6 },
    btnPrimary: (disabled) => ({
      width: "100%", padding: "15px", border: "none", borderRadius: RADIUS.md,
      background: disabled ? T.border : acc.accent, color: disabled ? T.textSub : acc.onAccent,
      fontSize: 16, fontWeight: 800, cursor: disabled ? "not-allowed" : "pointer",
      fontFamily: "inherit", display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    }),
    btnSecondaire: (disabled) => ({
      width: "100%", padding: "13px", borderRadius: RADIUS.md, border: `1px solid ${T.border}`,
      background: T.surface, color: T.text, fontFamily: "inherit", fontWeight: 600, fontSize: 15,
      cursor: disabled ? "not-allowed" : "pointer", opacity: disabled ? 0.5 : 1,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    }),
    alerte: (sem) => ({ background: sem.bg, border: `1px solid ${sem.border}`, borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }),
  };
}

const Spin = () => <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>;

/**
 * @param {{ T, acc, profil, photos: Array<{ file: File }>, fournisseurs: Array,
 *   colonnesFournisseur?: string, onFournisseurCree?: (f) => void,
 *   estAdmin?: boolean, onRetour: () => void, onTermine: () => void }} props
 *   estAdmin : proposition de lier le ticket enregistré à un paiement bancaire
 *   (PropositionPaiementScan, administrateurs seulement).
 */
export default function SaisieTicketFraisGeneraux({ T, acc, profil, photos = [], fournisseurs = [], colonnesFournisseur, onFournisseurCree, estAdmin = false, onRetour, onTermine }) {
  const s = styles(T, acc);
  const [etape, setEtape] = useState("lecture"); // lecture | revue | faite
  const [valeurs, setValeurs] = useState(ticketVide(NATURE_FRAIS_GENERAUX));
  const [illisibles, setIllisibles] = useState([]);
  const [extraction, setExtraction] = useState(null);
  const [tvaLue, setTvaLue] = useState("");
  const [sansFournisseur, setSansFournisseur] = useState(false); // « ce n'est pas ce fournisseur »
  const [fournisseurChoisi, setFournisseurChoisi] = useState(null); // créé (ou existant choisi) par « Créer ce fournisseur »
  const [categorieChoisie, setCategorieChoisie] = useState(false);
  const [lectureErr, setLectureErr] = useState("");
  const [fichiers, setFichiers] = useState(null); // chemins archivés (null = pas encore / échec)
  const [photoErr, setPhotoErr] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const [ticketId, setTicketId] = useState(null); // ticket enregistré (proposition de paiement bancaire)
  const [tickets, setTickets] = useState([]);       // pour les doublons
  const [lectureTicketsErr, setLectureTicketsErr] = useState("");
  const [facturesFg, setFacturesFg] = useState([]); // pour la catégorie proposée
  const [doublonVu, setDoublonVu] = useState("");   // message affiché : 2e appui = confirmation

  const archiver = useCallback(async () => {
    setPhotoErr("");
    const rs = await Promise.all(photos.map((p) => archiverPhotoFg(p.file)));
    const ko = rs.find((r) => r.error);
    if (ko) { setFichiers(null); setPhotoErr(`Archivage de la photo impossible (${ko.error}) : réessaie avant d'enregistrer.`); }
    else setFichiers(rs.map((r) => r.path));
  }, [photos]);

  useEffect(() => {
    let vivant = true;
    lireTickets().then((d) => {
      if (!vivant) return;
      setTickets(ticketsDepuisDonnees(d));
      setLectureTicketsErr(d.erreur || "");
    });
    lireFacturesFraisGeneraux().then(({ data }) => { if (vivant) setFacturesFg(data || []); });
    (async () => {
      if (!photos.length) { setEtape("revue"); return; }
      const files = photos.map((p) => p.file);
      const [, lecture] = await Promise.allSettled([archiver(), analyserFactureAvecRepli(files, "", {})]);
      if (!vivant) return;
      if (lecture.status === "fulfilled" && lecture.value) {
        const p = lecture.value;
        const v = valeursDepuisLectureFg(p);
        setValeurs(v);
        setIllisibles(champsIllisibles(v));
        setExtraction(p);
        setTvaLue(p.tva_fournisseur || "");
      } else {
        setValeurs(ticketVide(NATURE_FRAIS_GENERAUX));
        setIllisibles(["commercant", "date", "montant_ttc", "montant_ht", "montant_tva"]);
        setLectureErr(`${lecture.reason?.message || "Lecture impossible"} — saisis les informations à la main.`);
      }
      setEtape("revue");
    })();
    return () => { vivant = false; };
    // Lecture lancée une seule fois, à l'ouverture.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fournisseur reconnu (TVA puis nom, comme une facture). Jamais créé
  // automatiquement : seulement par le bouton explicite « Créer ce fournisseur ».
  const fournisseurReconnu = useMemo(() => {
    if (sansFournisseur) return null;
    if (fournisseurChoisi) return fournisseurChoisi;
    if (!valeurs.commercant.trim()) return null;
    return reconnaitreFournisseur({ tva: tvaLue, nom: valeurs.commercant }, fournisseurs).fournisseur;
  }, [sansFournisseur, fournisseurChoisi, valeurs.commercant, tvaLue, fournisseurs]);
  const fournisseurCree = (f) => { onFournisseurCree?.(f); setFournisseurChoisi(f); setSansFournisseur(false); };

  const proposition = categorieProposeeTicket({ fournisseurId: fournisseurReconnu?.id || "", commercant: valeurs.commercant, factures: facturesFg });
  useEffect(() => {
    if (etape === "revue" && !categorieChoisie && proposition && valeurs.categorie_fg !== proposition.categorie) {
      setValeurs((v) => ({ ...v, categorie_fg: proposition.categorie }));
    }
  }, [etape, valeurs.categorie_fg, categorieChoisie, proposition]);

  const controle = controlerTicket(valeurs);
  const bloque = enCours || !controle.ok || !Array.isArray(fichiers);

  const enregistrer = async () => {
    if (bloque) return;
    // Doublon possible : message, rien n'est créé ; un second appui explicite
    // (« Enregistrer quand même ») confirme (règle « proposer, jamais imposer »).
    const message = messageDoublonTicket(doublonsTicket(valeurs, tickets));
    if (message && doublonVu !== message) { setDoublonVu(message); return; }
    setEnCours(true); setSaveErr("");
    const saisiPar = profil?.nom || profil?.email || null;
    const fournisseur = fournisseurReconnu ? { id: fournisseurReconnu.id, nom: fournisseurReconnu.nom, regles_numero: fournisseurReconnu.regles_numero } : null;
    const r = await enregistrerTicketFg(valeurs, { fournisseur, saisiPar, fichiers, extraction });
    setEnCours(false);
    if (r.erreur) { setSaveErr(r.erreur); return; }
    setTicketId(r.id || null);
    setEtape("faite");
  };

  const Entete = ({ titre, retour }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.lg }}>
      {retour && (
        <button onClick={retour} aria-label="Retour" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer", flexShrink: 0 }}>
          <Icon as={ChevronLeft} size={20} />
        </button>
      )}
      <h1 style={{ margin: 0, fontSize: FONT.xl.size, fontWeight: 800, color: T.text }}>{titre}</h1>
    </div>
  );

  // ════════════ LECTURE ════════════
  if (etape === "lecture") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "70vh" }}>
        <Icon as={Loader2} size={34} color={acc.accent} className="spin" />
        <div style={{ marginTop: SPACING.md, fontWeight: 600, color: T.text }}>Lecture du ticket…</div>
        <div style={{ marginTop: 4, fontSize: FONT.sm.size, color: T.textSub }}>commerçant, date, montants</div>
        <Spin />
      </div>
    );
  }

  // ════════════ ENREGISTRÉ ════════════
  if (etape === "faite") {
    return (
      <>
        <Entete titre="Ticket enregistré" />
        <div style={{ ...s.alerte(SEMANTIC.success), display: "flex", gap: 10, alignItems: "flex-start" }}>
          <Icon as={CheckCircle2} size={20} color={SEMANTIC.success.color} style={{ flexShrink: 0, marginTop: 2 }} />
          <div>
            <div style={{ fontWeight: 800, color: SEMANTIC.success.color }}>Ticket {valeurs.commercant} enregistré en frais généraux ({libelleCategorieFg(valeurs.categorie_fg)}).</div>
            <div style={{ marginTop: 4, color: T.textSub }}>Visible dans Rapprochement factures, onglets « Tickets de caisse » et « Frais généraux ». Aucun coût chantier, jamais dans l'encours fournisseurs.</div>
          </div>
        </div>
        {/* Administrateurs : proposition de lier le ticket à un paiement bancaire (rien sans clic). */}
        <PropositionPaiementScan T={T} acc={acc} estAdmin={estAdmin} piece={ticketId ? { type: "facture", id: ticketId } : null} />
        <button onClick={onTermine} style={s.btnPrimary(false)}>Terminer</button>
      </>
    );
  }

  // ════════════ REVUE ════════════
  const set = (k) => (val) => { setDoublonVu(""); setValeurs((v) => ({ ...v, [k]: val })); };
  const illisible = (k) => illisibles.includes(k);
  const champ = (k, lib, props = {}) => (
    <div>
      <label style={s.label}>{lib}</label>
      <input value={valeurs[k]} onChange={(e) => set(k)(e.target.value)} {...props}
        style={{ ...s.input, borderColor: illisible(k) && !String(valeurs[k] || "").trim() ? SEMANTIC.warning.border : T.border }} />
      {illisible(k) && <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 4 }}>Illisible sur le ticket{String(valeurs[k] || "").trim() ? " — saisi à la main" : ""}</div>}
    </div>
  );
  return (
    <>
      <Entete titre="Ticket de frais généraux" retour={onRetour} />
      {lectureErr && <div style={s.alerte(SEMANTIC.warning)}><Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} /> {lectureErr}</div>}
      {!lectureErr && illisibles.length > 0 && (
        <div style={s.alerte(SEMANTIC.warning)}>
          Non lu sur le ticket : {illisibles.map(libelleChamp).join(", ")}. Ces valeurs restent vides tant qu'elles ne sont pas saisies (jamais 0).
        </div>
      )}
      {photoErr && (
        <div style={s.alerte(SEMANTIC.danger)}>
          {photoErr}
          <button onClick={archiver} style={{ ...s.btnSecondaire(false), marginTop: SPACING.sm }}>Réessayer l'archivage</button>
        </div>
      )}
      {lectureTicketsErr && (
        <div style={s.alerte(SEMANTIC.warning)}>Tickets déjà enregistrés illisibles ({lectureTicketsErr}) : le contrôle des doublons n'a pas pu être fait.</div>
      )}

      <div style={s.card}>
        {champ("commercant", "Commerçant")}
        <div style={{ fontSize: FONT.sm.size, color: T.textSub, margin: "6px 0 10px" }}>
          {fournisseurReconnu
            ? <>Rattaché au fournisseur <strong style={{ color: T.text }}>{fournisseurReconnu.nom}</strong>. <button onClick={() => { setSansFournisseur(true); setFournisseurChoisi(null); }} style={{ background: "none", border: "none", color: acc.accent, cursor: "pointer", padding: 0, fontFamily: "inherit", fontSize: "inherit" }}>Ce n'est pas lui</button></>
            : <>Commerçant ponctuel : son nom est gardé tel quel, aucun fournisseur n'est créé.{sansFournisseur && <> <button onClick={() => setSansFournisseur(false)} style={{ background: "none", border: "none", color: acc.accent, cursor: "pointer", padding: 0, fontFamily: "inherit", fontSize: "inherit" }}>Rechercher à nouveau</button></>}
              {" "}S'il revient souvent, tu peux le créer comme fournisseur (facultatif) :
              <div><CreationFournisseurScan T={T} acc={acc} lecture={{ nom: valeurs.commercant, tva: tvaLue }} fournisseurs={fournisseurs}
                colonnes={colonnesFournisseur} onChoisi={fournisseurCree} /></div></>}
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          {champ("date", "Date", { type: "date" })}
          <div>
            <label style={s.label}>N° du ticket</label>
            <input value={valeurs.numero} onChange={(e) => set("numero")(e.target.value)} style={s.input} />
          </div>
        </div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          {champ("montant_ttc", "TTC payé (€)", { inputMode: "decimal" })}
          {champ("montant_ht", "HT (€)", { inputMode: "decimal" })}
          {champ("montant_tva", "TVA (€)", { inputMode: "decimal" })}
        </div>
      </div>

      <div style={s.card}>
        <label style={s.label}>Catégorie de frais généraux</label>
        <div style={{ position: "relative" }}>
          <select value={valeurs.categorie_fg} onChange={(e) => { setCategorieChoisie(true); set("categorie_fg")(e.target.value); }}
            style={{ ...s.input, borderColor: valeurs.categorie_fg ? T.border : SEMANTIC.warning.border, appearance: "none", WebkitAppearance: "none", MozAppearance: "none", paddingRight: 36, cursor: "pointer" }}>
            <option value="">Choisir la catégorie…</option>
            {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
          </select>
          <Icon as={ChevronDown} size={18} color={T.textSub} style={{ position: "absolute", right: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }} />
        </div>
        {proposition && valeurs.categorie_fg === proposition.categorie && !categorieChoisie && (
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 6 }}>Proposée d'après le dernier ticket ou facture de ce commerçant : vérifie qu'elle convient.</div>
        )}
        <label style={{ ...s.label, marginTop: SPACING.md }}>Note (facultative)</label>
        <input value={valeurs.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="ex. plein du camion, repas d'équipe…" style={s.input} />
        <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: SPACING.sm }}>
          Hors chantier : aucun coût ajouté à un chantier, jamais dans l'encours fournisseurs. Apparaît aussi dans l'onglet « Frais généraux » de Rapprochement factures.
        </div>
      </div>

      {controle.avertissements.length > 0 && <div style={s.alerte(SEMANTIC.warning)}>{controle.avertissements.map((a, i) => <div key={i}>{a}</div>)}</div>}
      {doublonVu && <div style={s.alerte(SEMANTIC.warning)}><Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} /> {doublonVu} Vérifie avant d'enregistrer.</div>}
      {saveErr && <div style={s.alerte(SEMANTIC.danger)}>{saveErr}</div>}
      {!controle.ok && <div style={{ marginBottom: 8, fontSize: FONT.sm.size, color: SEMANTIC.danger.color, textAlign: "center", fontWeight: 600 }}>{controle.erreurs.join(" ")}</div>}
      <button onClick={enregistrer} disabled={bloque} style={s.btnPrimary(bloque)}>
        {enCours ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />}
        {enCours ? "Enregistrement…" : doublonVu ? "Enregistrer quand même" : "Enregistrer le ticket"}
      </button>
      <Spin />
    </>
  );
}
