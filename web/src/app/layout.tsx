import type { Metadata } from "next";
import { ThemeProvider } from "@/components/ThemeProvider";
import { NetworkStatusBanner } from "@/components/NetworkStatusBanner";
import "./globals.css";

export const metadata: Metadata = {
  title: "MENTORA — Smart Student-Teacher Booking Platform",
  description:
    "A Smart Student-Teacher Booking Platform for Seamless Learning, Real-Time Interaction, and Personalized Academic Support.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="antialiased">
        <ThemeProvider>
          <NetworkStatusBanner />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
