import { PageSkeleton } from "@/components/shell/PageSkeleton";

export default function Loading() {
  return <PageSkeleton current="report" layout="form" label="the report builder" />;
}
