import Link from "next/link";
import { ArrowLeft, Music } from "lucide-react";

export default function NotFound() {
  return (
    <div className="library-page">
      <div className="library-container">
        <section className="empty-folio">
          <Music size={34} color="#96672a" strokeWidth={1.6} />
          <h2>Arrangement not found</h2>
          <p>
            This sheet music link doesn&apos;t match a published arrangement. It
            may have been removed or renamed.
          </p>
          <Link href="/" className="open-stand-btn">
            <ArrowLeft size={15} />
            Back to Library
          </Link>
        </section>
      </div>
    </div>
  );
}
