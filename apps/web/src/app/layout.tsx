import type { Metadata } from 'next';
import Link from 'next/link';
import { ApplicationChrome } from '@/components/application-chrome';
import './globals.css';

export const metadata: Metadata = {
  title: 'HelpFlow | Support workspace',
  description: 'HelpFlow customer support workspace.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ApplicationChrome>{children}</ApplicationChrome>
        <footer className="app-footer">
          <div className="footer-inner">
            <Link aria-label="HelpFlow home" className="footer-brand" href="/">
              <span aria-hidden="true" className="brand-mark">
                H
              </span>
              <span>HelpFlow</span>
            </Link>
            <span>&#169; {new Date().getFullYear()} HelpFlow. Support, made clearer.</span>
            <span className="footer-credit">
              Developed by{' '}
              <a href="https://millatsarker.vercel.app" rel="noopener noreferrer" target="_blank">
                Millat Sarker
              </a>
            </span>
          </div>
        </footer>
      </body>
    </html>
  );
}
