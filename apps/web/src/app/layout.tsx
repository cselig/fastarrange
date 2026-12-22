import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FastArrange — AI Music Arrangement Studio',
  description:
    'On-demand AI-powered sheet music arrangements for any combination of instruments. Exports vector PDFs and MuseScore-compatible MusicXML.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased selection:bg-amber-400/30 selection:text-amber-100">
        {children}
      </body>
    </html>
  );
}
