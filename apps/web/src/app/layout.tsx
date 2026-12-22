import type { Metadata } from 'next';
import { ApplicationChrome } from '@/components/application-chrome';
import './bootstrap.scss';
import './globals.css';

export const metadata: Metadata = {
  title: 'HelpFlow — Support workspace',
  description: 'HelpFlow customer support workspace foundation.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <ApplicationChrome>{children}</ApplicationChrome>
        <footer className="app-footer">
          <div className="footer-inner">
            <a aria-label="HelpFlow home" className="footer-brand" href="/">
              <span aria-hidden="true" className="brand-mark">
                H
              </span>
              <span>HelpFlow</span>
            </a>
            <span>© {new Date().getFullYear()} HelpFlow. Support, made clearer.</span>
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
