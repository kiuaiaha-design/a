# Feldgrau : site d'unité de reconstitution (côté allemand, 1939–1945)

Site de 5 pages (index, grundlagen, kommando, archiv, taktik), modifiable en ligne.

## Comment la sauvegarde fonctionne

À chaque modification (3 secondes après la dernière frappe, ou bouton « Enregistrer »), le site sauvegarde à deux endroits :

1. **Netlify** (stockage Blobs) : le site public est à jour tout de suite pour tout le monde, sans attendre un déploiement.
2. **GitHub** : un seul commit par modification (textes et images ensemble), avec le nom des champs changés. C'est la sauvegarde externe. Le message contient `[skip ci]` : Netlify ne refait pas de déploiement inutile à chaque commit de contenu.

La barre d'édition affiche le résultat : `Netlify ✓ · GitHub ✓`.
Si GitHub échoue, rien n'est perdu : tout est dans Netlify, et GitHub reçoit tout au prochain enregistrement.

## Le panneau Commandement

Une fois connecté, le bouton **Panneau** (en bas) ouvre le poste de commandement :

- **Éditer** : accès rapide aux 5 pages, liste des modifications en attente (avec **Annuler** par champ ou **Tout annuler**), recherche d'un champ de la page, interrupteur pour surligner ou non les champs modifiables.
- **Historique** : les 50 dernières versions, avec le détail avant → après de chaque champ, et **Restaurer** (confirmation en deux clics).
- **Sauvegardes** : état de Netlify et de GitHub, dernier envoi, message d'erreur clair, bouton **Resynchroniser GitHub**, export ZIP du site.

Raccourcis : `Ctrl+S` enregistre, `Échap` ferme le panneau.
Le panneau n'est chargé qu'après connexion : les visiteurs ne téléchargent pas `admin.css`.

## Mot de passe

Le mot de passe **n'est ni dans Netlify, ni dans GitHub, ni dans aucun fichier**. Le code ne contient que son empreinte (`netlify/lib/auth.mjs`, scrypt avec sel), impossible à relire en clair. À la connexion, le serveur vérifie le mot de passe puis donne un jeton valable 12 h : le mot de passe n'est plus renvoyé ensuite. 8 essais ratés par IP bloquent la connexion 15 minutes.

Changer de mot de passe : `node tools/hash-password.mjs "nouveau"`, puis collez les deux lignes `SALT` et `HASH` dans `netlify/lib/auth.mjs` et poussez sur GitHub.
Conseil : gardez le dépôt GitHub **privé** (une empreinte visible par tous peut être attaquée hors ligne si le mot de passe est court).

## Mise en place (10 minutes)

1. **GitHub** : créez un dépôt **privé** (ex. `feldgrau`) et envoyez-y tout le contenu de ce ZIP.
2. **Jeton GitHub** : Settings → Developer settings → Fine-grained tokens.
   Accès à ce dépôt seul, permission *Contents : Read and write*.
3. **Netlify** : *Add new site → Import from Git*, choisissez le dépôt.
   Publish directory : `.`  (pas de commande de build).
4. **Variables d'environnement** (Site configuration → Environment variables), seulement pour GitHub :
   - `GITHUB_TOKEN`   = le jeton de l'étape 2
   - `GITHUB_REPO`    = `votre-pseudo/feldgrau`
   - `GITHUB_BRANCH`  = ne la créez pas si votre branche s'appelle `main` (valeur par défaut)
5. Relancez un déploiement.

## Utilisation

Pied de page → **Accès commandement** → mot de passe. Cliquez sur un texte pour le modifier, sur une image pour la remplacer.
