# ECC i Blåtur

Et utvalg fra [ECC](https://github.com/affaan-m/ECC) (MIT, se `ECC-LICENSE`), kopiert uendret
fra commit `2cf567c031dc11b42375b90924b6bbeed6bed43e` (versjon 2.2.3) etter README-ens
manuelle oppskrift for prosjektlokale regler og utvalgte skills.

Bevisst utelatt: hele `ecc@ecc`-pluginen, hooks, MCP-servere, kommandoer og de fleste
skills/agenter (finans, homelab, Python, Go osv. som ikke er relevante for en Next.js/Supabase-app).

| Mappe | Innhold |
|---|---|
| `rules/ecc/common`, `rules/ecc/typescript` | Alltid lastede kodestandarder (~27 KB) |
| `skills/` | nextjs-turbopack, react-patterns, typescript-patterns, frontend-patterns, frontend-a11y, postgres-patterns, database-migrations, verification-loop, search-first, coding-standards |
| `agents/` | planner, code-reviewer, typescript-reviewer, security-reviewer, database-reviewer, build-error-resolver |

Oppdatering: klon ECC på nytt, kopier de samme mappene over, og oppdater commit-hashen over.
Fjerning: slett `.claude/rules/ecc`, mappene over i `.claude/skills` og `.claude/agents`, og denne filen.
