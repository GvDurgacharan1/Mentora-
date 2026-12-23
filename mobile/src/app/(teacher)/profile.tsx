import React, { useEffect, useState } from "react";
import { Text, View } from "react-native";
import { AccountPanel } from "@/components/AccountPanel";
import { Card, StatusPill } from "@/components/MentoraUI";
import { useAuth } from "@/context/AuthContext";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { COLLECTIONS, fetchCollectionFiltered } from "@/lib/firebase";

interface MobilePayout {
  id: string;
  amount: number;
  currency: string;
  status: string;
  period_start: string;
  period_end: string;
  reference_code?: string | null;
}

export default function TeacherProfileTab() {
  const { profile } = useAuth();
  const { colors } = useMentoraTheme();
  const [stats, setStats] = useState({
    gross: 0,
    fee: 0,
    totalNet: 0,
    pending: 0,
    available: 0,
    refundAdj: 0,
    completedSessions: 0,
  });
  const [payouts, setPayouts] = useState<MobilePayout[]>([]);

  useEffect(() => {
    if (!profile) return;
    Promise.all([
      fetchCollectionFiltered<{
        id: string;
        booking_id: string;
        amount: number;
        platform_fee: number;
        teacher_payout: number;
        status: string;
      }>(COLLECTIONS.PAYMENTS, "teacher_id", profile.id),
      fetchCollectionFiltered<{ id: string; status: string }>(
        COLLECTIONS.BOOKINGS,
        "teacher_id",
        profile.id
      ),
      fetchCollectionFiltered<MobilePayout & { created_at?: string }>(
        COLLECTIONS.PAYOUTS,
        "teacher_id",
        profile.id
      ),
      fetchCollectionFiltered<{ id: string; amount: number; status: string }>(
        COLLECTIONS.REFUNDS,
        "teacher_id",
        profile.id
      ),
    ]).then(([payData, allBookings, payoutData, refData]) => {
      const paid = payData.filter((p) => p.status === "paid");
      const completedSet = new Set(
        allBookings.filter((b) => b.status === "completed").map((b) => b.id)
      );
      const refundAdj = refData
        .filter((r) => r.status === "processed")
        .reduce((s, r) => s + Number(r.amount), 0);

      const payoutList = payoutData.sort((a, b) =>
        (a.created_at || "") < (b.created_at || "") ? 1 : -1
      );
      setPayouts(payoutList);
      const payoutSum = payoutList
        .filter((po) => ["pending", "processing", "paid"].includes(po.status))
        .reduce((s, po) => s + Number(po.amount), 0);

      const gross = paid.reduce((s, r) => s + Number(r.amount), 0);
      const fee = paid.reduce((s, r) => s + Number(r.platform_fee), 0);
      const totalNet = paid.reduce((s, r) => s + Number(r.teacher_payout), 0);
      const completedNet = paid
        .filter((p) => completedSet.has(p.booking_id))
        .reduce((s, r) => s + Number(r.teacher_payout), 0);

      setStats({
        gross,
        fee,
        totalNet,
        pending: Math.max(0, totalNet - completedNet),
        available: Math.max(0, completedNet - refundAdj - payoutSum),
        refundAdj,
        completedSessions: paid.filter((p) => completedSet.has(p.booking_id)).length,
      });
    });
  }, [profile]);

  return (
    <AccountPanel
      extraSection={
        <>
          <Card>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
              Educator Financial Summary
            </Text>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted }}>Available Balance ({stats.completedSessions} paid done)</Text>
              <Text style={{ color: colors.primary, fontWeight: "800" }}>₹{stats.available.toFixed(2)}</Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted }}>Pending Earnings</Text>
              <Text style={{ color: colors.text, fontWeight: "700" }}>₹{stats.pending.toFixed(2)}</Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted }}>Total Net Earnings</Text>
              <Text style={{ color: colors.success, fontWeight: "800" }}>₹{stats.totalNet.toFixed(2)}</Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted }}>Platform Commission</Text>
              <Text style={{ color: colors.warning, fontWeight: "700" }}>-₹{stats.fee.toFixed(2)}</Text>
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 }}>
              <Text style={{ color: colors.textMuted }}>Refund Adjustments</Text>
              <Text style={{ color: colors.error, fontWeight: "700" }}>-₹{stats.refundAdj.toFixed(2)}</Text>
            </View>
          </Card>

          <Card>
            <Text style={{ color: colors.text, fontSize: 15, fontWeight: "800", marginBottom: 8 }}>
              Payout History
            </Text>
            {payouts.length === 0 ? (
              <Text style={{ color: colors.textMuted, fontSize: 13 }}>No payout transfers recorded yet.</Text>
            ) : (
              payouts.map((po) => (
                <View key={po.id} style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 6 }}>
                  <View>
                    <Text style={{ color: colors.text, fontWeight: "700", fontSize: 13 }}>
                      ₹{Number(po.amount).toFixed(2)} {po.currency || "INR"}
                    </Text>
                    <Text style={{ color: colors.textMuted, fontSize: 11 }}>
                      {po.period_start} → {po.period_end}
                    </Text>
                  </View>
                  <StatusPill status={po.status} />
                </View>
              ))
            )}
          </Card>
        </>
      }
    />
  );
}
