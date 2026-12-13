import { PlayCalendar } from "@/components/play-calendar";
import { requireUser } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const metadata = { title: "打球日历" };

export default async function CalendarPage() {
  const user = await requireUser("/calendar");
  return <div className="court-calendar"><PlayCalendar isGuest={user.isGuest} /></div>;
}
