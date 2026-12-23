import React from "react";
import { Navbar } from "@/components/Navbar";
import { Footer } from "@/components/Footer";
import { OnboardingCarouselClient } from "./OnboardingCarouselClient";

export const metadata = {
  title: "Onboarding Tour — MENTORA",
};

export default function OnboardingPage() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 dark:bg-[#070B14] dark:text-white">
      <Navbar />
      <main className="mx-auto flex w-full max-w-5xl flex-1 items-center px-4 py-12 sm:px-6 lg:px-8">
        <OnboardingCarouselClient />
      </main>
      <Footer />
    </div>
  );
}
