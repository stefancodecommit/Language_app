import { PageTitle } from '../components/PageTitle.js';

/** Temporary page body for screens delivered by later user stories. */
export function Placeholder({ title }: { title: string }) {
  return <PageTitle>{title}</PageTitle>;
}
