import { VisionCameraView } from "@/components/vision-camera";

export const dynamic = "force-dynamic";

export default async function VisionCameraPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ invite?: string }>;
}) {
  const [{ id }, { invite }] = await Promise.all([params, searchParams]);
  return <VisionCameraView boardId={id} inviteToken={invite ?? ""} />;
}
