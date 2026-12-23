import React from "react";
import { ActivityIndicator, View } from "react-native";
import { useMentoraTheme } from "@/constants/mentoraTheme";

export default function IndexGate() {
  const { colors } = useMentoraTheme();
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", backgroundColor: colors.background }}>
      <ActivityIndicator size="large" color={colors.secondary} />
    </View>
  );
}
