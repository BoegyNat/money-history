import { redirect } from "next/navigation";
import { getSessionUser } from "@/lib/auth";
import { DashboardView } from "@/components/dashboard-view";

export default async function DashboardHomePage() {
  const user = await getSessionUser();
  if (!user) {
    redirect("/login");
  }

  return (
    <DashboardView
      displayName={user.displayName}
      defaultOwner={user.ownerCode}
    />
  );
}
