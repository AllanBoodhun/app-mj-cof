# app-mj-cof

Application web de table pour le MJ de *Chroniques Oubliées Fantasy*. Elle lit le vault Markdown
rangé dans Google Drive, sans jamais le modifier (lecture seule pour ce premier lot).

Site publié : <https://allanboodhun.github.io/app-mj-cof/>

## Développement

```sh
npm install
cp .env.example .env.local   # puis renseigne VITE_GOOGLE_CLIENT_ID
npm run dev                  # http://localhost:5173
npm test                     # tests du domaine et des cas d'usage (aucun appel à Drive)
npm run build
```

Architecture hexagonale : `src/domain/` (sans entrée-sortie), `src/ports/`, `src/app/`,
`src/adapters/` (seuls à parler à Google), `src/ui/` (Atomic Design, un `.module.scss` par
composant, jetons dans `src/ui/styles/_tokens.scss`). L'assemblage se fait dans `src/main.tsx`.

## Configurer Google Cloud (une seule fois)

1. Ouvre <https://console.cloud.google.com/>, crée un projet (par exemple `app-mj-cof`).
2. **API Drive** : *API et services › Bibliothèque*, cherche « Google Drive API », clique *Activer*.
3. **Écran de consentement OAuth** (*Google Auth Platform › Branding / Audience*) :
   - type d'utilisateur **Externe**, nom de l'application, ton e-mail d'assistance et de contact ;
   - statut de publication **En test** ;
   - **Utilisateurs test** : ajoute ton adresse Google (celle qui possède le vault) ;
   - *Accès aux données* : ajoute le scope `https://www.googleapis.com/auth/drive`.
4. **Client OAuth** (*Clients › Créer un client*) :
   - type **Application Web** ;
   - **Origines JavaScript autorisées** : `http://localhost:5173` et `https://allanboodhun.github.io` ;
   - aucune URI de redirection n'est nécessaire.
5. Copie l'**ID client** (`…apps.googleusercontent.com`). Ce n'est pas un secret, mais ne copie
   jamais le *code secret du client* : l'application n'en a pas besoin.
6. Donne l'ID client à l'application :
   - en local : `VITE_GOOGLE_CLIENT_ID=…` dans `.env.local` (ignoré par git) ;
   - pour le site publié : sur GitHub, *Settings › Secrets and variables › Actions › Variables*,
     crée la variable de dépôt `VITE_GOOGLE_CLIENT_ID`, puis relance l'action *Deploy to GitHub Pages*
     (onglet *Actions › Run workflow*).

En mode « En test », Google peut afficher « Google n'a pas validé cette application » : clique
*Continuer*. Le consentement expire au bout de 7 jours ; note ce que Google affiche réellement.

## Créer le dossier de test dans Drive

Dans Google Drive, crée cette arborescence (les noms comptent, accents compris) :

```text
Vault test/
  Aventures/
    Test/
      Aventure.md
      Séances/
        01 - Test/
          Préparation.md
```

Contenu minimal de `Préparation.md` :

```markdown
---
type: preparation
seance: "01"
---
# Acte I
## Arrivée au port
## Le marché
# Acte II
## Le pont
```

Ouvre ensuite le dossier `Vault test` dans Drive, copie l'adresse de la page
(`https://drive.google.com/drive/folders/…`), connecte-toi sur le site et colle-la.
L'application affiche les parties et scènes de la séance au plus grand numéro.

## Publication

Chaque push sur `main` lance les tests, le build puis la publication sur GitHub Pages
(`.github/workflows/deploy.yml`). Une étape refuse tout `.md` (hors `README.md` et `fixtures/`)
ou `.pdf` dans le dépôt. Retour arrière : republier le commit précédent.
