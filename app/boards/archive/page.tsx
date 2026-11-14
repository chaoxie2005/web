import { redirect } from "next/navigation";

export default function ArchiveRedirectPage() {
  redirect("/boards/deleted");
}
