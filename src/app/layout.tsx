import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "omglol.fyi - AI News Platform",
  description: "Your daily dose of AI news - from shocking to hilarious to informative",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
