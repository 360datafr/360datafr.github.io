# Mes amis sur les pistes

Voir ses amis sur la carte de la station, les appeler d'un geste, et les retrouver même dans une autre station en dézoomant.

## La maquette (en ligne, invisible du public)

- Ouvrir `https://360data.fr/station.html?amis=demo` sur son téléphone : le bouton **Amis** apparaît à droite. Le réglage reste gardé sur ce téléphone.
- `?amis=off` la retire.
- Les amis sont fictifs et bougent tout seuls, dans le navigateur. Rien n'est envoyé. Leurs numéros (06 39 98 00 xx) sont réservés par l'ARCEP aux œuvres de fiction : un appel n'aboutit chez personne.
- Code : `amis.js` (un seul fichier, chargé par `station.html`). Les données de la démo sont dans l'objet `DEMO`.

Ce que la maquette montre :
1. les amis sur la carte, avec leur prénom, qui se déplacent sur les pistes ; grisés s'ils n'ont pas donné de nouvelles depuis 10 min ;
2. touche un ami : la piste où il est, depuis quand, et **Appeler** ;
3. de loin, les amis de la station se regroupent (« 3 amis ici ») ;
4. dézoome encore : vue des Alpes avec une pastille par station (« Val Thorens · Tom, Sarah ») ; touche-la pour y aller ;
5. la fiche **Mes amis** : partage de ma position (Non, 1 h, 3 h, ce soir), liste des amis, demandes reçues, inviter un numéro, retirer un ami ;
6. dans **Secours**, sous les numéros des secours : « Ou appeler un ami ».

## Version gratuite (par défaut : `sms: false` dans `CFG`)

- Connexion ultra rapide : prénom + numéro (pour être appelé), un bouton, pas de code. Connexion anonyme Supabase, gardée sur le téléphone.
- Ajouter des amis : « Envoyer mon lien d'invitation » (SMS, WhatsApp, groupe). Qui ouvre le lien devient ami tout de suite. Lien valable 7 jours.
- Coût : 0 € (Supabase gratuit). Limite : le numéro n'est pas vérifié, et le compte est lié au téléphone (navigateur vidé = nouveau profil).
- Réglage Supabase : Authentication > Sign In / Providers > **Allow anonymous sign-ins**.

## La vraie version (déjà codée dans amis.js)

- `station.html?amis=1` : connexion par code SMS (prénom + numéro, tous pays), invitations par numéro (avec un bouton pour prévenir l'ami par SMS depuis son propre téléphone), acceptation, positions des amis relues toutes les 15 s, ma position envoyée toutes les 30 s pendant le partage, déconnexion et suppression du compte.
- Tant que `CFG` (en haut de `amis.js`) est vide, la fiche affiche « pas encore branchée ».
- La page autorise `https://*.supabase.co` dans sa Content-Security-Policy.

### Mise en place

| Brique | Choix | Coût |
|---|---|---|
| Base, comptes, temps réel | Supabase, région UE (Paris ou Francfort) | gratuit pour commencer ; 25 $/mois en saison (un projet gratuit se met en pause après 7 jours sans visite) |
| Code SMS de connexion | fournisseur branché sur Supabase (Twilio, Vonage, ou Brevo par le crochet « Send SMS ») | environ 5 à 9 centimes par code en France, variable selon le pays (numéros étrangers acceptés : Espagne, Royaume-Uni, etc.) |

`schema.sql` crée tout : tables, règles d'accès (on ne lit la position que de ses amis acceptés, et pendant la durée choisie), invitations par numéro sans révéler qui a un compte, suppression du compte, ménage automatique (positions effacées après 24 h).

Étapes restantes :
1. Créer le projet Supabase (région UE), activer « Phone » dans Authentication, brancher le fournisseur SMS, activer pg_cron, coller `schema.sql`.
2. Remplacer `DEMO` dans `amis.js` par les appels Supabase (connexion par SMS, `inviter`, `accepter`, envoi de la position toutes les 30 s pendant le partage, abonnement temps réel à `positions`).
3. Ajouter l'adresse Supabase au `connect-src` de la Content-Security-Policy de `station.html`.
4. Mettre à jour `confidentialite.html` : numéro de téléphone, prénom, position partagée, durées de conservation, droit de suppression, sous-traitants (Supabase, fournisseur SMS).

Limite d'un site web : la position ne part que quand 360 data est ouvert à l'écran. Téléphone verrouillé, les amis voient « il y a 12 min ». Un suivi en continu demanderait une appli iPhone et Android.
