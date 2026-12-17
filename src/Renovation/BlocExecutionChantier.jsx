// src/Renovation/BlocExecutionChantier.jsx — bloc « Exécution » de la fiche
// chantier et indicateur « Sous-traité — <sous-traitant> » du bandeau
// (projet Chantiers sous-traités, tâche 2 ; docs/projets/chantiers-sous-traites.md).
//
// Ce que fait le bloc : régler le mode d'exécution (Interne / Sous-traité),
// choisir ou créer (nom seul) le sous-traitant, saisir le montant HT du
// contrat et les dates d'intervention prévues — tout est facultatif.
// Enregistrement : `onEnregistrer(champs)`, fourni par la fiche, qui passe par
// le circuit des chantiers (saveConfig("chantiers") → chantiersTables.mjs).
// Règles et contrôles : reglageSousTraitance.mjs (module pur).
//
// Tâche 12 : « Consignes pour le sous-traitant » (texte libre, lu par le
// sous-traitant dans son espace), enregistrées à part par le même circuit.
//
// Devis du sous-traitant (décision « Montant global ») : dépôt du PDF ou de la
// photo dans le bucket privé chantier-documents, lecture du total HT par le
// service analyse-facture, PROPOSÉ comme montant du contrat ; rien n'est
// écrit dans le montant sans un clic « Confirmer ce montant ». Règles :
// devisSousTraitant.mjs (module pur).
//
// Contrat de sous-traitance (projet « Espace sous-traitant, suite », tâche 4) :
// le PDF du contrat que Profero réalise, déposé par la même mécanique que le
// devis (même bucket, même circuit d'enregistrement, mêmes composants
// LigneFichierDepose / BoutonDepot ci-dessous), dossier sous-traitance-contrat/.
// Aucune lecture de montant. Le sous-traitant l'ouvre dans son espace.
// Règles : contratSousTraitance.mjs (module pur).
//
// Aucun chiffre n'est calculé ni modifié ici : la marge, le phasage et le
// planning ne lisent pas encore ce réglage (tâches suivantes du projet).
import React, { useEffect, useRef, useState } from "react";
import { HardHat, Check, Plus, AlertTriangle, Users, FileText, Upload } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { MODE_INTERNE, MODE_SOUS_TRAITE, MODES_EXECUTION, LIBELLES_MODE_EXECUTION, estSousTraite } from "./sousTraitance.js";
import { brouillonExecution, validerExecution, optionsSousTraitants, libelleIndicateurSousTraite,
  brouillonConsignes, validerConsignes, CONSIGNES_LONGUEUR_MAX } from "./reglageSousTraitance.js";
import { chargerFournisseursSousTraitance, creerSousTraitantRapide, marquerSousTraitant } from "./sousTraitantsDonnees.js";
import { uploadDocumentChantier, urlDocumentChantier, derniereErreurDocument } from "./storageChantier.js";
import { analyserFactureAvecRepli } from "./factureScanneeDonnees.js";
import {
  ACCEPT_DEVIS, dossierDevisSousTraitant, fichierDevisAccepte, fichierDevisLisible, propositionMontantDevis,
  messageEchecLecture, confirmationMontant, devisDuChantier, champsDepotDevis, libelleDepot, montantAffiche,
  MESSAGE_TOTAL_NON_LU, MESSAGE_TYPE_NON_LISIBLE, MESSAGE_FICHIER_REFUSE,
} from "./devisSousTraitant.js";
import {
  ACCEPT_CONTRAT, dossierContratSousTraitance, fichierContratAccepte, contratDuChantier, champsDepotContrat,
  libelleDepotContrat, MESSAGE_CONTRAT_REFUSE,
} from "./contratSousTraitance.js";

// ─── Liste des fournisseurs partagée par le bloc et l'indicateur du bandeau ─
// Une seule lecture par ouverture de page ; relue après une création.
let cacheFournisseurs = null;     // { fournisseurs, erreur } | null
let lectureEnCours = null;
const abonnes = new Set();
function relireFournisseurs() {
  lectureEnCours = chargerFournisseursSousTraitance().then((r) => {
    cacheFournisseurs = r; lectureEnCours = null;
    abonnes.forEach((f) => f(r));
    return r;
  });
  return lectureEnCours;
}
function useFournisseursSousTraitance(actif = true) {
  const [etat, setEtat] = useState(cacheFournisseurs);
  useEffect(() => {
    if (!actif) return undefined;
    abonnes.add(setEtat);
    if (cacheFournisseurs) setEtat(cacheFournisseurs);
    else if (!lectureEnCours) relireFournisseurs();
    return () => { abonnes.delete(setEtat); };
  }, [actif]);
  return etat;
}

/** Pastille du bandeau : rien pour un chantier interne. */
export function IndicateurSousTraite({ chantier, couleur = "#fff" }) {
  const sousTraite = estSousTraite(chantier);
  const lu = useFournisseursSousTraitance(sousTraite && !!chantier?.sous_traitant_id);
  if (!sousTraite) return null;
  const libelle = chantier?.sous_traitant_id && !lu ? "Sous-traité — …" : libelleIndicateurSousTraite(chantier, lu?.fournisseurs || []);
  if (!libelle) return null;
  return (
    <span data-indicateur-sous-traite style={{
      display: "inline-flex", alignItems: "center", gap: 5, padding: "2px 10px", borderRadius: RADIUS.pill,
      border: `1px solid ${couleur}`, color: couleur, fontSize: FONT.xs.size, fontWeight: 700, whiteSpace: "nowrap",
    }}>
      <Icon as={Users} size={11}/>
      {libelle}
    </span>
  );
}

const champ = (T) => ({
  width: "100%", padding: "8px 10px", borderRadius: RADIUS.md, border: `1px solid ${T?.border || "#ccc"}`,
  background: T?.inputBg || T?.card || "transparent", color: T?.text || "inherit", fontFamily: "inherit",
  fontSize: FONT.sm.size, outline: "none", boxSizing: "border-box",
});
const etiquette = (T) => ({ fontSize: FONT.xs.size, fontWeight: 700, color: T?.textSub, display: "block", marginBottom: 5 });

/**
 * Consignes pour le sous-traitant : texte lu tel quel dans son espace. Saisie
 * et enregistrement indépendants du réglage (un chantier déjà sous-traité).
 */
function ConsignesSousTraitant({ chantier, onEnregistrer, T, bouton }) {
  const lectureSeule = !onEnregistrer;
  const initial = brouillonConsignes(chantier);
  const [texte, setTexte] = useState(initial);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  useEffect(() => { setTexte(initial); setMessage(null); }, [chantier?.id, initial]);
  const modifie = texte !== initial;
  const enregistrer = async () => {
    const v = validerConsignes(texte);
    if (!v.ok) { setMessage({ type: "err", texte: v.erreurs.join(" ") }); return; }
    setSaving(true);
    const r = await onEnregistrer(v.champs);
    setSaving(false);
    setMessage(r?.ok ? { type: "ok", texte: "Consignes enregistrées : le sous-traitant les voit dans son espace." } : { type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
  };
  return (
    <div data-consignes-sous-traitant style={{ marginTop: 14 }}>
      <label style={etiquette(T)} htmlFor="exec-consignes">Consignes pour le sous-traitant (il les lit dans son espace)</label>
      <textarea id="exec-consignes" rows={4} maxLength={CONSIGNES_LONGUEUR_MAX} disabled={lectureSeule} value={texte}
        onChange={(e) => { setTexte(e.target.value); setMessage(null); }}
        placeholder="Accès, horaires, clés, points d'attention… Rien d'interne : le sous-traitant lit ce texte tel quel."
        style={{ ...champ(T), resize: "vertical", lineHeight: 1.45 }}/>
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
      )}
      {!lectureSeule && modifie && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 8 }}>
          <button type="button" onClick={() => { setTexte(initial); setMessage(null); }} disabled={saving} style={bouton(false)}>Annuler</button>
          <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
            <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Enregistrer les consignes"}
          </button>
        </div>
      )}
    </div>
  );
}


// ─── Fichiers déposés dans le bloc (devis du sous-traitant, contrat) ─────────
// Une seule mécanique : dépôt dans chantier-documents (uploadDocumentChantier),
// fiche rangée sur le chantier par onEnregistrer, ouverture par URL signée
// (urlDocumentChantier).

/** Ouvre un fichier du bucket chantier-documents ; rend null ou la raison de l'échec. */
async function ouvrirDocumentDepose(chemin) {
  const url = await urlDocumentChantier(chemin);
  if (!url) return "Ouverture impossible : " + (derniereErreurDocument() || "erreur inconnue");
  window.open(url, "_blank", "noopener");
  return null;
}

/** Dépose le fichier dans le dossier ; rend { depot } ou { erreur }. */
async function deposerDocument(fichier, dossier, libelle) {
  if (!dossier) return { erreur: "Chantier non enregistré : dépôt impossible." };
  const depot = await uploadDocumentChantier(fichier, dossier);
  if (!depot) return { erreur: `${libelle} non déposé : ` + (derniereErreurDocument() || "erreur inconnue") };
  return { depot };
}

/** Ligne « fichier déposé » : nom, date de dépôt, détail éventuel, bouton Ouvrir / télécharger. */
function LigneFichierDepose({ fichier, libelleDate, detail = null, ouverture, occupe, onOuvrir, T, bouton }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: FONT.sm.size, color: T?.text }}>
      <Icon as={FileText} size={13}/>
      <span style={{ fontWeight: 600, wordBreak: "break-all" }}>{fichier.nom}</span>
      {libelleDate && <span style={{ color: T?.textMuted, fontSize: FONT.xs.size + 1 }}>— {libelleDate}</span>}
      {detail && <span style={{ color: T?.textMuted, fontSize: FONT.xs.size + 1 }}>— {detail}</span>}
      <button type="button" onClick={onOuvrir} disabled={occupe} style={bouton(false)}>
        {ouverture ? "Ouverture…" : "Ouvrir / télécharger"}
      </button>
    </div>
  );
}

/** Bouton de dépôt (sélecteur de fichier caché). */
function BoutonDepot({ libelle, accept, occupe, onFichier, bouton }) {
  return (
    <label style={{ ...bouton(false), marginTop: 8, opacity: occupe ? 0.6 : 1, cursor: occupe ? "default" : "pointer" }}>
      <Icon as={Upload} size={12}/>
      {libelle}
      <input type="file" accept={accept} disabled={occupe} style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; onFichier(f); }}/>
    </label>
  );
}

/**
 * Devis du sous-traitant : dépôt (PDF ou photo), consultation, remplacement,
 * et proposition du total HT lu comme montant du contrat — à confirmer.
 * Lecture seule (onEnregistrer absent) : le devis reste consultable.
 */
function DevisSousTraitant({ chantier, onEnregistrer, auteur, T, bouton }) {
  const lectureSeule = !onEnregistrer;
  const devis = devisDuChantier(chantier);
  const [etape, setEtape] = useState(null);         // null | "envoi" | "lecture" | "ouverture"
  const [message, setMessage] = useState(null);     // { type: "ok" | "err" | "info", texte }
  const [proposition, setProposition] = useState(null); // { montant, saisie, incertitudes } | { nonLu: true }
  const [saisie, setSaisie] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => { setProposition(null); setMessage(null); setSaisie(""); }, [chantier?.id]);
  const montantActuel = chantier?.montant_sous_traite_ht;
  // La lecture peut durer : on enregistre avec la version À JOUR de la fiche
  // (une autre modification faite entre-temps n'est pas écrasée).
  const enregistrerRef = useRef(onEnregistrer);
  enregistrerRef.current = onEnregistrer;

  const deposer = async (fichier) => {
    if (!fichier) return;
    if (!fichierDevisAccepte(fichier)) { setMessage({ type: "err", texte: MESSAGE_FICHIER_REFUSE }); return; }
    setMessage(null); setProposition(null);
    setEtape("envoi");
    const { depot, erreur } = await deposerDocument(fichier, dossierDevisSousTraitant(chantier?.id), "Devis");
    if (!depot) { setEtape(null); setMessage({ type: "err", texte: erreur }); return; }
    // Lecture du total HT : une proposition, jamais une écriture du montant.
    let prop;
    if (!fichierDevisLisible(fichier)) {
      prop = { ok: false, message: `${MESSAGE_TOTAL_NON_LU} (${MESSAGE_TYPE_NON_LISIBLE.replace(/\.$/, "")})`, incertitudes: [] };
    } else {
      setEtape("lecture");
      try {
        prop = propositionMontantDevis(await analyserFactureAvecRepli([fichier], ""));
      } catch (e) {
        prop = { ok: false, message: messageEchecLecture(e?.message), incertitudes: [] };
      }
    }
    const champs = champsDepotDevis({ depot, deposeLe: new Date().toISOString(), deposePar: auteur || null, montantLu: prop.ok ? prop.montant : null });
    const r = await enregistrerRef.current?.(champs);
    setEtape(null);
    if (!r?.ok) { setMessage({ type: "err", texte: "Devis envoyé mais non rattaché au chantier : " + (r?.erreur || "erreur inconnue") }); return; }
    if (prop.ok) {
      setProposition(prop); setSaisie(prop.saisie);
      setMessage({ type: "ok", texte: "Devis enregistré. Vérifiez le montant proposé avant de le confirmer." });
    } else {
      setProposition({ nonLu: true, incertitudes: prop.incertitudes || [] }); setSaisie("");
      setMessage({ type: "err", texte: "Devis enregistré. " + prop.message });
    }
  };

  const confirmer = async () => {
    const v = confirmationMontant(saisie);
    if (!v.ok) { setMessage({ type: "err", texte: v.erreur }); return; }
    setSaving(true);
    const r = await enregistrerRef.current?.(v.champs);
    setSaving(false);
    if (!r?.ok) { setMessage({ type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") }); return; }
    setProposition(null); setSaisie("");
    setMessage({ type: "ok", texte: `Montant du contrat enregistré : ${montantAffiche(v.champs.montant_sous_traite_ht)} HT.` });
  };

  const ouvrir = async () => {
    if (!devis) return;
    setEtape("ouverture");
    const erreur = await ouvrirDocumentDepose(devis.chemin);
    setEtape(null);
    if (erreur) setMessage({ type: "err", texte: erreur });
  };

  const occupe = !!etape || saving;
  const couleurMessage = (t) => (t === "ok" ? "#22c55e" : t === "err" ? "#e15a5a" : T?.textSub);

  return (
    <div data-devis-sous-traitant style={{ marginTop: 14 }}>
      <div style={etiquette(T)}>Devis du sous-traitant</div>
      {devis ? (
        <LigneFichierDepose fichier={devis} libelleDate={libelleDepot(devis)}
          detail={`total HT lu : ${devis.montantLu != null ? montantAffiche(devis.montantLu) : "non lu"}`}
          ouverture={etape === "ouverture"} occupe={occupe} onOuvrir={ouvrir} T={T} bouton={bouton}/>
      ) : (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted }}>Aucun devis déposé.</div>
      )}

      {!lectureSeule && (
        <BoutonDepot accept={ACCEPT_DEVIS} occupe={occupe} onFichier={deposer} bouton={bouton}
          libelle={etape === "envoi" ? "Envoi du devis…" : etape === "lecture" ? "Lecture du total HT…" : devis ? "Remplacer le devis" : "Déposer le devis (PDF ou photo)"}/>
      )}

      {!lectureSeule && proposition && (
        <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: RADIUS.md, border: `1px solid ${T?.border}` }}>
          <div style={{ fontSize: FONT.xs.size + 1, color: T?.textSub, marginBottom: 6, lineHeight: 1.5 }}>
            {proposition.nonLu
              ? "Saisissez le total HT du devis pour l'enregistrer comme montant du contrat."
              : <>Total HT lu sur le devis : <b>{montantAffiche(proposition.montant)}</b>. Proposé comme montant du contrat — vérifiez-le, corrigez-le si besoin, puis confirmez.</>}
            {montantActuel != null && <> Montant actuellement enregistré : {montantAffiche(montantActuel)} (il sera remplacé).</>}
          </div>
          {proposition.incertitudes?.length > 0 && (
            <div style={{ fontSize: FONT.xs.size, color: T?.textMuted, marginBottom: 6 }}>
              Remarques de la lecture : {proposition.incertitudes.join(" ; ")}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input inputMode="decimal" value={saisie} onChange={(e) => setSaisie(e.target.value)} placeholder="Montant HT"
              aria-label="Montant HT du contrat à confirmer" style={{ ...champ(T), flex: "0 1 180px", width: "auto" }}/>
            <button type="button" onClick={confirmer} disabled={saving || !saisie.trim()} style={{ ...bouton(true), opacity: saving || !saisie.trim() ? 0.6 : 1 }}>
              <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Confirmer ce montant"}
            </button>
            <button type="button" onClick={() => { setProposition(null); setSaisie(""); setMessage(null); }} disabled={saving} style={bouton(false)}>
              Ne pas modifier le montant
            </button>
          </div>
        </div>
      )}

      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: couleurMessage(message.type) }}>{message.texte}</div>
      )}
    </div>
  );
}

/**
 * Contrat de sous-traitance réalisé par Profero : dépôt (PDF), consultation,
 * remplacement. Le sous-traitant l'ouvre dans son espace. Aucune lecture de
 * montant. Lecture seule (onEnregistrer absent) : le contrat reste consultable.
 */
function ContratSousTraitance({ chantier, onEnregistrer, auteur, T, bouton }) {
  const lectureSeule = !onEnregistrer;
  const contrat = contratDuChantier(chantier);
  const [etape, setEtape] = useState(null);         // null | "envoi" | "ouverture"
  const [message, setMessage] = useState(null);     // { type: "ok" | "err", texte }
  useEffect(() => { setMessage(null); }, [chantier?.id]);
  const enregistrerRef = useRef(onEnregistrer);
  enregistrerRef.current = onEnregistrer;

  const deposer = async (fichier) => {
    if (!fichier) return;
    if (!fichierContratAccepte(fichier)) { setMessage({ type: "err", texte: MESSAGE_CONTRAT_REFUSE }); return; }
    setMessage(null);
    setEtape("envoi");
    const { depot, erreur } = await deposerDocument(fichier, dossierContratSousTraitance(chantier?.id), "Contrat");
    if (!depot) { setEtape(null); setMessage({ type: "err", texte: erreur }); return; }
    const r = await enregistrerRef.current?.(champsDepotContrat({ depot, deposeLe: new Date().toISOString(), deposePar: auteur || null }));
    setEtape(null);
    if (!r?.ok) { setMessage({ type: "err", texte: "Contrat envoyé mais non rattaché au chantier : " + (r?.erreur || "erreur inconnue") }); return; }
    setMessage({ type: "ok", texte: "Contrat enregistré : le sous-traitant peut l'ouvrir dans son espace." });
  };

  const ouvrir = async () => {
    if (!contrat) return;
    setEtape("ouverture");
    const erreur = await ouvrirDocumentDepose(contrat.chemin);
    setEtape(null);
    if (erreur) setMessage({ type: "err", texte: erreur });
  };

  const occupe = !!etape;
  return (
    <div data-contrat-sous-traitance style={{ marginTop: 14 }}>
      <div style={etiquette(T)}>Contrat de sous-traitance (le sous-traitant l'ouvre dans son espace)</div>
      {contrat ? (
        <LigneFichierDepose fichier={contrat} libelleDate={libelleDepotContrat(contrat)}
          ouverture={etape === "ouverture"} occupe={occupe} onOuvrir={ouvrir} T={T} bouton={bouton}/>
      ) : (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted }}>Aucun contrat déposé : le sous-traitant voit « Le contrat n'a pas encore été déposé par Profero ».</div>
      )}
      {!lectureSeule && (
        <BoutonDepot accept={ACCEPT_CONTRAT} occupe={occupe} onFichier={deposer} bouton={bouton}
          libelle={etape === "envoi" ? "Envoi du contrat…" : contrat ? "Remplacer le contrat" : "Déposer le contrat (PDF)"}/>
      )}
      {message && (
        <div style={{ marginTop: 6, fontSize: FONT.xs.size + 1, fontWeight: 600, color: message.type === "ok" ? "#22c55e" : "#e15a5a" }}>{message.texte}</div>
      )}
    </div>
  );
}

/**
 * @param {object}   chantier      chantier sélectionné (objet de l'application)
 * @param {Function} onEnregistrer (champs) => Promise<{ ok, erreur }> ; null = lecture seule
 */
export default function BlocExecutionChantier({ chantier, onEnregistrer = null, auteur = null, T, acc, carte, titre }) {
  const lectureSeule = !onEnregistrer;
  const [b, setB] = useState(() => brouillonExecution(chantier));
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);   // { type: "ok" | "err", texte }
  const [nouveauNom, setNouveauNom] = useState("");
  const [creation, setCreation] = useState(false);
  const [existant, setExistant] = useState(null);  // { fournisseur, par }
  const lu = useFournisseursSousTraitance(true);
  // À chaque ouverture du bloc, liste relue (un sous-traitant créé dans Réglages apparaît).
  useEffect(() => { relireFournisseurs(); }, []);

  // Autre chantier, ou chantier relu : le formulaire repart des valeurs enregistrées.
  const signature = [chantier?.id, chantier?.mode_execution, chantier?.sous_traitant_id,
    chantier?.montant_sous_traite_ht, chantier?.intervention_debut, chantier?.intervention_fin].join("|");
  useEffect(() => { setB(brouillonExecution(chantier)); setMessage(null); setExistant(null); setNouveauNom(""); }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps

  const initial = brouillonExecution(chantier);
  const modifie = JSON.stringify(initial) !== JSON.stringify(b);
  const options = optionsSousTraitants(lu?.fournisseurs || [], b.sousTraitantId);
  const sousTraite = b.mode === MODE_SOUS_TRAITE;

  const enregistrer = async () => {
    const v = validerExecution(b);
    if (!v.ok) { setMessage({ type: "err", texte: v.erreurs.join(" ") }); return; }
    setSaving(true);
    const r = await onEnregistrer(v.champs);
    setSaving(false);
    setMessage(r?.ok ? { type: "ok", texte: "Réglage enregistré." } : { type: "err", texte: "Enregistrement impossible : " + (r?.erreur || "erreur inconnue") });
  };

  const choisir = (f) => {
    setB((p) => ({ ...p, sousTraitantId: String(f.id) }));
    setNouveauNom(""); setExistant(null);
  };

  const creer = async (confirmeProche = false) => {
    const nom = nouveauNom.trim();
    if (!nom) return;
    setCreation(true); setMessage(null);
    const r = await creerSousTraitantRapide(nom, { confirmeProche });
    setCreation(false);
    if (r.fournisseur) {
      await relireFournisseurs();
      choisir(r.fournisseur);
      setMessage({ type: "ok", texte: `Sous-traitant « ${r.fournisseur.nom} » créé. Pense à enregistrer le réglage.` });
      return;
    }
    if (r.existant?.fournisseur) { setExistant(r.existant); setMessage({ type: "err", texte: r.erreur }); return; }
    setMessage({ type: "err", texte: r.erreur || "Création impossible." });
  };

  const utiliserExistant = async () => {
    const f = existant?.fournisseur;
    if (!f) return;
    if (f.est_sous_traitant !== true) {
      setCreation(true);
      const r = await marquerSousTraitant(f.id);
      setCreation(false);
      if (r.erreur) { setMessage({ type: "err", texte: r.erreur }); return; }
      await relireFournisseurs();
    }
    choisir(f);
    setMessage({ type: "ok", texte: `« ${f.nom} » choisi comme sous-traitant. Pense à enregistrer le réglage.` });
  };

  const bouton = (actif) => ({
    display: "inline-flex", alignItems: "center", gap: 6, padding: "7px 14px", borderRadius: RADIUS.md,
    border: actif ? "none" : `1px solid ${T?.border}`, background: actif ? acc.accent : "transparent",
    color: actif ? acc.onAccent : T?.textSub, fontFamily: "inherit", fontSize: FONT.sm.size, fontWeight: 700,
    cursor: lectureSeule ? "default" : "pointer",
  });

  return (
    <div style={carte} data-bloc-execution>
      <div style={titre}>
        <Icon as={HardHat} size={13}/> Exécution
      </div>

      <div role="radiogroup" aria-label="Mode d'exécution" style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        {MODES_EXECUTION.map((m) => (
          <button key={m} type="button" role="radio" aria-checked={b.mode === m} disabled={lectureSeule}
            onClick={() => setB((p) => ({ ...p, mode: m }))} style={bouton(b.mode === m)}>
            {b.mode === m && <Icon as={Check} size={12}/>}
            {LIBELLES_MODE_EXECUTION[m]}
          </button>
        ))}
      </div>

      {!sousTraite && (
        <div style={{ fontSize: FONT.xs.size + 1, color: T?.textMuted, lineHeight: 1.5 }}>
          Chantier réalisé par nos équipes.
          {(initial.sousTraitantId || initial.montant || initial.debut) && initial.mode === MODE_INTERNE
            ? " Les informations de sous-traitance saisies auparavant sont conservées, mais ne servent pas tant que le chantier est interne."
            : ""}
        </div>
      )}

      {sousTraite && (
        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div>
            <label style={etiquette(T)} htmlFor="exec-sous-traitant">Sous-traitant</label>
            {lu?.erreur && <div style={{ color: "#e15a5a", fontSize: FONT.xs.size + 1, marginBottom: 6 }}>{lu.erreur}</div>}
            <select id="exec-sous-traitant" disabled={lectureSeule || !lu} value={b.sousTraitantId}
              onChange={(e) => setB((p) => ({ ...p, sousTraitantId: e.target.value }))} style={champ(T)}>
              <option value="">{!lu ? "Chargement…" : "— Non renseigné —"}</option>
              {options.map((o) => <option key={o.id} value={o.id}>{o.nom}</option>)}
            </select>
            {!lectureSeule && (
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <input value={nouveauNom} onChange={(e) => { setNouveauNom(e.target.value); setExistant(null); }}
                  onKeyDown={(e) => { if (e.key === "Enter") creer(); }}
                  placeholder="Nouveau sous-traitant : son nom suffit" style={{ ...champ(T), flex: "1 1 220px", width: "auto" }}/>
                <button type="button" onClick={() => creer()} disabled={!nouveauNom.trim() || creation} style={{ ...bouton(false), opacity: !nouveauNom.trim() || creation ? 0.6 : 1 }}>
                  <Icon as={Plus} size={12}/> {creation ? "Création…" : "Créer"}
                </button>
              </div>
            )}
            {existant?.fournisseur && (
              <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                <button type="button" onClick={utiliserExistant} disabled={creation} style={bouton(true)}>
                  Choisir « {existant.fournisseur.nom} »
                </button>
                {existant.par === "proche" && (
                  <button type="button" onClick={() => creer(true)} disabled={creation} style={bouton(false)}>
                    Non, créer « {nouveauNom.trim()} »
                  </button>
                )}
              </div>
            )}
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 12 }}>
            <div>
              <label style={etiquette(T)} htmlFor="exec-montant">Montant HT du contrat (facultatif)</label>
              <input id="exec-montant" inputMode="decimal" disabled={lectureSeule} value={b.montant}
                onChange={(e) => setB((p) => ({ ...p, montant: e.target.value }))} placeholder="Non renseigné" style={champ(T)}/>
            </div>
            <div>
              <label style={etiquette(T)} htmlFor="exec-debut">Début d'intervention prévu</label>
              <input id="exec-debut" type="date" disabled={lectureSeule} value={b.debut}
                onChange={(e) => setB((p) => ({ ...p, debut: e.target.value }))} style={champ(T)}/>
            </div>
            <div>
              <label style={etiquette(T)} htmlFor="exec-fin">Fin d'intervention prévue</label>
              <input id="exec-fin" type="date" disabled={lectureSeule} value={b.fin}
                onChange={(e) => setB((p) => ({ ...p, fin: e.target.value }))} style={champ(T)}/>
            </div>
          </div>
        </div>
      )}

      {message && (
        <div style={{
          display: "flex", alignItems: "center", gap: 8, marginTop: 10, padding: "6px 12px", borderRadius: RADIUS.md,
          background: message.type === "ok" ? "rgba(34,197,94,0.12)" : "rgba(225,90,90,0.10)",
          color: message.type === "ok" ? "#22c55e" : "#e15a5a", fontSize: FONT.xs.size + 1, fontWeight: 600,
        }}>
          <Icon as={message.type === "ok" ? Check : AlertTriangle} size={12}/>
          {message.texte}
        </div>
      )}

      {!lectureSeule && modifie && (
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, marginTop: 12 }}>
          <button type="button" onClick={() => { setB(initial); setMessage(null); }} disabled={saving} style={bouton(false)}>Annuler</button>
          <button type="button" onClick={enregistrer} disabled={saving} style={{ ...bouton(true), opacity: saving ? 0.6 : 1 }}>
            <Icon as={Check} size={12}/> {saving ? "Enregistrement…" : "Enregistrer"}
          </button>
        </div>
      )}

      {/* Devis, contrat et consignes : seulement pour un chantier déjà enregistré comme sous-traité. */}
      {initial.mode === MODE_SOUS_TRAITE && sousTraite && (
        <DevisSousTraitant chantier={chantier} onEnregistrer={onEnregistrer} auteur={auteur} T={T} bouton={bouton}/>
      )}
      {initial.mode === MODE_SOUS_TRAITE && sousTraite && (
        <ContratSousTraitance chantier={chantier} onEnregistrer={onEnregistrer} auteur={auteur} T={T} bouton={bouton}/>
      )}
      {initial.mode === MODE_SOUS_TRAITE && sousTraite && (
        <ConsignesSousTraitant chantier={chantier} onEnregistrer={onEnregistrer} T={T} bouton={bouton}/>
      )}
    </div>
  );
}
