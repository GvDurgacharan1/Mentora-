export type UserRole = "student" | "teacher" | "admin";
export type AccountStatus = "active" | "pending_verification" | "suspended" | "rejected";
export type VerificationStatus = "pending" | "under_review" | "approved" | "rejected";
export type BookingStatus =
  | "pending"
  | "confirmed"
  | "rejected"
  | "cancelled"
  | "completed"
  | "rescheduled"
  | "no_show";

export interface Profile {
  id: string;
  email: string;
  username?: string | null;
  full_name: string;
  avatar_url: string | null;
  phone: string | null;
  role: UserRole;
  status: AccountStatus;
  timezone: string;
  preferred_theme: "light" | "dark" | "system";
  bio: string;
  mfa_enabled?: boolean;
  created_at: string;
  updated_at: string;
}

export interface StudentProfile {
  id: string;
  grade_level: string;
  course?: string;
  academic_year?: string;
  learning_goals: string;
  preferred_subjects: string[];
  school_or_institution: string;
  guardian_contact: string | null;
  profile_completed?: boolean;
  total_sessions_completed: number;
  total_learning_minutes: number;
  streak_days: number;
  created_at: string;
  updated_at: string;
}

export interface TeacherProfile {
  id: string;
  headline: string;
  bio: string;
  primary_qualification?: string;
  teaching_methodology?: string;
  years_experience: number;
  hourly_rate: number;
  currency: string;
  teaching_mode?: "online" | "in_person" | "hybrid";
  preferred_subjects?: string[];
  availability_summary?: string;
  verification_status: VerificationStatus;
  verification_notes: string | null;
  rejection_reason?: string | null;
  resubmitted_at?: string | null;
  profile_completed?: boolean;
  verified_by: string | null;
  verified_at: string | null;
  rating_avg: number;
  review_count: number;
  total_students: number;
  total_sessions: number;
  commission_rate: number;
  payout_account_json: Record<string, unknown>;
  languages: string[];
  is_featured: boolean;
  created_at: string;
  updated_at: string;
  profiles?: Profile;
}

export interface Subject {
  id: string;
  name: string;
  slug: string;
  category: string;
  description: string;
  icon_name: string;
  is_active: boolean;
  display_order: number;
}

export interface TeacherSubject {
  id: string;
  teacher_id: string;
  subject_id: string;
  hourly_rate: number;
  proficiency_level: "beginner" | "intermediate" | "advanced" | "all_levels";
  description: string;
  is_active: boolean;
  subjects?: Subject;
}

export interface Qualification {
  id: string;
  teacher_id: string;
  title: string;
  institution: string;
  field_of_study: string;
  year_obtained: number | null;
  document_path: string | null;
  verification_status: "pending" | "approved" | "rejected";
  reviewer_notes: string | null;
  created_at: string;
}

export interface AvailabilitySlot {
  id: string;
  teacher_id: string;
  day_of_week: number | null;
  specific_date: string | null;
  start_time: string;
  end_time: string;
  timezone: string;
  is_recurring: boolean;
  is_blocked: boolean;
  slot_duration_minutes: number;
  is_group_session?: boolean;
  group_capacity?: number;
}

export interface BookingEvent {
  id: string;
  booking_id: string;
  actor_id: string | null;
  actor_role: string;
  event_type: string;
  from_status: string | null;
  to_status: string | null;
  note: string;
  metadata?: Record<string, unknown>;
  created_at: string;
}

export interface Booking {
  id: string;
  booking_ref?: string;
  student_id: string;
  teacher_id: string;
  subject_id: string;
  teacher_subject_id: string | null;
  start_at: string;
  end_at: string;
  duration_minutes: number;
  status: BookingStatus;
  hourly_rate: number;
  total_amount: number;
  platform_fee: number;
  teacher_net_amount: number;
  currency: string;
  student_notes: string;
  teacher_notes: string;
  cancellation_reason: string | null;
  cancellation_policy_applied?: string | null;
  refund_amount?: number;
  cancelled_at?: string | null;
  meeting_room_id: string | null;
  group_session_id?: string | null;
  group_capacity?: number | null;
  created_at: string;
  subjects?: Subject;
  student?: Profile;
  teacher?: Profile;
  booking_events?: BookingEvent[];
}

export interface Payment {
  id: string;
  booking_id: string;
  student_id: string;
  teacher_id: string;
  amount: number;
  platform_fee: number;
  teacher_payout: number;
  currency: string;
  provider: "razorpay" | "stripe" | "sandbox";
  payment_method?: string;
  provider_order_id?: string | null;
  provider_payment_id: string | null;
  idempotency_key?: string | null;
  receipt_number?: string | null;
  verified_via?: string;
  failure_reason?: string | null;
  status: "pending" | "paid" | "failed" | "refunded" | "partially_refunded";
  paid_at: string | null;
  created_at: string;
  bookings?: Booking | null;
}

export interface SubscriptionPlan {
  id: string;
  slug: "free" | "plus" | "premium";
  name: string;
  description: string;
  monthly_price_usd: number;
  monthly_price_inr: number;
  discount_percent: number;
  priority_booking: boolean;
  benefits: string[];
  is_active: boolean;
}

export interface UserSubscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: "active" | "cancelled" | "past_due" | "expired";
  provider: "free" | "razorpay" | "stripe" | "sandbox";
  provider_subscription_id: string | null;
  currency: string;
  amount_paid: number;
  current_period_start: string;
  current_period_end: string;
  subscription_plans?: SubscriptionPlan | null;
}

export interface TransactionLog {
  id: string;
  payment_id: string | null;
  booking_id: string | null;
  subscription_id: string | null;
  user_id: string | null;
  event_type: string;
  provider: string;
  payment_method: string | null;
  amount: number;
  currency: string;
  status: string;
  idempotency_key: string | null;
  provider_reference: string | null;
  created_at: string;
}

export interface PayoutRecord {
  id: string;
  teacher_id: string;
  amount: number;
  currency: string;
  status: "pending" | "processing" | "paid" | "failed";
  period_start: string;
  period_end: string;
  reference_code: string | null;
  paid_at: string | null;
  created_at: string;
}

export interface Conversation {
  id: string;
  student_id: string;
  teacher_id: string;
  booking_id?: string | null;
  chat_locked?: boolean;
  chat_lock_reason?: string | null;
  last_message_at: string;
  last_message_preview: string;
  student?: Profile;
  teacher?: Profile;
  bookings?: {
    id: string;
    booking_ref?: string;
    status: BookingStatus;
    start_at: string;
    subjects?: Subject;
  } | null;
}

export interface Message {
  id: string;
  conversation_id: string;
  sender_id: string;
  sender_role?: UserRole;
  content: string;
  message_type: "text" | "file" | "image" | "booking_event";
  attachment_path: string | null;
  attachment_name: string | null;
  is_read: boolean;
  read_at?: string | null;
  created_at: string;
}

export interface OnlineClass {
  id: string;
  booking_id: string;
  teacher_id: string;
  student_id: string;
  subject_id: string;
  title: string;
  meeting_provider: "jitsi" | "webrtc" | "custom";
  meeting_url: string;
  room_code: string;
  group_session_id?: string | null;
  scheduled_start: string;
  scheduled_end: string;
  actual_start?: string | null;
  actual_end?: string | null;
  status: "scheduled" | "live" | "ended" | "cancelled";
  session_summary: string;
  student?: Profile;
  teacher?: Profile;
  subjects?: Subject;
  bookings?: {
    booking_ref?: string;
    status?: BookingStatus;
  } | null;
}

export interface LearningMaterial {
  id: string;
  teacher_id: string;
  subject_id: string;
  booking_id: string | null;
  title: string;
  description: string;
  file_path: string;
  file_name: string;
  file_type: string;
  file_size_bytes: number;
  visibility: "enrolled_students" | "public" | "private";
  download_count: number;
  created_at: string;
  subjects?: Subject;
}

export interface Assignment {
  id: string;
  teacher_id: string;
  student_id: string | null;
  subject_id: string;
  title: string;
  instructions: string;
  due_at: string;
  max_score: number;
  status: "draft" | "published" | "archived";
  subjects?: Subject;
}

export interface Submission {
  id: string;
  assignment_id: string;
  student_id: string;
  content: string;
  attachment_path: string | null;
  attachment_name: string | null;
  status: "submitted" | "graded" | "returned";
  score: number | null;
  feedback: string;
  submitted_at: string;
}

export interface Review {
  id: string;
  booking_id: string;
  student_id: string;
  teacher_id: string;
  rating: number;
  comment: string;
  is_moderated: boolean;
  is_hidden: boolean;
  created_at: string;
  student?: Profile;
  teacher?: Profile;
}

export interface NotificationItem {
  id: string;
  user_id: string;
  title: string;
  body: string;
  type: string;
  action_url: string | null;
  is_read: boolean;
  created_at: string;
}

export interface AttendanceRecord {
  id: string;
  class_id: string;
  student_id: string;
  teacher_id: string;
  status: "present" | "late" | "absent" | "excused";
  joined_at: string | null;
  left_at: string | null;
  duration_minutes: number;
  notes: string;
  created_at: string;
}

export interface Complaint {
  id: string;
  reporter_id: string;
  reported_user_id: string | null;
  booking_id: string | null;
  category: string;
  subject: string;
  description: string;
  status: "open" | "investigating" | "resolved" | "dismissed";
  resolution_notes: string | null;
  created_at: string;
  reporter?: Profile;
  reported_user?: Profile | null;
}

export interface TeacherVerificationHistory {
  id: string;
  teacher_id: string;
  admin_id: string | null;
  decision: "approved" | "rejected" | "documents_requested" | "under_review";
  notes: string;
  requested_documents: string[];
  created_at: string;
}

export interface AuditLog {
  id: string;
  actor_id: string | null;
  actor_role: string | null;
  action: string;
  entity_type: string;
  entity_id: string | null;
  new_data: Record<string, unknown> | null;
  created_at: string;
}

export interface AiChatMessage {
  id: string;
  user_id: string;
  role: "user" | "assistant";
  mode: "assistant" | "recommend" | "study_plan" | "post_class";
  content: string;
  metadata: Record<string, unknown>;
  is_saved: boolean;
  created_at: string;
}

export interface AiStudyMilestone {
  id: string;
  weekLabel: string;
  title: string;
  description: string;
  tasks: string[];
  completed: boolean;
}

export interface AiStudyPlan {
  id: string;
  user_id: string;
  subject: string;
  academic_level: string;
  learning_objective: string;
  target_date: string;
  hours_per_week: number;
  plan_items: AiStudyMilestone[];
  provider_source: string;
  created_at: string;
  updated_at: string;
}

export interface AiLearningObjective {
  id: string;
  user_id: string;
  booking_id: string | null;
  class_id: string | null;
  title: string;
  source: "teacher_notes" | "learning_material" | "ai_extracted" | "custom";
  is_completed: boolean;
  completed_at: string | null;
  created_at: string;
}
