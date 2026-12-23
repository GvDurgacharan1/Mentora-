/**
 * Canonical Cloud Firestore collections for MENTORA (Firebase project: mentora-883e8).
 * Includes all 25 normalized core entities plus operational/AI collections.
 */
export const COLLECTIONS = {
  // 25 Core Audited Entities
  PROFILES: "profiles",
  STUDENT_PROFILES: "student_profiles",
  TEACHER_PROFILES: "teacher_profiles",
  TEACHER_QUALIFICATIONS: "teacher_qualifications",
  SUBJECTS: "subjects",
  TEACHER_SUBJECTS: "teacher_subjects",
  AVAILABILITY: "availability",
  BOOKINGS: "bookings",
  PAYMENTS: "payments",
  REFUNDS: "refunds",
  PAYOUTS: "payouts",
  CONVERSATIONS: "conversations",
  CONVERSATION_PARTICIPANTS: "conversation_participants",
  MESSAGES: "messages",
  CLASSES: "classes",
  ATTENDANCE: "attendance",
  LEARNING_MATERIALS: "learning_materials",
  ASSIGNMENTS: "assignments",
  ASSIGNMENT_SUBMISSIONS: "assignment_submissions",
  REVIEWS: "reviews",
  FAVORITES: "favorites",
  NOTIFICATIONS: "notifications",
  COMPLAINTS: "complaints",
  SUBSCRIPTIONS: "subscriptions",
  AUDIT_LOGS: "audit_logs",

  // Operational, Financial Ledger, Security Lock & AI Collections
  BOOKING_LOCKS: "booking_locks",
  BOOKING_EVENTS: "booking_events",
  TRANSACTION_LOGS: "transaction_logs",
  TEACHER_VERIFICATION_HISTORY: "teacher_verification_history",
  SUBSCRIPTION_PLANS: "subscription_plans",
  ANNOUNCEMENTS: "announcements",
  SYSTEM_SETTINGS: "system_settings",
  PUSH_TOKENS: "push_tokens",
  AI_CHAT_MESSAGES: "ai_chat_messages",
  AI_STUDY_PLANS: "ai_study_plans",
  AI_LEARNING_OBJECTIVES: "ai_learning_objectives",
  CONTACT_MESSAGES: "contact_messages",
} as const;

export const STORAGE_BUCKETS = {
  AVATARS_PREFIX: "avatars",
  TEACHER_DOCUMENTS_PREFIX: "teacher-documents",
  LEARNING_MATERIALS_PREFIX: "learning-materials",
  CHAT_ATTACHMENTS_PREFIX: "chat-attachments",
  ASSIGNMENT_SUBMISSIONS_PREFIX: "assignment-submissions",
} as const;
