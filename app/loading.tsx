import { PageSkeleton } from "@/components/shell/PageSkeleton";

export default function Loading() {
  return <PageSkeleton current="today" layout="today" label="your day" />;
}
