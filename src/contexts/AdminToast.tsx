import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// The dark bar with an optional "Undo" that the admin design uses.
interface AdminToastValue {
  show: (message: string, onUndo?: () => void | Promise<void>) => void;
}

const AdminToastContext = createContext<AdminToastValue | null>(null);

export function AdminToastProvider({ children }: { children: React.ReactNode }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState<{
    id: number;
    message: string;
    onUndo?: () => void | Promise<void>;
  } | null>(null);

  const show = useCallback<AdminToastValue["show"]>((message, onUndo) => {
    setToast({ id: Date.now(), message, onUndo });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 6000);
    return () => clearTimeout(t);
  }, [toast]);

  return (
    <AdminToastContext.Provider value={{ show }}>
      <View style={{ flex: 1 }}>
        {children}
        {toast && (
          <View
            pointerEvents="box-none"
            style={{ position: "absolute", left: 20, right: 20, bottom: Math.max(insets.bottom, 16) + 84 }}
          >
            <View className="flex-row items-center justify-between rounded-[10px] bg-burgundy px-5 py-4">
              <Text className="flex-1 font-display text-base font-bold text-card">
                {toast.message}
              </Text>
              {toast.onUndo && (
                <Pressable
                  accessibilityRole="button"
                  hitSlop={10}
                  onPress={() => {
                    const undo = toast.onUndo;
                    setToast(null);
                    void undo?.();
                  }}
                >
                  <Text className="font-display text-base font-bold text-wheat underline">
                    Undo
                  </Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      </View>
    </AdminToastContext.Provider>
  );
}

export function useAdminToast() {
  const ctx = useContext(AdminToastContext);
  if (!ctx) throw new Error("useAdminToast must be used inside AdminToastProvider");
  return ctx;
}
