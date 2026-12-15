package app.friday.incomingcall

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat

/**
 * Rings like a phone call: a call-category notification on a ringtone channel that loops the
 * sound and vibrates until answered, declined or timed out, and opens full screen on the lock
 * screen. Taps come back to the app as friday://call deep links. Needs no JavaScript, so a push
 * can ring the phone even when the app isn't running.
 */
object Ringer {
  private const val CHANNEL = "friday-ringing"
  private const val NOTIFICATION_ID = 7001
  /** Friday blue (#4a8df5), the accent Android tints the call notification with. */
  private const val BRAND = 0xFF4A8DF5.toInt()

  fun show(ctx: Context, callSessionId: String, title: String, body: String, timeoutMs: Long) {
    ensureChannel(ctx)
    val open = link(ctx, callSessionId, null, 0)
    val notification = NotificationCompat.Builder(ctx, CHANNEL)
      .setSmallIcon(smallIcon(ctx))
      .setColor(BRAND)
      .setContentTitle(title)
      .setContentText(body)
      .setStyle(NotificationCompat.BigTextStyle().bigText(body))
      .setCategory(NotificationCompat.CATEGORY_CALL)
      .setPriority(NotificationCompat.PRIORITY_MAX)
      .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
      .setOngoing(true)
      .setAutoCancel(true)
      .setTimeoutAfter(timeoutMs)
      .setContentIntent(open)
      .setFullScreenIntent(open, true)
      .addAction(0, "Decline", link(ctx, callSessionId, "decline", 1))
      .addAction(0, "Answer", link(ctx, callSessionId, "answer", 2))
      .build()
    // Keep ringing until someone acts, like a phone.
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    manager(ctx).notify(callSessionId, NOTIFICATION_ID, notification)
  }

  fun dismiss(ctx: Context, callSessionId: String) {
    manager(ctx).cancel(callSessionId, NOTIFICATION_ID)
  }

  private fun manager(ctx: Context) =
    ctx.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager

  /** The white status-bar silhouette expo-notifications ships; the launcher icon draws as a blob. */
  private fun smallIcon(ctx: Context): Int =
    ctx.resources.getIdentifier("notification_icon", "drawable", ctx.packageName)
      .takeIf { it != 0 } ?: ctx.applicationInfo.icon

  private fun link(ctx: Context, id: String, action: String?, code: Int): PendingIntent {
    val uri = Uri.parse("friday://call?id=${Uri.encode(id)}" + (action?.let { "&action=$it" } ?: ""))
    val intent = Intent(Intent.ACTION_VIEW, uri).setPackage(ctx.packageName)
      .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
    return PendingIntent.getActivity(
      ctx,
      id.hashCode() * 4 + code,
      intent,
      PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
  }

  private fun ensureChannel(ctx: Context) {
    val manager = manager(ctx)
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O || manager.getNotificationChannel(CHANNEL) != null) return
    val channel = NotificationChannel(CHANNEL, "Calls from Friday", NotificationManager.IMPORTANCE_HIGH).apply {
      description = "Rings when Friday calls you"
      setSound(
        RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
          .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
          .build(),
      )
      enableVibration(true)
      vibrationPattern = longArrayOf(0, 1000, 800, 1000, 800)
      lockscreenVisibility = Notification.VISIBILITY_PUBLIC
    }
    manager.createNotificationChannel(channel)
  }
}
