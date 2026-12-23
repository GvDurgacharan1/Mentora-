# MENTORA Screens, Routes & Cross-Platform Parity

## 1. Web Application Routes (`web/src/app`)

### Public Routes
| Page | Route | Purpose |
| :--- | :--- | :--- |
| Home | `/` | Hero, featured verified teachers, subjects, testimonials, CTA |
| Onboarding Tour | `/onboarding` | 4-slide interactive platform tour introducing MENTORA for students & educators |
| Explore Teachers | `/teachers` | Filterable catalog (subject, rating, price, language, availability) & filter-reset empty state |
| Teacher Profile | `/teachers/[id]` | Bio, qualifications, subjects, rates, availability calendar, reviews, book button & cancellation policy preview |
| Subjects | `/subjects` | Categorized academic subjects directory |
| How It Works | `/how-it-works` | Step-by-step guide for students and teachers |
| Help Centre | `/help-centre` | Searchable FAQ portal covering booking, payments, verification, live classes & support routing |
| About | `/about` | Mission, academic standards, verification process |
| Contact | `/contact` | Support inquiry form & contact details |
| Privacy Policy | `/privacy-policy` | Data handling, Firebase security, student/teacher privacy commitments |
| Terms & Conditions | `/terms` | Platform rules, academic conduct & marketplace terms |
| Cancellation Policy | `/cancellation-policy` | Tiered refund schedule (`>=24h` 100%, `2-24h` 50%, `<2h` 0%, teacher cancellation 100%) |
| Account Suspended | `/account-suspended` | Clear restriction explanation, status guidance & support escalation route |
| Login | `/login` | Email/password, Google OAuth, forgot password link |
| Register Selector | `/register` | Entry point separating Student vs Teacher registration |
| Student Register | `/register/student` | Dedicated student sign-up |
| Teacher Register | `/register/teacher` | Dedicated teacher sign-up |
| Forgot Password | `/forgot-password` | Request password reset email |
| Reset Password | `/reset-password` | Update password via recovery token |

### Student Portal (`/student/*`)
| Screen | Route |
| :--- | :--- |
| Dashboard | `/student/dashboard` |
| Find Teachers | `/student/find-teachers` |
| Subjects | `/student/subjects` |
| My Bookings | `/student/bookings` |
| Session Checkout & Outcome | `/student/checkout/[bookingId]` |
| My Classes | `/student/classes` |
| Live Classroom | `/student/classes/[id]` |
| Messages | `/student/messages` |
| Calendar | `/student/calendar` |
| Learning Progress | `/student/progress` |
| Favorites | `/student/favorites` |
| Payments | `/student/payments` |
| Reviews | `/student/reviews` |
| Notifications | `/student/notifications` |
| Profile | `/student/profile` |
| Settings | `/student/settings` |
| Support | `/student/support` |

### Teacher Portal (`/teacher/*`)
| Screen | Route |
| :--- | :--- |
| Dashboard | `/teacher/dashboard` |
| My Profile | `/teacher/profile` |
| My Subjects | `/teacher/subjects` |
| Availability | `/teacher/availability` |
| Booking Requests | `/teacher/requests` |
| Schedule | `/teacher/schedule` |
| My Students | `/teacher/students` |
| My Classes | `/teacher/classes` |
| Live Classroom | `/teacher/classes/[id]` |
| Messages | `/teacher/messages` |
| Learning Materials | `/teacher/materials` |
| Assignments | `/teacher/assignments` |
| Earnings | `/teacher/earnings` |
| Reviews | `/teacher/reviews` |
| Notifications | `/teacher/notifications` |
| Settings | `/teacher/settings` |
| Support | `/teacher/support` |

### Admin Portal (`/admin/*`)
| Screen | Route |
| :--- | :--- |
| Admin Login | Shared `/login` (role-checked sign-in; no self-register; legacy `/admin/login` redirects here) |
| Dashboard | `/admin/dashboard` |
| User Management | `/admin/users` |
| Student Management | `/admin/students` |
| Teacher Management | `/admin/teachers` |
| Teacher Verification | `/admin/verification` |
| Subjects | `/admin/subjects` |
| Bookings | `/admin/bookings` |
| Classes | `/admin/classes` |
| Payments | `/admin/payments` |
| Commissions | `/admin/commissions` |
| Reviews | `/admin/reviews` |
| Complaints | `/admin/complaints` |
| Notifications | `/admin/notifications` |
| Reports | `/admin/reports` |
| Content Management | `/admin/content` |
| Settings | `/admin/settings` |
| Audit Logs | `/admin/audit-logs` |

## 2. Mobile App Screens (Expo Go `mobile/` & Kotlin Jetpack Compose `android/`)

Both mobile implementations share identical role-based navigation and parity with Web, plus global offline recovery (`Internet Disconnected` banner), `Account Suspended` screen, `Onboarding` tour, and an interactive Legal & Help viewer (`Help Centre`, `Privacy Policy`, `Terms & Conditions`, `Cancellation Policy`):

- **Auth & Global State Stack:** Onboarding Intro Carousel (`/(auth)/onboarding`, `OnboardingScreen`), Login, Student Register, Teacher Register, Forgot Password, `Account Suspended` (`/(auth)/account-suspended`, `AccountSuspendedScreen`), global `NetworkOfflineBanner` / `InternetDisconnectedBanner`.
- **Student Bottom Tabs + Stack:**
  1. `Home` (Dashboard, Progress, Upcoming Classes)
  2. `Explore` (Teachers, Filters + `No teachers found` reset state, Teacher Profile, Book Session + Native Date/Time Picker + Checkout + explicit `Booking Successful` & `Payment Failed` retry/recovery views, Subjects, Favorites)
  3. `Schedule` (My Bookings + `Booking Cancelled` refund/policy notice, Calendar, `No upcoming classes` CTA, Classroom Launcher, Assignments & Materials)
  4. `Messages` (Real-time Student-Teacher Chat + `No messages yet` empty state + File Attachments)
  5. `Profile` (Payments, Reviews, Notifications, Learning Progress, Settings, Legal & Help Modal, Support)
- **Teacher Bottom Tabs + Stack:**
  1. `Home` (Teacher Dashboard, 3-step `Pending Verification` progress tracker & `Rejected` action card, Pending Requests)
  2. `Requests` (Booking Requests Accept/Reject, Schedule, Availability Manager, My Students)
  3. `Classes` (My Classes, Attendance Marking, Learning Materials Upload via Native Picker, Assignments & Grading)
  4. `Messages` (Real-time Chat + Attachments)
  5. `Profile` (My Profile, Qualifications Upload via Native Camera/Picker, My Subjects & Rates, Earnings, Reviews, Notifications, Settings, Support)
- **Admin Bottom Tabs + Stack:**
  1. `Overview` (Platform Analytics, Reports)
  2. `Users` (User/Student/Teacher Management, Teacher Verification Queue)
  3. `Operations` (Subjects CRUD, Bookings, Classes, Payments, Commissions & Refunds)
  4. `Moderation` (Complaints, Review Moderation, Announcements/Content)
  5. `System` (Settings, Notifications, Audit Logs)
