import { traversing } from "@/lib/trail-store";

// Må lytte før ruteren i Next: den kan vise forrige side før lyttere som er lagt til senere får beskjed.
window.addEventListener("popstate", () => traversing(location.pathname));
