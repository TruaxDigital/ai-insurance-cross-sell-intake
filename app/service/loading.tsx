import { PageSkeleton } from "@/components/shell/PageSkeleton";

export default function Loading() {
  return <PageSkeleton current="service" layout="service" label="the service desk" />;
}
