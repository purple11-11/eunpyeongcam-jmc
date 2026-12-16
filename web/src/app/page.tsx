import { LunchFinder } from '@/components/lunch-finder';
import { STORES } from '@/lib/stores';

export default function Home() {
  return <LunchFinder stores={STORES} />;
}
