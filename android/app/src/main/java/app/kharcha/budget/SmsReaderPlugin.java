package app.kharcha.budget;

import android.Manifest;
import android.database.Cursor;
import android.net.Uri;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/**
 * Reads the SMS inbox so the web layer can pick out bank transaction messages.
 * Messages never leave the phone: they are handed to the app's JavaScript, which
 * parses them and keeps only the transactions in local storage.
 */
@CapacitorPlugin(
    name = "SmsReader",
    permissions = { @Permission(strings = { Manifest.permission.READ_SMS }, alias = "sms") }
)
public class SmsReaderPlugin extends Plugin {

    @PluginMethod
    public void read(PluginCall call) {
        if (getPermissionState("sms") != PermissionState.GRANTED) {
            requestPermissionForAlias("sms", call, "smsPermissionCallback");
            return;
        }
        readInbox(call);
    }

    @PermissionCallback
    private void smsPermissionCallback(PluginCall call) {
        if (getPermissionState("sms") == PermissionState.GRANTED) {
            readInbox(call);
        } else {
            call.reject("SMS permission was denied. Allow it in Settings > Apps > Kharcha > Permissions.");
        }
    }

    private void readInbox(PluginCall call) {
        long since = call.getLong("since", 0L);
        int limit = call.getInt("limit", 5000);
        JSArray messages = new JSArray();
        String[] projection = { "address", "body", "date" };
        try (Cursor cursor = getContext().getContentResolver().query(
                Uri.parse("content://sms/inbox"),
                projection,
                "date > ?",
                new String[] { String.valueOf(since) },
                "date DESC")) {
            if (cursor != null) {
                int addressIdx = cursor.getColumnIndexOrThrow("address");
                int bodyIdx = cursor.getColumnIndexOrThrow("body");
                int dateIdx = cursor.getColumnIndexOrThrow("date");
                int count = 0;
                while (cursor.moveToNext() && count < limit) {
                    String body = cursor.getString(bodyIdx);
                    if (body == null || !looksFinancial(body)) continue;
                    JSObject m = new JSObject();
                    m.put("address", cursor.getString(addressIdx));
                    m.put("body", body);
                    m.put("date", cursor.getLong(dateIdx));
                    messages.put(m);
                    count++;
                }
            }
        } catch (Exception e) {
            call.reject("Could not read SMS: " + e.getMessage());
            return;
        }
        JSObject result = new JSObject();
        result.put("messages", messages);
        call.resolve(result);
    }

    /** Cheap pre-filter so personal chats are never passed to the web layer. */
    private static boolean looksFinancial(String body) {
        String b = body.toLowerCase();
        boolean money = b.contains("rs") || b.contains("inr") || b.contains("₹");
        boolean txn = b.contains("debit") || b.contains("credit") || b.contains("spent") || b.contains("sent")
            || b.contains("paid") || b.contains("withdrawn") || b.contains("txn") || b.contains("received");
        return money && txn || b.contains("debited by") || b.contains("credited by");
    }
}
