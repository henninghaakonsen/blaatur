"use client";
import dynamic from "next/dynamic";

export const DemoClient = dynamic(() => import("./demo-app").then((m) => m.DemoApp), {
  ssr: false,
  loading: () => <div className="grid min-h-screen place-items-center text-slate-400">Laster demo …</div>,
});
