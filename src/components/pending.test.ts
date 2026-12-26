import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";
import { PendingButton } from "./pending";

const render = (props: Partial<Parameters<typeof PendingButton>[0]>) =>
  renderToStaticMarkup(createElement(PendingButton, { pending: false, ...props }, "Slett"));

describe("PendingButton", () => {
  test("viser vanlig innhold når ingenting pågår", () => {
    const html = render({ "aria-label": "Slett hintet" });
    expect(html).toContain(">Slett</button>");
    expect(html).toContain('aria-label="Slett hintet"');
    expect(html).toContain('aria-disabled="false"');
    expect(html).not.toContain("spinner");
  });

  test("viser ring og ventetekst mens handlingen pågår, og sier fra til skjermlesere", () => {
    const html = render({ pending: true, pendingLabel: "Sletter …" });
    expect(html).toContain("spinner");
    expect(html).toContain("Sletter …</button>");
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('role="status" class="sr-only">Sletter …<');
  });

  test("beholder fokus: knappen blir aldri disabled", () => {
    expect(render({ pending: true })).not.toMatch(/ disabled/);
  });

  test("ikonknapp viser bare ringen, men har ventetekst som navn", () => {
    const html = render({ pending: true, icon: true, "aria-label": "Slett", pendingLabel: "Sletter …" });
    expect(html).toContain('aria-label="Sletter …"');
    expect(html).toMatch(/class="spinner[^>]*><\/span><\/button>/);
  });
});
