import { PublicHelpCenter } from '@/components/public-help-center';

type SearchParams = Promise<{
  category?: string | string[];
  tag?: string | string[];
  locale?: string | string[];
}>;

export default async function HelpCenterPage({ searchParams }: { searchParams: SearchParams }) {
  const search = await searchParams;
  const first = (value?: string | string[]) => (Array.isArray(value) ? value[0] : value);
  return (
    <PublicHelpCenter
      initialCategory={first(search.category)}
      initialLocale={first(search.locale)}
      initialTag={first(search.tag)}
    />
  );
}
