package expo.modules.gt7udp

import android.content.Context
import android.net.wifi.WifiManager
import android.os.Build
import android.os.Bundle
import android.util.Base64
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.SocketTimeoutException
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class Gt7UdpModule : Module() {
  @Volatile private var running: Boolean = false
  @Volatile private var socket: DatagramSocket? = null
  @Volatile private var configuredAddress: InetAddress? = null
  @Volatile private var autoDiscoveredAddress: InetAddress? = null
  @Volatile private var broadcastAddress: InetAddress? = null
  @Volatile private var lastPacketAtMs: Long = 0L
  @Volatile private var packetsReceived: Long = 0L

  private var workerThread: Thread? = null
  private var heartbeatExecutor: ScheduledExecutorService? = null
  private var wifiLock: WifiManager.WifiLock? = null
  private var multicastLock: WifiManager.MulticastLock? = null
  private var hbStep: Int = 0

  override fun definition() = ModuleDefinition {
    Name("Gt7Udp")

    Events(PACKET_EVENT, STATUS_EVENT)

    AsyncFunction("start") { psIp: String ->
      startInternal(psIp)
    }

    AsyncFunction("setPsIp") { psIp: String ->
      updateTargetIp(psIp)
      sendHeartbeatSafe()
    }

    AsyncFunction("stop") {
      stopInternal()
    }

    Function("isRunning") {
      running
    }

    OnDestroy {
      stopInternal()
    }
  }

  @Synchronized
  private fun startInternal(psIp: String) {
    stopInternal()

    acquireWifiLocks()
    try {
      broadcastAddress = InetAddress.getByName("255.255.255.255")
    } catch (_: Throwable) {
      broadcastAddress = null
    }

    updateTargetIp(psIp)

    val sock = DatagramSocket(null).apply {
      reuseAddress = true
      broadcast = true
      receiveBufferSize = 65536
      soTimeout = 1000
      bind(InetSocketAddress(GT7_RECV_PORT))
    }

    socket = sock
    running = true
    packetsReceived = 0L
    lastPacketAtMs = 0L

    emitStatus("listening", null)

    workerThread = Thread({
      val recvBuf = ByteArray(512)
      while (running) {
        try {
          val packet = DatagramPacket(recvBuf, recvBuf.size)
          sock.receive(packet)
          val len = packet.length
          if (len >= 296) {
            val now = System.currentTimeMillis()
            lastPacketAtMs = now
            val count = ++packetsReceived

            if (configuredAddress == null && packet.address != null) {
              autoDiscoveredAddress = packet.address
            }

            val b64 = Base64.encodeToString(recvBuf, 0, len, Base64.NO_WRAP)
            sendEvent(
              PACKET_EVENT,
              Bundle().apply {
                putString("b64", b64)
                putInt("byteLength", len)
                putDouble("timestamp", now.toDouble())
                putBoolean("autoDiscovered", configuredAddress == null && autoDiscoveredAddress != null)
              }
            )

            if (count % 100L == 0L) {
              heartbeatExecutor?.execute { sendHeartbeatSafe() }
            }
          }
        } catch (_: SocketTimeoutException) {
          // Expected every 1s when idle so thread checks `running` flag cleanly
        } catch (err: Throwable) {
          if (running) {
            emitStatus("error", err.message ?: "UDP receive error")
          }
          break
        }
      }
    }, "GT7-UDP-Receiver").apply {
      isDaemon = true
      priority = Thread.MAX_PRIORITY
      start()
    }

    heartbeatExecutor = Executors.newSingleThreadScheduledExecutor { r ->
      Thread(r, "GT7-UDP-Heartbeat").apply { isDaemon = true }
    }.also { exec ->
      exec.scheduleAtFixedRate(
        { sendHeartbeatSafe() },
        0L,
        4000L,
        TimeUnit.MILLISECONDS
      )
    }
  }

  private fun updateTargetIp(psIp: String) {
    val clean = psIp.trim()
    if (clean.isEmpty()) {
      configuredAddress = null
      return
    }
    try {
      configuredAddress = InetAddress.getByName(clean)
      autoDiscoveredAddress = null
    } catch (err: Throwable) {
      configuredAddress = null
      emitStatus("invalid_ip", err.message ?: "Invalid PlayStation IP")
    }
  }

  private fun sendHeartbeatSafe() {
    val sock = socket ?: return
    if (!running || sock.isClosed) return

    val target = configuredAddress ?: autoDiscoveredAddress ?: broadcastAddress ?: return
    val now = System.currentTimeMillis()
    val activelyReceiving = (now - lastPacketAtMs) in 1..4999

    val hbChar: Byte = if (activelyReceiving) {
      0x7E.toByte() // '~' (344-byte extended 3D packet)
    } else {
      val cycle = HEARTBEAT_CYCLE[hbStep % HEARTBEAT_CYCLE.size]
      hbStep = (hbStep + 1) % 1000
      cycle
    }

    try {
      val payload = byteArrayOf(hbChar)
      val pkt = DatagramPacket(payload, payload.size, target, GT7_SEND_PORT)
      sock.send(pkt)
    } catch (_: Throwable) {
      // Ignore transient unreachable network errors while awaiting Wi-Fi / PS5 wake
    }
  }

  @Synchronized
  private fun stopInternal() {
    running = false

    try {
      heartbeatExecutor?.shutdownNow()
    } catch (_: Throwable) {}
    heartbeatExecutor = null

    try {
      socket?.close()
    } catch (_: Throwable) {}
    socket = null

    try {
      workerThread?.join(350)
    } catch (_: Throwable) {}
    workerThread = null

    releaseWifiLocks()
    emitStatus("stopped", null)
  }

  @Suppress("DEPRECATION")
  private fun acquireWifiLocks() {
    try {
      val ctx = appContext.reactContext?.applicationContext ?: return
      val wm = ctx.getSystemService(Context.WIFI_SERVICE) as? WifiManager ?: return

      val lockMode = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        WifiManager.WIFI_MODE_FULL_LOW_LATENCY
      } else {
        WifiManager.WIFI_MODE_FULL_HIGH_PERF
      }

      wifiLock = wm.createWifiLock(lockMode, "gt7telemetry:udp_low_latency").apply {
        setReferenceCounted(false)
        acquire()
      }

      multicastLock = wm.createMulticastLock("gt7telemetry:udp_multicast").apply {
        setReferenceCounted(false)
        acquire()
      }
    } catch (_: Throwable) {
      // Optional optimization; standard UDP still works if lock permission is restricted
    }
  }

  private fun releaseWifiLocks() {
    try {
      if (wifiLock?.isHeld == true) wifiLock?.release()
    } catch (_: Throwable) {}
    wifiLock = null

    try {
      if (multicastLock?.isHeld == true) multicastLock?.release()
    } catch (_: Throwable) {}
    multicastLock = null
  }

  private fun emitStatus(state: String, detail: String?) {
    try {
      sendEvent(
        STATUS_EVENT,
        Bundle().apply {
          putString("state", state)
          if (detail != null) putString("detail", detail)
        }
      )
    } catch (_: Throwable) {}
  }

  companion object {
    private const val GT7_SEND_PORT = 33739
    private const val GT7_RECV_PORT = 33740
    private const val PACKET_EVENT = "onUdpPacket"
    private const val STATUS_EVENT = "onUdpStatus"
    private val HEARTBEAT_CYCLE = byteArrayOf(
      0x7E.toByte(), // '~'
      0x7E.toByte(), // '~'
      0x42.toByte(), // 'B'
      0x41.toByte()  // 'A'
    )
  }
}
