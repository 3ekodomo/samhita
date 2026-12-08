import { ArrowLeft, BookOpen } from 'lucide-react';
import { Link } from 'wouter';

export default function NotFound() {
  return (
    <div className="mx-auto flex min-h-[70dvh] max-w-xl flex-col items-center justify-center px-5 text-center">
      <BookOpen className="text-muted-foreground/60" size={32} strokeWidth={1.4} />
      <p className="mt-4 font-mono-custom text-[11px] uppercase tracking-[0.22em] text-accent">404 · Page not found</p>
      <h1 className="mt-3 font-display text-4xl text-primary">This folio is not in the archive.</h1>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">
        The link you followed may have moved or is not part of the Samhita index.
      </p>
      <Link
        href="/"
        className="mt-7 inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2.5 text-xs font-semibold text-primary-foreground transition-opacity hover:opacity-90"
      >
        <ArrowLeft size={15} /> Return to library
      </Link>
    </div>
  );
}
