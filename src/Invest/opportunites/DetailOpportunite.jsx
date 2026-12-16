// src/Invest/opportunites/DetailOpportunite.jsx — écran détail d'une
// opportunité (tâche 8) : statut et gestes possibles, bandeau « à actualiser »,
// checklist, compléter les postes, textes, nouvelle version, validation,
// journal. Ouvert depuis la liste et depuis la fiche du bien.
// Les décisions sont dans transitions / checklist / empreinte / validation
// (modules purs) ; l'accès à la base dans detailOpportunite.js.
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase } from "../../supabase";
import { libelleStatut, libelleStrategie } from "./listeOpportunites.js";
import { postesASaisir, lotsActifsDeVersion, INVITE_REDACTION } from "./sourceOpportunite.js";
import { gestesDisponibles, peutPreparerNouvelleVersion, verifierNouvelleVersion, confirmationNouvelleVersion, LIBELLES_MOTIFS_NOUVELLE_VERSION, versionValidee, versionExpiree, peutValider, LIBELLES_STATUTS, verifierRetourArriere, MOTIF_RETOUR_MIN } from "./transitions.js";
import { evaluerChecklist, majCaseManuelle } from "./checklist.js";
import { texteValeurEcart, sourceChangeDepuisBrouillon } from "./empreinte.js";
import { brouillonEnCours } from "./validation.js";
import PhotosOpportunite from "./PhotosOpportunite.jsx";
import DiffusionsOpportunite from "./DiffusionsOpportunite.jsx";
import PublierOpportunite from "./PublierOpportunite.jsx";
import InteressesOpportunite from "./InteressesOpportunite.jsx";
import DemandesOpportunite from "./DemandesOpportunite.jsx";
import PagePubliqueOpportunite from "./PagePubliqueOpportunite.jsx";
import EnvoiClientOpportunite from "./EnvoiClientOpportunite.jsx";
import InvestisseursCompatibles from "./InvestisseursCompatibles.jsx";
import ParcoursOpportunite from "./ParcoursOpportunite.jsx";
import EditeurSupports from "./supports/EditeurSupports.jsx";
import {
  chargerDetail, detecterEcarts, changerStatut, enregistrerTextes, completerBrouillon, enregistrerCases,
  preparerNouvelleVersion, validerVersion, aujourdhui, STATUTS_TEXTES_MODIFIABLES, STATUTS_BROUILLON_MODIFIABLE, retourArriere, lireInteressesActifs,
} from "./detailOpportunite.js";
import { reprendreSource } from "./detailOpportunite.js";
import { lotsOuLoyersManquants, peutReprendreSource, MESSAGE_LOTS_MANQUANTS, LIBELLE_OUVRIR_SIMULATEUR, LIBELLE_REPRISE, MESSAGE_SIMULATION_CHANGEE } from "./repriseSource.js";

const ROUGE = "#dc2626", VERT = "#16a34a", ORANGE = "#d97706";
const dateFr = (iso) => (iso ? String(iso).slice(0, 10).split("-").reverse().join("/") : "—");
const heureFr = (iso) => (iso ? `${dateFr(iso)} ${String(iso).slice(11, 16)}` : "—");
const labelSt = (T) => ({ fontSize: 11, fontWeight: 700, color: T.textMuted, display: "block", marginBottom: 4 });

const LIBELLES_EVENEMENTS = {
  creation: "Création", statut: "Changement de statut", suspension: "Suspension", reprise: "Reprise", ecart_detecte: "Écart détecté sur le bien",
  nouvelle_version: "Nouvelle version préparée", validation: "Version validée", validation_par_preparateur: "Validation par le préparateur", completion: "Postes complétés", textes: "Textes modifiés", photos: "Photos modifiées", diffusion: "Diffusion déclarée",
};

LIBELLES_EVENEMENTS.reprise_source = "Chiffres repris de la simulation";
LIBELLES_EVENEMENTS.retour_arriere = "Retour en arrière";
LIBELLES_EVENEMENTS.presentation = "Configuration des supports enregistrée";
LIBELLES_EVENEMENTS.page_publique = "Page publique (activation, lien)";
LIBELLES_EVENEMENTS.envoi_client = "Envoyée à un client (espace client)";
LIBELLES_EVENEMENTS.retrait_envoi_client = "Proposition retirée de l'espace client";

function Section({ T, titre, children, droite }) {
  return (
    <div data-section={titre} style={{ border: `1px solid ${T.border}`, borderRadius: 12, padding: "14px 16px", marginBottom: 14 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
        <div style={{ fontSize: 14, fontWeight: 800, color: T.text }}>{titre}</div>{droite}
      </div>
      {children}
    </div>
  );
}

const valeurInitiale = (donnees, p) => {
  const c = donnees?.entrees?.[p.cle];
  if (!c || c.nature === "a_confirmer") return "";
  if (p.type === "faiOuNet") return c.valeur === true ? "fai" : c.valeur === false ? "net" : "";
  return c.valeur === null || c.valeur === undefined ? "" : String(c.valeur);
};

export default function DetailOpportunite({ id, profil, T, onClose, onChange, onOuvrirSimulateur = null }) {
  const [detail, setDetail] = useState(null);
  const [erreur, setErreur] = useState("");
  const [infos, setInfos] = useState([]);
  const [succes, setSucces] = useState([]);
  const [occupe, setOccupe] = useState(false);
  const [postes, setPostes] = useState({});
  const [lots, setLots] = useState({});
  const [textes, setTextes] = useState(null);
  const [editeurOuvert, setEditeurOuvert] = useState(false);
  const [publierOuvert, setPublierOuvert] = useState(false); // réseaux sociaux, tâche 8 : section « Publier »
  const [majInterets, setMajInterets] = useState(0); // relit la liste des intéressés après une proposition
  const [retour, setRetour] = useState(null); // tâche 3d : { geste, motif, raisons } pendant la saisie du motif

  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const utilisateur = useMemo(() => ({ id: profil?.id, role: profil?.role }), [profil]);

  const charger = useCallback(async () => {
    const d = await chargerDetail(supabase, id);
    if (d.erreur) { setErreur(d.erreur); return; }
    // Ouverture : une opportunité validée ou en commercialisation est comparée à sa source.
    const r = await detecterEcarts(supabase, d, profil?.id);
    if (r.ecrit) {
      d.opp = { ...d.opp, a_actualiser: true, ecarts: r.ecarts };
      onChangeRef.current?.();
      const frais = await chargerDetail(supabase, id);
      if (!frais.erreur) { setDetail(frais); setErreur(r.erreur || ""); return; }
    }
    setErreur(r.erreur || "");
    setDetail(d);
  }, [id, profil?.id]);

  useEffect(() => { charger(); }, [charger]);

  const brouillon = useMemo(() => (detail ? brouillonEnCours(detail.versions) : null), [detail]);
  const courante = useMemo(() => (detail ? detail.versions.find((v) => v.id === detail.opp.version_courante_id) || null : null), [detail]);
  const jour = aujourdhui();
  const versionDeTravail = brouillon || (courante && !versionValidee(courante) ? courante : null);

  useEffect(() => {
    if (!detail) return;
    const o = detail.opp;
    setTextes({ titre: o.titre || "", accroche: o.accroche || "", description: o.description || "", secteur_public: o.secteur_public || "",
      points_forts: (o.points_forts || []).join("\n"), risques: (o.risques || []).join("\n") });
    setPostes({}); setLots({});
  }, [detail]);

  const manuel = Array.isArray(versionDeTravail?.checklist) ? versionDeTravail.checklist : [];
  const evaluation = useMemo(() => {
    if (!detail) return null;
    const v = versionDeTravail || courante;
    if (!v) return null;
    const cl = Array.isArray(v.checklist) ? v.checklist : [];
    return evaluerChecklist({ donnees: v.donnees, opportunite: detail.opp, bien: detail.bien, simulation: detail.simulation, manuel: cl, aujourdhui: jour, versionValidee: versionValidee(v) });
  }, [detail, versionDeTravail, courante, jour]);

  if (erreur && !detail) return Fenetre(T, onClose, <div style={{ color: ROUGE, fontSize: 14 }}>Lecture impossible : {erreur}</div>);
  if (!detail) return Fenetre(T, onClose, <div style={{ fontSize: 14, color: T.textMuted }}>Chargement…</div>);

  const { opp, bien, evenements, utilisateurs } = detail;
  const nomDe = (uid) => utilisateurs.get(uid)?.nom || utilisateurs.get(uid)?.email || "—";
  const expiree = versionExpiree(courante, jour);
  const gestes = gestesDisponibles({ opportunite: opp, version: courante, versionATravailler: versionDeTravail, utilisateur, checklist: evaluation, aujourdhui: jour });
  const brouillonModifiable = !!versionDeTravail && !versionValidee(versionDeTravail) && STATUTS_BROUILLON_MODIFIABLE.includes(opp.statut);
  const casesModifiables = !!versionDeTravail && !versionValidee(versionDeTravail) && ["en_preparation", "en_attente_validation"].includes(opp.statut);
  const textesModifiables = STATUTS_TEXTES_MODIFIABLES.includes(opp.statut);
  const donneesTravail = versionDeTravail?.donnees;
  const lotsActifs = donneesTravail?.strategie === "division" ? lotsActifsDeVersion(donneesTravail) : [];
  const postesListe = donneesTravail ? postesASaisir(donneesTravail.strategie) : [];

  const lancer = async (f) => {
    setOccupe(true); setInfos([]); setSucces([]); setErreur("");
    try { await f(); } finally { setOccupe(false); }
    await charger(); onChangeRef.current?.();
  };

  const surGeste = (g) => {
    if (g.retourArriere) { setRetour({ geste: g, motif: "", raisons: [] }); return; }
    return surGesteAvant(g);
  };

  // Tâche 3d : confirmation du retour en arrière, motif obligatoire (refus clair si vide).
  const confirmerRetour = () => {
    const { geste, motif } = retour;
    const v = verifierRetourArriere({ opportunite: opp, utilisateur }, geste.vers, motif);
    if (!v.ok) { setRetour((r) => ({ ...r, raisons: v.raisons })); return; }
    setRetour(null);
    return lancer(async () => {
      const r = await retourArriere(supabase, opp, geste.vers, utilisateur, motif);
      if (!r.ok) { setErreur(r.erreur); return; }
      setSucces([`${geste.libelle} : l'opportunité est revenue « ${LIBELLES_STATUTS[geste.vers]} ».${r.avertissement ? "" : " Motif inscrit au journal."}`, ...r.rappels]);
      if (r.avertissement) setInfos([r.avertissement]);
    });
  };

  const surGesteAvant = (g) => lancer(async () => {
    if (g.vers === "validee") {
      if (g.confirmationRequise && !window.confirm("Vous avez préparé cette version : la valider vous-même sera tracé dans le journal. Confirmer la validation ?")) return;
      const r = await validerVersion(supabase, detail, versionDeTravail, utilisateur, evaluation, { confirmationPreparateur: g.confirmationRequise === true });
      if (!r.ok) setInfos(r.raisons);
      return;
    }
    const r = await changerStatut(supabase, opp, g.vers, profil?.id);
    if (!r.ok) setErreur(r.erreur);
    else if (r.avertissement) setInfos([r.avertissement]);
  });

  const sauverPostes = () => lancer(async () => {
    const saisies = {};
    for (const p of postesListe) {
      if (postes[p.cle] === undefined) continue;
      if (String(postes[p.cle]) !== valeurInitiale(donneesTravail, p)) saisies[p.cle] = postes[p.cle];
    }
    const valeursLots = lotsActifs.length ? lotsActifs.map((l) => (lots[l.rang] !== undefined ? lots[l.rang] : l.valeur === null ? "" : String(l.valeur))) : null;
    const r = await completerBrouillon(supabase, opp, versionDeTravail, { saisies, valeursLots }, profil?.id);
    if (!r.ok) setErreur(r.erreur);
  });

  const cocher = (cle, coche) => lancer(async () => {
    const r = await enregistrerCases(supabase, versionDeTravail, majCaseManuelle(manuel, cle, coche, jour, detail.opp.selection));
    if (!r.ok) setErreur(r.erreur);
  });

  const sauverTextes = () => lancer(async () => {
    const r = await enregistrerTextes(supabase, opp, textes, profil?.id);
    if (!r.ok) setErreur(r.erreur);
  });

  const nouvelleVersion = () => lancer(async () => {
    const r = await preparerNouvelleVersion(supabase, detail, utilisateur);
    if (!r.ok) { setErreur(r.erreur); return; }
    if (r.motif === "a_la_demande") setSucces(r.rappels || []);
    if (r.avertissements?.length) setInfos(r.avertissements);
  });

  // Tâche 3e : nouvelle version à la demande (admin et direction), avec confirmation.
  const nouvelleVersionDemande = async () => {
    setOccupe(true);
    const noms = opp.statut === "en_commercialisation" ? await lireInteressesActifs(supabase, opp.id) : [];
    setOccupe(false);
    if (!window.confirm(confirmationNouvelleVersion(opp, { nomsInteressesActifs: noms }))) return;
    return nouvelleVersion();
  };

  const reprise = () => lancer(async () => {
    const r = await reprendreSource(supabase, detail, versionDeTravail, profil?.id);
    if (!r.ok) { setErreur(r.erreur); return; }
    setSucces([`Chiffres repris de la simulation. ${r.conserves} poste(s) saisi(s) à la main conservé(s).`, ...r.avertissements]);
  });
  const lotsManquants = !!donneesTravail && lotsOuLoyersManquants(donneesTravail);
  const repriseOk = !!versionDeTravail && peutReprendreSource({ version: versionDeTravail, simulation: detail.simulation, statut: opp.statut }).ok;
  // Tâche 8d : la simulation (ou le bien) a changé depuis ce brouillon.
  const sourceChangee = repriseOk && sourceChangeDepuisBrouillon(donneesTravail, bien, detail.simulation).change;
  const ouvrirSimulateur = onOuvrirSimulateur && bien?.id
    ? () => { onOuvrirSimulateur(bien.id, opp.simulation_id || null); onClose?.(); } : null;
  const champ = { width: "100%", textAlign: "left" };
  const ecarts = Array.isArray(opp.ecarts) ? opp.ecarts : [];
  // Bouton « à la demande » dans « Statut et actions » ; le cas « à actualiser » garde son bouton dans le bandeau rouge.
  const nvDemande = verifierNouvelleVersion(opp, { role: profil?.role });
  const boutonNvDemande = nvDemande.ok && nvDemande.motif === "a_la_demande";

  const contenu = Fenetre(T, onClose, (
    <>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start", marginBottom: 12 }}>
        <div>
          <div style={{ fontSize: 12, fontWeight: 800, color: T.accent }}>{opp.reference} · {libelleStrategie(opp.strategie)}</div>
          <div style={{ fontSize: 19, fontWeight: 900, color: T.text }}>{opp.titre || "Sans titre"}</div>
          <div style={{ fontSize: 12.5, color: T.textMuted, marginTop: 2 }}>
            {bien?.ville || "Ville non renseignée"} · statut « {libelleStatut(opp.statut)} »
            {courante && versionValidee(courante)
              ? ` · version ${courante.numero} validée le ${dateFr(courante.validee_le)} par ${nomDe(courante.validee_par)}, valable jusqu'au ${dateFr(courante.valide_jusquau)}`
              : brouillon ? ` · brouillon version ${brouillon.numero}, préparé par ${nomDe(brouillon.preparee_par)}` : ""}
          </div>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
          <button className="inv-btn inv-btn-gold inv-btn-sm" onClick={() => setEditeurOuvert(true)}>Préparer les supports</button>
          <button className="inv-btn inv-btn-out inv-btn-sm" onClick={() => { setPublierOuvert(true); setTimeout(() => document.getElementById("section-publier")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50); }}>Publier</button>
          <button className="inv-btn inv-btn-out inv-btn-sm" onClick={onClose}>Fermer</button>
        </div>
      </div>

      <ParcoursOpportunite T={T} opp={opp} donnees={(versionDeTravail || courante)?.donnees || null} evaluation={evaluation} onOuvrirSupports={() => setEditeurOuvert(true)} />

      {opp.a_actualiser && (
        <div role="alert" style={{ background: `${ROUGE}14`, border: `1px solid ${ROUGE}`, borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
          <div style={{ fontWeight: 900, color: ROUGE, fontSize: 14 }}>À actualiser : le bien ou la simulation a changé depuis la version validée</div>
          <div style={{ fontSize: 12.5, color: T.textSub, margin: "4px 0 8px" }}>Aucune nouvelle diffusion tant qu'une nouvelle version n'est pas validée. Ce qui a déjà été diffusé n'est pas modifié.</div>
          {ecarts.length === 0 && <div style={{ fontSize: 13, color: T.text }}>Détail des écarts non disponible.</div>}
          <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: T.text }}>
            {ecarts.map((e) => <li key={e.champ}><b>{e.libelle}</b> : {texteValeurEcart(e.avant)} → {texteValeurEcart(e.apres)}</li>)}
          </ul>
          {peutPreparerNouvelleVersion(opp, { role: profil?.role }) && (
            <button className="inv-btn inv-btn-gold" style={{ marginTop: 10 }} disabled={occupe} onClick={nouvelleVersion}>Préparer une nouvelle version</button>
          )}
        </div>
      )}
      {expiree && !opp.a_actualiser && (
        <div role="alert" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}`, borderRadius: 10, padding: "10px 14px", marginBottom: 14, fontSize: 13, color: T.text }}>
          <b style={{ color: ORANGE }}>Version expirée</b> depuis le {dateFr(courante.valide_jusquau)} : aucune nouvelle diffusion avant une nouvelle validation.
        </div>
      )}
      {erreur && <div style={{ color: ROUGE, fontSize: 13, marginBottom: 10 }}>{erreur}</div>}
      {infos.length > 0 && (
        <div role="alert" style={{ border: `1px solid ${ROUGE}`, borderRadius: 8, padding: "8px 12px", marginBottom: 12, color: ROUGE, fontSize: 13 }}>
          {infos.map((r) => <div key={r}>{r}</div>)}
        </div>
      )}

      {succes.length > 0 && (
        <div role="status" style={{ border: `1px solid ${VERT}`, borderRadius: 8, padding: "8px 12px", marginBottom: 12, color: T.text, fontSize: 13 }}>
          {succes.map((r) => <div key={r}>{r}</div>)}
        </div>
      )}
      {sourceChangee && (
        <div role="alert" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}`, borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
          <div style={{ fontWeight: 800, color: ORANGE, fontSize: 14 }}>{MESSAGE_SIMULATION_CHANGEE}</div>
          <div style={{ fontSize: 13, color: T.text, margin: "4px 0 10px" }}>
            Vos postes saisis à la main sont conservés.{opp.statut === "en_attente_validation" ? " L'opportunité repassera en préparation." : ""}
          </div>
          <button className="inv-btn inv-btn-gold" disabled={occupe} onClick={reprise}>{LIBELLE_REPRISE}</button>
        </div>
      )}
      {lotsManquants && (
        <div role="alert" style={{ background: `${ORANGE}14`, border: `1px solid ${ORANGE}`, borderRadius: 10, padding: "12px 14px", marginBottom: 14 }}>
          <div style={{ fontWeight: 800, color: ORANGE, fontSize: 14 }}>Logements ou loyers manquants</div>
          <div style={{ fontSize: 13, color: T.text, margin: "4px 0 10px" }}>
            {MESSAGE_LOTS_MANQUANTS} Après les avoir saisis et enregistré la simulation, rouvrez cette opportunité et reprenez les chiffres de la simulation.
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {ouvrirSimulateur && <button className="inv-btn inv-btn-gold" disabled={occupe} onClick={ouvrirSimulateur}>{LIBELLE_OUVRIR_SIMULATEUR}</button>}
            {repriseOk && <button className="inv-btn inv-btn-out" disabled={occupe} onClick={reprise}>{LIBELLE_REPRISE}</button>}
          </div>
        </div>
      )}

      <Section T={T} titre="Statut et actions">
        {gestes.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Aucune action possible depuis « {LIBELLES_STATUTS[opp.statut]} ».</div>}
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-start" }}>
          {gestes.map((g) => (
            <div key={g.cle || g.vers} style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start", maxWidth: 320 }}>
              <button className={`inv-btn ${g.possible ? (g.retourArriere ? "inv-btn-out" : "inv-btn-gold") : "inv-btn-out"}`} disabled={occupe || !g.possible} onClick={() => surGeste(g)}>{g.libelle}</button>
              {g.possible && g.confirmationRequise && <span style={{ fontSize: 12, color: ORANGE }}>Vous avez préparé cette version : la valider vous-même sera tracé dans le journal.</span>}
              {!g.possible && <span style={{ fontSize: 12, color: T.textMuted }}>{g.raisons.join(" ")}</span>}
            </div>
          ))}
        </div>
        {boutonNvDemande && (
          <div style={{ display: "flex", flexDirection: "column", gap: 4, alignItems: "flex-start", marginTop: 10 }}>
            <button className="inv-btn inv-btn-out" disabled={occupe} onClick={nouvelleVersionDemande}>Préparer une nouvelle version</button>
            <span style={{ fontSize: 12, color: T.textMuted }}>Pour ajouter des photos ou profiter des nouveaux supports. La version validée reste intacte ; l'opportunité repasse en préparation jusqu'à la validation de la nouvelle version.</span>
          </div>
        )}
        {!peutValider(profil?.role) && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>La validation est réservée à l'administrateur et à la direction. La direction ne valide jamais une version qu'elle a préparée ; un administrateur le peut, avec confirmation et trace dans le journal.</div>}
      </Section>

      <div data-section="photos"><PhotosOpportunite T={T} opp={opp} bien={bien} modifiable={textesModifiables} auteurId={profil?.id} role={profil?.role} onChange={() => { charger(); onChangeRef.current?.(); }} /></div>

      <Section T={T} titre="Checklist de validation" droite={evaluation && <span style={{ fontSize: 12, fontWeight: 800, color: evaluation.complete ? VERT : ROUGE }}>{evaluation.complete ? "Complète" : `${evaluation.manquants.length} point(s) à traiter`}</span>}>
        {!evaluation ? <div style={{ fontSize: 13, color: T.textMuted }}>Aucune version.</div> : (
          <div style={{ display: "grid", gap: 8 }}>
            {evaluation.items.map((i) => (
              <div key={i.cle} style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                {i.mode === "manuel" ? (
                  <input type="checkbox" aria-label={i.libelle} checked={!!i.coche} disabled={occupe || !casesModifiables} onChange={(e) => cocher(i.cle, e.target.checked)} style={{ marginTop: 3 }} />
                ) : <span aria-hidden style={{ color: i.ok ? VERT : ROUGE, fontWeight: 900, width: 16 }}>{i.ok ? "✓" : "✗"}</span>}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: i.ok ? T.text : ROUGE }}>{i.libelle}{i.mode === "manuel" && i.ok ? " ✓" : ""}</div>
                  {i.date && <div style={{ fontSize: 12, color: T.textMuted }}>Vérifiée le {dateFr(i.date)}</div>}
                  {i.aide && i.applicable !== false && <div style={{ fontSize: 12, color: T.textMuted }}>{i.aide}</div>}
                  {!i.ok && i.detail && <div style={{ fontSize: 12, color: T.textMuted }}>{i.detail}</div>}
                  {i.ok && i.applicable === false && <div style={{ fontSize: 12, color: T.textMuted }}>{i.detail}</div>}
                </div>
              </div>
            ))}
          </div>
        )}
      </Section>

      {brouillonModifiable && (
        <Section T={T} titre="Compléter les postes manquants" droite={<span style={{ fontSize: 12, color: T.textMuted }}>Vide : à compléter · 0 : vrai zéro</span>}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
            {postesListe.map((p) => {
              const ini = valeurInitiale(donneesTravail, p);
              const val = postes[p.cle] ?? ini;
              const manque = ini === "";
              return (
                <div key={p.cle}>
                  <label style={{ ...labelSt(T), color: manque ? ROUGE : T.textMuted }}>{p.libelle}</label>
                  {p.type === "faiOuNet" ? (
                    <select className="inv-sel" style={champ} value={val} onChange={(e) => setPostes((s) => ({ ...s, [p.cle]: e.target.value }))}>
                      <option value="">Non précisé (à compléter)</option><option value="fai">Oui, prix FAI</option><option value="net">Non, prix net vendeur</option>
                    </select>
                  ) : <input className="inv-inp" inputMode="decimal" style={champ} value={val} placeholder="à compléter" onChange={(e) => setPostes((s) => ({ ...s, [p.cle]: e.target.value }))} />}
                </div>
              );
            })}
          </div>
          {lotsActifs.length > 0 && (
            <>
              <div style={{ fontSize: 13, fontWeight: 800, color: T.text, margin: "14px 0 4px" }}>Valeur de revente de chaque lot (division)</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))", gap: 12 }}>
                {lotsActifs.map((l) => (
                  <div key={l.rang}>
                    <label style={{ ...labelSt(T), color: l.valeur === null && lots[l.rang] === undefined ? ROUGE : T.textMuted }}>Lot {l.rang}{l.type ? ` (${l.type})` : ""} — valeur (€)</label>
                    <input className="inv-inp" inputMode="decimal" style={champ} placeholder="à compléter"
                      value={lots[l.rang] ?? (l.valeur === null ? "" : String(l.valeur))} onChange={(e) => setLots((s) => ({ ...s, [l.rang]: e.target.value }))} />
                  </div>
                ))}
              </div>
            </>
          )}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 12 }}>
            <button className="inv-btn inv-btn-gold" disabled={occupe} onClick={sauverPostes}>Enregistrer et recalculer</button>
            {repriseOk && <button className="inv-btn inv-btn-out" disabled={occupe} onClick={reprise}>{LIBELLE_REPRISE}</button>}
          </div>
          {donneesTravail?.manquants?.length > 0 && <div style={{ fontSize: 12, color: T.textMuted, marginTop: 8 }}>Encore à compléter : {donneesTravail.manquants.map((m) => m.libelle).join(", ")}.{lotsManquants ? ` ${MESSAGE_LOTS_MANQUANTS}` : ""}</div>}
        </Section>
      )}

      {textes && (
        <Section T={T} titre="Textes de l'opportunité" droite={!textesModifiables && <span style={{ fontSize: 12, color: T.textMuted }}>Verrouillés après validation</span>}>
          <div style={{ display: "grid", gap: 10 }}>
            {[["titre", "Titre"], ["accroche", "Accroche"], ["secteur_public", "Secteur public (jamais l'adresse)"]].map(([k, lib]) => (
              <div key={k}><label style={labelSt(T)}>{lib}</label>
                <input className="inv-inp" style={champ} disabled={!textesModifiables} value={textes[k]} placeholder={k === "secteur_public" ? undefined : INVITE_REDACTION} onChange={(e) => setTextes((t) => ({ ...t, [k]: e.target.value }))} /></div>
            ))}
            {[["description", "Description"], ["points_forts", "Points forts (un par ligne)"], ["risques", "Risques identifiés (un par ligne)"]].map(([k, lib]) => (
              <div key={k}><label style={labelSt(T)}>{lib}</label>
                <textarea className="inv-inp" rows={3} style={{ ...champ, resize: "vertical" }} disabled={!textesModifiables} value={textes[k]} placeholder={INVITE_REDACTION} onChange={(e) => setTextes((t) => ({ ...t, [k]: e.target.value }))} /></div>
            ))}
          </div>
          {textesModifiables && <button className="inv-btn inv-btn-out" style={{ marginTop: 10 }} disabled={occupe} onClick={sauverTextes}>Enregistrer les textes</button>}
        </Section>
      )}

      <PublierOpportunite T={T} opp={opp} courante={courante} bien={bien} utilisateur={utilisateur} ouvert={publierOuvert} onBasculer={() => setPublierOuvert((o) => !o)} version={evenements.length} rafraichir={() => { charger(); onChangeRef.current?.(); }} />

      <DiffusionsOpportunite T={T} opp={opp} courante={courante} utilisateur={utilisateur} nomDe={nomDe} version={evenements.length} rafraichir={() => { charger(); onChangeRef.current?.(); }} />

      <PagePubliqueOpportunite T={T} opp={opp} courante={courante} utilisateur={utilisateur} version={`${evenements.length}-${editeurOuvert}`} rafraichir={() => { charger(); onChangeRef.current?.(); }} />

      <EnvoiClientOpportunite T={T} opp={opp} courante={courante} bien={bien} version={evenements.length} rafraichir={() => { charger(); onChangeRef.current?.(); }} />

      <DemandesOpportunite T={T} opp={opp} profil={profil} rafraichir={() => onChangeRef.current?.()} surRapprochement={() => setMajInterets((n) => n + 1)} />

      <InteressesOpportunite key={`interesses-${majInterets}`} T={T} opp={opp} profil={profil} nomDe={nomDe} rafraichir={() => onChangeRef.current?.()} />

      <InvestisseursCompatibles T={T} opp={opp} version={courante} bien={bien} profil={profil} rafraichir={() => onChangeRef.current?.()} surProposition={() => setMajInterets((n) => n + 1)} />

      <Section T={T} titre="Journal">
        {evenements.length === 0 && <div style={{ fontSize: 13, color: T.textMuted }}>Aucun événement.</div>}
        {evenements.map((e) => (
          <div key={e.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "6px 0", borderBottom: `1px solid ${T.border}`, fontSize: 12.5 }}>
            <span style={{ color: T.text }}>
              <b>{LIBELLES_EVENEMENTS[e.type] || e.type}</b>
              {e.detail?.de && e.detail?.vers ? ` : ${LIBELLES_STATUTS[e.detail.de] || e.detail.de} → ${LIBELLES_STATUTS[e.detail.vers] || e.detail.vers}` : ""}
              {e.type === "ecart_detecte" && Array.isArray(e.detail?.champs) ? ` (${e.detail.champs.length} champ(s))` : ""}
              {e.detail?.version ? ` · version ${e.detail.version}` : ""}
              {e.type === "retour_arriere" && e.detail?.motif ? ` · motif : ${e.detail.motif}` : ""}
              {e.type === "nouvelle_version" && LIBELLES_MOTIFS_NOUVELLE_VERSION[e.detail?.motif] ? ` · ${LIBELLES_MOTIFS_NOUVELLE_VERSION[e.detail.motif]}` : ""}
            </span>
            <span style={{ color: T.textMuted, whiteSpace: "nowrap" }}>{heureFr(e.created_at)} · {nomDe(e.auteur)}</span>
          </div>
        ))}
      </Section>
      <div style={{ fontSize: 12, color: T.textMuted }}>Rentabilités, marges et cash-flows sont des estimations prévisionnelles non garanties.</div>
    </>
  ));
  return (
    <>
      {contenu}
      {retour && (
        <div className="inv-fenetre-fond" role="dialog" aria-modal="true" aria-label={retour.geste.libelle} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 320, padding: 12 }}
          onClick={(e) => { if (e.target === e.currentTarget) setRetour(null); }}>
          <div className="inv-fenetre" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: "18px 20px", width: "100%", maxWidth: 460 }}>
            <div style={{ fontSize: 16, fontWeight: 900, color: T.text, marginBottom: 6 }}>{retour.geste.libelle}</div>
            <div style={{ fontSize: 13, color: T.textSub, marginBottom: 10 }}>
              L'opportunité repassera de « {LIBELLES_STATUTS[opp.statut]} » à « {LIBELLES_STATUTS[retour.geste.vers]} ».
              {opp.statut === "en_commercialisation" ? " La page publique ne sera plus visible (lien conservé) ; les diffusions déjà enregistrées restent." : " Les intéressés ne sont pas modifiés : mettez-les à jour vous-même si besoin."}
            </div>
            <label style={labelSt(T)} htmlFor="motif-retour">Motif (obligatoire, inscrit au journal)</label>
            <textarea id="motif-retour" className="inv-inp" rows={3} autoFocus style={{ width: "100%", textAlign: "left", resize: "vertical" }} value={retour.motif}
              placeholder={opp.statut === "reservee" ? "Ex. : l'investisseur s'est désisté" : "Ex. : bien plus disponible temporairement"}
              onChange={(e) => { const motif = e.target.value; setRetour((r) => ({ ...r, motif, raisons: [] })); }} />
            {retour.raisons.length > 0 && <div role="alert" style={{ color: ROUGE, fontSize: 12.5, marginTop: 6 }}>{retour.raisons.map((r) => <div key={r}>{r}</div>)}</div>}
            <div style={{ fontSize: 11.5, color: T.textMuted, marginTop: 4 }}>Au moins {MOTIF_RETOUR_MIN} caractères.</div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 12 }}>
              <button className="inv-btn inv-btn-out" onClick={() => setRetour(null)}>Annuler</button>
              <button className="inv-btn inv-btn-gold" disabled={occupe} onClick={confirmerRetour}>Confirmer</button>
            </div>
          </div>
        </div>
      )}
      {editeurOuvert && <EditeurSupports T={T} profil={profil} detail={detail} onClose={() => setEditeurOuvert(false)} onChange={() => { charger(); onChangeRef.current?.(); }} />}
    </>
  );
}

function Fenetre(T, onClose, contenu) {
  return (
    <div className="inv-fenetre-fond" style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-start", justifyContent: "center", zIndex: 300, overflowY: "auto", padding: "24px 12px" }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose?.(); }}>
      <div className="inv-fenetre" style={{ background: T.surface, border: `1px solid ${T.border}`, borderRadius: 14, padding: "22px 24px", width: "100%", maxWidth: 900 }}>{contenu}</div>
    </div>
  );
}
