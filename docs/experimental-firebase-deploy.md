# Isolated experimental Firebase deployment

The `codex/experimental-firebase` branch is for quick experiments. Its App
Hosting backend must use a **different Firebase project** from production. A
second backend in the production project gives a separate URL, but the code
would still access production Firestore, Auth, and Storage.

## One-time Firebase Console setup

1. Create a Firebase project for experiments, for example
   `arumstore-inventory-experimental`. Do not add its resources to the
   production project.
2. In that project, register a Web app and copy its configuration values.
   Create separate Firestore, Storage, and Authentication resources only if the
   experiment needs them. They will be empty and isolated from production.
3. In **App Hosting**, create a new backend. Connect the same GitHub repository
   and select the `codex/experimental-firebase` branch. App Hosting will
   automatically roll out every push to this branch at its own URL.
4. Add the following variables to this *experimental backend*, using the Web
   app configuration created in step 2:

   ```text
   NEXT_PUBLIC_FIREBASE_API_KEY
   NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
   NEXT_PUBLIC_FIREBASE_PROJECT_ID
   NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET
   NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID
   NEXT_PUBLIC_FIREBASE_APP_ID
   NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID
   NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED=false
   ```

   App Hosting must make each `NEXT_PUBLIC_*` value available during both build
   and runtime, because Next.js embeds public variables in the client bundle.
   Keep App Check disabled only while it is not configured in the experimental
   Firebase project. Once configured, set `NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED=true`
   and add `NEXT_PUBLIC_FIREBASE_APPCHECK_SITE_KEY` for that project's Web app.

5. Push this branch. Confirm the experimental URL shows the experimental project
   ID in browser network requests before writing test data.

## Production setup before merging back

The application now reads Firebase settings from environment variables instead
of source code. Before merging this branch into `main`, add the same variable
names to the existing production App Hosting backend, using the production Web
app's configuration. Set `NEXT_PUBLIC_FIREBASE_APPCHECK_ENABLED=true` and add
the production App Check site key.

Do not merge until that is configured: missing settings make the deployment fail
closed rather than silently connect to the wrong Firebase project.

## Daily workflow

```bash
git switch codex/experimental-firebase
git add <files>
git commit -m "Try experimental change"
git push -u origin codex/experimental-firebase
```

Every push mirrors to the experimental App Hosting backend. Production changes
only when a reviewed change is merged into `main`, which remains connected to
the production backend.
