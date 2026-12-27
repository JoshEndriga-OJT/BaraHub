import { notFound } from 'next/navigation';
import { OnlineRoom } from '@/components/OnlineRoom';

export default async function Page({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ create?: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) notFound();
  return <OnlineRoom code={code} create={(await searchParams).create} />;
}
