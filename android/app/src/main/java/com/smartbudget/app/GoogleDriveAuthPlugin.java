package com.smartbudget.app;

import android.app.Activity;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.GoogleAuthUtil;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import java.util.ArrayList;
import java.util.List;

/**
 * Native Google authorization (Google Identity Services AuthorizationClient) returning an
 * OAuth access token for the requested scopes (Drive). No password is typed in the app:
 * Android shows its own account picker / consent screen.
 *
 * Requires an "Android" OAuth client in Google Cloud Console with package
 * com.smartbudget.app and the SHA-1 of the signing certificate (see README).
 */
@CapacitorPlugin(name = "GoogleDriveAuth")
public class GoogleDriveAuthPlugin extends Plugin {

    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;

    @Override
    public void load() {
        launcher = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall call = pending;
                pending = null;
                if (call == null) return;
                if (result.getData() == null) {
                    call.reject("Autorisation annulée (code " + result.getResultCode() + ")", "CANCELED");
                    return;
                }
                // Even on RESULT_CANCELED, Google may put the real status (e.g. 10 DEVELOPER_ERROR) in the intent.
                try {
                    AuthorizationResult r = Identity.getAuthorizationClient(getActivity()).getAuthorizationResultFromIntent(result.getData());
                    if (result.getResultCode() != Activity.RESULT_OK && r.getAccessToken() == null) {
                        call.reject("Autorisation annulée", "CANCELED");
                        return;
                    }
                    resolveWith(call, r);
                } catch (ApiException e) {
                    int sc = e.getStatusCode();
                    // 16 = CANCELED by the user / dialog closed; anything else is a real error.
                    String code = sc == 16 || sc == 12501 ? "CANCELED" : String.valueOf(sc);
                    call.reject(sc + ": " + e.getMessage(), code);
                }
            }
        );
    }

    @PluginMethod
    public void authorize(final PluginCall call) {
        final boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        JSArray arr = call.getArray("scopes");
        List<Scope> scopes = new ArrayList<>();
        try {
            if (arr != null) for (Object s : arr.toList()) scopes.add(new Scope(String.valueOf(s)));
        } catch (Exception ignored) {
        }
        if (scopes.isEmpty()) scopes.add(new Scope("https://www.googleapis.com/auth/drive.file"));

        AuthorizationRequest request = AuthorizationRequest.builder().setRequestedScopes(scopes).build();
        Identity.getAuthorizationClient(getActivity())
            .authorize(request)
            .addOnSuccessListener(r -> {
                if (r.hasResolution()) {
                    if (!interactive || r.getPendingIntent() == null) {
                        call.reject("Consentement Google requis", "NEED_CONSENT");
                        return;
                    }
                    if (pending != null) pending.reject("Remplacé par une nouvelle demande", "CANCELED");
                    pending = call;
                    launcher.launch(new IntentSenderRequest.Builder(r.getPendingIntent().getIntentSender()).build());
                } else {
                    resolveWith(call, r);
                }
            })
            .addOnFailureListener(e -> {
                String msg = e.getMessage() != null ? e.getMessage() : "Échec de l’autorisation Google";
                if (e instanceof ApiException) msg = ((ApiException) e).getStatusCode() + ": " + msg;
                call.reject(msg, "FAILED");
            });
    }

    private void resolveWith(PluginCall call, AuthorizationResult r) {
        if (r.getAccessToken() == null) {
            call.reject("Aucun jeton Google reçu", "FAILED");
            return;
        }
        JSObject ret = new JSObject();
        ret.put("accessToken", r.getAccessToken());
        JSArray granted = new JSArray();
        for (String s : r.getGrantedScopes()) granted.put(s);
        ret.put("grantedScopes", granted);
        call.resolve(ret);
    }

    @PluginMethod
    public void clearToken(final PluginCall call) {
        final String token = call.getString("token");
        new Thread(() -> {
            try {
                if (token != null) GoogleAuthUtil.clearToken(getContext(), token);
            } catch (Exception ignored) {
            }
            call.resolve();
        }).start();
    }
}
