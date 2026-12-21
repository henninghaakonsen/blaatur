import type { Metadata } from "next";
import { DemoClient } from "./client";

export const metadata: Metadata = { title: "Blåtur (demo)", robots: { index: false, follow: false, nocache: true }, referrer: "no-referrer" };

export default function DemoPage() {
  return <DemoClient />;
}
