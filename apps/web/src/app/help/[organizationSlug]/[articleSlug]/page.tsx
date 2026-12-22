import { PublicKnowledgeArticle } from '@/components/public-knowledge-article';

export default async function KnowledgeArticlePage({
  searchParams,
}: {
  searchParams: Promise<{ locale?: string | string[] }>;
}) {
  const { locale } = await searchParams;
  return <PublicKnowledgeArticle initialLocale={Array.isArray(locale) ? locale[0] : locale} />;
}
