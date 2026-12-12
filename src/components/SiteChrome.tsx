import { useEffect, useState, type ReactNode } from 'react';
import { ShieldCheck, WifiOff } from 'lucide-react';

export type NavKey =
  | 'home'
  | 'redact'
  | 'exif'
  | 'id-pdf'
  | 'compress'
  | 'faq'
  | 'about'
  | 'privacy';

const NAV_LINKS: Array<{ key: NavKey; label: string; href: string }> = [
  { key: 'home', label: 'All Tools', href: '/' },
  { key: 'redact', label: 'True-Flatten Redact', href: '/redact-pdf-offline/' },
  { key: 'exif', label: 'EXIF/GPS Scrubber', href: '/remove-exif-gps-photos/' },
  { key: 'id-pdf', label: 'ID Front+Back PDF', href: '/combine-id-front-back-pdf/' },
  { key: 'compress', label: 'Exact KB Compress', href: '/compress-image-to-exact-kb/' },
  { key: 'faq', label: 'FAQ', href: '/faq/' },
];

export function SiteNavbar({ active }: { active: NavKey }) {
  const [online, setOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-[#F8FAFC]/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <a href="/" className="flex items-center gap-2.5 text-slate-900 no-underline">
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#0F172A] text-emerald-400 shadow-xs">
            <ShieldCheck className="h-5 w-5" />
          </span>
          <div>
            <span className="text-lg font-extrabold tracking-tight">TrueFlatten Local</span>
            <span className="hidden text-xs text-slate-500 sm:block">
              Zero-Upload Document Redaction, EXIF &amp; PDF Prep
            </span>
          </div>
        </a>

        <nav className="flex flex-wrap items-center gap-1 text-sm">
          {NAV_LINKS.map((item) => {
            const isActive = active === item.key;
            return (
              <a
                key={item.key}
                href={item.href}
                className={`rounded-md px-2.5 py-1.5 font-medium transition-colors ${
                  isActive
                    ? 'bg-[#0F172A] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70 hover:text-slate-900'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        <div
          className={`hidden items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold lg:flex ${
            online
              ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
              : 'border-emerald-300 bg-emerald-100 text-emerald-900'
          }`}
        >
          {online ? <ShieldCheck className="h-3.5 w-3.5" /> : <WifiOff className="h-3.5 w-3.5" />}
          <span>
            {online ? '100% Local • Zero Uploads' : 'Offline Mode • Still Works 100%'}
          </span>
        </div>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-slate-100">
      <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <div className="text-base font-extrabold text-slate-900">TrueFlatten Local</div>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Air-gapped browser toolkit for irreversible PDF redaction, EXIF/GPS stripping, ID
              front-and-back sheets, and exact portal KB compression.
            </p>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Privacy Utilities
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <a href="/redact-pdf-offline/" className="text-slate-700 hover:text-emerald-700">
                  True-Flatten PDF Redactor
                </a>
              </li>
              <li>
                <a href="/remove-exif-gps-photos/" className="text-slate-700 hover:text-emerald-700">
                  EXIF &amp; GPS Scrubber
                </a>
              </li>
              <li>
                <a href="/combine-id-front-back-pdf/" className="text-slate-700 hover:text-emerald-700">
                  ID Front &amp; Back to PDF
                </a>
              </li>
              <li>
                <a href="/compress-image-to-exact-kb/" className="text-slate-700 hover:text-emerald-700">
                  Exact Target-KB Compressor
                </a>
              </li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Verification
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <a href="/faq/" className="text-slate-700 hover:text-emerald-700">
                  How TrueFlatten Works (FAQ)
                </a>
              </li>
              <li>
                <a href="/about/" className="text-slate-700 hover:text-emerald-700">
                  Zero-Upload Architecture
                </a>
              </li>
            </ul>
          </div>
          <div>
            <div className="text-xs font-semibold tracking-wider text-slate-500 uppercase">
              Legal
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              <li>
                <a href="/privacy/" className="text-slate-700 hover:text-emerald-700">
                  Privacy Policy (0 Bytes Uploaded)
                </a>
              </li>
            </ul>
          </div>
        </div>
        <div className="mt-8 border-t border-slate-200 pt-6 text-xs text-slate-500">
          © {new Date().getFullYear()} TrueFlatten Local. All document &amp; image processing runs strictly inside your browser.
        </div>
      </div>
    </footer>
  );
}

export function StaticPageShell({
  active,
  title,
  eyebrow,
  description,
  children,
}: {
  active: NavKey;
  title: string;
  eyebrow: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="min-h-screen flex flex-col">
      <SiteNavbar active={active} />
      <main className="mx-auto w-full max-w-4xl flex-1 px-4 py-10 sm:px-6">
        <div className="border-b border-slate-200 pb-6">
          <div className="text-xs font-bold tracking-wider text-emerald-700 uppercase">
            {eyebrow}
          </div>
          <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            {title}
          </h1>
          <p className="mt-3 text-base leading-relaxed text-slate-600">{description}</p>
        </div>
        <div className="mt-8 space-y-8 text-slate-800">{children}</div>
      </main>
      <SiteFooter />
    </div>
  );
}
