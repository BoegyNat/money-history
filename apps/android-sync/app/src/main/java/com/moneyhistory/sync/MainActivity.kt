package com.moneyhistory.sync

import android.Manifest
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val sharedUris = extractSharedImageUris(intent)
        val store = SyncStore(this)

        setContent {
            MaterialTheme(
                colorScheme = lightColorScheme(
                    primary = Color(0xFF059669),
                    onPrimary = Color.White,
                    background = Color(0xFFF5F6F8),
                    surface = Color.White,
                )
            ) {
                Surface(modifier = Modifier.fillMaxSize()) {
                    SyncHomeScreen(
                        store = store,
                        initialSharedUris = sharedUris,
                        onScheduleWorker = { enabled ->
                            SlipSyncWorker.schedule(this, enabled)
                        },
                        onUploadShared = { cfg, uris ->
                            var ok = 0
                            var dup = 0
                            var err = 0
                            uris.forEachIndexed { idx, uri ->
                                val res = SlipUploader.uploadSlipUri(
                                    this,
                                    cfg,
                                    uri,
                                    "shared_slip_${System.currentTimeMillis()}_$idx.jpg"
                                )
                                when (res.status) {
                                    "QUEUED" -> {
                                        ok++
                                        store.appendLog("✓ ${res.message}")
                                    }
                                    "DUPLICATE" -> {
                                        dup++
                                        store.appendLog("• ${res.message}")
                                    }
                                    else -> {
                                        err++
                                        store.appendLog("✗ ${res.message}")
                                    }
                                }
                            }
                            Triple(ok, dup, err)
                        },
                        onScanNow = {
                            SlipUploader.scanAndUploadNewSlips(this)
                        }
                    )
                }
            }
        }
    }

    private fun extractSharedImageUris(intent: Intent?): List<Uri> {
        if (intent == null) return emptyList()
        return when (intent.action) {
            Intent.ACTION_SEND -> {
                @Suppress("DEPRECATION")
                val uri = intent.getParcelableExtra<Uri>(Intent.EXTRA_STREAM)
                listOfNotNull(uri)
            }
            Intent.ACTION_SEND_MULTIPLE -> {
                @Suppress("DEPRECATION")
                intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM) ?: emptyList()
            }
            else -> emptyList()
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SyncHomeScreen(
    store: SyncStore,
    initialSharedUris: List<Uri>,
    onScheduleWorker: (Boolean) -> Unit,
    onUploadShared: suspend (SyncConfig, List<Uri>) -> Triple<Int, Int, Int>,
    onScanNow: suspend () -> Triple<Int, Int, Int>,
) {
    val scope = rememberCoroutineScope()
    var cfg by remember { mutableStateOf(store.loadConfig()) }
    var logs by remember { mutableStateOf(store.getLogs()) }
    var statusBanner by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }

    val permissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { _ ->
        statusBanner = "อัปเดตสิทธิ์การเข้าถึงรูปภาพแล้ว"
    }

    // Auto-upload if opened via Android Share Sheet
    LaunchedEffect(initialSharedUris) {
        if (initialSharedUris.isNotEmpty()) {
            busy = true
            statusBanner = "กำลังส่งสลิปที่แชร์มา ${initialSharedUris.size} ใบ..."
            val (ok, dup, err) = withContext(Dispatchers.IO) {
                onUploadShared(cfg, initialSharedUris)
            }
            logs = store.getLogs()
            statusBanner = "ส่งสลิปเสร็จแล้ว: ใหม่ $ok · ซ้ำ $dup · ผิดพลาด $err"
            busy = false
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        "Money History Sync",
                        fontWeight = FontWeight.Bold
                    )
                }
            )
        }
    ) { padding ->
        Column(
            modifier = Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            if (statusBanner != null) {
                Card(
                    colors = CardDefaults.cardColors(containerColor = Color(0xFFECFDF5))
                ) {
                    Text(
                        text = statusBanner!!,
                        modifier = Modifier.padding(14.dp),
                        color = Color(0xFF065F46),
                        style = MaterialTheme.typography.bodyMedium
                    )
                }
            }

            // Server Connection Card
            Card {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Text(
                        "1. การเชื่อมต่อ Money History",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    OutlinedTextField(
                        value = cfg.apiUrl,
                        onValueChange = { raw ->
                            // Allow pasting full QR JSON payload directly
                            if (raw.trim().startsWith("{")) {
                                try {
                                    val j = JSONObject(raw)
                                    cfg = cfg.copy(
                                        apiUrl = j.optString("apiUrl", cfg.apiUrl),
                                        apiToken = j.optString("token", cfg.apiToken)
                                    )
                                    return@OutlinedTextField
                                } catch (_: Exception) {}
                            }
                            cfg = cfg.copy(apiUrl = raw)
                        },
                        label = { Text("Server URL (เช่น https://your-app.vercel.app)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = cfg.apiToken,
                        onValueChange = { cfg = cfg.copy(apiToken = it) },
                        label = { Text("Personal API Token (mh_...)") },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            }

            // Watched Folders Card
            Card {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(4.dp)
                ) {
                    Text(
                        "2. โฟลเดอร์สลิปที่ให้สแกนอัตโนมัติ",
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold
                    )
                    FolderSwitch("SCB EASY", cfg.watchScb) { cfg = cfg.copy(watchScb = it) }
                    FolderSwitch("K PLUS (กสิกร)", cfg.watchKbank) { cfg = cfg.copy(watchKbank = it) }
                    FolderSwitch("Dime!", cfg.watchDime) { cfg = cfg.copy(watchDime = it) }
                    FolderSwitch("เป๋าตัง (PaoTang)", cfg.watchPaoTang) { cfg = cfg.copy(watchPaoTang = it) }
                    FolderSwitch("Screenshots (ภาพหน้าจอ)", cfg.watchScreenshots) { cfg = cfg.copy(watchScreenshots = it) }
                    HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                    FolderSwitch("สแกนเบื้องหลังอัตโนมัติทุก 15 นาที", cfg.autoSyncEnabled) {
                        cfg = cfg.copy(autoSyncEnabled = it)
                    }
                }
            }

            // Actions
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                OutlinedButton(
                    onClick = {
                        val perms = mutableListOf<String>()
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            perms.add(Manifest.permission.READ_MEDIA_IMAGES)
                            perms.add(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            perms.add(Manifest.permission.READ_EXTERNAL_STORAGE)
                        }
                        permissionLauncher.launch(perms.toTypedArray())
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("ขอสิทธิ์อ่านรูป")
                }

                Button(
                    onClick = {
                        store.saveConfig(cfg)
                        onScheduleWorker(cfg.autoSyncEnabled)
                        statusBanner = "บันทึกการตั้งค่าแล้ว"
                    },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("บันทึกตั้งค่า")
                }
            }

            Button(
                enabled = !busy,
                onClick = {
                    store.saveConfig(cfg)
                    onScheduleWorker(cfg.autoSyncEnabled)
                    scope.launch {
                        busy = true
                        statusBanner = "กำลังสแกนโฟลเดอร์สลิปใหม่..."
                        val (ok, dup, err) = withContext(Dispatchers.IO) { onScanNow() }
                        logs = store.getLogs()
                        statusBanner = "สแกนเสร็จแล้ว: ใหม่ $ok · ซ้ำข้าม $dup · ผิดพลาด $err"
                        busy = false
                    }
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(50.dp)
            ) {
                Text(if (busy) "กำลังส่งสลิป..." else "สแกนและส่งสลิปใหม่เดี๋ยวนี้")
            }

            // Recent Sync Log
            Card {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        "ประวัติการส่งสลิปล่าสุด",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.Bold
                    )
                    if (logs.isEmpty()) {
                        Text(
                            "ยังไม่มีประวัติการส่งสลิป",
                            style = MaterialTheme.typography.bodySmall,
                            color = Color.Gray
                        )
                    } else {
                        logs.take(12).forEach { line ->
                            Text(line, style = MaterialTheme.typography.bodySmall)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun FolderSwitch(
    label: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween
    ) {
        Text(label, style = MaterialTheme.typography.bodyMedium)
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
