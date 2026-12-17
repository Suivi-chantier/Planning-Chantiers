// src/Renovation/EnvoisSousTraitantChantier.jsx — bloc « Envois du sous-traitant » de la fiche
// d'un chantier sous-traité (projet « Chantiers sous-traités », tâche 13).
//
// Ce que le sous-traitant a envoyé depuis son espace : comptes rendus de la semaine (anciens :
// de journée) avec leurs
// photos, et les documents de son entreprise (décennale, URSSAF, Kbis…). Ses factures, elles,
// arrivent dans Rapprochement des factures (liste « À attribuer »), rattachées à lui et au chantier.
// Lecture seule. Fichiers ouverts par lien signé (bucket privé chantier-documents, 1 h).
// Tant que la base n'est pas à jour : « bientôt disponible ». Regroupement : envoisSousTraitantChantier.mjs.
import React, { useCallback, useEffect, useState } from "react";
import { Camera, FileText, RefreshCw } from "lucide-react";
import { Icon } from "../ui";
import { FONT, RADIUS } from "../constants";
import { supabase } from "../supabase";
import { estSousTraite } from "./sousTraitance.js";
import { regrouperEnvois, tablesEnvoisAbsentes } from "./envoisSousTraitantChantier.js";

const BUCKET = "chantier-documents";

async function chargerEnvois(chantier) {
  const [cr, ph, docs] = await Promise.all([
    supabase.from("sous_traitant_comptes_rendus").select("id, date_jour, texte, auteur, cree_le")
      .eq("chantier_id", chantier.id).order("date_jour", { ascending: false }).order("cree_le", { ascending: false }).limit(50),
    supabase.from("sous_traitant_depots").select("id, nom_fichier, chemin, compte_rendu_id, recu_le")
      .eq("chantier_id", chantier.id).eq("nature", "photo").eq("statut", "recu").order("recu_le", { ascending: false }).limit(300),
    chantier.sous_traitant_id
      ? supabase.from("sous_traitant_depots").select("id, type_document, nom_fichier, chemin, recu_le, auteur")
        .eq("fournisseur_id", chantier.sous_traitant_id).eq("nature", "document").eq("statut", "recu").order("recu_le", { ascending: false }).limit(100)
      : Promise.resolve({ data: [], error: null }),
  ]);
  const erreur = cr.error || ph.error || docs.error;
  if (erreur) return { etat: tablesEnvoisAbsentes(erreur) ? "indisponible" : "erreur", message: erreur.message || "" };
  const vue = regrouperEnvois({ comptesRendus: cr.data, photos: ph.data, documents: docs.data });
  // Liens signés des photos (aperçus) ; un échec n'empêche pas l'affichage du texte.
  const chemins = [...vue.comptesRendus.flatMap((r) => r.photos.map((p) => p.chemin)), ...vue.photosSansCompteRendu.map((p) => p.chemin)];
  const liens = {};
  if (chemins.length) {
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(chemins, 3600);
    for (const l of data || []) if (l?.signedUrl && l.path) liens[l.path] = l.signedUrl;
  }
  return { etat: "ok", vue, liens };
}

export default function EnvoisSousTraitantChantier({ chantier, T, carte, titre }) {
  const actif = estSousTraite(chantier);
  const [etat, setEtat] = useState(null);
  const [ouverture, setOuverture] = useState("");
  const charger = useCallback(async () => {
    if (!actif) return;
    setEtat(null);
    try { setEtat(await chargerEnvois(chantier)); } catch (e) { setEtat({ etat: "erreur", message: e?.message || "" }); }
  }, [actif, chantier?.id, chantier?.sous_traitant_id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { charger(); }, [charger]);
  if (!actif) return null;

  const ouvrirDocument = async (chemin) => {
    setOuverture("");
    const fenetre = window.open("", "_blank");
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(chemin, 900);
    if (data?.signedUrl) { if (fenetre) fenetre.location.href = data.signedUrl; else window.open(data.signedUrl, "_blank"); }
    else { fenetre?.close(); setOuverture("Document impossible à ouvrir : " + (error?.message || "erreur inconnue")); }
  };

  const doux = { fontSize: FONT.xs.size + 1, color: T?.textSub };
  const vignette = { width: 76, height: 76, objectFit: "cover", borderRadius: RADIUS.md, display: "block", border: `1px solid ${T?.border || "#ccc"}` };
  const Vignettes = ({ photos }) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 6 }}>
      {photos.map((p) => (etat.liens[p.chemin]
        ? <a key={p.id} href={etat.liens[p.chemin]} target="_blank" rel="noreferrer"><img src={etat.liens[p.chemin]} alt={p.nom} style={vignette} /></a>
        : <span key={p.id} style={{ ...vignette, display: "inline-flex", alignItems: "center", justifyContent: "center", ...doux }}>aperçu indisponible</span>))}
    </div>
  );

  let contenu;
  if (!etat) contenu = <div style={doux}>Chargement des envois du sous-traitant…</div>;
  else if (etat.etat === "indisponible") contenu = <div style={doux}>Bientôt disponible : les envois du sous-traitant (photos, comptes rendus, documents) apparaîtront ici dès que la base sera à jour.</div>;
  else if (etat.etat === "erreur") {
    contenu = (
      <div style={{ ...doux, color: "#e15a5a" }}>
        Les envois du sous-traitant n'ont pas pu être lus ({etat.message || "erreur inconnue"}). Ce n'est pas une liste vide.
        <button type="button" onClick={charger} style={{ marginLeft: 8, background: "transparent", border: `1px solid ${T?.border || "#ccc"}`, borderRadius: RADIUS.md, color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.xs.size }}>
          <Icon as={RefreshCw} size={11}/> Réessayer
        </button>
      </div>
    );
  } else {
    const v = etat.vue;
    contenu = (
      <>
        {v.vide && <div style={doux}>Le sous-traitant n'a encore rien envoyé.</div>}
        {v.comptesRendus.map((r) => (
          <div key={r.id} data-envoi-compte-rendu style={{ padding: "10px 0", borderTop: `1px solid ${T?.border || "#ddd"}` }}>
            <div style={{ fontSize: FONT.sm.size, fontWeight: 700, color: T?.text }}>{r.libelle} · {r.auteur}</div>
            {r.texte && <div style={{ fontSize: FONT.sm.size, color: T?.text, whiteSpace: "pre-wrap", marginTop: 4 }}>{r.texte}</div>}
            {r.photos.length > 0 && <Vignettes photos={r.photos} />}
          </div>
        ))}
        {v.photosSansCompteRendu.length > 0 && (
          <div style={{ padding: "10px 0", borderTop: `1px solid ${T?.border || "#ddd"}` }}>
            <div style={{ ...doux, fontWeight: 700 }}><Icon as={Camera} size={11}/> Photos reçues hors compte rendu (envoi interrompu)</div>
            <Vignettes photos={v.photosSansCompteRendu} />
          </div>
        )}
        {v.documents.length > 0 && (
          <div style={{ padding: "10px 0", borderTop: `1px solid ${T?.border || "#ddd"}` }}>
            <div style={{ ...doux, fontWeight: 700, marginBottom: 4 }}>Documents de l'entreprise</div>
            {v.documents.map((d) => (
              <button key={d.id} type="button" onClick={() => ouvrirDocument(d.chemin)}
                style={{ display: "flex", gap: 6, alignItems: "center", width: "100%", textAlign: "left", padding: "6px 0", background: "transparent", border: "none", color: T?.text, cursor: "pointer", fontFamily: "inherit", fontSize: FONT.sm.size }}>
                <Icon as={FileText} size={13}/> <strong>{d.type}</strong> — {d.nom}{d.date ? ` · ${d.date}` : ""}
              </button>
            ))}
            {ouverture && <div style={{ ...doux, color: "#e15a5a" }}>{ouverture}</div>}
          </div>
        )}
        <div style={{ ...doux, marginTop: 8 }}>Ses factures arrivent dans Rapprochement des factures, onglet « À attribuer ».</div>
      </>
    );
  }

  return (
    <div data-envois-sous-traitant style={carte}>
      <div style={titre}><Icon as={Camera} size={13}/> Envois du sous-traitant</div>
      {contenu}
    </div>
  );
}
