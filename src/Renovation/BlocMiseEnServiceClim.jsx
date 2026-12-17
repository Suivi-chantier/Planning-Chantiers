// src/Renovation/BlocMiseEnServiceClim.jsx — bloc « Mise en service clim » de
// la fiche d'un chantier clim (projet Profero Énergie, tâche 4 ;
// docs/projets/profero-energie.md, étape 4).
//
// Affiché seulement pour un chantier clim (chantier.est_clim === true, test
// fait par PageChantiers). Permet de créer, enregistrer et relire une ou
// plusieurs fiches de mise en service, en brouillon.
//
// Tâche 5 : « Faire signer le client » (actif seulement si la fiche
// enregistrée est complète, sinon la liste des champs manquants reste
// affichée) ; signature manuscrite du client à l'écran (nom, date et heure),
// puis du technicien si la case est cochée, avec la fenêtre de la fiche
// sécurité (SignatureFicheSecurite.jsx). Une fiche signée est figée (la base
// refuse toute modification), son PDF se télécharge, et « Refaire une mise en
// service » crée une nouvelle fiche, l'ancienne restant consultable.
// Un essai d'étanchéité non OK n'empêche pas de signer : l'alerte reste
// affichée à l'écran et dans le PDF.
//
// Règles (fiche vide, charge totale, champs manquants) : miseEnServiceClim.mjs
// (module pur). Lecture / écriture : miseEnServiceClimDonnees.js.
// Lecture seule quand la fiche ne permet pas d'enregistrer (peutEnregistrer
// faux) — ce n'est pas un droit d'accès : la base décide.
//
// Pôle Énergie, tâche B.1 : contrôles bloquants avant signature (habilitation
// fluides du technicien, détecteur de fuites étalonné, attestation de capacité
// du coffre), règles dans src/Energie/controlesMiseEnService.mjs. Vérifiés à
// l'ouverture de la fiche, de nouveau au clic sur « Faire signer le client » et
// juste avant d'enregistrer la signature. Tant qu'ils ne sont pas vérifiés, ou
// si une lecture échoue, la signature reste impossible.
import React, { useCallback, useEffect, useState } from "react";
import { Wrench, Plus, AlertTriangle, PenLine, FileDown, RotateCcw, Lock, Printer } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import {
  ficheVide, uniteVide, chargeTotale, texteAComplete, champsManquants, alerteEtancheite, versLigne, depuisLigne,
  resumeFiche, listeTechniciens, TYPES_UNITE, TYPES_FLUIDE, UNITES_VIDE, RESULTATS_ETANCHEITE, LIBELLE_STATUT, A_RENSEIGNER,
  estSignee, etatSignature, TEXTE_ENGAGEMENT_CLIENT,
} from "./miseEnServiceClim.js";
import {
  chargerMisesEnService, chargerReferentielMiseEnService, creerMiseEnService, enregistrerMiseEnService,
  signerMiseEnService, refaireMiseEnService, blobVersDataUrl,
} from "./miseEnServiceClimDonnees.js";
import { telechargerPdfMiseEnService } from "./miseEnServiceClimPdfRendu.js";
import { telechargerEtiquettesFluide } from "./miseEnServiceClimEtiquetteRendu.js";
import { dateHeureFr } from "./securitePdf.js";
import { empreinteCourte } from "./securiteVersion.js";
import { chargerClients, libelleClient } from "./clientsDonnees.js";
import { clientEffectifId } from "./progbatAutomatisation.js";
import SignatureFicheSecurite from "./SignatureFicheSecurite.jsx";
import { dateDuJour } from "./dateDuJour.js";
import { controlesMiseEnService, etatSignatureAvecControles, ETATS_CONTROLE } from "../Energie/controlesMiseEnService.js";
import { chargerDonneesControles } from "../Energie/controlesMiseEnServiceDonnees.js";
import PhotosMiseEnServiceClim from "./PhotosMiseEnServiceClim.jsx";

export const TITRE_BLOC_MISE_EN_SERVICE = "Mise en service clim";

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });
const grille = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 10 };
const sousTitre = (T) => ({ fontSize: FONT.sm.size, fontWeight: 800, color: T?.text, margin: "14px 0 8px" });

function Champ({ label, T, children }) {
  return <label style={{ display: "block" }}><span style={etiquette(T)}>{label}</span>{children}</label>;
}

export default function BlocMiseEnServiceClim({ chantier, operation = null, peutEnregistrer = false, auteur = null, T, acc = {}, carte, titre }) {
  const chantierId = chantier?.id || null;
  const lectureSeule = !peutEnregistrer;
  const [liste, setListe] = useState(null);           // null = pas encore lue ou illisible
  const [erreurLecture, setErreurLecture] = useState(null);
  const [referentiel, setReferentiel] = useState({ techniciens: null, attestationCapacite: "", erreur: null });
  const [edition, setEdition] = useState(null);       // { id|null, updatedAt, fiche, ligne }
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);       // { type, texte }
  const [clients, setClients] = useState({ charge: false, liste: [], erreur: null });
  const [signature, setSignature] = useState(null);   // null | { etape: "client" | "technicien", client }
  const [avecTechnicien, setAvecTechnicien] = useState(true);
  const [donneesControles, setDonneesControles] = useState(null); // null = pas encore lues

  // Tâche B.1 : relit habilitations, outillage et coffre, et renvoie les contrôles de la fiche.
  const verifierControles = useCallback(async (technicienNom) => {
    const d = await chargerDonneesControles();
    setDonneesControles(d);
    return controlesMiseEnService({ ...d, technicienNom, aujourdhui: dateDuJour() });
  }, []);

  const recharger = useCallback(async () => {
    const r = await chargerMisesEnService(chantierId);
    setListe(r.liste);
    setErreurLecture(r.erreur);
  }, [chantierId]);

  // Tâche B.1 : données des contrôles lues à l'ouverture d'une fiche non signée.
  const ficheOuverteNonSignee = !!edition?.id && edition?.ligne?.statut !== "signee";
  useEffect(() => {
    if (!ficheOuverteNonSignee) return;
    let annule = false;
    chargerDonneesControles().then((d) => { if (!annule) setDonneesControles(d); });
    return () => { annule = true; };
  }, [ficheOuverteNonSignee, edition?.id]);

  useEffect(() => {
    setEdition(null); setMessage(null); setListe(null); setErreurLecture(null);
    if (!chantierId) return;
    recharger();
    chargerReferentielMiseEnService().then(setReferentiel);
    chargerClients().then((r) => setClients({ charge: true, liste: r.clients || [], erreur: r.erreur || null }));
  }, [chantierId, recharger]);

  // Client du chantier (ou de l'opération) : figé dans la fiche signée.
  const idClient = clientEffectifId(chantier || {}, operation || {});
  const clientFiche = idClient ? clients.liste.find((c) => c.id === idClient) : null;
  const clientLibelle = clientFiche ? libelleClient(clientFiche) : null;
  const clientErreur = !clients.charge ? "chargement en cours" : clients.erreur ? clients.erreur : (idClient && !clientFiche ? "client introuvable" : null);
  const adresse = operation?.adresse || chantier?.adresse || null;

  const nouvelle = () => {
    setMessage(null);
    setEdition({ id: null, updatedAt: null, ligne: null, fiche: ficheVide({ attestationCapacite: referentiel.attestationCapacite }) });
  };
  const ouvrir = (ligne) => { setMessage(null); setEdition({ id: ligne.id, updatedAt: ligne.updated_at, ligne, fiche: depuisLigne(ligne) }); };
  const maj = (chemin, valeur) => setEdition((e) => {
    const fiche = structuredClone(e.fiche);
    let o = fiche;
    for (let i = 0; i < chemin.length - 1; i++) o = o[chemin[i]];
    o[chemin[chemin.length - 1]] = valeur;
    return { ...e, fiche };
  });

  const enregistrer = async () => {
    if (!edition || saving || lectureSeule || estSignee(edition.ligne)) return;
    setSaving(true); setMessage(null);
    const contenu = versLigne(edition.fiche);
    const r = edition.id
      ? await enregistrerMiseEnService(edition.id, contenu, { updatedAt: edition.updatedAt, auteur })
      : await creerMiseEnService(chantierId, contenu, auteur);
    setSaving(false);
    if (r.erreur || !r.ligne) {
      setMessage({ type: "err", texte: "Enregistrement impossible : " + (r.erreur || "erreur inconnue") });
      return;
    }
    setEdition({ id: r.ligne.id, updatedAt: r.ligne.updated_at, ligne: r.ligne, fiche: depuisLigne(r.ligne) });
    setMessage({ type: "ok", texte: "Fiche de mise en service enregistrée (brouillon)." });
    recharger();
  };

  // ── Tâche 5 : signature ──
  const signerEnBase = async (signatureClient, signatureTechnicien) => {
    const ctl = await verifierControles(edition.ligne?.technicien?.nom || "");
    if (!ctl.possible) return "Signature impossible : " + ctl.blocages.join(" ; ");
    const r = await signerMiseEnService({
      id: edition.id, updatedAtAttendu: edition.updatedAt, chantier, client: clientLibelle, adresse,
      signatureClient, signatureTechnicien, auteur,
    });
    if (r.erreur || !r.ligne) return "Signature impossible : " + (r.erreur || "erreur inconnue");
    setSignature(null);
    setEdition({ id: r.ligne.id, updatedAt: r.ligne.updated_at, ligne: r.ligne, fiche: depuisLigne(r.ligne) });
    setMessage({ type: "ok", texte: "Fiche signée : elle ne peut plus être modifiée. Le PDF est téléchargeable." });
    recharger();
    return null;
  };
  const apresSignatureClient = async ({ nom, png }) => {
    const client = { nom, image: await blobVersDataUrl(png) };
    if (avecTechnicien) { setSignature({ etape: "technicien", client }); return null; }
    return signerEnBase(client, null);
  };
  const apresSignatureTechnicien = async ({ nom, png }) => signerEnBase(signature.client, { nom, image: await blobVersDataUrl(png) });

  const telechargerPdf = async () => {
    setMessage(null);
    const r = await telechargerPdfMiseEnService(edition.ligne);
    if (r.erreur) setMessage({ type: "err", texte: "PDF impossible : " + r.erreur });
  };
  const refaire = async () => {
    if (saving || lectureSeule) return;
    setSaving(true); setMessage(null);
    const r = await refaireMiseEnService(edition.ligne, { auteur, attestationCapacite: referentiel.attestationCapacite });
    setSaving(false);
    if (r.erreur || !r.ligne) { setMessage({ type: "err", texte: "Nouvelle fiche impossible : " + (r.erreur || "erreur inconnue") }); return; }
    setEdition({ id: r.ligne.id, updatedAt: r.ligne.updated_at, ligne: r.ligne, fiche: depuisLigne(r.ligne) });
    setMessage({ type: "ok", texte: "Nouvelle fiche créée (brouillon) : matériel, fluide et technicien repris ; essais et mesures à refaire. L'ancienne fiche signée reste consultable." });
    recharger();
  };

  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: RADIUS.md,
    border: actif ? "none" : `1px solid ${T?.border}`, background: actif ? (acc.accent || "#FFC200") : "transparent",
    color: actif ? (acc.onAccent || "#111") : T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700,
    cursor: "pointer", minHeight: 36,
  });

  const f = edition?.fiche;
  const charge = f ? chargeTotale(f.fluide) : null;
  const manquants = f ? champsManquants(f) : [];
  const alerte = f ? alerteEtancheite(f) : null;
  const techniciens = f ? listeTechniciens(referentiel.techniciens, f.technicien.nom) : [];
  const signee = estSignee(edition?.ligne);
  const ro = lectureSeule || signee;
  const nomTechnicienEnregistre = edition?.ligne?.technicien?.nom || "";
  const controles = f && !signee && donneesControles
    ? controlesMiseEnService({ ...donneesControles, technicienNom: nomTechnicienEnregistre, aujourdhui: dateDuJour() })
    : null;
  const etatSig = f && !signee ? etatSignatureAvecControles(etatSignature({ ligne: edition.ligne, fiche: f, clientErreur }), controles) : null;
  const faireSigner = async () => {
    setMessage(null);
    const ctl = await verifierControles(nomTechnicienEnregistre);
    if (!ctl.possible) { setMessage({ type: "err", texte: "Signature impossible : " + ctl.blocages.join(" ; ") }); return; }
    setSignature({ etape: "client", client: null });
  };

  return (
    <div style={carte} data-bloc-mise-en-service-clim>
      <div style={titre}><Icon as={Wrench} size={13}/> {TITRE_BLOC_MISE_EN_SERVICE}</div>

      {erreurLecture && (
        <div role="alert" style={{ fontSize: FONT.xs.size + 1, fontWeight: 600, color: "#e15a5a", marginBottom: 8 }}>
          Fiches de mise en service illisibles : {erreurLecture}
        </div>
      )}
      {!erreurLecture && liste === null && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted }}>Chargement…</div>
      )}
      {liste && liste.length === 0 && !edition && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, marginBottom: 8 }}>Aucune fiche de mise en service pour ce chantier.</div>
      )}
      {liste && liste.length > 0 && (
        <ul style={{ listStyle: "none", padding: 0, margin: "0 0 10px" }}>
          {liste.map((l) => (
            <li key={l.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 0", borderBottom: `1px solid ${T?.border}` }}>
              <span style={{ flex: 1, fontSize: FONT.sm.size, color: T?.text, fontWeight: edition?.id === l.id ? 800 : 500 }}>{resumeFiche(l)}</span>
              <button type="button" onClick={() => ouvrir(l)} style={bouton(false)}>{edition?.id === l.id ? "Ouverte" : "Ouvrir"}</button>
            </li>
          ))}
        </ul>
      )}
      {!lectureSeule && liste && (
        <button type="button" onClick={nouvelle} style={bouton(!edition)}><Icon as={Plus} size={13}/> Nouvelle fiche de mise en service</button>
      )}

      {f && (
        <div data-edition-mise-en-service style={{ marginTop: 12 }}>
          <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, marginBottom: 6 }}>
            {edition.id ? "Fiche enregistrée" : "Nouvelle fiche (pas encore enregistrée)"} — statut : {LIBELLE_STATUT[f.statut] || f.statut}
            {edition.ligne?.refait_depuis ? " — refait une mise en service signée précédemment" : ""}
          </div>
          {signee && (
            <div data-fiche-signee role="status" style={{ marginBottom: 10, padding: "8px 10px", borderRadius: RADIUS.md, border: "1px solid #22c55e",
              fontSize: FONT.xs.size + 1, fontWeight: 600, color: T?.text, lineHeight: 1.5 }}>
              <Icon as={Lock} size={13}/> Fiche signée le {dateHeureFr(edition.ligne.signee_le)} par {edition.ligne.signature_client?.nom || "client non renseigné"} (client)
              {edition.ligne.signature_technicien ? ` et ${edition.ligne.signature_technicien.nom} (technicien)` : " — non signée par le technicien"}.
              {" "}Empreinte {empreinteCourte(edition.ligne.empreinte)}… Elle ne peut plus être modifiée : pour corriger, refaites une mise en service.
            </div>
          )}

          <Champ label="Date d'intervention" T={T}>
            <input type="date" disabled={ro} value={f.date_intervention} onChange={(e) => maj(["date_intervention"], e.target.value)} style={{ ...champ(T), maxWidth: 200 }}/>
          </Champ>

          <div style={sousTitre(T)}>Matériel posé</div>
          {f.unites.map((u, i) => (
            <div key={i} style={{ border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, padding: 10, marginBottom: 8 }}>
              <div style={grille}>
                <Champ label="Type" T={T}>
                  <select disabled={ro} value={u.type} onChange={(e) => maj(["unites", i, "type"], e.target.value)} style={champ(T)}>
                    {TYPES_UNITE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
                  </select>
                </Champ>
                <Champ label="Marque" T={T}><input disabled={ro} value={u.marque} onChange={(e) => maj(["unites", i, "marque"], e.target.value)} style={champ(T)}/></Champ>
                <Champ label="Modèle" T={T}><input disabled={ro} value={u.modele} onChange={(e) => maj(["unites", i, "modele"], e.target.value)} style={champ(T)}/></Champ>
                <Champ label="Numéro de série" T={T}><input disabled={ro} value={u.numero_serie} onChange={(e) => maj(["unites", i, "numero_serie"], e.target.value)} style={champ(T)}/></Champ>
                {u.type === "interieure" && (
                  <Champ label="Pièce desservie" T={T}><input disabled={ro} value={u.piece} onChange={(e) => maj(["unites", i, "piece"], e.target.value)} style={champ(T)}/></Champ>
                )}
              </div>
              {!ro && f.unites.length > 1 && (
                <button type="button" onClick={() => maj(["unites"], f.unites.filter((_, j) => j !== i))} style={{ ...bouton(false), marginTop: 8 }}>Retirer cette unité</button>
              )}
            </div>
          ))}
          {!ro && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => maj(["unites"], [...f.unites, uniteVide("interieure")])} style={bouton(false)}><Icon as={Plus} size={13}/> Unité intérieure</button>
              <button type="button" onClick={() => maj(["unites"], [...f.unites, uniteVide("exterieure")])} style={bouton(false)}><Icon as={Plus} size={13}/> Unité extérieure</button>
            </div>
          )}

          <div style={sousTitre(T)}>Fluide frigorigène</div>
          <div style={grille}>
            <Champ label="Type de fluide" T={T}>
              <select disabled={ro} value={f.fluide.type} onChange={(e) => maj(["fluide", "type"], e.target.value)} style={champ(T)}>
                <option value="">— choisir —</option>
                {TYPES_FLUIDE.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
              </select>
            </Champ>
            {f.fluide.type === "autre" && (
              <Champ label="Précision (fluide)" T={T}><input disabled={ro} value={f.fluide.precision} onChange={(e) => maj(["fluide", "precision"], e.target.value)} style={champ(T)}/></Champ>
            )}
            <Champ label="Charge usine (kg)" T={T}><input inputMode="decimal" disabled={ro} value={f.fluide.charge_usine_kg} onChange={(e) => maj(["fluide", "charge_usine_kg"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Complément de charge (kg)" T={T}><input inputMode="decimal" disabled={ro} value={f.fluide.complement_kg} onChange={(e) => maj(["fluide", "complement_kg"], e.target.value)} style={champ(T)}/></Champ>
          </div>
          <div data-charge-totale style={{ marginTop: 6, fontSize: FONT.sm.size, color: charge.kg === null ? T?.textMuted : T?.text, fontWeight: 700 }}>
            Charge totale : {charge.texte}
          </div>

          <div style={sousTitre(T)}>Essai d'étanchéité (azote)</div>
          <div style={grille}>
            <Champ label="Pression (bar)" T={T}><input inputMode="decimal" disabled={ro} value={f.etancheite.pression_bar} onChange={(e) => maj(["etancheite", "pression_bar"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Durée (min)" T={T}><input inputMode="decimal" disabled={ro} value={f.etancheite.duree_min} onChange={(e) => maj(["etancheite", "duree_min"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Résultat" T={T}>
              <select disabled={ro} value={f.etancheite.resultat} onChange={(e) => maj(["etancheite", "resultat"], e.target.value)} style={champ(T)}>
                <option value="">— non renseigné —</option>
                {RESULTATS_ETANCHEITE.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
              </select>
            </Champ>
          </div>
          {alerte && (
            <div role="alert" style={{ marginTop: 6, display: "flex", gap: 6, alignItems: "center", fontSize: FONT.xs.size + 1, fontWeight: 700, color: "#e15a5a" }}>
              <Icon as={AlertTriangle} size={13}/> {alerte}
            </div>
          )}

          <div style={sousTitre(T)}>Tirage au vide</div>
          <div style={grille}>
            <Champ label={`Vide atteint (${f.tirage_vide.unite})`} T={T}><input inputMode="decimal" disabled={ro} value={f.tirage_vide.valeur} onChange={(e) => maj(["tirage_vide", "valeur"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Unité" T={T}>
              <select disabled={ro} value={f.tirage_vide.unite} onChange={(e) => maj(["tirage_vide", "unite"], e.target.value)} style={champ(T)}>
                {UNITES_VIDE.map((u) => <option key={u} value={u}>{u}</option>)}
              </select>
            </Champ>
            <Champ label="Durée (min)" T={T}><input inputMode="decimal" disabled={ro} value={f.tirage_vide.duree_min} onChange={(e) => maj(["tirage_vide", "duree_min"], e.target.value)} style={champ(T)}/></Champ>
          </div>

          <div style={sousTitre(T)}>Mesures de fonctionnement (°C)</div>
          <div style={grille}>
            <Champ label="Froid — soufflage" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.froid.soufflage_c} onChange={(e) => maj(["mesures", "froid", "soufflage_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Froid — reprise" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.froid.reprise_c} onChange={(e) => maj(["mesures", "froid", "reprise_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Chaud — soufflage" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.chaud.soufflage_c} onChange={(e) => maj(["mesures", "chaud", "soufflage_c"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="Chaud — reprise" T={T}><input inputMode="decimal" disabled={ro} value={f.mesures.chaud.reprise_c} onChange={(e) => maj(["mesures", "chaud", "reprise_c"], e.target.value)} style={champ(T)}/></Champ>
          </div>
          <div style={{ marginTop: 8 }}>
            <Champ label="Observations" T={T}>
              <textarea rows={3} disabled={ro} value={f.mesures.observations} onChange={(e) => maj(["mesures", "observations"], e.target.value)} style={{ ...champ(T), resize: "vertical" }}/>
            </Champ>
          </div>

          <div style={sousTitre(T)}>Technicien</div>
          <div style={grille}>
            <Champ label="Technicien (liste des ouvriers)" T={T}>
              <select disabled={ro} value={f.technicien.nom} onChange={(e) => maj(["technicien", "nom"], e.target.value)} style={champ(T)}>
                <option value="">— choisir —</option>
                {techniciens.map((n) => <option key={n} value={n}>{n}</option>)}
              </select>
            </Champ>
            <Champ label="N° d'attestation d'aptitude" T={T}><input disabled={ro} value={f.technicien.attestation_aptitude} onChange={(e) => maj(["technicien", "attestation_aptitude"], e.target.value)} style={champ(T)}/></Champ>
            <Champ label="N° d'attestation de capacité (entreprise)" T={T}>
              <input disabled={ro} value={f.technicien.attestation_capacite_entreprise} placeholder={A_RENSEIGNER}
                onChange={(e) => maj(["technicien", "attestation_capacite_entreprise"], e.target.value)} style={champ(T)}/>
            </Champ>
          </div>
          {referentiel.erreur && (
            <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: "#e15a5a" }}>Liste des ouvriers illisible : {referentiel.erreur}</div>
          )}
          {!f.technicien.attestation_capacite_entreprise && (
            <div data-capacite-a-renseigner style={{ marginTop: 6, fontSize: FONT.xs.size + 1, color: "#e0a100", fontWeight: 600 }}>
              N° d'attestation de capacité de l'entreprise : {A_RENSEIGNER} (aucune valeur enregistrée en configuration).
            </div>
          )}

          <div style={sousTitre(T)}>Photos obligatoires (4)</div>
          <PhotosMiseEnServiceClim ficheId={edition.id} photos={f.photos} onChange={(liste) => maj(["photos"], liste)} ro={ro} T={T} acc={acc}/>

          {!signee && (
          <div data-a-completer role="status" style={{ marginTop: 14, padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}`,
            fontSize: FONT.xs.size + 1, color: manquants.length ? T?.text : "#22c55e", fontWeight: 600, lineHeight: 1.5 }}>
            {texteAComplete(f)}
          </div>
          )}
          {signee && (
            <div data-signatures style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 14 }}>
              {[["Client", edition.ligne.signature_client], ["Technicien", edition.ligne.signature_technicien]].map(([lib, sig]) => (
                <div key={lib} style={{ flex: "1 1 220px", border: `1px solid ${T?.border}`, borderRadius: RADIUS.md, padding: 8 }}>
                  <div style={etiquette(T)}>{lib}</div>
                  {sig ? (<>
                    <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T?.text }}>{sig.nom}</div>
                    <img src={sig.image} alt={`Signature de ${sig.nom}`} style={{ maxWidth: "100%", maxHeight: 90, background: "#fff", borderRadius: 6, marginTop: 4 }}/>
                  </>) : <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, fontStyle: "italic" }}>non signée par le technicien</div>}
                </div>
              ))}
            </div>
          )}
          {etatSig && !lectureSeule && (
            <div data-faire-signer style={{ marginTop: 10 }}>
              {alerte && (
                <div role="alert" style={{ marginBottom: 6, fontSize: FONT.xs.size + 1, fontWeight: 700, color: "#e15a5a" }}>
                  <Icon as={AlertTriangle} size={13}/> Essai d'étanchéité non OK : la signature reste possible, l'alerte sera imprimée sur le PDF.
                </div>
              )}
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: FONT.xs.size + 1, color: T?.textSub, marginBottom: 6, cursor: "pointer" }}>
                <input type="checkbox" checked={avecTechnicien} onChange={(e) => setAvecTechnicien(e.target.checked)} style={{ width: 16, height: 16, accentColor: acc.accent }}/>
                Le technicien signe aussi (après le client)
              </label>
              {controles && (
                <div data-controles-bloquants style={{ marginBottom: 8, padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}` }}>
                  <div style={{ fontSize: FONT.xs.size + 1, fontWeight: 800, color: T?.text, marginBottom: 4 }}>Contrôles réglementaires avant signature</div>
                  {controles.controles.map((c) => (
                    <div key={c.id} data-controle={c.id} data-etat={c.etat} style={{ fontSize: FONT.xs.size + 1, color: T?.textSub, margin: "3px 0" }}>
                      <span style={{ fontWeight: 700, color: ETATS_CONTROLE[c.etat]?.color }}>{ETATS_CONTROLE[c.etat]?.label}</span>
                      {" — "}<span style={{ fontWeight: 700 }}>{c.titre}</span> : {c.motif}
                      {c.avertissement && <div style={{ color: "#f59e0b", fontWeight: 600 }}><Icon as={AlertTriangle} size={12}/> {c.avertissement}</div>}
                    </div>
                  ))}
                </div>
              )}
              <button type="button" disabled={!etatSig.possible || saving} onClick={faireSigner}
                style={{ ...bouton(etatSig.possible), opacity: etatSig.possible ? 1 : 0.5, cursor: etatSig.possible ? "pointer" : "not-allowed" }}>
                <Icon as={PenLine} size={13}/> Faire signer le client
              </button>
              {!etatSig.possible && (
                <ul data-raisons-signature style={{ margin: "6px 0 0", paddingLeft: 18, fontSize: FONT.xs.size + 1, color: T?.textMuted }}>
                  {etatSig.raisons.map((r) => <li key={r}>{r}</li>)}
                </ul>
              )}
            </div>
          )}

          {message && (
            <div style={{ marginTop: 8, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
          )}
          <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 10 }}>
            <button type="button" onClick={() => { setEdition(null); setMessage(null); }} disabled={saving} style={bouton(false)}>Fermer</button>
            {signee && (
              <button type="button" onClick={telechargerPdf} style={bouton(false)}><Icon as={FileDown} size={13}/> Télécharger le PDF</button>
            )}
            {signee && (
              <button type="button" data-etiquette-fluide onClick={async () => { setMessage(null); const r = await telechargerEtiquettesFluide(edition.ligne); if (r.erreur) setMessage({ type: "err", texte: "Étiquette impossible : " + r.erreur }); }}
                style={bouton(false)}><Icon as={Printer} size={13}/> Imprimer l'étiquette fluide</button>
            )}
            {signee && !lectureSeule && (
              <button type="button" onClick={refaire} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
                <Icon as={RotateCcw} size={13}/> Refaire une mise en service
              </button>
            )}
            {!ro && (
              <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
                {saving ? "Enregistrement…" : "Enregistrer le brouillon"}
              </button>
            )}
          </div>
        </div>
      )}

      {signature && edition && (
        <SignatureFicheSecurite key={signature.etape} T={T} acc={acc} version={1} empreinte=""
          libelle={signature.etape === "client" ? "Client" : "Technicien"}
          titre={signature.etape === "client" ? "Signature du client — mise en service clim" : "Signature du technicien — mise en service clim"}
          avecEntreprise={false}
          nomInitial={signature.etape === "technicien" ? (f?.technicien?.nom || "") : (clientLibelle || "")}
          entete={(
            <div style={{ padding: "10px 12px", borderRadius: 10, border: `1px solid ${T?.border}`, fontSize: 13, color: T?.text, lineHeight: 1.5 }}>
              <div><b>{chantier?.nom || "Chantier"}</b>{adresse ? ` — ${adresse}` : ""}</div>
              <div>Client : {clientLibelle || "non renseigné"}</div>
              <div>{resumeFiche(edition.ligne || {})} — charge totale : {charge?.texte}</div>
              {alerte && <div style={{ color: "#e15a5a", fontWeight: 700, marginTop: 4 }}>{alerte}</div>}
              <div style={{ color: T?.textMuted, fontSize: 12, marginTop: 4 }}>Date et heure de signature : enregistrées au moment où vous validez.</div>
            </div>
          )}
          engagement={signature.etape === "client" ? TEXTE_ENGAGEMENT_CLIENT : "Je certifie avoir réalisé la mise en service décrite sur cette fiche."}
          note="Une fois signée, la fiche ne peut plus être modifiée : pour corriger, il faudra refaire une mise en service."
          onSigner={signature.etape === "client" ? apresSignatureClient : apresSignatureTechnicien}
          onAnnuler={() => setSignature(null)}/>
      )}
    </div>
  );
}
