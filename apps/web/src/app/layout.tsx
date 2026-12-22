import type { Metadata } from 'next';
import './bootstrap.scss';
import './globals.css';

export const metadata: Metadata = {
  title: 'HelpFlow — Support workspace',
  description: 'HelpFlow customer support workspace foundation.',
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
