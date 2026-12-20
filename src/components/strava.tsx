// Strava-merking etter https://developers.strava.com/guidelines/
// Logoene er de offisielle filene fra Strava, uendret, og mindre fremtredende enn appens eget navn.

export function PoweredByStrava({ className = "h-4 w-auto" }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/strava/api_logo_pwrdBy_strava_horiz_orange.svg" alt="Powered by Strava" className={className} />;
}

export function ViewOnStrava({ id }: { id: number | string }) {
  return (
    <a href={`https://www.strava.com/activities/${id}`} target="_blank" rel="noopener noreferrer"
      className="text-xs font-bold text-[#c23d00] underline">
      View on Strava
    </a>
  );
}
