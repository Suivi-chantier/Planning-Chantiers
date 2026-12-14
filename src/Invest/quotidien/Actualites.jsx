// src/Invest/quotidien/Actualites.jsx — page « Actualités immobilières » de l'espace Invest (identifiant de page
// « actualites », décision de Matthieu du 14/12/2026 : visible de tous les rôles Invest). Lecture SEULE des tables
// invest_quotidien_* (règle de lecture en base : invest_peut_voir('actualites') ; aucune écriture possible depuis
// l'application, seul le job du dispatcher écrit). L'état est calculé par etatActualites() (module pur) et affiché par
// ActualitesEcran.jsx. Le panneau technique « état des sources » (CollecteQuotidien.jsx : motifs, clés manquantes)
// n'est rendu QUE pour le rôle administrateur Invest.
//
// Marché et presse (14/12/2026) : trois lectures distinctes — sources officielles (fenêtre de 7 jours), presse
// immobilière nationale (7 jours, jusqu'à LECTURE_PRESSE_MAX titres, affichés par tranches de 30 avec « Voir plus
// d'articles »), indicateurs INSEE (sans fenêtre). Plafond de lecture atteint = la page le dit. Les colonnes image_url et
// journal n'existent qu'après la migration 20261214130000_quotidien_visuels.sql : si la base les refuse (colonne
// inconnue), la lecture est refaite SANS elles (cartes sans visuel → visuel neutre) au lieu d'afficher une erreur.
//
// Brouillons du quotidien (tâche 16) : la file « Brouillons à valider » (FileValidation.jsx) est rendue en tête de
// page pour tous les rôles qui voient la page ; la décision passe par une fonction de base, jamais par ce fichier.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import ActualitesEcran from "./ActualitesEcran.jsx";
import CollecteQuotidien from "./CollecteQuotidien.jsx";
import FileValidation from "./FileValidation.jsx";
import { etatActualites, debutFenetre, estAdministrateurInvest, SOURCES_ENCARTS_TAUX, LECTURE_PRESSE_MAX, LECTURE_ELEMENTS_MAX } from "./actualites.js";
import { SOURCES_QUOTIDIEN, familleSource } from "./quotidienCollecte.js";

const enLecture = (p) => Promise.resolve(p).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));
const COLONNES = "source_id,cle,titre,lien,resume,date_publication,rubrique,periode,edition,cree_le";
const idsFamille = (f) => SOURCES_QUOTIDIEN.filter((s) => familleSource(s) === f).map((s) => s.id);
const colonneAbsente = (e) => String(e?.code || "") === "42703" || /image_url|journal/.test(String(e?.message || ""));
/** Lecture avec les colonnes visuel / journal, refaite sans elles si la migration n'est pas encore appliquée. */
async function avecVisuels(construire) {
  const r = await enLecture(construire(`${COLONNES},image_url,journal`));
  return r.error && colonneAbsente(r.error) ? enLecture(construire(COLONNES)) : r;
}

export default function Actualites({ T, profil }) {
  const [lecture, setLecture] = useState(undefined);
  const [maintenant, setMaintenant] = useState(() => new Date().toISOString());
  const [rev, setRev] = useState(0);
  const admin = estAdministrateurInvest(profil?.role);
  useEffect(() => {
    let actif = true;
    setLecture(undefined);
    const instant = new Date().toISOString();
    const depuis = debutFenetre(instant);
    let elements = supabase.from("invest_quotidien_elements")
      .select(COLONNES).in("source_id", idsFamille("officielle"))
      .order("edition", { ascending: false }).order("date_publication", { ascending: false, nullsFirst: false }).limit(LECTURE_ELEMENTS_MAX);
    if (depuis) elements = elements.gte("edition", depuis);
    const presse = (famille, n) => avecVisuels((cols) => {
      let q = supabase.from("invest_quotidien_elements").select(cols).in("source_id", idsFamille(famille))
        .order("date_publication", { ascending: false, nullsFirst: false }).order("cree_le", { ascending: false }).limit(n);
      if (depuis) q = q.gte("edition", depuis);
      return q;
    });
    Promise.all([
      enLecture(supabase.from("invest_quotidien_passages").select("id,edition,statut,debut_le,fin_le").order("debut_le", { ascending: false }).limit(1)),
      enLecture(supabase.from("invest_quotidien_collectes").select("passage_id,source_id,statut,cree_le").order("cree_le", { ascending: false }).limit(SOURCES_QUOTIDIEN.length * 3)),
      enLecture(elements),
      // Encarts « Taux du mois » et « Euribor 3 mois » : derniers éléments des sources de taux (Observatoire Crédit
      // Logement / CSA, Banque de France via la BCE, Euribor), hors fenêtre de la semaine (statistiques mensuelles) ;
      // le plus récent de chaque source est choisi par le module pur.
      enLecture(supabase.from("invest_quotidien_elements").select("source_id,cle,titre,lien,resume,date_publication,rubrique,periode,edition")
        .in("source_id", SOURCES_ENCARTS_TAUX).order("edition", { ascending: false }).order("cle", { ascending: false }).limit(36)),
      // Encart « Marché immobilier » : dernières valeurs des indicateurs INSEE, hors fenêtre (statistiques trimestrielles).
      enLecture(supabase.from("invest_quotidien_elements").select(COLONNES).in("source_id", idsFamille("indicateur"))
        .order("edition", { ascending: false }).order("cle", { ascending: false }).limit(60)),
      presse("presse", LECTURE_PRESSE_MAX),
    ]).then(([passages, collectes, els, taux, indicateurs, pr]) => {
      // `limite` : plafond de chaque lecture, pour que la page dise quand il est atteint (rien de perdu en silence).
      if (actif) { setMaintenant(instant); setLecture({ passages, collectes, elements: { ...els, limite: LECTURE_ELEMENTS_MAX }, taux, indicateurs, presse: { ...pr, limite: LECTURE_PRESSE_MAX } }); }
    });
    return () => { actif = false; };
  }, [rev]);
  const etat = etatActualites(lecture, maintenant);
  return (
    <ActualitesEcran T={T} etat={etat} onActualiser={() => setRev((r) => r + 1)}
      panneauAdmin={admin ? <CollecteQuotidien T={T} /> : null}
      fileValidation={<FileValidation T={T} profil={profil} />} />
  );
}
