import { StaticPageShell } from './SiteChrome';

export const PRIVACY_FAQS: Array<{ q: string; a: string }> = [
  {
    q: 'Why do regular black boxes in some PDF editors still leak redacted text?',
    a: 'Drawing a visual rectangle over text in a vector PDF often leaves the underlying character stream intact—anyone who copies and pastes or runs Ctrl+F can still read your SSN or account number. TrueFlatten Local renders each page to an image, burns redactions directly into the pixels, and builds a brand-new raster PDF with 0 fonts and 0 text operators.',
  },
  {
    q: 'Can I turn off Wi-Fi or unplug Ethernet before loading my tax or ID files?',
    a: 'Yes. Once the page loads, every tool—PDF rendering via bundled pdf.js worker, pixel redaction, EXIF/GPS parsing, ID sheet generation, and binary-search KB compression—runs 100% inside your browser without network requests.',
  },
  {
    q: 'What does the EXIF & GPS Scrubber remove?',
    a: 'It strips APP1 EXIF camera make/model, timestamps, GPS latitude/longitude coordinates, XMP blocks, IPTC tags, and JPEG comment segments by re-encoding raw pixel data via HTML5 Canvas and verifying 0 remaining segments.',
  },
  {
    q: 'Are there page limits, watermarks, or sign-up gates?',
    a: 'No. Unlike online PDF redactors that stamp a watermark or cap free usage at 1–2 pages, TrueFlatten Local has no page caps, no forced watermarks, and no account required.',
  },
];

export function SecurityInfoSection() {
  return (
    <section className="mx-auto max-w-7xl px-4 py-8 sm:px-6">
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="text-xl font-extrabold text-slate-900">
            Why &quot;True-Flatten&quot; Beats Fake PDF Black Boxes
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Countless leaks happen when people draw dark shapes on top of a PDF without flattening
            the underlying text layer. TrueFlatten Local proves safety on every export:
          </p>
          <ul className="mt-4 space-y-2 text-sm text-slate-700">
            <li>• Renders pages locally in browser Canvas (never sent to any cloud queue).</li>
            <li>• Destroys masked pixels permanently via solid blackout or pixelation.</li>
            <li>• Writes a clean raster-only PDF with <strong>0 Font objects</strong> and <strong>0 /Info metadata</strong>.</li>
            <li>• Runs an independent post-export text extraction audit showing <strong>0 characters</strong>.</li>
          </ul>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-2xs">
          <h2 className="text-xl font-extrabold text-slate-900">Frequently Asked Questions</h2>
          <div className="mt-4 space-y-4">
            {PRIVACY_FAQS.map((item) => (
              <div key={item.q}>
                <h3 className="text-sm font-bold text-slate-900">{item.q}</h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">{item.a}</p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function PrivacyFaqPage() {
  return (
    <StaticPageShell
      active="faq"
      eyebrow="Verification FAQ"
      title="Frequently Asked Questions"
      description="How TrueFlatten Local guarantees zero hidden text layers, zero EXIF/GPS leaks, and zero server uploads."
    >
      <div className="space-y-4">
        {PRIVACY_FAQS.map((item) => (
          <article key={item.q} className="rounded-xl border border-slate-200 bg-white p-5">
            <h2 className="text-base font-bold text-slate-900">{item.q}</h2>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.a}</p>
          </article>
        ))}
      </div>
    </StaticPageShell>
  );
}

export function PrivacyAboutPage() {
  return (
    <StaticPageShell
      active="about"
      eyebrow="Architecture"
      title="Air-Gapped Document Prep Built for Peace of Mind"
      description="Why sensitive bank statements, passports, and rental IDs should never be uploaded to random online converters."
    >
      <div className="space-y-4 text-sm leading-relaxed text-slate-700">
        <p>
          Every month, millions of renters, visa applicants, and job candidates upload raw passports,
          driver licenses, and bank statements to ad-heavy cloud converters just to black out an SSN,
          strip photo GPS coordinates, combine two ID photos onto one A4 PDF, or shrink a photo below
          200 KB.
        </p>
        <p>
          TrueFlatten Local packages all four steps into a single static web app whose PDF parser
          worker and encoders run strictly inside your browser tab—even if you switch your device
          to airplane mode after loading the page.
        </p>
      </div>
    </StaticPageShell>
  );
}

export function ZeroUploadPrivacyPage() {
  return (
    <StaticPageShell
      active="privacy"
      eyebrow="Privacy Policy"
      title="Zero-Upload Privacy Policy"
      description="Effective Date: December 13, 2026"
    >
      <section className="space-y-4 text-sm leading-relaxed text-slate-700">
        <div>
          <h2 className="text-base font-bold text-slate-900">1. Zero Document Transmission</h2>
          <p className="mt-1">
            TrueFlatten Local never uploads, logs, inspects, or stores your PDFs, ID photos, or
            personal images. All rendering, redaction, EXIF inspection/removal, and compression occur
            exclusively in volatile browser memory on your own device and are discarded when you
            close the tab.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900">2. No Accounts or Tracking Cookies</h2>
          <p className="mt-1">
            No sign-in is required and no document filenames or contents are ever transmitted.
          </p>
        </div>
        <div>
          <h2 className="text-base font-bold text-slate-900">3. Static Edge Delivery</h2>
          <p className="mt-1">
            The static HTML/JS/CSS bundle is served from Cloudflare Pages, which processes standard
            network security logs for static asset delivery.
          </p>
        </div>
      </section>
    </StaticPageShell>
  );
}
