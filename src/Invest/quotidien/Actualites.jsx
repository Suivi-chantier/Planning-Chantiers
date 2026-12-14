// src/Invest/quotidien/Actualites.jsx — page « Actualités immobilières » de l'espace Invest (identifiant de page
// « actualites », décision de Matthieu du 14/12/2026 : visible de tous les rôles Invest). Lecture SEULE des tables
// invest_quotidien_* (règle de lecture en base : invest_peut_voir('actualites') ; aucune écriture possible depuis
// l'application, seul le job du dispatcher écrit). L'état est calculé par etatActualites() (module pur) et affiché par
// ActualitesEcran.jsx. Le panneau technique « état des sources » (CollecteQuotidien.jsx : motifs, clés manquantes)
// n'est rendu QUE pour le rôle administrateur Invest.
import React, { useEffect, useState } from "react";
import { supabase } from "../../supabase";
import ActualitesEcran from "./ActualitesEcran.jsx";
import CollecteQuotidien from "./CollecteQuotidien.jsx";
import { etatActualites, debutFenetre, estAdministrateurInvest } from "./actualites.js";
import { SOURCES_QUOTIDIEN } from "./quotidienCollecte.js";

const enLecture = (p) => Promise.resolve(p).then((r) => r, (e) => ({ data: null, error: { message: e?.message || "lecture impossible" } }));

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
      .select("source_id,cle,titre,lien,resume,date_publication,rubrique,periode,edition,cree_le")
      .order("edition", { ascending: false }).order("date_publication", { ascending: false, nullsFirst: false }).limit(200);
    if (depuis) elements = elements.gte("edition", depuis);
    Promise.all([
      enLecture(supabase.from("invest_quotidien_passages").select("id,edition,statut,debut_le,fin_le").order("debut_le", { ascending: false }).limit(1)),
      enLecture(supabase.from("invest_quotidien_collectes").select("passage_id,source_id,statut,cree_le").order("cree_le", { ascending: false }).limit(SOURCES_QUOTIDIEN.length * 3)),
      enLecture(elements),
      // Encart « Taux du mois » : dernier élément de la rubrique taux, hors fenêtre de la semaine (statistique mensuelle).
      enLecture(supabase.from("invest_quotidien_elements").select("source_id,cle,titre,lien,resume,date_publication,rubrique,periode,edition")
        .eq("rubrique", "taux").order("edition", { ascending: false }).order("cle", { ascending: false }).limit(1)),
    ]).then(([passages, collectes, els, taux]) => { if (actif) { setMaintenant(instant); setLecture({ passages, collectes, elements: els, taux }); } });
    return () => { actif = false; };
  }, [rev]);
  const etat = etatActualites(lecture, maintenant);
  return (
    <ActualitesEcran T={T} etat={etat} onActualiser={() => setRev((r) => r + 1)}
      panneauAdmin={admin ? <CollecteQuotidien T={T} /> : null} />
  );
}
