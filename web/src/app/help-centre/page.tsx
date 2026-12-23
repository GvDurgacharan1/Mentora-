import React from "react";
import { LifeBuoy } from "lucide-react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { HelpCentreClient } from "./HelpCentreClient";

export const metadata = {
  title: "Help Centre — MENTORA",
};

export default function HelpCentrePage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-12 sm:px-6 lg:px-8">
        <div className="mb-8 flex items-center gap-3">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-blue-700 to-cyan-500 text-white shadow-sm">
            <LifeBuoy className="h-6 w-6" />
          </div>
          <div>
            <h1 className="text-3xl font-extrabold">MENTORA Help Centre</h1>
            <p className="text-sm text-slate-500">Answers for students, educators, bookings, payments &amp; live classes</p>
          </div>
        </div>
        <HelpCentreClient />
      </main>
      <Footer />
    </div>
  );
}
