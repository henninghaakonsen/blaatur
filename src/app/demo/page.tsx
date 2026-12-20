import type { Metadata } from "next";
import { DemoClient } from "./client";

export const metadata: Metadata = { title: "Blåtur (demo)", robots: { index: false } };

export default function DemoPage() {
  return <DemoClient />;
}
