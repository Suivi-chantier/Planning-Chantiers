exemple issu des tests, données fictives

Captures de la tâche 13 du projet portail client Invest (alerte au bureau à chaque message d'un client). Aucune de
ces images ne vient de la base : client, conseiller (« Camille Exemple »), responsable d'équipe (« Rémi Exemple »),
dates, numéro de téléphone (« 06 00 00 00 00 ») et messages sont inventés. Elles montrent les vrais composants de
la fiche client (cadre « Messages du client (espace client) » et son nouveau bandeau), rendus dans un navigateur
avec ces données fictives ; rien n'est enregistré nulle part. L'heure « maintenant » est fixée pour chaque capture.

Fiche client, onglet « Ensemble » :
- bureau-1-non-lus-dans-les-temps : 2 messages non lus, ancienneté du plus ancien, échéance « réponse sous 72 h
  ouvrées » à venir (bleu), conseiller prévenu dans la cloche.
- bureau-2-echeance-proche : moins d'un jour ouvré pour répondre (orange).
- bureau-3-engagement-depasse : engagement dépassé (rouge).
- bureau-4-responsable-prevenu : client sans conseiller actif : le responsable d'équipe a été prévenu.
- bureau-5-personne-a-prevenir : ni conseiller ni responsable : personne n'a été prévenu, et le bandeau dit quoi
  faire (orange).
- bureau-6-notification-en-panne : la notification n'a pas pu être créée ; le message du client est bien
  enregistré, le bandeau demande de prévenir le conseiller (orange).
- bureau-7-aucun-non-lu : tous les messages ont été lus ou ont reçu une réponse.
- bureau-8-erreur-de-lecture : lecture impossible, en rouge, jamais « aucun message non lu ».
- bureau-9-base-pas-a-jour : l'alerte n'est pas encore installée en base : le nombre de messages non lus reste
  visible, le bandeau dit que personne n'a été notifié automatiquement (orange).

Sur ces captures, les boutons apparaissent sans leur style habituel (feuille de style de l'application non
chargée) ; leur texte et leur place sont ceux de l'application. La cloche des notifications n'est pas capturée :
la notification y apparaît dans la nouvelle catégorie « Message d'un client » et ouvre la fiche du client.
