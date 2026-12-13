import {
  PrivacyAboutPage,
  PrivacyFaqPage,
  SecurityInfoSection,
  ZeroUploadPrivacyPage,
} from './components/PageSections';
import { PrivacyWorkbench, type PrivacyWorkbenchConfig } from './components/PrivacyWorkbench';
import { SiteFooter, SiteNavbar, type NavKey } from './components/SiteChrome';

export type PrivacyPageRoute =
  | 'home'
  | 'redact'
  | 'exif'
  | 'id-pdf'
  | 'compress'
  | 'faq'
  | 'about'
  | 'privacy'
  | 'not-found';

const PAGE_CONFIGS: Record<'home' | 'redact' | 'exif' | 'id-pdf' | 'compress', PrivacyWorkbenchConfig> = {
  home: {
    badgeText: '100% Local Browser Processing • Safe Even Offline',
    heroTitle: 'True-Flatten PDF Redactor, EXIF Scrubber & ID Prep',
    heroSubtitle:
      'Irreversibly redact sensitive PDFs with a live 0-hidden-text proof, strip GPS/camera EXIF tags, combine front & back IDs onto one A4/Letter PDF, and compress photos under exact KB limits—without uploading a single byte.',
    initialTab: 'redact',
  },
  redact: {
    badgeText: 'True Pixel Rasterization • 0 Hidden Text Proof',
    heroTitle: 'Redact PDF Offline With Zero Selectable Text Left Behind',
    heroSubtitle:
      'Draw blackout or pixelate boxes over SSNs, account numbers, and addresses, then convert pages into clean raster PDFs verified to contain 0 text operators and 0 font objects.',
    initialTab: 'redact',
  },
  exif: {
    badgeText: 'APP1 / GPS / XMP Metadata Inspector & Cleaner',
    heroTitle: 'Remove EXIF & GPS Location From Photos Locally',
    heroSubtitle:
      'Inspect hidden camera model, timestamp, and home GPS coordinates before posting online, then scrub all metadata in your browser.',
    initialTab: 'exif',
  },
  'id-pdf': {
    badgeText: 'A4 & US Letter • Optional Purpose Watermark',
    heroTitle: 'Combine ID Front & Back Into a Clean 1-Page PDF',
    heroSubtitle:
      'Place front and back ID photos neatly onto one A4 or Letter sheet with an optional diagonal verification watermark and zero embedded metadata.',
    initialTab: 'id-pdf',
  },
  compress: {
    badgeText: 'Deterministic Binary-Search KB Targeting',
    heroTitle: 'Compress Images to Exact 50 KB / 100 KB / 200 KB Limits',
    heroSubtitle:
      'Stop guessing quality sliders for visa, university, and government portals. Automatically hit your exact KB limit locally while stripping EXIF tags.',
    initialTab: 'compress',
  },
};

export function resolvePrivacyRoute(pathname: string): PrivacyPageRoute {
  const clean = pathname.toLowerCase().replace(/index\.html$/, '').replace(/\/+$/, '') || '/';
  if (clean === '/') return 'home';
  if (clean === '/redact-pdf-offline') return 'redact';
  if (clean === '/remove-exif-gps-photos') return 'exif';
  if (clean === '/combine-id-front-back-pdf') return 'id-pdf';
  if (clean === '/compress-image-to-exact-kb') return 'compress';
  if (clean === '/faq') return 'faq';
  if (clean === '/about') return 'about';
  if (clean === '/privacy') return 'privacy';
  return 'not-found';
}

export default function App({ initialRoute }: { initialRoute?: PrivacyPageRoute } = {}) {
  const attrPage =
    typeof document !== 'undefined'
      ? (document.documentElement.dataset.page as PrivacyPageRoute | undefined)
      : undefined;
  const route =
    initialRoute ||
    attrPage ||
    (typeof window !== 'undefined' ? resolvePrivacyRoute(window.location.pathname) : 'home');

  if (route === 'faq') return <PrivacyFaqPage />;
  if (route === 'about') return <PrivacyAboutPage />;
  if (route === 'privacy') return <ZeroUploadPrivacyPage />;
  if (route === 'not-found') {
    return (
      <div className="min-h-screen flex flex-col">
        <SiteNavbar active="home" />
        <main className="mx-auto flex max-w-2xl flex-1 flex-col items-center justify-center px-4 py-20 text-center">
          <div className="text-xs font-bold tracking-widest text-emerald-700 uppercase">404</div>
          <h1 className="mt-2 text-3xl font-extrabold text-slate-900">Page Not Found</h1>
          <p className="mt-2 text-sm text-slate-600">
            That privacy utility page does not exist. Return to TrueFlatten Local below.
          </p>
          <a
            href="/"
            className="mt-6 rounded-lg bg-[#0F172A] px-5 py-2.5 text-sm font-bold text-white hover:bg-slate-800"
          >
            Open TrueFlatten Local
          </a>
        </main>
        <SiteFooter />
      </div>
    );
  }

  const navKey: NavKey = route;
  return (
    <div className="min-h-screen flex flex-col">
      <SiteNavbar active={navKey} />
      <main className="flex-1">
        <PrivacyWorkbench config={PAGE_CONFIGS[route]} />
        <SecurityInfoSection />
      </main>
      <SiteFooter />
    </div>
  );
}
