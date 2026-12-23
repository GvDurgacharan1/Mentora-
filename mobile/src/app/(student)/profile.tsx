import React, { useCallback, useEffect, useState } from "react";
import { useLocalSearchParams } from "expo-router";
import { Alert, Pressable, Text, TextInput, View } from "react-native";
import { AccountPanel } from "@/components/AccountPanel";
import { Card, PrimaryButton, StatusPill } from "@/components/MentoraUI";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import {
  callMentoraApi,
  COLLECTIONS,
  fetchCollectionFiltered,
  fetchDocsMap,
} from "@/lib/firebase";

interface MobilePaymentRow {
  id: string;
  booking_id: string;
  amount: number;
  status: string;
  currency: string;
  provider: string;
  payment_method?: string;
  receipt_number?: string | null;
  failure_reason?: string | null;
}

interface MobileRefundRow {
  id: string;
  amount: number;
  status: string;
  reason: string;
}

interface MobilePlanRow {
  id: string;
  slug: "free" | "plus" | "premium";
  name: string;
  monthly_price_usd: number;
  monthly_price_inr: number;
  discount_percent: number;
}

export default function StudentProfileTab() {
  const { profile } = useAuth();
  const params = useLocalSearchParams<{ section?: string }>();
  const initialSection = params.section === "payments" || params.section === "support" || params.section === "settings"
    ? params.section
    : "profile";
  const { colors } = useMentoraTheme();
  const [payments, setPayments] = useState<MobilePaymentRow[]>([]);
  const [refunds, setRefunds] = useState<MobileRefundRow[]>([]);
  const [plans, setPlans] = useState<MobilePlanRow[]>([]);
  const [activeSlug, setActiveSlug] = useState<string>("free");
  const [completed, setCompleted] = useState<Array<{ id: string; teacher_id: string; teacher?: { full_name: string } | null }>>([]);
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState("");
  const [retryingId, setRetryingId] = useState<string | null>(null);

  const loadFinance = useCallback(async () => {
    if (!profile) return;
    const [rawPays, rawRefs, rawPlans, rawSubs, rawBks] = await Promise.all([
      fetchCollectionFiltered<MobilePaymentRow & { created_at?: string }>(
        COLLECTIONS.PAYMENTS,
        "student_id",
        profile.id
      ),
      fetchCollectionFiltered<MobileRefundRow & { created_at?: string }>(
        COLLECTIONS.REFUNDS,
        "requested_by",
        profile.id
      ),
      fetchCollectionFiltered<MobilePlanRow & { is_active?: boolean }>(
        COLLECTIONS.SUBSCRIPTION_PLANS,
        "is_active",
        true
      ),
      fetchCollectionFiltered<{ id: string; plan_id: string; plan_slug?: string; status: string }>(
        COLLECTIONS.SUBSCRIPTIONS,
        "user_id",
        profile.id
      ),
      fetchCollectionFiltered<{ id: string; teacher_id: string; status: string }>(
        COLLECTIONS.BOOKINGS,
        "student_id",
        profile.id
      ),
    ]);

    setPayments(rawPays.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)).slice(0, 8));
    setRefunds(rawRefs.sort((a, b) => ((a.created_at || "") < (b.created_at || "") ? 1 : -1)).slice(0, 5));
    setPlans(rawPlans.sort((a, b) => a.monthly_price_usd - b.monthly_price_usd));

    const active = rawSubs.find((s) => s.status === "active");
    if (active?.plan_slug) setActiveSlug(active.plan_slug);
    else if (active) {
      const matched = rawPlans.find((pl) => pl.id === active.plan_id);
      if (matched) setActiveSlug(matched.slug);
    }

    const doneBks = rawBks.filter((b) => b.status === "completed").slice(0, 3);
    const tMap = await fetchDocsMap<{ id: string; full_name: string }>(
      COLLECTIONS.PROFILES,
      doneBks.map((b) => b.teacher_id)
    );
    setCompleted(doneBks.map((b) => ({ ...b, teacher: tMap[b.teacher_id] ?? null })));
  }, [profile]);

  useEffect(() => {
    loadFinance();
  }, [loadFinance]);

  const retryPayment = async (p: MobilePaymentRow) => {
    setRetryingId(p.id);
    try {
      const res = await callMentoraApi<{
        payment?: { receipt_number?: string };
        orderId?: string;
        testChallenge?: { paymentId: string; signature: string } | null;
      }>("/api/payments/checkout", {
        method: "POST",
        body: JSON.stringify({
          bookingId: p.booking_id,
          provider: "razorpay",
          paymentMethod: "upi",
          idempotencyKey: `expo_retry_${p.booking_id}_${Date.now()}`,
        }),
      });
      if (!res.ok) {
        Alert.alert("Retry Failed", res.data.error || "Gateway error");
        return;
      }
      if (res.data.testChallenge && res.data.orderId) {
        const ver = await callMentoraApi<{ payment?: { receipt_number?: string } }>(
          "/api/payments/razorpay/verify",
          {
            method: "POST",
            body: JSON.stringify({
              bookingId: p.booking_id,
              razorpay_order_id: res.data.orderId,
              razorpay_payment_id: res.data.testChallenge.paymentId,
              razorpay_signature: res.data.testChallenge.signature,
            }),
          }
        );
        Alert.alert("Payment Settled", `Receipt ${ver.data.payment?.receipt_number || "confirmed"}.`);
      } else {
        Alert.alert("Payment Settled", `Receipt ${res.data.payment?.receipt_number || "confirmed"}.`);
      }
      loadFinance();
    } finally {
      setRetryingId(null);
    }
  };

  const switchPlan = async (slug: "free" | "plus" | "premium") => {
    const res = await callMentoraApi("/api/subscriptions", {
      method: "POST",
      body: JSON.stringify({
        planSlug: slug,
        provider: slug === "free" ? "free" : "razorpay",
        currency: "INR",
      }),
    });
    if (!res.ok) {
      Alert.alert("Subscription Error", res.data.error || "Could not switch plan");
    } else {
      setActiveSlug(slug);
      Alert.alert("Plan Updated", `You are now on MENTORA ${slug.toUpperCase()}.`);
    }
  };

  const submitQuickReview = async (bookingId: string, _teacherId: string) => {
    if (!profile || !comment.trim()) return;
    const res = await callMentoraApi("/api/reviews", {
      method: "POST",
      body: JSON.stringify({ bookingId, rating, comment: comment.trim() }),
    });
    if (!res.ok) Alert.alert("Review Error", res.data.error || "Failed to publish review");
    else {
      setComment("");
      Alert.alert("Thank you!", "Your teacher review is published.");
    }
  };

  return (
    <AccountPanel
      initialSection={initialSection}
      standalone={Boolean(params.section)}
      extraSection={
        <>
          <Card>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
              Payments &amp; Receipts
            </Text>
            {payments.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>No transactions yet.</Text>
            ) : (
              payments.map((p) => (
                <View
                  key={p.id}
                  style={{
                    paddingVertical: 8,
                    borderBottomWidth: 1,
                    borderBottomColor: colors.border,
                    gap: 4,
                  }}
                >
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
                    <Text style={{ color: colors.text, fontWeight: "700" }}>
                      ₹{Number(p.amount).toFixed(2)} {p.currency || "INR"} • {p.provider.toUpperCase()}
                    </Text>
                    <StatusPill status={p.status} />
                  </View>
                  <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                    Receipt: {p.receipt_number || "Pending"} • Method: {p.payment_method || "card"}
                  </Text>
                  {p.failure_reason ? (
                    <Text style={{ color: colors.error, fontSize: 11 }}>{p.failure_reason}</Text>
                  ) : null}
                  {(p.status === "failed" || p.status === "pending") && (
                    <PrimaryButton
                      title={p.status === "failed" ? "Retry Payment (Razorpay UPI)" : "Pay Now"}
                      onPress={() => retryPayment(p)}
                      loading={retryingId === p.id}
                    />
                  )}
                </View>
              ))
            )}
          </Card>

          {refunds.length > 0 && (
            <Card>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
                Refund Status
              </Text>
              {refunds.map((r) => (
                <View key={r.id} style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 }}>
                  <Text style={{ color: colors.text, fontSize: 12 }}>
                    ₹{Number(r.amount).toFixed(2)} — {r.reason}
                  </Text>
                  <StatusPill status={r.status} />
                </View>
              ))}
            </Card>
          )}

          {plans.length > 0 && (
            <Card>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
                Membership Plan ({activeSlug.toUpperCase()})
              </Text>
              <View style={{ flexDirection: "row", gap: 6, flexWrap: "wrap" }}>
                {plans.map((pl) => (
                  <Pressable
                    key={pl.id}
                    onPress={() => switchPlan(pl.slug)}
                    style={{
                      paddingHorizontal: 12,
                      paddingVertical: 8,
                      borderRadius: 10,
                      borderWidth: 1,
                      borderColor: activeSlug === pl.slug ? colors.primary : colors.border,
                      backgroundColor: activeSlug === pl.slug ? colors.primary : colors.surfaceVariant,
                    }}
                  >
                    <Text style={{ color: activeSlug === pl.slug ? "#FFFFFF" : colors.text, fontWeight: "800", fontSize: 12 }}>
                      {pl.name} • {pl.monthly_price_inr === 0 ? "Free" : `₹${pl.monthly_price_inr}/mo`}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </Card>
          )}

          {initialSection !== "payments" && completed[0] && (
            <Card>
              <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
                Review {completed[0].teacher?.full_name || "Last Session"}
              </Text>
              <View style={{ flexDirection: "row", gap: 6, marginBottom: 8 }}>
                {[1, 2, 3, 4, 5].map((s) => (
                  <Pressable
                    key={s}
                    onPress={() => setRating(s)}
                    style={{
                      paddingHorizontal: 10,
                      paddingVertical: 6,
                      borderRadius: 8,
                      backgroundColor: rating === s ? colors.warning : colors.surfaceVariant,
                    }}
                  >
                    <Text style={{ color: rating === s ? "#FFFFFF" : colors.text, fontWeight: "700" }}>{s}★</Text>
                  </Pressable>
                ))}
              </View>
              <TextInput
                value={comment}
                onChangeText={setComment}
                placeholder="Write a quick review..."
                placeholderTextColor={colors.textMuted}
                style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 10, padding: 10, color: colors.text, marginBottom: 8 }}
              />
              <PrimaryButton title="Submit Review" onPress={() => submitQuickReview(completed[0].id, completed[0].teacher_id)} />
            </Card>
          )}
        </>
      }
    />
  );
}
