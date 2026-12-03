import type { Metadata } from "next";
import "./globals.css";
import Providers from "./providers";
import Navbar from "@/components/Navbar";
import { getSession } from "@/lib/auth/session";

export const metadata: Metadata = {
  title: "SupportDesk Lite",
  description: "Minimal AI-assisted support ticketing",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await getSession();
  return (
    <html lang="en">
      <body className="bg-base-200 text-base-content antialiased">
        <Providers>
          <Navbar session={session} />
          <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:py-8">{children}</main>
        </Providers>
      </body>
    </html>
  );
}
