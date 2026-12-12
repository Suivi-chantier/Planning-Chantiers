// Onglet « Relevés » de la page « Heures des salariés » (HeuresSalaries.jsx) —
// projet docs/projets/releves-heures.md, tâches 2 et 2b. Était la page
// autonome « Relevés d'heures » jusqu'au 09/12/2026 ; demande de François du
// 09/12/2026 : l'intégrer à « Heures des salariés ». Composant intégrable :
// pas d'en-tête de page (le bandeau est celui de « Heures des salariés »), donc
// visible par les rôles qui ont accès à « Heures des salariés ».
//
// Relevé individuel mensuel des heures de travail (contrôle de l'Inspection du
// travail) : choix du mois et de l'ouvrier, aperçu, PDF un par un ou tous dans
// un ZIP.
//
// LECTURE SEULE. Chiffres : module pur relevesHeures.mjs (horaires collectifs,
// alternance et identité de l'employeur configurés là, une seule fois) ;
// heures : fetchPointages, la même lecture que « Heures des salariés ».
// PDF : même technique que la fiche sécurité (html2pdf, rendrePdfBlob) ; ZIP :
// écrivain du dossier de contrôle sécurité (zipStocke).
import React, { useEffect, useMemo, useState } from "react";
import { FileDown, Download, Eye, Info, Calendar, User } from "lucide-react";
import { Icon } from "../ui";
import { useIsMobile } from "../hooks";
import { MobileSection, CARD_SHADOW } from "../mobileUI";
import { LOGO_RENO_H } from "../constants";
import {
  construireReleve, htmlReleveHeures, nomFichierReleve, ouvriersDuMois, nomZipReleves, libelleMois,
  fmtHeuresReleve, ligneEntreprise, NOM_COMPLET_INDISPONIBLE,
} from "./relevesHeures.js";
import { chargerDonneesReleves } from "./relevesHeuresDonnees.js";
import { rendrePdfBlob } from "./securitePdfRendu.js";
import { zipStocke } from "./securiteDossierControle.js";

const pad = (n) => String(n).padStart(2, "0");
function moisPrecedent() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
function horodatageLocal() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}
const aujourdhuiFr = () => { const d = new Date(); return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`; };

function telecharger(blob, nom) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url; a.download = nom; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

export default function OngletRelevesHeures({ T }) {
  const [mois, setMois] = useState(moisPrecedent);
  const [donnees, setDonnees] = useState(null);       // { pointages, rapports, noms, erreurNoms, erreur }
  const [chargement, setChargement] = useState(true);
  const [choix, setChoix] = useState("");             // ouvrier sélectionné ("" = tous)
  const [travail, setTravail] = useState(null);       // texte de progression
  const [erreurPdf, setErreurPdf] = useState(null);
  // Téléphone : champs et boutons d'au moins 40 px, lignes qui passent à la ligne.
  const isMobile = useIsMobile();

  useEffect(() => {
    let annule = false;
    setChargement(true); setDonnees(null); setErreurPdf(null);
    chargerDonneesReleves(mois).then((d) => { if (!annule) { setDonnees(d); setChargement(false); } });
    return () => { annule = true; };
  }, [mois]);

  const ouvriers = useMemo(() => (donnees && !donnees.erreur ? ouvriersDuMois({ mois, ...donnees }) : []), [donnees, mois]);
  useEffect(() => { if (choix && !ouvriers.some((o) => o.ouvrier === choix)) setChoix(""); }, [ouvriers, choix]);

  const releves = useMemo(() => ouvriers.map((o) => ({
    ...o,
    modele: construireReleve({ ouvrier: o.ouvrier, nomComplet: o.nomComplet, mois, pointages: donnees.pointages, rapports: donnees.rapports }),
  })), [ouvriers, donnees, mois]);

  const selection = choix ? releves.filter((r) => r.ouvrier === choix) : releves;
  const apercu = choix ? releves.find((r) => r.ouvrier === choix) : null;
  const logoUrl = `${window.location.origin}${LOGO_RENO_H}`;
  const htmlDe = (r) => htmlReleveHeures(r.modele, { logoUrl, editeLe: aujourdhuiFr() });

  async function pdfUn(r) {
    setErreurPdf(null); setTravail(`Préparation du relevé de ${r.ouvrier}…`);
    try { telecharger(await rendrePdfBlob(htmlDe(r)), nomFichierReleve(mois, r.ouvrier)); }
    catch (e) { setErreurPdf(`PDF de ${r.ouvrier} non produit : ${e?.message || e}`); }
    finally { setTravail(null); }
  }

  async function zipTous() {
    setErreurPdf(null);
    const fichiers = [];
    try {
      for (let i = 0; i < releves.length; i++) {
        const r = releves[i];
        setTravail(`Relevé ${i + 1} / ${releves.length} : ${r.ouvrier}…`);
        const blob = await rendrePdfBlob(htmlDe(r));
        fichiers.push({ nom: nomFichierReleve(mois, r.ouvrier), octets: new Uint8Array(await blob.arrayBuffer()) });
      }
      telecharger(new Blob([zipStocke(fichiers, horodatageLocal())], { type: "application/zip" }), nomZipReleves(mois));
    } catch (e) {
      setErreurPdf(`ZIP non produit (${fichiers.length} relevé(s) prêts sur ${releves.length}) : ${e?.message || e}`);
    } finally { setTravail(null); }
  }

  const totalSel = selection.reduce((s, r) => s + r.modele.totalMois, 0);
  const nbSignales = selection.reduce((s, r) => s + r.modele.lignes.filter((d) => d.drapeaux.length).length, 0);
  const nomsManquants = ouvriers.filter((o) => !o.nomConnu).length;
  const bouton = (actif) => ({
    display: "flex", alignItems: "center", gap: 7, padding: "9px 14px", borderRadius: 12, fontFamily: "inherit",
    fontSize: 13, fontWeight: 700, cursor: actif ? "pointer" : "default", opacity: actif ? 1 : 0.5,
    background: T.accent, color: T.labelText || "#111", border: `1px solid ${T.accent}`,
    ...(isMobile ? { minHeight: 42, justifyContent: "center" } : null),
  });
  const champ = { padding: "8px 10px", borderRadius: 10, border: `1px solid ${T.border}`, background: T.surface, color: T.text, fontFamily: "inherit", fontSize: 13,
    ...(isMobile ? { minHeight: 42, fontSize: 16, flex: 1, minWidth: 0 } : null) };
  const champLabel = { display: "flex", alignItems: "center", gap: 6, color: T.textSub, fontSize: 13, fontWeight: 600, ...(isMobile ? { width: "100%" } : null) };

  // Chiffres du mois (anciennement les cases du bandeau de la page autonome).
  const resume = [
    { cle: "heures", libelle: `Heures — ${libelleMois(mois)}`, valeur: chargement ? "…" : donnees?.erreur ? "illisible" : fmtHeuresReleve(totalSel),
      sous: chargement ? "chargement des pointages…" : choix ? choix : "tous les ouvriers, trajet compris" },
    { cle: "releves", libelle: "Relevés", valeur: chargement ? "…" : String(selection.length), sous: "ouvriers avec heures ou compte rendu" },
    { cle: "signales", libelle: "Jours signalés", valeur: chargement ? "…" : String(nbSignales), attention: nbSignales > 0,
      sous: "compte rendu en attente ou sans heures, hors horaire, > 10 h…" },
  ];

  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: isMobile ? "1fr" : "repeat(auto-fit, minmax(170px, 1fr))", gap: isMobile ? 8 : 10 }}>
        {resume.map((t) => (
          <div key={t.cle} style={{ padding: "11px 14px", borderRadius: 14, background: T.surface, border: `1px solid ${t.attention ? "rgba(245,166,35,0.6)" : T.border}`, boxShadow: CARD_SHADOW }}>
            <div style={{ fontSize: 11, fontWeight: 700, letterSpacing: 0.4, textTransform: "uppercase", color: T.textMuted }}>{t.libelle}</div>
            <div style={{ fontSize: 22, fontWeight: 800, color: t.attention ? "#d98a2b" : T.text, lineHeight: 1.2 }}>{t.valeur}</div>
            <div style={{ fontSize: 12, color: T.textMuted }}>{t.sous}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, margin: "16px 0 12px" }}>
        <label style={champLabel}>
          <Icon as={Calendar} size={15}/> Mois
          <input type="month" value={mois} onChange={(e) => e.target.value && setMois(e.target.value)} style={champ}/>
        </label>
        <label style={champLabel}>
          <Icon as={User} size={15}/> Ouvrier
          <select value={choix} onChange={(e) => setChoix(e.target.value)} style={champ} disabled={chargement || !ouvriers.length}>
            <option value="">Tous ({ouvriers.length})</option>
            {ouvriers.map((o) => <option key={o.ouvrier} value={o.ouvrier}>{o.nomComplet}</option>)}
          </select>
        </label>
        <div style={{ marginLeft: "auto", display: "flex", gap: 8, flexWrap: "wrap", ...(isMobile ? { width: "100%", flexDirection: "column" } : null) }}>
          {apercu && <button style={bouton(!travail)} disabled={!!travail} onClick={() => pdfUn(apercu)}><Icon as={FileDown} size={15}/> PDF de {apercu.ouvrier}</button>}
          <button style={bouton(!travail && releves.length > 0)} disabled={!!travail || !releves.length} onClick={zipTous}>
            <Icon as={Download} size={15}/> Tous les relevés (ZIP)
          </button>
        </div>
      </div>

      {travail && <div style={{ padding: "8px 12px", borderRadius: 10, background: T.surface, border: `1px solid ${T.border}`, color: T.textSub, fontSize: 13, marginBottom: 10 }}>{travail}</div>}
      {erreurPdf && <div style={{ padding: "8px 12px", borderRadius: 10, background: "#fee2e2", border: "1px solid #fca5a5", color: "#b91c1c", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{erreurPdf}</div>}
      {donnees?.erreur && <div style={{ padding: "10px 12px", borderRadius: 10, background: "#fee2e2", border: "1px solid #fca5a5", color: "#b91c1c", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>Données illisibles : {donnees.erreur}. Aucun relevé ne peut être produit.</div>}
      {!chargement && !donnees?.erreur && nomsManquants > 0 && (
        <div style={{ padding: "8px 12px", borderRadius: 10, background: "rgba(245,166,35,0.12)", border: "1px solid rgba(245,166,35,0.45)", color: "#b26a00", fontSize: 13, fontWeight: 600, marginBottom: 10 }}>
          {nomsManquants} ouvrier(s) : {NOM_COMPLET_INDISPONIBLE}{donnees.erreurNoms ? ` (lecture refusée : ${donnees.erreurNoms})` : " (prénom du planning sans fiche utilisateur)"} — le relevé porte le prénom et la mention.
        </div>
      )}

      {chargement ? (
        <div style={{ padding: 60, textAlign: "center", color: T.textMuted }}>Chargement des pointages…</div>
      ) : !donnees?.erreur && !releves.length ? (
        <div style={{ padding: 40, textAlign: "center", color: T.textMuted }}>Aucun pointage ni compte rendu en {libelleMois(mois)}.</div>
      ) : !donnees?.erreur && (
        apercu ? (
          <div data-releves-apercu-cadre style={{ background: "#fff", borderRadius: 14, border: `1px solid ${T.border}`, padding: isMobile ? 8 : 16, overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
            {isMobile && <div style={{ fontSize: 12, color: "#555", marginBottom: 6 }}>Faites glisser le relevé de côté pour le lire en entier, ou téléchargez le PDF.</div>}
            <div style={{ width: 760, margin: "0 auto" }} dangerouslySetInnerHTML={{ __html: htmlDe(apercu) }}/>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 8 }}>
            {releves.map((r) => {
              const m = r.modele;
              const sig = m.lignes.filter((d) => d.drapeaux.length).length;
              return (
                <div key={r.ouvrier} style={{ display: "flex", alignItems: "center", gap: 12, padding: "11px 14px", borderRadius: 14, background: T.surface, border: `1px solid ${T.border}`,
                  ...(isMobile ? { flexWrap: "wrap", gap: 8, padding: "11px 12px" } : null) }}>
                  <div style={{ flex: 1, minWidth: 0, ...(isMobile ? { flexBasis: "100%" } : null) }}>
                    <div style={{ fontWeight: 700, color: T.text }}>{r.nomComplet}</div>
                    <div style={{ fontSize: 12.5, color: T.textMuted }}>
                      {m.joursTravailles} jour(s) · {fmtHeuresReleve(m.totalMois)} trajet compris (dont trajet {fmtHeuresReleve(m.totalTrajetMois)})
                      {sig ? ` · ${sig} jour(s) signalé(s)` : ""}
                      {m.feriesTravailles.length ? ` · férié travaillé (information)` : ""}
                      {m.alertes.plusDe10h.length || m.alertes.plusDe48h.length ? " · DÉPASSEMENT 10 h / 48 h" : ""}
                    </div>
                  </div>
                  <button style={{ ...bouton(true), background: T.surface, color: T.text, border: `1px solid ${T.border}`, ...(isMobile ? { flex: 1 } : null) }} onClick={() => setChoix(r.ouvrier)}><Icon as={Eye} size={15}/> Aperçu</button>
                  <button style={{ ...bouton(!travail), ...(isMobile ? { flex: 1 } : null) }} disabled={!!travail} onClick={() => pdfUn(r)}><Icon as={FileDown} size={15}/> PDF</button>
                </div>
              );
            })}
          </div>
        )
      )}

      <div style={{ marginTop: 20 }}>
        <MobileSection T={T} accent={T.accent} icon={Info} title="Comment lire ces relevés" summary="Horaire collectif, heures effectuées, trajets">
          <div style={{ color: T.textMuted, fontSize: 12.5, lineHeight: 1.55 }}>
            <p style={{ margin: "0 0 6px" }}>Les heures de début et de fin et les pauses sont l'<b>horaire collectif</b> applicable à l'ensemble des salariés de l'entreprise sur la période (décision de François du 09/12/2026).</p>
            <p style={{ margin: "0 0 6px" }}>Les heures réellement effectuées sont celles des comptes rendus <b>validés</b> (même chiffre que « Heures des salariés »), <b>trajet compris</b> (décision de François du 09/12/2026), avec une colonne « dont trajet ». Un compte rendu en attente compte pour 0 h et est signalé.</p>
            <p style={{ margin: 0 }}>Employeur imprimé : {ligneEntreprise()}.</p>
          </div>
        </MobileSection>
      </div>
    </div>
  );
}
