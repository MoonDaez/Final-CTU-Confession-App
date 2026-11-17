import { usePathname, useRouter } from "expo-router";
import {
  Compass,
  House,
  Shield,
  SquarePen,
  UserRound,
  type LucideIcon,
} from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import {
  Pressable,
  Text,
  View,
  type LayoutChangeEvent,
} from "react-native";
import { useAuth } from "../contexts/AuthContexts";
import { api } from "../lib/api";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";

// Icons can't read Tailwind classes. Use the real `ink` and `card` hex values from your tailwind config.
const INK = "#700D0A"; // text-ink
const CARD = "#FFFAF1"; // text-card (icon color on the active pill)

type Path = "/" | "/explore" | "/post" | "/profile" | "/admin";

interface NavItem {
  to: Path;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const baseNavItems: NavItem[] = [
  { to: "/", label: "Home", icon: House, end: true },
  { to: "/explore", label: "Explore", icon: Compass },
  { to: "/post", label: "Create", icon: SquarePen },
  { to: "/profile", label: "Profile", icon: UserRound },
];

const adminItem: NavItem = { to: "/admin", label: "Admin", icon: Shield };

// Same rule as react-router's NavLink: `end` means exact match, otherwise prefix match.
function isPathActive(pathname: string, to: string, end?: boolean) {
  if (end) return pathname === to;
  return pathname === to || pathname.startsWith(`${to}/`);
}

type ItemLayout = { x: number; width: number };

export function BottomNav() {
  const pathname = usePathname();
  const router = useRouter();
  // All four destinations remain labeled on both phone and desktop layouts.
  const showAllLabels = true;

  // Admins get a fifth tab with a badge for pending reports.
  const { user, token } = useAuth();
  const isAdmin = user?.role === "admin";
  const navItems = isAdmin ? [...baseNavItems, adminItem] : baseNavItems;
  const [pending, setPending] = useState(0);
  useEffect(() => {
    if (!isAdmin || !token) {
      setPending(0);
      return;
    }
    let alive = true;
    const load = () =>
      api<{ pending: number }>("/admin/summary", { token })
        .then((r) => alive && setPending(r.pending))
        .catch(() => undefined);
    load();
    const timer = setInterval(load, 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [isAdmin, token, pathname]);

  const [layouts, setLayouts] = useState<Partial<Record<Path, ItemLayout>>>({});
  const pillX = useSharedValue(0);
  const pillWidth = useSharedValue(0);
  const pillOpacity = useSharedValue(0);
  const placed = useRef(false);

  const activeItem = navItems.find((item) =>
    isPathActive(pathname, item.to, item.end),
  );
  const activeLayout = activeItem ? layouts[activeItem.to] : undefined;

  useEffect(() => {
    if (!activeLayout) {
      placed.current = false;
      pillOpacity.value = 0;
      return;
    }
    if (!placed.current) {
      // First measurement: jump straight there, no slide.
      pillX.value = activeLayout.x;
      pillWidth.value = activeLayout.width;
      pillOpacity.value = 1;
      placed.current = true;
      return;
    }
    const config = { duration: 250, easing: Easing.bezier(0.23, 1, 0.32, 1) };
    pillX.value = withTiming(activeLayout.x, config);
    pillWidth.value = withTiming(activeLayout.width, config);
  }, [activeLayout?.x, activeLayout?.width]); // eslint-disable-line react-hooks/exhaustive-deps

  const pillStyle = useAnimatedStyle(() => ({
    opacity: pillOpacity.value,
    width: pillWidth.value,
    transform: [{ translateX: pillX.value }],
  }));

  const onItemLayout = (to: Path) => (e: LayoutChangeEvent) => {
    const { x, width: w } = e.nativeEvent.layout;
    setLayouts((prev) =>
      prev[to]?.x === x && prev[to]?.width === w
        ? prev
        : { ...prev, [to]: { x, width: w } },
    );
  };

  return (
    <View className="flex-row justify-center">
      <View
        accessibilityRole="tablist"
        className="w-full rounded-[6px] border-2 border-burgundy bg-card p-1 shadow-stack"
      >
        {/* No padding/border on this row, so measured x values line up with the pill. */}
        <View className="flex-row items-center justify-around gap-1">
          <Animated.View
            className="pointer-events-none absolute bottom-0 left-0 top-0 rounded-[4px] bg-burgundy"
            style={pillStyle}
          />
          {navItems.map(({ to, label, icon: Icon, end }) => {
            const active = isPathActive(pathname, to, end);
            return (
              <Pressable
                key={to}
                accessibilityRole="tab"
                accessibilityLabel={label}
                accessibilityState={{ selected: active }}
                onPress={() => router.navigate(to)}
                onLayout={onItemLayout(to)}
                className={`h-12 min-w-[44px] flex-1 items-center justify-center rounded-[4px] ${
                  isAdmin ? "flex-col gap-0.5 px-1" : "flex-row gap-2 px-2.5"
                } ${active ? "" : "active:bg-ink/5"}`}
              >
                <View>
                  <Icon color={active ? CARD : INK} size={18} />
                  {to === "/admin" && pending > 0 && (
                    <View className="absolute -right-3 -top-2 min-w-[16px] items-center rounded-full bg-mahogany px-1">
                      <Text className="font-display text-[10px] font-extrabold text-card">
                        {pending}
                      </Text>
                    </View>
                  )}
                </View>
                {(active || showAllLabels) && (
                  <Text
                    numberOfLines={1}
                    className={`font-display font-bold uppercase ${isAdmin ? "text-[10px]" : "text-xs"} ${active ? "text-card" : "text-ink"}`}
                  >
                    {label}
                  </Text>
                )}
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
