import React, { useState } from "react";
import { Image, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { router } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import * as DocumentPicker from "expo-document-picker";
import { signInWithEmailAndPassword, sendEmailVerification } from "firebase/auth";
import { firebaseAuth, isFirebaseConfigured, webApiBaseUrl } from "@/lib/firebase";
import { useMentoraTheme } from "@/constants/mentoraTheme";
import { Card, PrimaryButton } from "@/components/MentoraUI";

const SUBJECT_CHOICES = [
  "Calculus & Linear Algebra",
  "Data Structures & Algorithms",
  "Full-Stack Web Engineering",
  "Quantum & Classical Physics",
  "Academic Writing & Literature",
  "Macroeconomics & Econometrics",
];

export default function MobileRegisterScreen() {
  const { colors } = useMentoraTheme();
  const [role, setRole] = useState<"student" | "teacher">("student");

  // Shared fields
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [password, setPassword] = useState("");
  const [avatarUri, setAvatarUri] = useState<string | null>(null);

  // Student fields
  const [school, setSchool] = useState("");
  const [course, setCourse] = useState("");
  const [gradeLevel, setGradeLevel] = useState("Undergraduate");
  const [academicYear, setAcademicYear] = useState("2nd Year");
  const [selectedSubjects, setSelectedSubjects] = useState<string[]>(["Calculus & Linear Algebra"]);

  // Teacher fields
  const [qualification, setQualification] = useState("");
  const [experience, setExperience] = useState("3");
  const [bio, setBio] = useState("");
  const [languages, setLanguages] = useState("English");
  const [hourlyRate, setHourlyRate] = useState("45");
  const [teachingMode, setTeachingMode] = useState<"online" | "in_person" | "hybrid">("online");
  const [availability, setAvailability] = useState("Mon-Fri 09:00-17:00 UTC");
  const [docUri, setDocUri] = useState<string | null>(null);
  const [docName, setDocName] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const toggleSubject = (subj: string) => {
    setSelectedSubjects((prev) =>
      prev.includes(subj) ? prev.filter((x) => x !== subj) : [...prev, subj]
    );
  };

  const pickAvatar = async () => {
    const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ["images"], quality: 0.8 });
    if (!res.canceled && res.assets?.[0]) {
      setAvatarUri(res.assets[0].uri);
    }
  };

  const pickVerificationDoc = async () => {
    const res = await DocumentPicker.getDocumentAsync({ copyToCacheDirectory: true });
    if (!res.canceled && res.assets?.[0]) {
      setDocUri(res.assets[0].uri);
      setDocName(res.assets[0].name);
    }
  };

  const handleRegister = async () => {
    if (!isFirebaseConfigured) {
      setErr("Configure Firebase credentials in mobile/.env first.");
      return;
    }
    if (!fullName.trim() || !email.trim() || !phone.trim() || password.length < 8) {
      setErr("Fill in name, email, phone, and an 8+ character password.");
      return;
    }
    if (role === "student" && (!school.trim() || !course.trim() || selectedSubjects.length === 0)) {
      setErr("Enter college/school, course, and at least one preferred subject.");
      return;
    }
    if (role === "teacher" && (!qualification.trim() || bio.trim().length < 15 || !docUri)) {
      setErr("Enter qualification, 15+ char biography, and attach a verification document.");
      return;
    }

    setLoading(true);
    setErr(null);
    setMsg(null);

    try {
      const form = new FormData();
      form.append("role", role);
      form.append("fullName", fullName.trim());
      form.append("email", email.trim());
      form.append("phone", phone.trim());
      form.append("password", password);

      if (role === "student") {
        form.append("schoolOrInstitution", school.trim());
        form.append("course", course.trim());
        form.append("gradeLevel", gradeLevel);
        form.append("academicYear", academicYear);
        form.append("preferredSubjects", JSON.stringify(selectedSubjects));
      } else {
        form.append("qualification", qualification.trim());
        form.append("headline", `${qualification.trim()} Educator`);
        form.append("yearsExperience", experience);
        form.append("bio", bio.trim());
        form.append("subjects", JSON.stringify(selectedSubjects));
        form.append("languages", languages);
        form.append("hourlyRate", hourlyRate);
        form.append("teachingMode", teachingMode);
        form.append("availabilitySummary", availability.trim());
      }

      if (avatarUri) {
        form.append("avatar", { uri: avatarUri, name: "avatar.jpg", type: "image/jpeg" } as unknown as Blob);
      }
      if (role === "teacher" && docUri && docName) {
        form.append("verificationDoc", {
          uri: docUri,
          name: docName,
          type: "application/pdf",
        } as unknown as Blob);
      }

      const res = await fetch(`${webApiBaseUrl}/api/auth/register`, { method: "POST", body: form });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Registration failed");

      try {
        const cred = await signInWithEmailAndPassword(firebaseAuth, email.trim(), password);
        await sendEmailVerification(cred.user);
      } catch {
        // Non-fatal
      }

      setMsg(
        role === "teacher"
          ? "Teacher application submitted to Firebase! Status is Pending Verification until Admin approves."
          : "Student account created! Check your email for Firebase verification link, then sign in."
      );
    } catch (error) {
      setErr(error instanceof Error ? error.message : "Could not complete registration");
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScrollView style={{ flex: 1, backgroundColor: colors.background }} contentContainerStyle={{ padding: 20, gap: 14 }}>
      <View style={styles.segmentRow}>
        {(["student", "teacher"] as const).map((r) => (
          <Pressable
            key={r}
            onPress={() => {
              setRole(r);
              setErr(null);
            }}
            style={[
              styles.segment,
              {
                borderColor: role === r ? colors.secondary : colors.border,
                backgroundColor: role === r ? colors.secondary : colors.surface,
              },
            ]}
          >
            <Text style={{ color: role === r ? "#FFFFFF" : colors.text, fontWeight: "700", textTransform: "capitalize" }}>
              Register as {r}
            </Text>
          </Pressable>
        ))}
      </View>

      <Card>
        <Text style={[styles.title, { color: colors.text }]}>
          {role === "teacher" ? "Educator Application" : "Student Registration"}
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: 12, marginBottom: 14 }}>
          Admin accounts cannot be self-registered.
        </Text>

        {err && <Text style={{ color: colors.error, fontSize: 12, marginBottom: 10 }}>{err}</Text>}
        {msg && <Text style={{ color: colors.success, fontSize: 13, fontWeight: "700", marginBottom: 10 }}>{msg}</Text>}

        <View style={{ flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 12 }}>
          {avatarUri ? (
            <Image source={{ uri: avatarUri }} style={{ width: 52, height: 52, borderRadius: 14 }} />
          ) : null}
          <PrimaryButton title={avatarUri ? "Change Profile Photo" : "Pick Profile Photo"} onPress={pickAvatar} variant="outline" style={{ flex: 1 }} />
        </View>

        <TextInput value={fullName} onChangeText={setFullName} placeholder="Full Name *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={email} onChangeText={setEmail} placeholder="Email Address *" placeholderTextColor={colors.textMuted} autoCapitalize="none" keyboardType="email-address" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={phone} onChangeText={setPhone} placeholder="Phone Number *" placeholderTextColor={colors.textMuted} keyboardType="phone-pad" style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
        <TextInput value={password} onChangeText={setPassword} placeholder="Password (min 8 chars) *" placeholderTextColor={colors.textMuted} secureTextEntry style={[styles.input, { color: colors.text, borderColor: colors.border }]} />

        {role === "student" ? (
          <>
            <TextInput value={school} onChangeText={setSchool} placeholder="College / School *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={course} onChangeText={setCourse} placeholder="Course / Major *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={gradeLevel} onChangeText={setGradeLevel} placeholder="Education Level *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={academicYear} onChangeText={setAcademicYear} placeholder="Academic Year *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
          </>
        ) : (
          <>
            <TextInput value={qualification} onChangeText={setQualification} placeholder="Highest Qualification (e.g., PhD Physics) *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={experience} onChangeText={setExperience} placeholder="Years Experience *" keyboardType="numeric" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={hourlyRate} onChangeText={setHourlyRate} placeholder="Hourly Price (₹ INR) *" keyboardType="numeric" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={languages} onChangeText={setLanguages} placeholder="Languages (e.g., English, Spanish) *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 10 }}>
              {(["online", "in_person", "hybrid"] as const).map((m) => (
                <Pressable
                  key={m}
                  onPress={() => setTeachingMode(m)}
                  style={[styles.chip, { flex: 1, alignItems: "center", borderColor: teachingMode === m ? colors.secondary : colors.border, backgroundColor: teachingMode === m ? `${colors.secondary}20` : "transparent" }]}
                >
                  <Text style={{ color: colors.text, fontSize: 12, fontWeight: "700" }}>{m.replace("_", " ")}</Text>
                </Pressable>
              ))}
            </View>
            <TextInput value={availability} onChangeText={setAvailability} placeholder="Availability (e.g., Mon-Fri 09:00-17:00) *" placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border }]} />
            <TextInput value={bio} onChangeText={setBio} placeholder="Professional Biography (min 15 chars) *" multiline placeholderTextColor={colors.textMuted} style={[styles.input, { color: colors.text, borderColor: colors.border, height: 76 }]} />
            <View style={{ marginBottom: 10 }}>
              <PrimaryButton title={docName ? `Document: ${docName}` : "Attach Verification Document *"} onPress={pickVerificationDoc} variant="outline" />
            </View>
          </>
        )}

        <Text style={{ color: colors.text, fontWeight: "700", fontSize: 12, marginBottom: 6 }}>
          {role === "student" ? "Preferred Subjects *" : "Subjects You Teach *"}
        </Text>
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6, marginBottom: 14 }}>
          {SUBJECT_CHOICES.map((s) => {
            const active = selectedSubjects.includes(s);
            return (
              <Pressable
                key={s}
                onPress={() => toggleSubject(s)}
                style={[styles.chip, { borderColor: active ? colors.secondary : colors.border, backgroundColor: active ? colors.secondary : "transparent" }]}
              >
                <Text style={{ color: active ? "#FFFFFF" : colors.text, fontSize: 11, fontWeight: "700" }}>{s}</Text>
              </Pressable>
            );
          })}
        </View>

        <PrimaryButton title={`Create ${role} Account`} onPress={handleRegister} loading={loading} />
        <View style={{ height: 10 }} />
        <PrimaryButton title="Back to Sign In" onPress={() => router.back()} variant="outline" />
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  segmentRow: { flexDirection: "row", gap: 10 },
  segment: { flex: 1, borderWidth: 1, borderRadius: 12, paddingVertical: 12, alignItems: "center" },
  title: { fontSize: 20, fontWeight: "800", marginBottom: 4 },
  input: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 12, height: 46, fontSize: 14, marginBottom: 10 },
  chip: { borderWidth: 1, borderRadius: 10, paddingHorizontal: 10, paddingVertical: 7 },
});
