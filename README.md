# Blåtur

PWA for en vennegjeng: arrangørene planlegger en hemmelig tur, deltakerne trener mot den.
Next.js 16 + Supabase (Postgres, RLS, Google-innlogging) + Strava + Web Push. Hostes på Vercel.

## Roller
- **Arrangør**: ser og redigerer plan, pakkeliste og hint, og styrer invitasjoner.
- **Deltaker**: ser nedtelling, publiserte hint, avslørte pakkeliste-elementer og treningen.
Skjulingen håndheves med row level security i databasen (`supabase/migrations/0001_init.sql`), ikke bare i UI.

## Strava
- Hver bruker kobler egen konto (scope `read,activity:read`; «Bare meg»-økter hentes aldri).
- Strava-vilkårene sier at en brukers Strava-data bare kan vises til andre med uttrykkelig samtykke.
  Derfor ser andre Strava-øktene dine først når du har trykket «Del Strava-øktene mine med gjengen» på profilen.
  Manuelle økter deles alltid med turkameratene.
- Nye Strava-apper kan bare koble til 1 utøver før Strava godkjenner økt kapasitet. Søk tidlig.

## Oppsett
1. **Supabase**: lag prosjekt, kjør `supabase/migrations/0001_init.sql` (SQL-editor eller `supabase db push`).
   Authentication → Providers → Google: legg inn OAuth-klient fra Google Cloud Console.
   Authentication → URL Configuration: Site URL = produksjons-URL, legg til `https://<domene>/auth/callback`.
2. **Strava**: lag app på https://www.strava.com/settings/api. Authorization Callback Domain = domenet ditt.
3. **VAPID-nøkler**: `npx web-push generate-vapid-keys`.
4. **Vercel**: importer repoet og sett miljøvariablene under. Cron i `vercel.json` kjører daglig kl. 07 UTC.
5. **Strava-webhook** (én gang, etter deploy):
   ```sh
   curl -X POST https://www.strava.com/api/v3/push_subscriptions \
     -F client_id=$STRAVA_CLIENT_ID -F client_secret=$STRAVA_CLIENT_SECRET \
     -F callback_url=https://<domene>/api/strava/webhook -F verify_token=$STRAVA_VERIFY_TOKEN
   ```
   Sett id-en du får tilbake som `STRAVA_SUBSCRIPTION_ID`.

| Variabel | Hva |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Fra Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Hemmelig. Brukes kun på server (webhook, varsler) |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Fra Strava-appen |
| `STRAVA_VERIFY_TOKEN` | Valgfri tilfeldig streng |
| `STRAVA_SUBSCRIPTION_ID` | Fra webhook-registreringen |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push (`VAPID_SUBJECT` = `mailto:din@epost`) |
| `CRON_SECRET` | Tilfeldig streng, Vercel sender den til cron-ruta |

## Lokalt
```sh
npm install
npx supabase start          # krever Docker
cp .env.example .env.local  # fyll inn verdiene fra `supabase status`
npm run dev
```
Google-innlogging lokalt krever at Google-provideren er satt opp i `supabase/config.jsonc`.

## Varsler
- Nytt hint (umiddelbart, eller når et planlagt hint passerer tidspunktet).
- Når noen som deler Strava-økter laster opp en ny økt.
- Ukesoppsummering mandager.
På iPhone må appen legges til på hjemskjermen (iOS 16.4+) før varsler kan slås på.
