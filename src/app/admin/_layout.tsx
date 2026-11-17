import { Redirect } from "expo-router";
import { AppShell } from "../../components/AppShell";
import { AdminToastProvider } from "../../contexts/AdminToast";
import { useAuth } from "../../contexts/AuthContexts";

// Everything under /admin is for admins only. The server checks again on
// every request, so this guard is just to keep students out of the screens.
export default function AdminLayout() {
  const { status, user } = useAuth();
  if (status === "loading") return null;
  if (status === "unauthenticated") return <Redirect href="/(auth)/welcome" />;
  if (user?.role !== "admin") return <Redirect href="/(tabs)" />;

  return (
    <AdminToastProvider>
      <AppShell />
    </AdminToastProvider>
  );
}
