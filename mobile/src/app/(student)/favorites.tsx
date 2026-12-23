import React, { useCallback, useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, Text, View } from "react-native";
import { router } from "expo-router";
import { Heart, Search, Trash2 } from "lucide-react-native";
import { deleteDoc, doc } from "firebase/firestore";
import { COLLECTIONS, fetchCollectionFiltered, fetchDocsMap, firestoreDb } from "@/lib/firebase";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, PrimaryButton } from "@/components/MentoraUI";

interface FavoriteRow {
  id: string;
  teacher_id: string;
  teacher?: {
    id: string;
    headline?: string;
    primary_qualification?: string;
    hourly_rate?: number;
    rating_avg?: number;
    verification_status?: string;
  } | null;
  name?: string;
}

interface TeacherRow {
  id: string;
  headline?: string;
  primary_qualification?: string;
  hourly_rate?: number;
  rating_avg?: number;
  verification_status?: string;
}

export default function StudentFavoritesScreen() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [favorites, setFavorites] = useState<FavoriteRow[]>([]);
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    if (!profile) return;
    setRefreshing(true);
    try {
      const saved = await fetchCollectionFiltered<{ id: string; teacher_id: string }>(
        COLLECTIONS.FAVORITES,
        "student_id",
        profile.id
      );
      const teacherIds = saved.map((item) => item.teacher_id);
      const [teacherProfiles, publicProfiles] = await Promise.all([
        fetchDocsMap<TeacherRow>(COLLECTIONS.TEACHER_PROFILES, teacherIds),
        fetchDocsMap<{ id: string; full_name?: string }>(COLLECTIONS.PROFILES, teacherIds),
      ]);
      setFavorites(saved.map((item) => ({
        ...item,
        teacher: teacherProfiles[item.teacher_id] ?? null,
        name: publicProfiles[item.teacher_id]?.full_name,
      })));
    } catch {
      Alert.alert("Favorites unavailable", "Please check your connection and try again.");
    } finally {
      setRefreshing(false);
    }
  }, [profile]);

  useEffect(() => {
    void load();
  }, [load]);

  const removeFavorite = async (favorite: FavoriteRow) => {
    try {
      await deleteDoc(doc(firestoreDb, COLLECTIONS.FAVORITES, favorite.id));
      setFavorites((current) => current.filter((item) => item.id !== favorite.id));
    } catch (error) {
      Alert.alert("Could not remove favorite", error instanceof Error ? error.message : "Please try again.");
    }
  };

  return (
    <ScrollView
      style={{ flex: 1, backgroundColor: colors.background }}
      contentContainerStyle={{ padding: 16, gap: 12 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={load} />}
    >
      <Text style={{ color: colors.text, fontSize: 22, fontWeight: "900" }}>Favorite Teachers</Text>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>Your saved educators, available directly in the mobile app.</Text>
      {favorites.length === 0 && !refreshing ? (
        <>
          <EmptyBox title="No favorite teachers yet" subtitle="Save educators with the heart button in Find Teachers." />
          <PrimaryButton title="Find Teachers" onPress={() => router.push("/(student)/explore")} />
        </>
      ) : favorites.map((item) => (
        <Card key={item.id}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
            <View style={{ flex: 1, gap: 4 }}>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800" }}>{item.name || "Saved Teacher"}</Text>
              <Text style={{ color: colors.textMuted, fontSize: 12 }}>
                {item.teacher?.primary_qualification || item.teacher?.headline || "Verified educator"}
              </Text>
              <Text style={{ color: colors.secondary, fontSize: 12, fontWeight: "700" }}>
                {item.teacher ? `₹${Number(item.teacher.hourly_rate || 0).toFixed(0)} / hour · ★ ${Number(item.teacher.rating_avg || 0).toFixed(1)}` : "This educator is currently unavailable."}
              </Text>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Remove favorite" onPress={() => void removeFavorite(item)} style={{ padding: 8 }}>
              <Trash2 size={18} color={colors.error} />
            </Pressable>
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginTop: 12 }}>
            <PrimaryButton title="Find Teachers" onPress={() => router.push("/(student)/explore")} style={{ flex: 1 }} />
            <Pressable onPress={() => void removeFavorite(item)} style={{ minHeight: 42, alignItems: "center", justifyContent: "center", paddingHorizontal: 12, borderWidth: 1, borderColor: colors.border, borderRadius: 12 }}>
              <Heart size={17} color={colors.error} />
            </Pressable>
          </View>
        </Card>
      ))}
      {favorites.length > 0 ? <View style={{ flexDirection: "row", gap: 8 }}><Search size={16} color={colors.textMuted} /><Text style={{ color: colors.textMuted, fontSize: 12 }}>Use Find Teachers to check each educator's latest open times.</Text></View> : null}
    </ScrollView>
  );
}
