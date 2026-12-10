package com.mentora.app.ui

import android.Manifest
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.Logout
import androidx.compose.material.icons.rounded.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.mentora.app.MentoraApp
import com.mentora.app.data.model.UserRole
import com.mentora.app.ui.components.BannerAlert
import com.mentora.app.ui.components.LoadingStateCard
import com.mentora.app.ui.components.MentoraLogoHeader
import com.mentora.app.ui.components.StatusPill
import com.mentora.app.ui.screens.*
import com.mentora.app.ui.theme.MentoraTheme
import kotlinx.coroutines.launch

data class NavTab(val id: String, val label: String, val icon: ImageVector)

class MainActivity : ComponentActivity() {
    private val notifPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            notifPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        val app = application as MentoraApp
        val viewModel = MentoraViewModel(app.firebaseRepo, app.sessionManager)
        viewModel.attachAppContext(applicationContext)

        setContent {
            val systemDark = isSystemInDarkTheme()
            val darkTheme = viewModel.darkModeOverride ?: systemDark
            MentoraTheme(darkTheme = darkTheme) {
                MentoraRoot(viewModel, isDark = darkTheme)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun MentoraRoot(vm: MentoraViewModel, isDark: Boolean) {
    if (vm.suspendedAccountEmail != null) {
        Scaffold { innerPadding ->
            Column(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
                if (!vm.isNetworkConnected) {
                    InternetDisconnectedBanner(onRetry = vm::recheckConnectivity)
                }
                AccountSuspendedScreen(
                    email = vm.suspendedAccountEmail,
                    onBackToLogin = vm::dismissSuspendedScreen
                )
            }
        }
        return
    }

    val profile = vm.currentProfile
    if (profile == null) {
        Scaffold { innerPadding ->
            Column(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
                if (!vm.isNetworkConnected) {
                    InternetDisconnectedBanner(onRetry = vm::recheckConnectivity)
                }
                if (!vm.onboardingCompleted) {
                    OnboardingScreen(vm)
                } else {
                    AuthScreen(vm)
                }
            }
        }
        return
    }

    if (profile.status == "suspended") {
        Scaffold { innerPadding ->
            Box(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
                AccountSuspendedScreen(
                    email = profile.email,
                    onBackToLogin = vm::signOut
                )
            }
        }
        return
    }

    val primaryTabs = remember(profile.role) {
        when (profile.role) {
            UserRole.STUDENT -> listOf(
                NavTab("home", "Home", Icons.Rounded.Home),
                NavTab("explore", "Explore", Icons.Rounded.Explore),
                NavTab("schedule", "Classes", Icons.Rounded.CalendarMonth),
                NavTab("messages", "Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Profile", Icons.Rounded.Person)
            )
            UserRole.TEACHER -> listOf(
                NavTab("home", "Home", Icons.Rounded.Dashboard),
                NavTab("ops", "Setup", Icons.Rounded.Tune),
                NavTab("classes", "Classes", Icons.Rounded.VideoCameraFront),
                NavTab("messages", "Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Profile", Icons.Rounded.Person)
            )
            UserRole.ADMIN -> listOf(
                NavTab("overview", "Overview", Icons.Rounded.Analytics),
                NavTab("users", "Verify", Icons.Rounded.VerifiedUser),
                NavTab("ops", "Manage", Icons.Rounded.AdminPanelSettings),
                NavTab("messages", "Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Settings", Icons.Rounded.Settings)
            )
        }
    }

    val drawerExtras = remember(profile.role) {
        when (profile.role) {
            UserRole.STUDENT -> listOf(
                NavTab("home", "Dashboard Summary", Icons.Rounded.Home),
                NavTab("explore", "Find Teachers & Subjects", Icons.Rounded.Search),
                NavTab("schedule", "Bookings, Classes & Materials", Icons.Rounded.CalendarMonth),
                NavTab("ai", "MENTORA AI Assistant", Icons.Rounded.AutoAwesome),
                NavTab("messages", "Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Payments, Notifications & Support", Icons.Rounded.Notifications)
            )
            UserRole.TEACHER -> listOf(
                NavTab("home", "Dashboard Summary", Icons.Rounded.Dashboard),
                NavTab("ops", "Availability, Subjects & Verify", Icons.Rounded.Tune),
                NavTab("classes", "Classes, Materials & Tasks", Icons.Rounded.VideoCameraFront),
                NavTab("messages", "Student Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Earnings, Notifications & Support", Icons.Rounded.AccountBalanceWallet)
            )
            UserRole.ADMIN -> listOf(
                NavTab("overview", "Analytics & Audit Logs", Icons.Rounded.Analytics),
                NavTab("users", "Users & Teacher Verification", Icons.Rounded.VerifiedUser),
                NavTab("ops", "Subjects & Complaints", Icons.Rounded.AdminPanelSettings),
                NavTab("messages", "Messages", Icons.AutoMirrored.Rounded.Chat),
                NavTab("profile", "Notifications & Settings", Icons.Rounded.Settings)
            )
        }
    }

    var selectedTab by remember(profile.role) { mutableStateOf(primaryTabs.first().id) }
    val drawerState = rememberDrawerState(initialValue = DrawerValue.Closed)
    val scope = rememberCoroutineScope()
    val unreadNotifs = vm.notifications.count { !it.isRead }

    ModalNavigationDrawer(
        drawerState = drawerState,
        drawerContent = {
            ModalDrawerSheet(modifier = Modifier.width(300.dp)) {
                Column(
                    modifier = Modifier
                        .fillMaxHeight()
                        .padding(16.dp),
                    verticalArrangement = Arrangement.SpaceBetween
                ) {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        MentoraLogoHeader()
                        ElevatedCard(
                            shape = RoundedCornerShape(16.dp),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    profile.fullName.ifBlank { profile.email },
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.Bold
                                )
                                Text(profile.email, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Spacer(Modifier.height(4.dp))
                                StatusPill(profile.role.name.lowercase())
                            }
                        }
                        HorizontalDivider()
                        drawerExtras.forEach { item ->
                            NavigationDrawerItem(
                                label = { Text(item.label) },
                                selected = selectedTab == item.id,
                                onClick = {
                                    selectedTab = item.id
                                    scope.launch { drawerState.close() }
                                },
                                icon = { Icon(item.icon, contentDescription = null) },
                                shape = RoundedCornerShape(12.dp)
                            )
                        }
                    }

                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        NavigationDrawerItem(
                            label = { Text(if (isDark) "Switch to Light Mode" else "Switch to Dark Mode") },
                            selected = false,
                            onClick = { vm.toggleDarkMode(!isDark) },
                            icon = { Icon(if (isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode, null) },
                            shape = RoundedCornerShape(12.dp)
                        )
                        NavigationDrawerItem(
                            label = { Text("Sign Out", color = MaterialTheme.colorScheme.error) },
                            selected = false,
                            onClick = {
                                scope.launch { drawerState.close() }
                                vm.signOut()
                            },
                            icon = { Icon(Icons.AutoMirrored.Rounded.Logout, null, tint = MaterialTheme.colorScheme.error) },
                            shape = RoundedCornerShape(12.dp)
                        )
                    }
                }
            }
        }
    ) {
        Scaffold(
            topBar = {
                TopAppBar(
                    navigationIcon = {
                        IconButton(onClick = { scope.launch { drawerState.open() } }) {
                            Icon(Icons.Rounded.Menu, contentDescription = "Open navigation drawer")
                        }
                    },
                    title = { MentoraLogoHeader() },
                    actions = {
                        IconButton(onClick = { selectedTab = "profile" }) {
                            BadgedBox(
                                badge = {
                                    if (unreadNotifs > 0) {
                                        Badge { Text(unreadNotifs.toString()) }
                                    }
                                }
                            ) {
                                Icon(Icons.Rounded.Notifications, contentDescription = "Notifications")
                            }
                        }
                        IconButton(onClick = { vm.toggleDarkMode(!isDark) }) {
                            Icon(if (isDark) Icons.Rounded.LightMode else Icons.Rounded.DarkMode, "Toggle theme")
                        }
                        IconButton(onClick = vm::refreshWorkspace) {
                            Icon(Icons.Rounded.Refresh, "Refresh")
                        }
                    }
                )
            },
            bottomBar = {
                NavigationBar {
                    primaryTabs.forEach { tab ->
                        NavigationBarItem(
                            selected = selectedTab == tab.id,
                            onClick = { selectedTab = tab.id },
                            icon = { Icon(tab.icon, contentDescription = tab.label) },
                            label = { Text(tab.label) }
                        )
                    }
                }
            }
        ) { innerPadding ->
            Column(modifier = Modifier.padding(innerPadding).fillMaxSize()) {
                if (!vm.isNetworkConnected) {
                    InternetDisconnectedBanner(onRetry = vm::recheckConnectivity)
                }
                vm.errorMessage?.let {
                    BannerAlert(it, isError = true, onDismiss = vm::clearBanners, onRetry = vm::refreshWorkspace)
                }
                vm.successMessage?.let { BannerAlert(it, isError = false, onDismiss = vm::clearBanners) }
                BookingOutcomeDialogs(vm = vm, onGoSchedule = { selectedTab = "schedule" })
                if (vm.isLoading) {
                    LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                    Box(modifier = Modifier.padding(16.dp)) {
                        LoadingStateCard("Syncing latest sessions & updates...")
                    }
                }
                AnimatedContent(
                    targetState = selectedTab,
                    modifier = Modifier.weight(1f),
                    transitionSpec = {
                        (fadeIn(tween(220)) + slideInHorizontally(tween(220)) { it / 10 }) togetherWith
                            (fadeOut(tween(180)) + slideOutHorizontally(tween(180)) { -it / 10 })
                    },
                    label = "mentora_tab_transition"
                ) { tabId ->
                    when (profile.role) {
                        UserRole.STUDENT -> when (tabId) {
                            "home" -> StudentDashboardTab(
                                vm,
                                onGoExplore = { selectedTab = "explore" },
                                onGoSchedule = { selectedTab = "schedule" },
                                onGoAi = { selectedTab = "ai" }
                            )
                            "explore" -> StudentExploreTab(vm)
                            "schedule" -> StudentScheduleTab(vm)
                            "ai" -> StudentAiTab(vm, onGoExplore = { selectedTab = "explore" })
                            "messages" -> MessagesTab(vm)
                            else -> ProfileAndSettingsTab(vm)
                        }
                        UserRole.TEACHER -> when (tabId) {
                            "home" -> TeacherDashboardTab(vm)
                            "ops" -> TeacherOperationsTab(vm)
                            "classes" -> TeacherClassesTab(vm)
                            "messages" -> MessagesTab(vm)
                            else -> ProfileAndSettingsTab(vm)
                        }
                        UserRole.ADMIN -> when (tabId) {
                            "overview" -> AdminOverviewTab(vm)
                            "users" -> AdminUsersTab(vm)
                            "ops" -> AdminOperationsTab(vm)
                            "messages" -> MessagesTab(vm)
                            else -> ProfileAndSettingsTab(vm)
                        }
                    }
                }
            }
        }
    }
}
