# Blåtur

PWA for en vennegjeng: arrangørene planlegger en hemmelig tur, deltakerne trener mot den.
Next.js 16 + Supabase (Postgres, RLS, Google-innlogging) + Strava + Web Push. Hostes på Vercel.

## Roller
- **Arrangør**: ser og redigerer plan, pakkeliste og hint, deler deltakerlenken og gjør andre til arrangør under Gjengen. Det finnes ingen arrangørlenke.
- **Deltaker**: ser nedtelling, publiserte hint, avslørte pakkeliste-elementer og treningen.

**Deltakervisning**: arrangører kan trykke på «Arrangør» øverst på turen og se den slik deltakerne ser den. Appen sender da hodet
`x-view-as-participant` med turens id, og `is_trip_organizer` svarer «nei» (`0010_deltakervisning.sql`). Det er altså de samme reglene
som for ekte deltakere, og rollen endres ikke. Nye tilgangsregler må bruke `is_trip_organizer`, ellers viser visningen for mye.
Egne data (økter, avkrysninger, betalinger) er fortsatt dine, og det du krysser av, lagres.

Skjulingen håndheves med row level security i databasen (`supabase/migrations/0001_turer.sql`), ikke bare i UI.

## Oppgaver og grupper
Turen er hovedsaken. Arrangørene kan legge til **oppgaver** med poeng fram mot turen (trening, ferdigheter, hva som helst).
En oppgave står alene, med egne datoer og egen synlighet, eller hører til en **gruppe**. Gruppen bestemmer da datoer og synlighet for
alle oppgavene sine, og har egen poengliste. Den samlede poenglista for turen ligger under Oppgaver → Poeng.
I databasen og adressene heter en gruppe `sidequest`: `sidequest_tasks.sidequest_id` er tom for enkeltoppgaver (`0011_enkeltoppgaver.sql`).
Demoen viser fortsatt den gamle inndelingen, der alle oppgaver ligger i en gruppe.

På Reisen ligger grupper og ukesmål som pågår, øverst i «Pågår nå», med ringen for uka og én strek per uke i perioden. Enkeltoppgaver med
egen frist, og det som ikke har startet eller er over, er punkter på tidslinjen (`src/lib/ongoing.ts`). Enkeltoppgaver uten frist samles i én rad.

En oppgave løses enten ved at man krysser av selv, eller **automatisk fra trening** (f.eks. «løp 10 km på én tur» eller
«3 økter på én uke»). Det sjekkes i databasen hver gang en økt kommer inn (trigger på `workouts`). Finnes det treningsoppgaver,
vises også km-liste og økter.

## Bilder på oppgaver
Alle på turen kan legge bilder på oppgavene. Arrangøren kan kreve bilde, og da godkjennes oppgaven først når bildet er på plass (`0009_bilder.sql`).
Nettleseren skalerer bildet ned til 1600 px. Serveren tegner det på nytt med [sharp](https://sharp.pixelplumbing.com), så posisjon og annen
metadata forsvinner, og lagrer det i den private bøtta `task-photos` i Supabase Storage. Bøtta har ingen tilgangsregler: bildene kan bare
hentes via `/api/bilder/[id]`, som sjekker at brukeren er med på turen. Filer til slettede bilder fjernes med en gang, eller av den daglige jobben.

## Budsjett og betaling
Arrangørene legger inn hva turen koster per person, deler beløpet i betalinger med frist og krysser av når folk har betalt (`/tur/[id]/betaling`).
Deltakerne ser delbetalingene, sin egen status og en Vipps-knapp, men ikke hva andre har betalt.
Betalingen skjer i Vipps. Appen er ikke koblet til Vipps, så avkryssingen er manuell, og beløpet må skrives inn i Vipps.
Lenken må gå til `vipps.no` eller `vippsmobilepay.com`. Tabeller og regler ligger i `0006_budsjett_og_betaling.sql` og `0007_totalbudsjett.sql`.
`budget_items` fra 0006 brukes ikke lenger, men er ikke slettet.

## Demo
`/demo` viser hele konseptet med oppdiktede data, uten innlogging, Supabase eller Strava. Alt lagres bare i nettleseren.

## Strava
- Hver bruker kobler egen konto (scope `read,activity:read`; «Bare meg»-økter hentes aldri).
- Strava-vilkårene sier at en brukers Strava-data bare kan vises til andre med uttrykkelig samtykke.
  Derfor ser andre Strava-øktene dine først når du har trykket «Del Strava-øktene mine med gjengen» på profilen.
  Manuelle økter deles alltid med turkameratene.
- Nye Strava-apper kan bare koble til 1 utøver. Kapasiteten kan heves til 10 på https://www.strava.com/settings/api. Flere enn 10
  krever søknad, og Strava vurderer den først når kapasiteten er brukt opp og integrasjonen følger punktene under.
- Aktiviteter kommer via **webhook** (`/api/strava/webhook`): create, update og delete. Historikk hentes én gang, rett etter
  tilkobling. Ingenting poller Strava.
- Trekker noen tilbake tilgangen, i appen eller på strava.com, slettes tokens og alle Strava-økter. Manuelle økter blir. Det samme
  skjer når Strava avviser refresh tokenet. Feil i nettverket, i kvoten eller i appens egne nøkler sletter aldri noe.
- Den daglige cron-jobben fornyer tokens som ikke er brukt på 30 dager, og fjerner koblinger Strava sier er døde.
- Er kvoten brukt opp (429), stopper kallene til neste vindu.

## Oppsett
1. **Supabase**: lag prosjekt og kjør migreringene med CLI-en (den husker hvilke som er kjørt):
   ```sh
   npx supabase login
   npx supabase link --project-ref <prosjekt-ref>
   npx supabase db push --remote --dry-run   # viser hva som vil kjøres
   npx supabase db push --remote
   ```
   Migreringene: `0001_turer` (profiler, turer, roller, plan, pakkeliste, hint, varsler), `0002_trening` (økter og Strava),
   `0003_sidequests` (oppgaver, poeng og automatisk løsning fra økter), `0004_profiler_for_eksisterende_brukere` (bare data),
   `0005_minutter_og_ukemal` (minutter og ukemål), `0006_budsjett_og_betaling` (delbetalinger og Vipps),
   `0007_totalbudsjett` (ett totalbeløp per person), `0008_sidequest_datoer` (poeng regnes ut på nytt når datoene endres),
   `0009_bilder` (bilder på oppgaver, lager også den private bøtta i Storage), `0010_deltakervisning` (se turen som deltaker)
   og `0011_enkeltoppgaver` (oppgaver uten gruppe og samlet poengliste).
   Regler: migreringene er idempotente (`if not exists`, `create or replace`, `drop … if exists` på policyer og triggere).
   **Når en migrering har kjørt i Supabase, endres den aldri.** Endringer kommer som nye filer (`0005_…`), og de er additive:
   ingen drop av tabeller, kolonner eller data. `npm run test:integration` kjører alle migreringene to ganger.
   - Google Cloud Console → APIs & Services → Credentials → OAuth client ID (type *Web application*):
     - Authorized JavaScript origins: `https://<domene>`
     - Authorized redirect URIs: `https://<prosjekt-ref>.supabase.co/auth/v1/callback` (Supabase sin, ikke appens)
     - OAuth consent screen: legg til testbrukere, eller publiser appen, ellers får bare du logge inn.
   - Supabase → Authentication → Sign In / Providers → Google: slå på, lim inn Client ID og Client Secret.
   - Supabase → Authentication → URL Configuration: Site URL = `https://<domene>`,
     Redirect URLs: `https://<domene>/**` (og `http://localhost:3000/**` for lokal utvikling).
   Logget noen inn før migreringene ble kjørt, mangler de profil. `0004` lager manglende profiler.
   Får du «Databasen er ikke satt opp ennå» når du oppretter en tur, mangler migreringene. Kjørte du dem nettopp,
   last schema-cachen på nytt: SQL-editor → `notify pgrst, 'reload schema';`.
   Havner du på en side på `…supabase.co/auth/v1/authorize` med en JSON-feil, er Google-provideren ikke slått på
   («Unsupported provider») eller mangler Client ID/Secret.
2. **Strava**: lag app på https://www.strava.com/settings/api. Authorization Callback Domain = domenet ditt.
3. **VAPID-nøkler**: `npx web-push generate-vapid-keys`.
4. **Vercel**: importer repoet og sett miljøvariablene under. Cron i `vercel.json` kjører daglig kl. 07 UTC.
   Funksjonene kjører i Frankfurt (`regions: ["fra1"]` i `vercel.json`), den nærmeste Vercel-regionen til databasen i Zürich
   (`eu-central-2`). Flyttes databasen, må regionen endres med.
5. **Strava-webhook** (én gang, etter deploy):
   ```sh
   curl -X POST https://www.strava.com/api/v3/push_subscriptions \
     -F client_id=$STRAVA_CLIENT_ID -F client_secret=$STRAVA_CLIENT_SECRET \
     -F callback_url=https://<domene>/api/strava/webhook -F verify_token=$STRAVA_VERIFY_TOKEN
   ```
   Sett id-en du får tilbake som `STRAVA_SUBSCRIPTION_ID`. Se om webhooken alt er registrert:
   ```sh
   curl -G https://www.strava.com/api/v3/push_subscriptions -d client_id=$STRAVA_CLIENT_ID -d client_secret=$STRAVA_CLIENT_SECRET
   ```
   Bruk den kanoniske adressen (med `www` hvis domenet videresender dit), for Strava krever svar 200 fra akkurat den adressen.

Alle variablene settes i Vercel → Settings → Environment Variables (Production og Preview). Endringer gjelder først etter en ny deploy (Deployments → ⋯ → Redeploy).

| Variabel | Hva |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Fra Supabase → Settings → API |
| `SUPABASE_SERVICE_ROLE_KEY` | Hemmelig. Brukes kun på server (webhook, varsler) |
| `STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` | Fra strava.com/settings/api («Client ID» og «Client Secret»). Uten dem viser «Koble til Strava» en feilmelding |
| `STRAVA_VERIFY_TOKEN` | Tilfeldig streng du velger selv. Må være satt når webhooken registreres |
| `STRAVA_SUBSCRIPTION_ID` | Anbefalt. Id fra webhook-registreringen. Er den satt, ignoreres hendelser fra andre abonnementer, og slettede økter fjernes også når Strava er nede. Uten den virker synken likevel, fordi appen spør Strava før noe lagres eller slettes |
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Web push (`VAPID_SUBJECT` = `mailto:din@epost`). Mangler de, sier «Slå på varsler» at varsler ikke er satt opp. `https://<domene>/api/push` svarer med den offentlige nøkkelen når alt er i orden, ellers 503 |
| `CRON_SECRET` | Tilfeldig streng, Vercel sender den til cron-ruta |
| `DEMO_SECRET` | Valgfri. Hemmelig sti til demoen (minst 16 tegn). Uten den er demoen av i produksjon |

## Demo (bare for utviklere)
Demoen med oppdiktede data ligger ikke åpent. Sett `DEMO_SECRET` i Vercel til en lang, tilfeldig streng
(minst 16 tegn, bare bokstaver, tall, `-` og `_`, f.eks. `openssl rand -hex 16`). Demoen ligger da på `https://<domene>/<DEMO_SECRET>`.
`/demo` gir 404 i produksjon, og uten `DEMO_SECRET` er demoen av. Lokalt med `npm run dev` virker `/demo` som før.
Siden har `noindex` og sender ingen referrer, så adressen lekker ikke via søkemotorer eller lenker.

## Logging
Serveren logger én JSON-linje per hendelse med [pino](https://getpino.io), også når det går bra. Alt går gjennom `createLogger` i `src/lib/log.ts`.
Se dem i Vercel → prosjektet → **Logs**. Slå på *Live* mens du tester: på Hobby-planen lagres loggene bare i én time.

| Søk på | Du ser |
|---|---|
| `"component":"page"` | Sidevisninger: hvilken side, tur og bruker |
| `"component":"db"` | Hver henting og endring av data: tabell (`target`), tid og, ved henting, antall rader. `as` er `user` eller `system` |
| `"component":"strava"` | Tilkobling, hvert kall til Strava (status, tid, kvote), historikk og lagrede økter |
| `"component":"strava-webhook"` | Hendelser fra Strava: mottatt, ignorert (og hvorfor), behandlet |
| `"component":"photo"` | Bilder som ikke kunne leses, og sletting av bildefiler |
| `"component":"cron"` | Den daglige jobben |
| `"component":"push"`, `"auth"`, `"trip"`, `"payment"`, `"account"` | Varsler, innlogging, endringer på turen, betaling og kontosletting |
| `"component":"server"` | Uventede feil. `digest` er feilkoden brukeren ser |

«Strava-historikk ferdig» viser `fetched` (hentet), `saved` (lagret), `skippedPrivate`, `skippedInvalid` og `stoppedBy`.
Installer- og personvernsiden logges ikke. En handling på en side tegner den på nytt og gir også «Side vist».
Linjene fra samme forespørsel vises samlet i Vercel, så under en sidevisning ser du også dataene som ble hentet.
Logg bare interne id-er og tall, aldri tokens, navn, e-post, Strava-id-er, invitasjonskoder eller innhold fra turen.

## Tester
```sh
npm test                    # enhetstester (raske, ingen database)
npm run test:integration    # migreringer, RLS og roller mot Postgres i Docker (Testcontainers)
```
Integrasjonstestene starter en Postgres 16-container satt opp som Supabase (auth-skjema, roller, pgcrypto i `extensions`)
og kjører alle migreringene i `supabase/migrations`. Har du ikke Docker, kan du peke på en tom database med
`TEST_DATABASE_URL=postgres://…`. I GitHub Actions kjøres enhetstestene alltid, og integrasjonstestene når migreringer
eller tester endres, på main og ved manuell kjøring.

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
- Ukesoppsummering mandager, én per tur der en treningsoppgave pågår.
På iPhone må appen legges til på hjemskjermen (iOS 16.4+) før varsler kan slås på.
Feiler det på telefonen, logges årsaken som «Varselknappen feilet hos brukeren» (`"component":"push"`, feltet `reason`).
