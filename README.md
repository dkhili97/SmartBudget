# SmartBudget 2

Budget personnel par enveloppes (méthode 50/30/20) pour Android — assistant IA Gemini, sauvegarde Google Drive, mises à jour automatiques depuis GitHub.

## Fonctionnalités

| Domaine | Ce que fait l’app |
| --- | --- |
| Moteur | Registre unique d’opérations ; plan mensuel (revenu + allocations) repris automatiquement ; enveloppes avec report du reste ou du dépassement ; soldes de comptes, progression des objectifs et statut des factures **calculés**, jamais saisis deux fois. |
| Tableau de bord | Budget du jour (réserve les factures à venir), rythme vs prévu, projection fin de mois, observations automatiques. |
| Saisie | Bouton +, raccourcis, calcul dans le champ montant (`12+3,5`), **langage naturel** (« café 2,5 et taxi 8 hier »), **ticket photo** (IA), catégorisation qui apprend de vos habitudes. |
| Budget | Stratégies 50/30/20, 40/20/40, 55/35/10 ou personnalisée ; répartition automatique ; déplacer du budget entre enveloppes ; factures et revenus fixes avec rappel. |
| Épargne | Comptes (solde réel, virements, rapprochement), objectifs avec effort mensuel et date estimée. |
| Analyses | Score santé /100 détaillé, répartition, 6 derniers mois, courbe de rythme, top dépenses. |
| IA (Gemini) | Assistant conversationnel avec actions à valider, bilan du mois (mis en cache), lecture de tickets, saisie libre avancée. Sans clé : moteur local hors-ligne. |
| Sauvegarde | Copie locale quotidienne + avant chaque restauration/mise à jour, fichier JSON exportable, **Google Drive** (quotidien auto, historique, restauration). |
| Mises à jour | Vérification au démarrage des Releases GitHub, notes de version, téléchargement + installation, sans perte de données. |

Les données v1 (`budgetApp_Final_Karim`) sont converties automatiquement au premier lancement ; l’ancienne clé n’est pas effacée.

## Développement

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # tests du moteur
npm run build      # vérification TypeScript + build
npm run apk        # APK signé dans release\  (option: -Install pour l’installer via USB)
npm run icons      # régénère toutes les icônes depuis la géométrie du logo
```

Structure : `src/core` (moteur pur + tests), `src/services` (stockage, Gemini, Drive, mises à jour), `src/state` (store + actions), `src/screens`, `src/sheets`, `src/ui`. Plugins Android maison : `android/app/src/main/java/com/smartbudget/app/` (`AppUpdaterPlugin`, `GoogleDriveAuthPlugin`).

## Mises à jour automatiques (GitHub)

```
vous modifiez ici ──► scripts/release.ps1 ──► push sur main ──► GitHub Actions construit l’APK signé
                                                         └─► Release vX.Y.Z ──► l’app la détecte et propose de l’installer
```

### Configuration (une seule fois)

1. Installer Git et GitHub CLI, puis rouvrir PowerShell :
   ```powershell
   winget install Git.Git
   winget install GitHub.cli
   ```
2. Lancer la configuration (connexion GitHub dans le navigateur, création du dépôt public si besoin, secrets de signature, premier push) :
   ```powershell
   powershell -ExecutionPolicy Bypass -File scripts/setup-github.ps1
   ```
   Le dépôt doit être **public** : l’application lit les Releases sans jeton.

La signature utilise la clé du PC (`%USERPROFILE%\.android\debug.keystore`), celle qui a signé l’APK v1.5 déjà installé : chaque mise à jour s’installe par-dessus en gardant les données. **Sauvegardez ce fichier** : sans lui, plus aucune mise à jour ne pourra s’installer sur les téléphones existants.

### Publier une nouvelle version

```powershell
powershell -ExecutionPolicy Bypass -File scripts/release.ps1 -Bump minor -Notes "Nouvelle fonctionnalité X", "Correction Y"
```

Le script teste, construit, incrémente la version, ajoute la section au `CHANGELOG.md`, commit et pousse. GitHub Actions publie la Release ~6 minutes plus tard. Sans CI : `npm run apk -- -Publish`.

## IA : clé Gemini

Dans l’app : **Réglages › Intelligence artificielle › Obtenir une clé gratuite** (https://aistudio.google.com/apikey), coller la clé, **Vérifier**. Le modèle est choisi automatiquement (`gemini-flash-latest`, sinon le meilleur « flash » disponible). La clé reste sur le téléphone et n’est jamais incluse dans les sauvegardes. Seuls des totaux résumés sont envoyés au moment d’une demande IA.

## Google Drive : configuration Google Cloud (une seule fois)

L’application utilise la connexion Google native d’Android (aucun mot de passe saisi dans l’app) et le droit `drive.file` : elle ne voit que ses propres fichiers, rangés dans le dossier **SmartBudget Backups**.

1. https://console.cloud.google.com → créer un projet « SmartBudget ».
2. **API et services › Bibliothèque** → « Google Drive API » → **Activer**.
3. **Google Auth Platform** (écran de consentement) → type **Externe**, nom « SmartBudget », votre e-mail. Dans **Audience**, ajoutez votre adresse Gmail comme **utilisateur test** (ou publiez l’application).
4. **Identifiants › Créer des identifiants › ID client OAuth › Android** :
   - Nom du package : `com.smartbudget.app`
   - Empreinte SHA-1 : `ED:50:15:5F:F4:B2:E0:F1:3F:D1:FF:36:49:91:D6:F2:C0:A4:A7:2E`
5. Dans l’app : **Réglages › Sauvegarde › Connecter Google Drive**.

Si l’app affiche « client OAuth Android non configuré », vérifiez le package et la SHA-1 (étape 4). Version navigateur uniquement : créez aussi un ID client **Web** et collez-le dans Réglages › Sauvegarde.

## Confidentialité

Toutes les données sont stockées sur l’appareil (WebView `https://localhost`). Rien n’est envoyé ailleurs sauf : Gemini (au moment d’une demande IA, avec votre clé), Google Drive (vos sauvegardes, sur votre compte), GitHub (lecture publique de la dernière version).
