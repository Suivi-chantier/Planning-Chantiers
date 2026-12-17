// src/Invest/crm/CrmArchive.jsx — Vue « Archives » du CRM Clients (projet crm-frise-4-phases, tâche 4).
//
// Les dossiers clôturés (« Clos ») et abandonnés, à part de la frise : client, référence, motif, date de clôture, phase
// atteinte (jauge figée), conseiller, lien vers la fiche, lien vers l'acte s'il est rangé, et « Rouvrir le dossier ».
// Recherche, filtre par motif et par année de clôture.
// AUCUN calcul ici : lignes, filtres et options viennent de clotureDossier.mjs (pur). Données des jalons lues par la
// même lecture groupée que la frise (phasesChargement.js, 8 requêtes pour tous les dossiers archivés) ; l'acte vient des
// documents « Acte authentique » (acteSigneVue, même source que la fiche dossier), ouvert par un lien signé de courte
// durée comme ActeSigne.jsx. Une donnée illisible est dite, jamais remplacée par un vide.
import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../../supabase";
import { chargerSourcesPhases } from "./phasesChargement";
import { donneesPhasesParDossier } from "./sourcesPhases";
import { lignesArchive, filtrerArchive, optionsArchive, dossiersArchives } from "./clotureDossier";
import { BUCKET } from "../dossiers/ActeSigne";
import ClotureDossier from "./ClotureDossier";
import { Vide, Discret, ROUGE, GRIS, VERT, BLEU } from "./ui";

const COLONNES = "minmax(0,1.2fr) minmax(0,.8fr) minmax(0,1.6fr) minmax(0,.7fr) minmax(0,1fr) auto";

function Jauge({ phase }) {
  if (phase.etat !== "ok") return <span data-phase-archive={phase.etat} style={{ color: phase.etat === "illisible" ? ROUGE : GRIS }}>{phase.libelle}</span>;
  return (
    <span data-phase-archive={phase.cle} title={`${phase.atteints} jalon(s) sur ${phase.total} atteints`}>
      <span aria-hidden="true" style={{ letterSpacing: 1, color: VERT }}>{"●".repeat(phase.atteints)}</span>
      <span aria-hidden="true" style={{ letterSpacing: 1, color: GRIS }}>{"○".repeat(Math.max(0, phase.total - phase.atteints))}</span>{" "}
      {phase.libelle}
    </span>
  );
}

export default function CrmArchive({ T, donnees, profil, aujourdhui, onClient, onChange, erreur = null }) {
  const [phases, setPhases] = useState(null);
  const [filtres, setFiltres] = useState({ q: "", motif: "", annee: "" });
  const [rouvrir, setRouvrir] = useState(null);     // dossier dont le formulaire « Rouvrir » est ouvert
  const [erreurLien, setErreurLien] = useState("");

  const archives = useMemo(() => dossiersArchives(donnees?.dossiers || []), [donnees]);
  useEffect(() => {
    let actif = true;
    if (!archives.length) { setPhases({ erreurs: [], parDossier: new Map() }); return undefined; }
    chargerSourcesPhases(archives).then(({ erreurs, sources }) => {
      if (actif) setPhases({ erreurs, parDossier: donneesPhasesParDossier({ dossiers: archives, etapes: donnees?.etapes || [], sources }) });
    });
    return () => { actif = false; };
  }, [archives, donnees]);

  const lignes = useMemo(() => lignesArchive({ dossiers: donnees?.dossiers || [], clients: donnees?.clients || [], utilisateurs: donnees?.utilisateurs || [],
    parDossier: phases?.parDossier || null, illisible: !!phases?.erreurs?.length }), [donnees, phases]);
  const options = useMemo(() => optionsArchive(lignes), [lignes]);
  const visibles = useMemo(() => filtrerArchive(lignes, filtres), [lignes, filtres]);
  const maj = (k) => (e) => setFiltres((f) => ({ ...f, [k]: e.target.value }));

  const ouvrirActe = async (acte) => {
    setErreurLien("");
    const r = await supabase.storage.from(BUCKET).createSignedUrl(acte.chemin, 300);
    if (r.error || !r.data?.signedUrl) { setErreurLien("Impossible de générer le lien vers l'acte."); return; }
    window.open(r.data.signedUrl, "_blank");
  };

  if (erreur) return <Vide T={T} titre="Archives illisibles" texte={`Les dossiers n'ont pas pu être lus (${erreur}).`} />;

  return (
    <div data-vue-archive="oui" style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr)", gap: 10, minWidth: 0 }}>
      <Discret T={T}>Dossiers clôturés (« Clos ») et abandonnés : ils ne sont plus dans la frise. Rien n'est supprimé : la fiche garde leur historique et leurs documents.</Discret>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input className="inv-inp" style={{ textAlign: "left", minWidth: 180, flex: "1 1 220px", maxWidth: 320 }} placeholder="Rechercher un client, un dossier, un motif…"
          value={filtres.q} onChange={maj("q")} aria-label="Rechercher dans les archives" />
        <select className="inv-sel" value={filtres.motif} onChange={maj("motif")} aria-label="Motif de clôture">
          <option value="">Tous les motifs</option>{options.motifs.map((m) => <option key={m.cle} value={m.cle}>{m.libelle} ({m.nombre})</option>)}
        </select>
        <select className="inv-sel" value={filtres.annee} onChange={maj("annee")} aria-label="Année de clôture">
          <option value="">Toutes les années</option>{options.annees.map((a) => <option key={a.cle} value={a.cle}>{a.libelle} ({a.nombre})</option>)}
        </select>
        {(filtres.q || filtres.motif || filtres.annee) && <button type="button" className="inv-btn inv-btn-sm" onClick={() => setFiltres({ q: "", motif: "", annee: "" })}>Réinitialiser</button>}
      </div>
      {phases?.erreurs?.length > 0 && <div role="alert" style={{ fontSize: 12.5, color: ROUGE }}>Phase atteinte et actes non lisibles ({phases.erreurs.join(" ; ")}).</div>}
      {erreurLien && <div role="alert" style={{ fontSize: 12.5, color: ROUGE }}>{erreurLien}</div>}

      {lignes.length === 0 ? <Vide T={T} titre="Aucun dossier archivé" texte="Les dossiers clôturés ou abandonnés apparaîtront ici." />
        : visibles.length === 0 ? <Vide T={T} titre="Aucun dossier pour ces filtres" />
        : (
          <div style={{ minWidth: 0 }}>
            <div className="crm-ent crm-ent-bleu" style={{ gridTemplateColumns: COLONNES }}>
              <span>Client</span><span>Dossier</span><span>Motif</span><span>Clôture</span><span>Phase atteinte</span><span />
            </div>
            {visibles.map((l, i) => (
              <div key={l.dossierId} data-ligne-archive={l.dossierId} className={`crm-av-bloc${i % 2 === 1 ? " crm-lig-alt" : ""}`}>
                <div className="crm-lig" style={{ gridTemplateColumns: COLONNES, borderBottom: 0 }}>
                  <div className="crm-cel" style={{ fontWeight: 800, color: T.text }} title={l.client}>{l.client}{l.conseiller ? <div style={{ fontWeight: 500, fontSize: 11.5, color: T.textMuted }}>{l.conseiller}</div> : null}</div>
                  <div className="crm-cel" style={{ color: T.textSub }}>{l.reference}<div style={{ fontSize: 11.5, fontWeight: 800, color: l.statut === "clos" ? VERT : GRIS }}>{l.statutLibelle}</div></div>
                  <div className="crm-cel" style={{ color: T.text, whiteSpace: "normal" }} title={l.motif}>{l.motif}</div>
                  <div className="crm-cel" style={{ color: l.dateCloture ? T.textSub : GRIS }} data-date-cloture={l.dateCloture || "non_renseignee"}>{l.dateClotureLibelle}</div>
                  <div className="crm-cel" style={{ color: T.textSub }}><Jauge phase={l.phase} /></div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap", justifyContent: "flex-end" }}>
                    {l.acte && <button type="button" className="inv-btn inv-btn-sm" data-acte-archive="oui" title={`${l.acte.libelle} — ${l.acte.nomFichier}`} onClick={() => ouvrirActe(l.acte)}>⬇ Acte</button>}
                    <button type="button" className="inv-btn inv-btn-sm" data-rouvrir-archive="oui" aria-expanded={rouvrir === l.dossierId} onClick={() => setRouvrir((x) => (x === l.dossierId ? null : l.dossierId))}>Rouvrir…</button>
                    <button type="button" className="inv-btn inv-btn-sm" data-fiche-archive="oui" style={{ color: BLEU }} onClick={() => onClient(l.clientId, l.dossierId)}>Fiche →</button>
                  </div>
                </div>
                {rouvrir === l.dossierId && (
                  <div className="crm-av-detail">
                    <ClotureDossier T={T} dossier={(donnees?.dossiers || []).find((d) => d.id === l.dossierId)} profil={profil} aujourdhui={aujourdhui} bandeau={false}
                      onEnregistre={(txt) => { setRouvrir(null); onChange?.(txt); }} />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
