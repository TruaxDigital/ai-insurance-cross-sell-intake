import { PageSkeleton } from "@/components/shell/PageSkeleton";

export default function Loading() {
  return <PageSkeleton current="book" layout="book" label="your book" />;
}
