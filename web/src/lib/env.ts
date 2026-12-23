import { getPublicFirebaseConfig } from "./env.client";

export function getFirebaseConfig() {
  const pub = getPublicFirebaseConfig();
  const projectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID ||
    process.env.FIREBASE_PROJECT_ID ||
    pub.projectId;

  const clientEmail = process.env.FIREBASE_CLIENT_EMAIL ?? "";
  const privateKey = process.env.FIREBASE_PRIVATE_KEY ?? "";
  const usingEmulator =
    pub.usingEmulator ||
    Boolean(process.env.FIRESTORE_EMULATOR_HOST || process.env.FIREBASE_AUTH_EMULATOR_HOST);

  const isAdminConfigured =
    usingEmulator ||
    (Boolean(clientEmail) && Boolean(privateKey) && !privateKey.includes("YOUR_PRIVATE_KEY"));

  return {
    ...pub,
    projectId,
    clientEmail,
    privateKey,
    usingEmulator,
    isClientConfigured: pub.isClientConfigured || usingEmulator,
    isAdminConfigured,
    isConfigured: pub.isClientConfigured || isAdminConfigured,
    isRazorpayConfigured: Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET),
    razorpayKeyId: pub.razorpayKeyId || process.env.RAZORPAY_KEY_ID || "",
    isStripeConfigured: Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_SECRET_KEY.startsWith("sk_")),
  };
}

/**
 * Server-only AI configuration (API keys are never sent to browser or mobile clients).
 */
export function getServerAiConfig() {
  const enabled = process.env.MENTORA_AI_ENABLED !== "false";
  const geminiApiKey = process.env.GEMINI_API_KEY?.trim() || "";
  const openaiApiKey = process.env.OPENAI_API_KEY?.trim() || "";

  return {
    enabled,
    hasGeminiKey: geminiApiKey.length > 10,
    hasOpenAiKey: openaiApiKey.length > 10,
    hasExternalProvider: geminiApiKey.length > 10 || openaiApiKey.length > 10,
    geminiApiKey,
    geminiModel: process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash",
    openaiApiKey,
    openaiModel: process.env.OPENAI_MODEL?.trim() || "gpt-4o-mini",
  };
}
