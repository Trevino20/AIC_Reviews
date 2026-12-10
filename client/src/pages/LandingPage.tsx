import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Bot,
  Building2,
  CheckCircle2,
  Nfc,
  QrCode,
  ShieldCheck,
  Sparkles,
  Star,
} from 'lucide-react';

export function LandingPage() {
  const demos = [
    {
      name: 'Taj Restaurant',
      slug: 'taj-restaurant',
      category: 'Restaurant & Dining',
      desc: 'Authentic Indian fine dining with dedicated QR & NFC review capture.',
    },
    {
      name: 'Horizon Dental Studio',
      slug: 'horizon-dental',
      category: 'Healthcare & Dental',
      desc: 'Patient feedback flow with gentle, compliant AI suggestions.',
    },
    {
      name: 'Aura Wellness & Spa',
      slug: 'aura-wellness',
      category: 'Wellness & Spa',
      desc: 'Boutique spa experience review assistant with custom tone.',
    },
  ];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-950 via-slate-900 to-indigo-950 text-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-6 py-5">
        <div className="flex items-center gap-2.5">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500 text-white shadow-lg shadow-indigo-500/30">
            <Sparkles className="h-5 w-5" />
          </div>
          <span className="font-display text-xl font-bold tracking-tight">ReviewPulse AI</span>
        </div>
        <div className="flex items-center gap-3">
          <Link
            to="/taj-restaurant"
            className="hidden rounded-xl border border-white/15 px-4 py-2 text-sm font-medium text-slate-200 transition hover:bg-white/10 sm:inline-flex"
          >
            Try Customer Demo
          </Link>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400"
          >
            Portal Sign In <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-12">
        <div className="mx-auto max-w-3xl text-center">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-400/30 bg-indigo-500/15 px-4 py-1.5 text-xs font-semibold text-indigo-200">
            <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-400" />
            Multi-Tenant AI Google Review Management Platform
          </div>
          <h1 className="mt-6 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">
            Turn QR Scans & NFC Taps into{' '}
            <span className="bg-gradient-to-r from-indigo-300 to-cyan-300 bg-clip-text text-transparent">
              Authentic Google Reviews
            </span>
          </h1>
          <p className="mt-5 text-base leading-relaxed text-slate-300 sm:text-lg">
            One centralized Super Admin portal to manage multiple businesses, role-based teams,
            encrypted AI chatbot API integrations, dynamic QR codes, NFC redirect tags, and
            customer-controlled Google Review workflows.
          </p>

          <div className="mt-8 flex flex-wrap items-center justify-center gap-4">
            <Link
              to="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-white px-6 py-3 text-sm font-bold text-slate-900 shadow-xl transition hover:bg-slate-100"
            >
              Open Admin & Business Portals <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              to="/taj-restaurant"
              className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 py-3 text-sm font-semibold text-white transition hover:bg-white/10"
            >
              Launch Live Customer Experience
            </Link>
          </div>
        </div>

        <div className="mt-16 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              icon: Building2,
              title: 'Multi-Tenant Portals',
              desc: 'Centralized Super Admin control plus isolated Business Admin & Staff dashboards.',
            },
            {
              icon: Bot,
              title: 'Configurable AI Engine',
              desc: 'Supports OpenAI, Anthropic, Gemini, Groq, OpenRouter, custom endpoints, or built-in engine.',
            },
            {
              icon: QrCode,
              title: 'QR & NFC Tracking',
              desc: 'Downloadable PNG/SVG QR cards, printable stands, and NFC redirect analytics.',
            },
            {
              icon: ShieldCheck,
              title: 'Genuine & Compliant',
              desc: 'Reviews reflect only real customer input; customers copy & manually submit on Google.',
            },
          ].map((feat) => {
            const Icon = feat.icon;
            return (
              <div
                key={feat.title}
                className="rounded-2xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm"
              >
                <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-indigo-500/20 text-indigo-300">
                  <Icon className="h-5 w-5" />
                </div>
                <h3 className="mt-4 font-display text-base font-bold">{feat.title}</h3>
                <p className="mt-1.5 text-sm text-slate-300">{feat.desc}</p>
              </div>
            );
          })}
        </div>

        <section className="mt-16 rounded-3xl border border-white/10 bg-white/5 p-6 sm:p-8">
          <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
            <div>
              <h2 className="font-display text-xl font-bold">Live Business Review Pages</h2>
              <p className="mt-1 text-sm text-slate-300">
                Each business gets its own branded URL ready for QR codes and NFC tags.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-300">
              <Nfc className="h-4 w-4" /> Ready for NFC & QR scanning
            </div>
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-3">
            {demos.map((biz) => (
              <Link
                key={biz.slug}
                to={`/${biz.slug}`}
                className="group rounded-2xl border border-white/10 bg-slate-900/70 p-5 transition hover:border-indigo-400/50 hover:bg-slate-900"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-indigo-500/20 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-300">
                    {biz.category}
                  </span>
                  <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                </div>
                <h3 className="mt-3 font-display text-lg font-bold text-white group-hover:text-indigo-300">
                  {biz.name}
                </h3>
                <p className="mt-1 text-xs text-slate-400">{biz.desc}</p>
                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-xs font-mono text-indigo-300">
                  <span>/{biz.slug}</span>
                  <ArrowRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
                </div>
              </Link>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
