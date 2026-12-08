# FriendlyMeals

FriendlyMeals is a recipe generator and community cookbook built with React 19, React Router v8 (Framework Mode with selective SSR), and Firebase.

> **Hosting vs. App Hosting:** Static SPAs (`ssr: false`) deploy cleanly to classic Firebase Hosting. This `main` branch runs with `ssr: true` and deploys to **Firebase App Hosting** (Cloud Run + Cloud CDN).

## Branches

| Branch                       | Purpose                                                                   |
| :--------------------------- | :------------------------------------------------------------------------ |
| `main`                       | Complete SSR application (single flagship source of truth).               |
| `codelab`                    | Starter branch for the Firestore Enterprise pipeline queries web codelab. |
| `workshop/react-summit-2026` | Preserved conference workshop snapshot.                                   |

## Architecture highlights

- **Firebase AI Logic (`firebase/ai`)**: Generates structured JSON recipes from the browser with `gemini-3.8-flash` and `Schema.object`, then serializes cooking steps into Markdown (`instructions: string`) compatible with Android and iOS clients.
- **Firestore Enterprise (`firebase/firestore/pipelines`)**: Runs full-text search (`pipeline.search(documentMatches(...))` + `score()`), dynamic review averages, like counts, author/like filters (**My recipes** and **My likes**), tag filtering, and top-tag aggregation in pipeline queries shared by Node SSR `loader`s and browser `clientLoader`s.
- **React Router SSR + resource routes**: Renders `/recipes` and `/recipes/:recipeId` on Cloud Run with Cloud CDN `Cache-Control` headers, skips the server hop on subsequent SPA navigations, handles mutations via `clientAction` + `useFetcher`, and serves raw `text/markdown` at `/recipes/:recipeId.md`.
- **Firebase Authentication (`@firebase-oss/ui-shadcn`)**: Prebuilt Shadcn sign-in and sign-up screens (Email/Password + Google) with client-side route protection (`clientLoader` + `getUser()` in `app/routes/generate.tsx`), a client-hydrated `/logout` route, and `request.auth.uid` Security Rules.
- **Production hardening + App Hosting**: Browser-guarded Firebase App Check, Remote Config (`recipe_model` and `recipe_system_prompt`), structured Cloud Logging SSR error reporting, and Firebase App Hosting (`apphosting.yaml`).

## Prerequisites

- **Node.js `>= 22`**
- **`npm`** (required so `package.json` `overrides` resolve `@firebase-oss/ui-core` and `@firebase-oss/ui-react` against `firebase`)
- **Firebase CLI (`firebase-tools >= 15.33.0`)**: `npm install -g firebase-tools`
- A Firebase project on the [Blaze pay-as-you-go plan](https://console.firebase.google.com/project/_/overview?purchaseBillingPlan=metered) (required for Firestore Enterprise and App Hosting)

## Setup

1. **Install dependencies**

   ```bash
   npm install
   ```

2. **Connect your Firebase project and register a Web app**

   ```bash
   firebase login
   firebase use <YOUR_PROJECT_ID>
   ```

   Register a Web app in [Project settings](https://console.firebase.google.com/project/_/settings/general/) (or run `firebase apps:create WEB friendlymeals` followed by `firebase apps:sdkconfig WEB`) and paste the `firebaseConfig` object into `app/firebase/firebase-config.ts` for local development. Keep `firebaseConfig` empty (`{}`) in Git so Firebase App Hosting uses zero-argument `initializeApp()` automatic initialization in production.

3. **Initialize and deploy Authentication**

   Initialize Auth configuration (accept the default Hosting site prompt if asked) and deploy it:

   ```bash
   firebase init auth
   firebase deploy --only auth
   ```

   In [Authentication > Sign-in method](https://console.firebase.google.com/project/_/authentication/providers), verify that **Email/Password** and **Google** are enabled.

4. **Provision Firestore Enterprise, rules, and indexes**

   Firestore Enterprise requires a named database ID (`friendlymeals` in `firebase.json` and `app/firebase/data.ts`):

   ```bash
   firebase firestore:databases:create friendlymeals \
     --location=nam5 \
     --edition=enterprise

   firebase deploy --only firestore
   ```

   > **Note:** The global full-text search index on `recipes` (`title`, `instructions`, `searchText`) builds asynchronously in the background (typically 1–2 minutes). While it builds, keyword search shows an inline message instead of crashing; browse, filter, and seed operations work immediately.

5. **Enable Firebase AI Logic**

   ```bash
   firebase init ailogic
   ```

   Follow the interactive prompts to enable the Gemini Developer API provider for your project.

6. **Deploy Remote Config parameters**

   Publish `remoteconfig.template.json` (`recipe_model` and `recipe_system_prompt`):

   ```bash
   firebase deploy --only remoteconfig
   ```

   _(If your Firebase project already has Remote Config parameters, run `firebase remoteconfig:get` first and merge existing keys into `remoteconfig.template.json` before deploying.)_

7. **Configure localhost App Check debug token (when App Check is enforced)**

   Start the dev server:

   ```bash
   npm run dev
   ```

   In development, `app/firebase/firebase.ts` automatically activates the App Check debug provider and prints a `Firebase App Check debug token` in the browser console. Copy that token and register it under [App Check > Apps > Manage debug tokens](https://console.firebase.google.com/project/_/appcheck/apps) (or pin a fixed token via `VITE_APPCHECK_DEBUG_TOKEN` in `.env.local`).

## Production hardening and App Hosting deployment

1. **Register App Check with reCAPTCHA Enterprise**
   - Create a reCAPTCHA Enterprise site key in Google Cloud and register your Web app in [App Check > Apps](https://console.firebase.google.com/project/_/appcheck/apps).
   - In [App Check > APIs](https://console.firebase.google.com/project/_/appcheck/products), enforce App Check on **Firebase AI Logic**. Leave **Cloud Firestore** unenforced so unauthenticated Cloud Run SSR `loader`s can read public recipes without a browser reCAPTCHA token (rely on Cloud CDN caching, Spend Caps, and abuse monitoring in production).

2. **Configure `VITE_RECAPTCHA_SITE_KEY` before your first deploy (single build)**
   - Add your reCAPTCHA Enterprise site key under `env` in `apphosting.yaml` _before_ deploying so production only needs one build:

     ```yaml
     env:
       - variable: VITE_RECAPTCHA_SITE_KEY
         value: <YOUR_RECAPTCHA_SITE_KEY>
         availability:
           - BUILD
           - RUNTIME
     ```

3. **Create and deploy the App Hosting backend**
   - Connect your repository in [App Hosting](https://console.firebase.google.com/project/_/apphosting), or create and deploy from local source via CLI (associating your Web app so App Hosting injects `FIREBASE_WEBAPP_CONFIG`):

     ```bash
     firebase apphosting:backends:create \
       --non-interactive \
       --backend friendly-meals \
       --primary-region us-central1 \
       --app <YOUR_FIREBASE_WEB_APP_ID> \
       -s firebase-app-hosting-compute@<YOUR_PROJECT_ID>.iam.gserviceaccount.com \
       --root-dir /

     firebase deploy --only apphosting
     ```

4. **Allow your `.hosted.app` domain**
   - After the first deploy finishes, add `<BACKEND_ID>--<PROJECT_ID>.<REGION>.hosted.app` to both [Authentication > Settings > Authorized domains](https://console.firebase.google.com/project/_/authentication/settings) and your reCAPTCHA Enterprise key's **Allowed domains** (no second build required).

## Scripts

```bash
npm run dev           # Start Vite 8 + React Router SSR dev server
npm run typecheck     # Run react-router typegen && tsc -b (TypeScript 7)
npm run lint          # Run Oxlint (type-aware + React Compiler rules)
npm run format        # Format files with Oxfmt
npm run format:check  # Check formatting with Oxfmt
npm run build         # Build client assets (Oxc React Compiler) + SSR server bundle
npm run start         # Serve production SSR build locally
```
