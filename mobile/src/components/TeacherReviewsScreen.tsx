import React, { useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from "react-native";
import { collection, onSnapshot, query, where } from "firebase/firestore";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, EmptyBox, StatusPill } from "@/components/MentoraUI";
import { COLLECTIONS, firestoreDb } from "@/lib/firebase";

interface TeacherReview {
  id: string;
  rating: number;
  comment?: string;
  is_hidden?: boolean;
  created_at?: string;
  student_id?: string;
}

export function TeacherReviewsScreen() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [reviews, setReviews] = useState<TeacherReview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!profile?.id) return;
    setLoading(true);
    const reviewsQuery = query(collection(firestoreDb, COLLECTIONS.REVIEWS), where("teacher_id", "==", profile.id));
    return onSnapshot(reviewsQuery, (snapshot) => {
      const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }) as TeacherReview);
      rows.sort((a, b) => (a.created_at || "") < (b.created_at || "") ? 1 : -1);
      setReviews(rows);
      setError(false);
      setLoading(false);
    }, () => {
      setReviews([]);
      setError(true);
      setLoading(false);
    });
  }, [profile?.id]);

  const average = reviews.length ? reviews.reduce((sum, review) => sum + Number(review.rating || 0), 0) / reviews.length : 0;

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={styles.content}>
      <Text style={[styles.title, { color: colors.text }]}>My Reviews</Text>
      <Text style={[styles.subtitle, { color: colors.textMuted }]}>Feedback learners have shared about your lessons</Text>
      {!loading && !error && reviews.length > 0 && (
        <Card>
          <View style={styles.summary}>
            <Text style={[styles.average, { color: colors.secondary }]}>{average.toFixed(1)}★</Text>
            <View><Text style={{ color: colors.text, fontWeight: "800" }}>Average rating</Text><Text style={{ color: colors.textMuted, fontSize: 12 }}>{reviews.length} review{reviews.length === 1 ? "" : "s"}</Text></View>
          </View>
        </Card>
      )}
      {loading ? <Card><View style={styles.loading}><ActivityIndicator color={colors.secondary} /><Text style={{ color: colors.textMuted, marginTop: 8 }}>Loading reviews…</Text></View></Card> : null}
      {error ? <EmptyBox title="Reviews unavailable" subtitle="Check your connection and reopen this page." /> : null}
      {!loading && !error && reviews.length === 0 ? <EmptyBox title="No reviews yet" subtitle="Reviews will appear here after a learner rates a completed class." /> : null}
      {reviews.map((review) => (
        <Card key={review.id}>
          <View style={styles.row}>
            <Text style={[styles.rating, { color: colors.warning }]}>{"★".repeat(Math.max(0, Math.min(5, Number(review.rating || 0))))}{"☆".repeat(Math.max(0, 5 - Number(review.rating || 0)))}</Text>
            <StatusPill status={review.is_hidden ? "hidden" : "published"} />
          </View>
          <Text style={{ color: colors.text, lineHeight: 20, marginTop: 9 }}>{review.comment || "The learner left a rating without a written comment."}</Text>
          <Text style={[styles.meta, { color: colors.textMuted }]}>Learner · {review.created_at ? new Date(review.created_at).toLocaleDateString() : "Date unavailable"}</Text>
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, paddingBottom: 32, gap: 12 },
  title: { fontSize: 22, fontWeight: "900" },
  subtitle: { fontSize: 12, marginTop: -8 },
  summary: { flexDirection: "row", alignItems: "center", gap: 13 },
  average: { fontSize: 30, fontWeight: "900" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  rating: { fontSize: 17 },
  meta: { fontSize: 11, marginTop: 9 },
  loading: { minHeight: 80, alignItems: "center", justifyContent: "center" },
});

