import type { Metadata } from "next";
import Link from "next/link";
import { Mountains } from "@/components/ui";

export const metadata: Metadata = {
  title: "Personvern – Blåtur",
  description: "Hvilke opplysninger Blåtur lagrer, hvem som ser dem, og hvordan du får dem slettet.",
};

// Kontaktadresse for spørsmål og sletting. Vises offentlig.
const CONTACT_EMAIL = "henninghaakonsen@gmail.com";
const UPDATED = "23. desember 2026";

export default function PrivacyPage() {
  return (
    <div className="min-h-full pb-12">
      <header className="relative overflow-hidden bg-gradient-to-b from-fjord-950 to-fjord-800 pb-14 pt-[max(env(safe-area-inset-top),1.25rem)] text-white">
        <Mountains className="absolute inset-x-0 bottom-0 h-16 w-full text-fjord-950" />
        <div className="relative mx-auto max-w-xl px-4">
          <Link href="/" className="-ml-2 inline-flex min-h-11 items-center gap-1 px-2 text-sm font-medium text-fjord-200 hover:text-white"><span aria-hidden>‹</span> Forsiden</Link>
          <h1 className="mt-5 font-display text-3xl font-bold tracking-tight">Personvern</h1>
          <p className="mt-1 text-fjord-100">Hva Blåtur lagrer om deg, hvem som ser det, og hvordan du får det slettet.</p>
        </div>
      </header>

      <main className="relative mx-auto -mt-6 flex max-w-xl flex-col gap-4 px-4 leading-relaxed text-slate-800">
        <Section title="Kort fortalt">
          <p>Blåtur er en privat app for en vennegjeng som skal på tur sammen. Vi lagrer bare det appen trenger for å virke, deler det bare med folk du er på tur med, og selger eller gir aldri bort noe. Det er ingen reklame og ingen sporing.</p>
        </Section>

        <Section title="Innlogging med Google">
          <p>Når du logger inn med Google, får vi <b>navnet ditt</b>, <b>e-postadressen din</b> og <b>profilbildet ditt</b>. Vi får ikke tilgang til noe annet i Google-kontoen din.</p>
          <p>Navn og profilbilde vises for de andre på turene du er med på. E-postadressen brukes bare til innlogging og vises ikke for andre.</p>
        </Section>

        <Section title="Trening og Strava">
          <p>Kobler du til Strava, henter vi øktene dine: type aktivitet, navn, tidspunkt, distanse, tid i bevegelse og høydemeter. Vi henter ikke kart, GPS-spor, puls eller bilder.</p>
          <p><b>Strava-øktene vises bare for andre hvis du selv har slått på deling</b> under Profil. Uten deling ser bare du dem. Du kan slå delingen av igjen når du vil.</p>
          <p>Økter du legger inn manuelt i appen, vises alltid for de andre på turen.</p>
          <p>Kobler du fra Strava, sletter vi tilgangsnøklene og ber Strava trekke tilbake tilgangen. Øktene som er hentet fra Strava, slettes samtidig. Økter du har lagt inn manuelt, blir stående. Det samme skjer hvis du trekker tilbake tilgangen inne på Strava.</p>
        </Section>

        <Section title="Betaling">
          <p>Deler arrangøren opp betalingen for en tur, lagrer vi om du har betalt hver del, når det ble registrert, og hvem som registrerte det. <b>Bare du og arrangørene ser om du har betalt.</b></p>
          <p>Selve betalingen skjer i Vipps. Appen får ikke vite noe fra Vipps, og lagrer ikke kort- eller kontonummer. Legger du som arrangør inn navn, nummer eller lenke til Vipps, ser alle på turen det. Det slettes når du fjerner det, ikke lenger er arrangør eller sletter kontoen din.</p>
        </Section>

        <Section title="Varsler">
          <p>Slår du på varsler, lagrer vi en varslingsadresse fra nettleseren din, slik at vi kan sende deg hint og nyheter om turen. Adressen sier ikke hvem du er utenfor appen. Du kan slå av varsler under Profil eller i innstillingene på telefonen.</p>
        </Section>

        <Section title="Hvem som behandler dataene">
          <ul className="flex list-disc flex-col gap-2 pl-5">
            <li><b>Supabase</b> lagrer dataene dine og håndterer innloggingen.</li>
            <li><b>Vercel</b> drifter nettsiden.</li>
            <li><b>Google</b> brukes til innlogging, og <b>Strava</b> bare hvis du kobler til.</li>
          </ul>
          <p>Supabase og Vercel får bare bruke dataene til å drive appen.</p>
        </Section>

        <Section title="Hvor lenge vi lagrer">
          <p>Vi lagrer opplysningene så lenge du har en konto. Når kontoen slettes, forsvinner profilen, medlemskapene, øktene, Strava-koblingen og varslingsadressene sammen med den.</p>
        </Section>

        <Section title="Innsyn og sletting">
          <p>Du kan selv slette kontoen og alt som hører til under <b>Profil → Slett kontoen min</b>. Er du eneste arrangør på en tur med andre, må du først gjøre noen andre til arrangør. Du kan også når som helst be om å få se hva vi har lagret om deg, få rettet noe, eller få slettet kontoen. Send en e-post, så ordner vi det innen 30 dager.</p>
          <a href={`mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent("Blåtur: personvern")}`} className="btn mt-1 break-all">✉️ {CONTACT_EMAIL}</a>
          <p className="text-sm">Du kan også klage til <a href="https://www.datatilsynet.no" className="font-semibold text-fjord-700 underline underline-offset-2">Datatilsynet</a>.</p>
        </Section>

        <p className="text-center text-sm text-slate-600">Sist oppdatert {UPDATED}</p>
      </main>
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card flex flex-col gap-3">
      <h2 className="h2">{title}</h2>
      {children}
    </section>
  );
}
