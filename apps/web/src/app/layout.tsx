import type { Metadata } from 'next';
import { Plus_Jakarta_Sans } from 'next/font/google';
import Image from 'next/image';
import Link from 'next/link';
import { ApplicationChrome } from '@/components/application-chrome';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'HelpFlow | Support workspace',
  description: 'HelpFlow multi-tenant customer support workspace.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body
        className={`${plusJakarta.className} antialiased min-h-screen flex flex-col bg-slate-50 text-slate-900`}
      >
        <div className="flex-1">
          <ApplicationChrome>{children}</ApplicationChrome>
        </div>
        <footer className="border-t border-white/10 bg-[#0F172A] text-slate-300">
          <div className="w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6">
            <div className="grid grid-cols-1 gap-6 md:grid-cols-3 md:items-start">
              <div className="space-y-2">
                <Link
                  aria-label="HelpFlow home"
                  className="inline-flex items-center gap-2.5 text-white hover:text-indigo-300"
                  href="/"
                >
                  <Image
                    alt="HelpFlow"
                    className="h-7 w-7 shrink-0 rounded-lg object-contain bg-white/95 p-0.5"
                    height={28}
                    src="/images/logo.png"
                    width={28}
                  />
                  <span className="font-bold text-sm tracking-tight">HelpFlow</span>
                </Link>
                <p className="text-xs text-slate-400 max-w-xs mb-0">
                  AI-assisted, multi-tenant customer support workspace for shared inboxes, SLAs,
                  knowledge bases, and team automation.
                </p>
              </div>

              <nav
                aria-label="Footer navigation"
                className="flex flex-wrap gap-x-5 gap-y-2 text-xs font-medium text-slate-300"
              >
                <Link className="hover:text-white" href="/workspace">
                  Workspace
                </Link>
                <Link className="hover:text-white" href="/inbox">
                  Shared Inbox
                </Link>
                <Link className="hover:text-white" href="/knowledge">
                  Knowledge Base
                </Link>
                <Link className="hover:text-white" href="/analytics">
                  Analytics
                </Link>
                <Link className="hover:text-white" href="/security">
                  Security
                </Link>
              </nav>

              <div className="text-xs text-slate-400 md:text-right space-y-1">
                <p className="font-medium text-slate-200 mb-0">
                  Multi-tenant · Server-verified access
                </p>
                <p className="mb-0">
                  &#169; {new Date().getFullYear()} HelpFlow · Developed by{' '}
                  <a
                    className="font-medium text-indigo-300 hover:text-indigo-200 underline-offset-2 hover:underline"
                    href="https://millatsarker.vercel.app"
                    rel="noopener noreferrer"
                    target="_blank"
                  >
                    Millat Sarker Himel
                  </a>
                </p>
              </div>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
