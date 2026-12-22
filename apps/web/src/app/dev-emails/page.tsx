import { notFound } from 'next/navigation';
import { DevEmailsPage } from '../../components/dev-emails-page';

export default function LocalDevEmailsRoute() {
  if (process.env.NODE_ENV === 'production') {
    notFound();
  }
  return <DevEmailsPage />;
}
