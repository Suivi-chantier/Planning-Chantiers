// Onglet « Tickets de caisse » de la page « Rapprochement factures »
// (projet banque-et-factures, tâche 7 ; page réservée aux admins).
//
// Un admin photographie un ticket avec son téléphone, choisit « chantier » ou
// « frais généraux », vérifie ce que l'IA a lu, enregistre. Aucun circuit
// nouveau : un ticket de chantier est enregistré comme dans « Saisie
// commande » (même table, même lecture, même coût chantier) ; un ticket de
// frais généraux comme une facture de frais généraux (tâche 6), de type
// « ticket ». Règles : ticketsCaisse.mjs ; base : ticketsCaisseDonnees.js.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  NATURE_CHANTIER, NATURE_FRAIS_GENERAUX, NATURES_TICKET,
  ticketVide, ligneTicketVide, valeursDepuisLectureChantier, valeursDepuisLectureFg,
  champsIllisibles, libelleChamp, controlerTicket, categorieProposeeTicket, doublonsTicket,
  ticketsDepuisDonnees, filtrerTickets, moisDisponiblesTickets, regrouperTickets, prixLigne, lignesARetenir,
} from "./ticketsCaisse.js";
import {
  lireTickets, lirePhasages, lireTicketChantier, envoyerPhotoChantier, archiverPhotoFg,
  enregistrerTicketChantier, enregistrerTicketFg, liensPhotosFg,
} from "./ticketsCaisseDonnees";
import { CATEGORIES_FG, libelleCategorieFg } from "./facturesFraisGeneraux.js";
import { NATURES_COUT } from "./saisieLotNature.js";
import { libelleMoisFg } from "./OngletFacturesFraisGeneraux.jsx";
import { FONT, RADIUS, SPACING, SEMANTIC, guessLotId, matchFournisseur, reconnaitreFournisseur } from "../constants";
import { Icon } from "../ui";
import { Camera, Image as ImageIcon, Loader2, Check, X, AlertTriangle, ChevronDown, ChevronLeft, Plus, Trash2, Receipt, Building2, HardHat, FileText, CheckCircle2 } from "lucide-react";
import { MentionPaiement } from "./PaiementsBanque.jsx";

const eur = (n) => (n == null || n === "" || !Number.isFinite(Number(n)) ? "—" : `${Number(n).toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`);
const dateFr = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR") : "date inconnue");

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
    badge: (sem) => ({ fontSize: FONT.xs.size, fontWeight: 700, padding: "4px 8px", borderRadius: RADIUS.pill, color: sem.color, background: sem.bg, border: `1px solid ${sem.border}`, whiteSpace: "nowrap", flexShrink: 0 }),
    alerte: (sem) => ({ background: sem.bg, border: `1px solid ${sem.border}`, borderRadius: RADIUS.lg, padding: SPACING.md, marginBottom: SPACING.md, fontSize: FONT.sm.size, color: T.text }),
  };
}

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

const Spin = () => <style>{`@keyframes spinkf{to{transform:rotate(360deg)}}.spin{animation:spinkf 1s linear infinite}`}</style>;

export default function OngletTicketsCaisse({ T, acc, profil, chantiers = [], lots = [], fournisseurs = [], facturesFg = [], analyserFacture, onFgModifie, paiements = null }) {
  const s = styles(T, acc);
  const [etape, setEtape] = useState("liste"); // liste | photo | lecture | revue
  const [donnees, setDonnees] = useState({ commandes: [], factures: [], erreur: "" });
  const [chargement, setChargement] = useState(true);
  const [filtres, setFiltres] = useState({ mois: "", nature: "" });
  const [succes, setSucces] = useState("");
  const [detail, setDetail] = useState(null);
  const [phasages, setPhasages] = useState([]);
  // Saisie en cours
  const [nature, setNature] = useState(NATURE_CHANTIER);
  const [photos, setPhotos] = useState([]); // [{ file, preview }]
  const [valeurs, setValeurs] = useState(ticketVide());
  const [illisibles, setIllisibles] = useState([]);
  const [extraction, setExtraction] = useState(null);
  const [tvaLue, setTvaLue] = useState("");
  const [sansFournisseur, setSansFournisseur] = useState(false); // « ce n'est pas ce fournisseur »
  const [categorieChoisie, setCategorieChoisie] = useState(false);
  const [lectureErr, setLectureErr] = useState("");
  const [photoUrl, setPhotoUrl] = useState("");      // chantier : photo publique (comme Saisie commande)
  const [fichiers, setFichiers] = useState(null);    // frais généraux : chemins archivés (null = pas encore / échec)
  const [photoErr, setPhotoErr] = useState("");
  const [enCours, setEnCours] = useState(false);
  const [saveErr, setSaveErr] = useState("");
  const fileCam = useRef(null);
  const fileGal = useRef(null);

  const recharger = useCallback(async () => {
    setChargement(true);
    setDonnees(await lireTickets());
    setChargement(false);
  }, []);
  useEffect(() => { recharger(); lirePhasages().then(setPhasages); }, [recharger]);

  const tickets = useMemo(() => ticketsDepuisDonnees(donnees), [donnees]);
  const nomChantier = (id) => chantiers.find((c) => String(c.id) === String(id))?.nom || id;

  // Fournisseur reconnu d'après le nom lu (chantier : même règle que Saisie
  // commande ; frais généraux : TVA puis nom, comme une facture). Jamais créé.
  const fournisseurReconnu = useMemo(() => {
    if (sansFournisseur || !valeurs.commercant.trim()) return null;
    if (valeurs.nature === NATURE_FRAIS_GENERAUX) return reconnaitreFournisseur({ tva: tvaLue, nom: valeurs.commercant }, fournisseurs).fournisseur;
    return matchFournisseur(valeurs.commercant, fournisseurs).fournisseur;
  }, [sansFournisseur, valeurs.commercant, valeurs.nature, tvaLue, fournisseurs]);

  const proposition = valeurs.nature === NATURE_FRAIS_GENERAUX
    ? categorieProposeeTicket({ fournisseurId: fournisseurReconnu?.id || "", commercant: valeurs.commercant, factures: facturesFg })
    : null;
  useEffect(() => {
    if (etape === "revue" && valeurs.nature === NATURE_FRAIS_GENERAUX && !categorieChoisie && proposition && valeurs.categorie_fg !== proposition.categorie) {
      setValeurs((v) => ({ ...v, categorie_fg: proposition.categorie }));
    }
  }, [etape, valeurs.nature, valeurs.categorie_fg, categorieChoisie, proposition]);

  const nouveau = () => {
    setNature(NATURE_CHANTIER); setPhotos([]); setValeurs(ticketVide()); setIllisibles([]); setExtraction(null); setTvaLue("");
    setSansFournisseur(false); setCategorieChoisie(false); setLectureErr(""); setPhotoUrl(""); setFichiers(null); setPhotoErr("");
    setSaveErr(""); setSucces(""); setEtape("photo");
  };
  const ajouterPhotos = (liste) => {
    const files = Array.from(liste || []).filter((f) => String(f.type || "").startsWith("image/"));
    if (files.length) setPhotos((p) => [...p, ...files.map((file) => ({ file, preview: URL.createObjectURL(file) }))]);
  };

  const envoyerPhotos = async (nat) => {
    setPhotoErr("");
    if (nat === NATURE_CHANTIER) {
      const r = await envoyerPhotoChantier(photos[0].file);
      if (r.error) setPhotoErr(`Photo non enregistrée (${r.error}) : le ticket peut être enregistré sans photo.`);
      else setPhotoUrl(r.url);
      return;
    }
    const rs = await Promise.all(photos.map((p) => archiverPhotoFg(p.file)));
    const ko = rs.find((r) => r.error);
    if (ko) { setFichiers(null); setPhotoErr(`Archivage de la photo impossible (${ko.error}) : réessaie avant d'enregistrer.`); }
    else setFichiers(rs.map((r) => r.path));
  };

  const lire = async () => {
    if (!photos.length) return;
    setEtape("lecture"); setLectureErr("");
    const files = photos.map((p) => p.file);
    const [, lecture] = await Promise.allSettled([
      envoyerPhotos(nature),
      nature === NATURE_CHANTIER ? lireTicketChantier(files) : analyserFacture(files, "", {}),
    ]);
    if (lecture.status === "fulfilled" && lecture.value) {
      const p = lecture.value;
      const v = nature === NATURE_CHANTIER
        ? valeursDepuisLectureChantier(p, { devinerLot: guessLotId, lotsConnus: lots.map((l) => l.id) })
        : valeursDepuisLectureFg(p);
      setValeurs(v);
      setIllisibles(champsIllisibles(v));
      setExtraction(p);
      setTvaLue(nature === NATURE_FRAIS_GENERAUX ? (p.tva_fournisseur || "") : "");
    } else {
      setValeurs(ticketVide(nature));
      setIllisibles(["commercant", "date", "montant_ttc", "montant_ht", "montant_tva"]);
      setLectureErr(`${lecture.reason?.message || "Lecture impossible"} — saisis les informations à la main.`);
    }
    setEtape("revue");
  };

  const controle = controlerTicket(valeurs);
  const photoPrete = valeurs.nature === NATURE_CHANTIER || Array.isArray(fichiers);
  const bloque = enCours || !controle.ok || !photoPrete;

  const enregistrer = async () => {
    if (bloque) return;
    const doublons = doublonsTicket(valeurs, tickets);
    if (doublons.length && !window.confirm(`Doublon possible : un ticket ${doublons[0].commercant} du ${dateFr(doublons[0].date)}${doublons[0].montantTtc != null ? ` (${eur(doublons[0].montantTtc)} TTC)` : ""} est déjà enregistré.\n\nEnregistrer quand même ?`)) return;
    setEnCours(true); setSaveErr("");
    const saisiPar = profil?.nom || profil?.email || null;
    const fournisseur = fournisseurReconnu ? { id: fournisseurReconnu.id, nom: fournisseurReconnu.nom, regles_numero: fournisseurReconnu.regles_numero } : null;
    const r = valeurs.nature === NATURE_CHANTIER
      ? await enregistrerTicketChantier(valeurs, {
          fournisseur, saisiPar, photoUrl: photoUrl || null,
          phasageId: phasages.find((p) => String(p.chantier_id) === String(valeurs.chantier_id))?.id || null,
        })
      : await enregistrerTicketFg(valeurs, { fournisseur, saisiPar, fichiers, extraction });
    setEnCours(false);
    if (r.erreur) { setSaveErr(r.erreur); return; }
    if (valeurs.nature === NATURE_FRAIS_GENERAUX && onFgModifie) await onFgModifie();
    await recharger();
    setSucces(valeurs.nature === NATURE_CHANTIER
      ? `Ticket ${valeurs.commercant} enregistré sur ${nomChantier(valeurs.chantier_id)} : il compte dans le coût du chantier et apparaît dans « Scanner un document ».`
      : `Ticket ${valeurs.commercant} enregistré en frais généraux (${libelleCategorieFg(valeurs.categorie_fg)}).`);
    setEtape("liste");
  };

  const Entete = ({ titre, retour }) => (
    <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.md }}>
      <button onClick={retour} aria-label="Retour" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 38, height: 38, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer", flexShrink: 0 }}>
        <Icon as={ChevronLeft} size={20} />
      </button>
      <div style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{titre}</div>
    </div>
  );

  // ════════════ PHOTO ════════════
  if (etape === "photo") {
    return (
      <>
        <Entete titre="Ticket de caisse" retour={() => setEtape("liste")} />
        <div style={s.card}>
          <label style={s.label}>Ce ticket concerne</label>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            {[[NATURE_CHANTIER, "Un chantier", "Matériaux, quincaillerie… : coût du chantier", HardHat],
              [NATURE_FRAIS_GENERAUX, "Frais généraux", "Carburant, repas, fournitures… : hors chantier", Building2]].map(([id, titre, sous, ic]) => {
              const actif = nature === id;
              return (
                <button key={id} onClick={() => setNature(id)} aria-pressed={actif} style={{
                  textAlign: "left", padding: 12, borderRadius: RADIUS.md, cursor: "pointer", fontFamily: "inherit",
                  border: `2px solid ${actif ? acc.accent : T.border}`, background: actif ? acc.bg10 : T.bg, color: T.text,
                }}>
                  <div style={{ fontWeight: 800, fontSize: FONT.base.size, display: "flex", alignItems: "center", gap: 6 }}>
                    <Icon as={actif ? CheckCircle2 : ic} size={16} color={actif ? acc.accent : T.textSub} />{titre}
                  </div>
                  <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 2 }}>{sous}</div>
                </button>
              );
            })}
          </div>
        </div>

        <input ref={fileCam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => { ajouterPhotos(e.target.files); e.target.value = ""; }} />
        <input ref={fileGal} type="file" accept="image/*" multiple hidden onChange={(e) => { ajouterPhotos(e.target.files); e.target.value = ""; }} />

        {photos.length > 0 && (
          <div style={{ ...s.card, display: "flex", flexWrap: "wrap", gap: 10 }}>
            {photos.map((p, i) => (
              <div key={i} style={{ position: "relative", width: 84, height: 84 }}>
                <img src={p.preview} alt="" style={{ width: 84, height: 84, objectFit: "cover", borderRadius: RADIUS.md, border: `1px solid ${T.border}` }} />
                <button onClick={() => setPhotos((l) => l.filter((_, j) => j !== i))} aria-label="Retirer" style={{ position: "absolute", top: -7, right: -7, width: 22, height: 22, borderRadius: "50%", background: SEMANTIC.danger.color, color: "#fff", border: "none", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}><Icon as={X} size={12} /></button>
              </div>
            ))}
          </div>
        )}

        <button onClick={() => fileCam.current?.click()} style={{ ...s.btnSecondaire(false), marginBottom: SPACING.sm }}>
          <Icon as={Camera} size={20} /> {photos.length ? "Ajouter une photo (ticket long)" : "Prendre le ticket en photo"}
        </button>
        <button onClick={() => fileGal.current?.click()} style={{ ...s.btnSecondaire(false), marginBottom: SPACING.lg }}>
          <Icon as={ImageIcon} size={18} /> Choisir dans la galerie
        </button>
        <button onClick={lire} disabled={!photos.length} style={s.btnPrimary(!photos.length)}>
          <Icon as={Receipt} size={20} /> Lire le ticket
        </button>
      </>
    );
  }

  // ════════════ LECTURE ════════════
  if (etape === "lecture") {
    return (
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", padding: "40px 0" }}>
        {photos[0]?.preview && <img src={photos[0].preview} alt="" style={{ width: 140, height: 140, objectFit: "cover", borderRadius: RADIUS.lg, marginBottom: SPACING.lg, opacity: 0.5 }} />}
        <Icon as={Loader2} size={34} color={acc.accent} className="spin" />
        <div style={{ marginTop: SPACING.md, fontWeight: 600 }}>Lecture du ticket…</div>
        <div style={{ marginTop: 4, fontSize: FONT.sm.size, color: T.textSub }}>commerçant, date, montants{nature === NATURE_CHANTIER ? ", articles" : ""}</div>
        <Spin />
      </div>
    );
  }

  // ════════════ REVUE ════════════
  if (etape === "revue") {
    const set = (k) => (val) => setValeurs((v) => ({ ...v, [k]: val }));
    const setLigne = (i, k, val) => setValeurs((v) => ({ ...v, lignes: v.lignes.map((l, j) => (j === i ? { ...l, [k]: val } : l)) }));
    const illisible = (k) => illisibles.includes(k);
    const champ = (k, lib, props = {}) => (
      <div>
        <label style={s.label}>{lib}</label>
        <input value={valeurs[k]} onChange={(e) => set(k)(e.target.value)} {...props}
          style={{ ...s.input, borderColor: illisible(k) && !String(valeurs[k] || "").trim() ? SEMANTIC.warning.border : T.border }} />
        {illisible(k) && <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 4 }}>Illisible sur le ticket{String(valeurs[k] || "").trim() ? " — saisi à la main" : ""}</div>}
      </div>
    );
    const totalLignes = lignesARetenir(valeurs.lignes).reduce((n, l) => (prixLigne(l) != null ? n + prixLigne(l) : n), 0);
    return (
      <>
        <Entete titre={valeurs.nature === NATURE_CHANTIER ? "Ticket de chantier" : "Ticket de frais généraux"} retour={() => setEtape("photo")} />
        {lectureErr && <div style={s.alerte(SEMANTIC.warning)}><Icon as={AlertTriangle} size={16} color={SEMANTIC.warning.color} /> {lectureErr}</div>}
        {!lectureErr && illisibles.length > 0 && (
          <div style={s.alerte(SEMANTIC.warning)}>
            Non lu sur le ticket : {illisibles.map(libelleChamp).join(", ")}. Ces valeurs restent vides tant qu'elles ne sont pas saisies (jamais 0).
          </div>
        )}
        {photoErr && (
          <div style={s.alerte(valeurs.nature === NATURE_CHANTIER ? SEMANTIC.warning : SEMANTIC.danger)}>
            {photoErr}
            {valeurs.nature === NATURE_FRAIS_GENERAUX && <button onClick={() => envoyerPhotos(NATURE_FRAIS_GENERAUX)} style={{ ...s.btnSecondaire(false), marginTop: SPACING.sm }}>Réessayer l'archivage</button>}
          </div>
        )}

        <div style={s.card}>
          {champ("commercant", "Commerçant")}
          <div style={{ fontSize: FONT.sm.size, color: T.textSub, margin: "6px 0 10px" }}>
            {fournisseurReconnu
              ? <>Rattaché au fournisseur <strong style={{ color: T.text }}>{fournisseurReconnu.nom}</strong>. <button onClick={() => setSansFournisseur(true)} style={{ background: "none", border: "none", color: acc.accent, cursor: "pointer", padding: 0, fontFamily: "inherit", fontSize: "inherit" }}>Ce n'est pas lui</button></>
              : <>Commerçant ponctuel : son nom est gardé tel quel, aucun fournisseur n'est créé.{sansFournisseur && <> <button onClick={() => setSansFournisseur(false)} style={{ background: "none", border: "none", color: acc.accent, cursor: "pointer", padding: 0, fontFamily: "inherit", fontSize: "inherit" }}>Rechercher à nouveau</button></>}</>}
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

        {valeurs.nature === NATURE_CHANTIER ? (
          <div style={s.card}>
            <label style={s.label}>Chantier</label>
            <Selecteur T={T} value={valeurs.chantier_id} onChange={set("chantier_id")} style={{ ...s.input, borderColor: valeurs.chantier_id ? T.border : SEMANTIC.warning.border }}>
              <option value="">Choisir le chantier…</option>
              {chantiers.map((c) => <option key={c.id} value={c.id}>{c.nom || c.id}</option>)}
            </Selecteur>
            <label style={{ ...s.label, marginTop: SPACING.md }}>Articles ({eur(totalLignes)} HT)</label>
            {valeurs.lignes.map((l, i) => (
              <div key={i} style={{ border: `1px solid ${T.border}`, borderRadius: RADIUS.md, padding: 10, marginBottom: 8 }}>
                <div style={{ display: "flex", gap: 8, marginBottom: 8 }}>
                  <input value={l.libelle} onChange={(e) => setLigne(i, "libelle", e.target.value)} placeholder="Article" style={{ ...s.input, flex: 1 }} />
                  {valeurs.lignes.length > 1 && (
                    <button onClick={() => setValeurs((v) => ({ ...v, lignes: v.lignes.filter((_, j) => j !== i) }))} aria-label="Retirer la ligne" style={{ background: "none", border: `1px solid ${T.border}`, borderRadius: RADIUS.md, color: SEMANTIC.danger.color, cursor: "pointer", width: 42 }}><Icon as={Trash2} size={16} /></button>
                  )}
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1.4fr 1.2fr", gap: 8 }}>
                  <input value={l.prix_total} onChange={(e) => setLigne(i, "prix_total", e.target.value)} placeholder="Prix HT" inputMode="decimal"
                    style={{ ...s.input, borderColor: prixLigne(l) == null ? SEMANTIC.warning.border : T.border }} />
                  <Selecteur T={T} value={l.lot_id} onChange={(val) => setLigne(i, "lot_id", val)} style={{ ...s.input, borderColor: l.lot_id ? T.border : SEMANTIC.warning.border }}>
                    <option value="">Lot…</option>
                    {lots.map((x) => <option key={x.id} value={x.id}>{x.label}</option>)}
                  </Selecteur>
                  <Selecteur T={T} value={l.nature} onChange={(val) => setLigne(i, "nature", val)} style={s.input}>
                    {NATURES_COUT.map((n) => <option key={n.id} value={n.id}>{n.label}</option>)}
                  </Selecteur>
                </div>
                {prixLigne(l) == null && <div style={{ fontSize: FONT.xs.size, color: SEMANTIC.warning.color, marginTop: 4 }}>Prix HT illisible : à saisir (sinon pas de coût chantier).</div>}
              </div>
            ))}
            <button onClick={() => setValeurs((v) => ({ ...v, lignes: [...v.lignes, ligneTicketVide()] }))} style={{ ...s.btnSecondaire(false), padding: 10 }}>
              <Icon as={Plus} size={16} /> Ajouter une ligne
            </button>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: SPACING.sm }}>
              Enregistré comme un ticket de « Scanner un document » (achat comptoir payé) : même coût chantier, modifiable ensuite depuis « Scanner un document ».
            </div>
          </div>
        ) : (
          <div style={s.card}>
            <label style={s.label}>Catégorie de frais généraux</label>
            <Selecteur T={T} value={valeurs.categorie_fg} onChange={(val) => { setCategorieChoisie(true); set("categorie_fg")(val); }} style={{ ...s.input, borderColor: valeurs.categorie_fg ? T.border : SEMANTIC.warning.border }}>
              <option value="">Choisir la catégorie…</option>
              {CATEGORIES_FG.map((c) => <option key={c.id} value={c.id}>{c.libelle}</option>)}
            </Selecteur>
            {proposition && valeurs.categorie_fg === proposition.categorie && !categorieChoisie && (
              <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: 6 }}>Proposée d'après le dernier ticket ou facture de ce commerçant : vérifie qu'elle convient.</div>
            )}
            <label style={{ ...s.label, marginTop: SPACING.md }}>Note (facultative)</label>
            <input value={valeurs.notes} onChange={(e) => set("notes")(e.target.value)} placeholder="ex. plein du camion, repas d'équipe…" style={s.input} />
            <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginTop: SPACING.sm }}>
              Hors chantier : aucun coût ajouté à un chantier, jamais dans l'encours fournisseurs. Apparaît aussi dans l'onglet « Frais généraux ».
            </div>
          </div>
        )}

        {controle.avertissements.length > 0 && <div style={s.alerte(SEMANTIC.warning)}>{controle.avertissements.map((a, i) => <div key={i}>{a}</div>)}</div>}
        {saveErr && <div style={s.alerte(SEMANTIC.danger)}>{saveErr}</div>}
        {!controle.ok && <div style={{ marginBottom: 8, fontSize: FONT.sm.size, color: SEMANTIC.danger.color, textAlign: "center", fontWeight: 600 }}>{controle.erreurs.join(" ")}</div>}
        <button onClick={enregistrer} disabled={bloque} style={s.btnPrimary(bloque)}>
          {enCours ? <Icon as={Loader2} size={20} className="spin" /> : <Icon as={Check} size={20} strokeWidth={2.5} />}
          {enCours ? "Enregistrement…" : "Enregistrer le ticket"}
        </button>
        <Spin />
      </>
    );
  }

  // ════════════ LISTE ════════════
  const mois = moisDisponiblesTickets(tickets);
  const filtres_ = filtrerTickets(tickets, filtres);
  const { groupes, totalTtc, sansTtc, nombre } = regrouperTickets(filtres_);
  const filtre = filtres.mois || filtres.nature;
  return (
    <>
      <button onClick={nouveau} style={{ ...s.btnPrimary(false), marginBottom: SPACING.md }}>
        <Icon as={Camera} size={20} strokeWidth={2.2} /> Ticket de caisse
      </button>
      {succes && <div style={s.alerte(SEMANTIC.success)}><Icon as={CheckCircle2} size={16} color={SEMANTIC.success.color} /> {succes}</div>}
      <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.md }}>
        Photographie un ticket : l'application lit le commerçant, la date et les montants. Un ticket de chantier compte dans le coût du chantier
        comme ceux de « Scanner un document » ; un ticket de frais généraux n'entre dans aucun chantier.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: SPACING.md }}>
        <div>
          <label style={s.label}>Mois</label>
          <Selecteur T={T} style={s.input} value={filtres.mois} onChange={(v) => setFiltres((f) => ({ ...f, mois: v }))}>
            <option value="">Tous les mois</option>
            {mois.map((m) => <option key={m} value={m}>{libelleMoisFg(m)}</option>)}
          </Selecteur>
        </div>
        <div>
          <label style={s.label}>Nature</label>
          <Selecteur T={T} style={s.input} value={filtres.nature} onChange={(v) => setFiltres((f) => ({ ...f, nature: v }))}>
            <option value="">Toutes</option>
            {NATURES_TICKET.map((n) => <option key={n.id} value={n.id}>{n.libelle}</option>)}
          </Selecteur>
        </div>
      </div>

      {donnees.erreur ? (
        <div style={s.alerte(SEMANTIC.danger)}>
          Liste des tickets illisible : {donnees.erreur}
          <button onClick={recharger} style={{ ...s.btnSecondaire(false), marginTop: SPACING.sm }}>Réessayer</button>
        </div>
      ) : chargement ? (
        <div style={{ textAlign: "center", padding: 30, color: T.textSub }}><Icon as={Loader2} size={22} className="spin" /> Chargement…</div>
      ) : nombre === 0 ? (
        <div style={{ ...s.card, textAlign: "center", color: T.textSub }}>{filtre ? "Aucun ticket pour ces filtres." : "Aucun ticket enregistré pour l'instant."}</div>
      ) : (
        <>
          <div style={{ ...s.card, display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span style={{ fontSize: FONT.sm.size, color: T.textSub }}>{nombre} ticket{nombre > 1 ? "s" : ""}{filtre ? " (filtrés)" : ""}</span>
            <span style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{eur(totalTtc)} TTC</span>
            {sansTtc > 0 && <span style={{ width: "100%", fontSize: FONT.xs.size, color: SEMANTIC.warning.color }}>{sansTtc} ticket{sansTtc > 1 ? "s" : ""} sans montant TTC connu (saisis avant les tickets de caisse ou illisibles), non compté{sansTtc > 1 ? "s" : ""} dans ce total.</span>}
          </div>
          {groupes.map((g) => (
            <div key={g.mois} style={{ marginBottom: SPACING.md }}>
              <div style={{ fontSize: FONT.sm.size, fontWeight: 800, color: acc.accent, margin: "10px 2px 6px" }}>
                <span style={{ textTransform: "capitalize" }}>{libelleMoisFg(g.mois)}</span>
                <span style={{ color: T.textSub, fontWeight: 600 }}> · {g.tickets.length} ticket{g.tickets.length > 1 ? "s" : ""} · {eur(g.totalTtc)} TTC{g.sansTtc ? ` · ${g.sansTtc} sans TTC` : ""}</span>
              </div>
              {g.tickets.map((t) => (
                <div key={t.id} onClick={() => setDetail(t)} style={{ ...s.card, marginBottom: SPACING.sm, display: "flex", gap: 12, alignItems: "center", cursor: "pointer" }}>
                  <div style={{ width: 34, height: 34, borderRadius: RADIUS.md, background: T.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                    <Icon as={t.nature === NATURE_CHANTIER ? HardHat : Building2} size={16} color={T.textSub} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, color: T.text, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{t.commercant || "Commerçant ?"}</div>
                    <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>
                      {dateFr(t.date)} · {t.nature === NATURE_CHANTIER ? (t.chantiers.map(nomChantier).join(", ") || "sans chantier") : libelleCategorieFg(t.categorie)}
                    </div>
                    <MentionPaiement T={T} paiements={paiements} type={t.origine === "commande" ? "commande" : "facture"} id={t.sourceId} />
                  </div>
                  <div style={{ textAlign: "right", flexShrink: 0 }}>
                    <div style={{ fontWeight: 700 }}>{t.montantTtc != null ? `${eur(t.montantTtc)} TTC` : <span style={{ color: SEMANTIC.warning.color, fontWeight: 600, fontSize: FONT.sm.size }}>TTC inconnu</span>}</div>
                    <span style={s.badge(t.nature === NATURE_CHANTIER ? SEMANTIC.info : SEMANTIC.success)}>{t.nature === NATURE_CHANTIER ? "Chantier" : "Frais généraux"}</span>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </>
      )}
      {detail && <DetailTicket T={T} acc={acc} ticket={detail} nomChantier={nomChantier} onClose={() => setDetail(null)} />}
      <Spin />
    </>
  );
}

function DetailTicket({ T, acc, ticket: t, nomChantier, onClose }) {
  const s = styles(T, acc);
  const [liens, setLiens] = useState(t.photoUrl ? [t.photoUrl] : []);
  useEffect(() => {
    let vivant = true;
    if (t.origine === "facture" && t.fichiers.length) liensPhotosFg(t.fichiers).then((l) => { if (vivant) setLiens(l); });
    return () => { vivant = false; };
  }, [t]);
  const ligne = (lib, val) => (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: FONT.sm.size }}>
      <span style={{ color: T.textSub }}>{lib}</span><span style={{ fontWeight: 600, textAlign: "right" }}>{val}</span>
    </div>
  );
  return (
    <div onClick={onClose} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.5)", zIndex: 1000, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: T.bg, width: "100%", maxWidth: 620, maxHeight: "90vh", overflowY: "auto", borderRadius: `${RADIUS.lg}px ${RADIUS.lg}px 0 0`, padding: SPACING.lg, boxSizing: "border-box" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: SPACING.md }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: FONT.lg?.size || 18, fontWeight: 800 }}>{t.commercant || "Commerçant ?"}</div>
            <div style={{ fontSize: FONT.sm.size, color: T.textSub }}>Ticket de caisse{t.numero ? ` · N° ${t.numero}` : ""}</div>
          </div>
          <button onClick={onClose} aria-label="Fermer" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: RADIUS.md, width: 36, height: 36, display: "flex", alignItems: "center", justifyContent: "center", color: T.text, cursor: "pointer" }}><Icon as={X} size={18} /></button>
        </div>
        <div style={s.card}>
          {ligne("Nature", t.nature === NATURE_CHANTIER ? "Chantier" : "Frais généraux")}
          {t.nature === NATURE_CHANTIER
            ? ligne("Chantier", t.chantiers.map(nomChantier).join(", ") || "aucun")
            : ligne("Catégorie", libelleCategorieFg(t.categorie))}
          {ligne("Date", dateFr(t.date))}
          {ligne("Montant TTC", t.montantTtc != null ? eur(t.montantTtc) : "inconnu")}
          {ligne("Montant HT", t.montantHt != null ? eur(t.montantHt) : "inconnu")}
          {t.nature === NATURE_CHANTIER
            ? ligne("Coût chantier (lignes)", `${t.coutChantier != null ? `${eur(t.coutChantier)} HT` : "aucun"}${t.lignesSansPrix ? ` · ${t.lignesSansPrix} ligne(s) sans prix` : ""}`)
            : ligne("Coût chantier", "aucun (frais généraux)")}
          {t.saisiPar && ligne("Saisi par", t.saisiPar)}
        </div>
        {t.nature === NATURE_CHANTIER && <div style={{ fontSize: FONT.sm.size, color: T.textSub, marginBottom: SPACING.md }}>Pour corriger les articles, le lot ou le chantier : « Scanner un document ».</div>}
        {liens.length > 0 && (
          <div style={{ ...s.card, display: "flex", flexWrap: "wrap", gap: 10 }}>
            {liens.map((u, i) => (u
              ? <a key={i} href={u} target="_blank" rel="noreferrer" style={{ display: "inline-flex", alignItems: "center", gap: 6, color: acc.accent, fontWeight: 600, fontSize: FONT.sm.size }}><Icon as={FileText} size={16} /> Photo {liens.length > 1 ? i + 1 : "du ticket"}</a>
              : <span key={i} style={{ fontSize: FONT.sm.size, color: SEMANTIC.warning.color }}>Photo {i + 1} illisible</span>))}
          </div>
        )}
      </div>
    </div>
  );
}
