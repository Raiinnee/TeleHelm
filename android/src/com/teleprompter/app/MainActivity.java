package com.teleprompter.app;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.DialogInterface;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.os.Build;
import android.os.Bundle;
import android.text.InputType;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

import java.io.IOException;
import java.io.InputStream;
import java.net.URLEncoder;
import java.util.Locale;

public class MainActivity extends Activity {
    private static final String TAG = "TeleHelm";
    private static final int REQ_AUDIO = 1001;

    // 内置包：assets/www/ 下的前端产物，通过虚拟 https 域名提供（https => 安全上下文，getUserMedia 可用）
    private static final String ASSET_HOST = "teleprompter.local";
    private static final String LOCAL_BASE = "https://teleprompter.local/index.html";
    // 自动模式下所有设备固定进同一个房间：先连上的自动成为主控，其余成为从显
    private static final String AUTO_ROOM = "1000";

    private static final String MODE_AUTO = "auto";
    private static final String MODE_MANUAL = "manual";
    private static final String MODE_IP = "ip";
    private static final String MODE_HOST = "host";
    private static final String MODE_OFFLINE = "offline";

    private WebView webView;
    private TextView statusView;
    private SharedPreferences prefs;
    private EmbeddedServer server;
    private boolean pageReadyPending = false;
    private boolean destroyed = false;
    private int flowToken = 0;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("teleprompter", MODE_PRIVATE);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.BLACK);

        webView = new WebView(this);
        root.addView(webView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));

        statusView = new TextView(this);
        statusView.setTextColor(0xFFCCCCCC);
        statusView.setTextSize(16);
        statusView.setGravity(Gravity.CENTER);
        statusView.setPadding(dp(24), dp(24), dp(24), dp(24));
        statusView.setBackgroundColor(Color.BLACK);
        statusView.setText("正在启动…");
        root.addView(statusView, new FrameLayout.LayoutParams(
                FrameLayout.LayoutParams.MATCH_PARENT,
                FrameLayout.LayoutParams.MATCH_PARENT));
        setContentView(root);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setAllowFileAccess(true);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                if (request != null && request.getUrl() != null
                        && ASSET_HOST.equals(request.getUrl().getHost())) {
                    String path = request.getUrl().getPath();
                    if (path == null || path.equals("/") || path.isEmpty()) path = "/index.html";
                    String name = "www" + path;
                    try {
                        InputStream in = getAssets().open(name);
                        return new WebResourceResponse(mimeOf(path), "utf-8", in);
                    } catch (IOException e) {
                        return null;
                    }
                }
                return null;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (pageReadyPending) {
                    pageReadyPending = false;
                    hideStatus();
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request,
                                        WebResourceError error) {
                if (request != null && request.isForMainFrame()) {
                    pageReadyPending = false;
                    String description = error != null ? String.valueOf(error.getDescription()) : "";
                    showStatus("页面加载失败：" + description + "\n长按画面可切换连接模式");
                }
            }

            @Override
            @SuppressWarnings("deprecation")
            public void onReceivedError(WebView view, int errorCode,
                                        String description, String failingUrl) {
                pageReadyPending = false;
                showStatus("页面加载失败：" + description + "\n长按画面可切换连接模式");
            }
        });

        // 网页端会调用 getUserMedia（语音跟随）→ 授予 WebView 的音频采集权限
        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        request.grant(request.getResources());
                    }
                });
            }
        });

        // 长按画面 → 选择连接模式 / 手动修改服务器地址
        webView.setOnLongClickListener(new View.OnLongClickListener() {
            @Override
            public boolean onLongClick(View v) {
                showModeDialog();
                return true;
            }
        });

        // 控制面板上的“搜索主机”按钮通过这个桥接调用原生发现
        webView.addJavascriptInterface(new HostBridge(), "TeleHelmAndroid");

        requestAudioPermission();
        runFlow(resolveMode());
    }

    private int dp(int value) {
        return Math.round(getResources().getDisplayMetrics().density * value);
    }

    private String resolveMode() {
        String mode = prefs.getString("mode", null);
        if (!MODE_AUTO.equals(mode) && !MODE_MANUAL.equals(mode) && !MODE_IP.equals(mode)
                && !MODE_HOST.equals(mode) && !MODE_OFFLINE.equals(mode)) {
            // 老版本只保存 url：填过地址的继续手动，没填过地址的升级为自动发现
            String oldUrl = prefs.getString("url", "");
            mode = (oldUrl == null || oldUrl.trim().isEmpty()) ? MODE_AUTO : MODE_MANUAL;
            prefs.edit().putString("mode", mode).apply();
        }
        return mode;
    }

    /** 启动流程：自动发现主机 → 有则连接；无则本机启动服务端。 */
    private void runFlow(final String mode) {
        if (destroyed) return;
        final int token = ++flowToken;
        stopServer();

        if (MODE_OFFLINE.equals(mode)) {
            showStatus("离线单机模式");
            loadLocal(null, null, true);
            return;
        }
        if (MODE_IP.equals(mode)) {
            String host = prefs.getString("manualHost", "");
            int port = prefs.getInt("manualPort", 3000);
            boolean tls = prefs.getBoolean("manualTls", false);
            if (host == null || host.trim().isEmpty() || port <= 0 || port > 65535) {
                showStatus("未设置手动主机地址\n长按画面可重新输入");
                return;
            }
            loadManualHost(host, port, tls);
            return;
        }
        if (MODE_MANUAL.equals(mode)) {
            showStatus("正在连接服务器…");
            loadManual();
            return;
        }
        if (MODE_HOST.equals(mode)) {
            showStatus("正在本机启动服务端…");
            startServerAndLoad(token, false);
            return;
        }

        showStatus("正在检测局域网主机…");
        new Thread(new Runnable() {
            @Override
            public void run() {
                final LanDiscovery.Host host = LanDiscovery.discover();
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed || token != flowToken) return;
                        if (host != null) {
                            loadClient(host);
                        } else {
                            startServerAndLoad(token, true);
                        }
                    }
                });
            }
        }, "tp-startup-discovery").start();
    }

    private void loadClient(LanDiscovery.Host host) {
        showStatus("已发现主机 " + host.host + ":" + host.port + "，正在连接…");
        loadLocal("ws://" + host.host + ":" + host.port,
                "http://" + host.host + ":" + host.port, false);
    }

    private void loadManualHost(String host, int port, boolean tls) {
        HostSpec spec = new HostSpec(host, port, tls);
        showStatus("正在连接 " + spec.display() + "…");
        loadLocal(spec.wsUrl(), spec.webUrl(), false);
    }

    /** 控制面板“手动输入 IP”/长按手动连接：解析地址后使用内置页面连接。 */
    private void connectManualHost(String input) {
        final HostSpec spec = parseHostSpec(input);
        if (spec == null) {
            Toast.makeText(getApplicationContext(),
                    "地址格式不对，请输入 IP、IP:端口 或 http(s)://地址", Toast.LENGTH_LONG).show();
            return;
        }
        if (destroyed) return;
        flowToken++;
        stopServer();
        prefs.edit()
                .putString("mode", MODE_IP)
                .putString("manualHost", spec.host)
                .putInt("manualPort", spec.port)
                .putBoolean("manualTls", spec.tls)
                .apply();
        loadManualHost(spec.host, spec.port, spec.tls);
    }

    /** 控制面板“搜索主机”：找到其它主机就切过去，找不到则保持/启动本机服务端。 */
    private void searchHostManually() {
        if (destroyed) return;
        final int token = ++flowToken;
        final boolean wasHost = server != null;
        final int selfPort = wasHost ? server.getPort() : -1;
        prefs.edit().putString("mode", MODE_AUTO).apply();
        Toast.makeText(getApplicationContext(), "正在搜索局域网主机…", Toast.LENGTH_SHORT).show();

        new Thread(new Runnable() {
            @Override
            public void run() {
                final LanDiscovery.Host host = LanDiscovery.discover(selfPort);
                runOnUiThread(new Runnable() {
                    @Override
                    public void run() {
                        if (destroyed || token != flowToken) return;
                        boolean isSelf = host != null && wasHost && host.port == selfPort
                                && LanDiscovery.isLocalAddress(host.host);
                        if (host != null && !isSelf) {
                            stopServer();
                            loadClient(host);
                        } else if (wasHost && server != null) {
                            Toast.makeText(getApplicationContext(),
                                    "未发现其它主机，本机继续作为主机", Toast.LENGTH_LONG).show();
                        } else {
                            startServerAndLoad(token, true);
                        }
                    }
                });
            }
        }, "tp-search-host").start();
    }

    private void startServerAndLoad(final int token, final boolean automatic) {
        if (destroyed || token != flowToken) return;
        showStatus(automatic ? "未发现局域网主机，正在本机启动服务端…" : "正在本机启动服务端…");
        try {
            EmbeddedServer newServer = new EmbeddedServer(this);
            int listening = newServer.start();
            if (destroyed || token != flowToken) {
                newServer.stop();
                return;
            }
            server = newServer;

            String ip = LanDiscovery.getPrimaryLocalIp();
            if (ip == null || ip.isEmpty()) ip = "127.0.0.1";
            String webUrl = "http://" + ip + ":" + listening;
            String tip = (automatic ? "未发现主机，已在本机启动服务端：" : "本机已作为主机启动：") + webUrl;
            Toast.makeText(getApplicationContext(), tip, Toast.LENGTH_LONG).show();
            showStatus("本机作为主机\n局域网地址：" + webUrl);
            loadLocal("ws://127.0.0.1:" + listening, webUrl, false);
        } catch (Exception e) {
            Log.w(TAG, "embedded server start failed", e);
            Toast.makeText(getApplicationContext(),
                    "启动服务端失败：" + e.getMessage(), Toast.LENGTH_LONG).show();
            showStatus("启动服务端失败，已回退离线模式：" + e.getMessage());
            loadLocal(null, null, true);
        }
    }

    private void loadLocal(String wsUrl, String webBase, boolean offline) {
        StringBuilder url = new StringBuilder(LOCAL_BASE);
        url.append("?room=").append(AUTO_ROOM);
        if (offline) url.append("&offline=1");
        if (wsUrl != null) url.append("&ws=").append(encode(wsUrl));
        if (webBase != null) url.append("&web=").append(encode(webBase));
        pageReadyPending = true;
        webView.loadUrl(url.toString());
    }

    private void loadManual() {
        String url = prefs.getString("url", "");
        url = url == null ? "" : url.trim();
        if (url.isEmpty()) {
            showStatus("未设置服务器地址\n长按画面可切换为自动模式");
            return;
        }
        if (!url.startsWith("http://") && !url.startsWith("https://")) {
            url = "http://" + url;
        }
        pageReadyPending = true;
        webView.loadUrl(url);
    }

    private static String encode(String value) {
        try {
            return URLEncoder.encode(value, "UTF-8");
        } catch (Exception e) {
            return value;
        }
    }

    private void showStatus(final String text) {
        runOnUiThread(new Runnable() {
            @Override
            public void run() {
                if (destroyed || statusView == null) return;
                statusView.setText(text);
                statusView.setVisibility(View.VISIBLE);
            }
        });
    }

    private void hideStatus() {
        if (statusView != null) statusView.setVisibility(View.GONE);
    }

    private void stopServer() {
        if (server != null) {
            try {
                server.stop();
            } catch (Exception e) {
                Log.w(TAG, "server stop failed", e);
            }
            server = null;
        }
    }

    private void showModeDialog() {
        final String current = prefs.getString("mode", MODE_AUTO);
        boolean manualCurrent = MODE_MANUAL.equals(current) || MODE_IP.equals(current);
        String[] items = new String[]{
                "自动" + (MODE_AUTO.equals(current) ? "（当前）" : "")
                        + "：发现局域网主机，没有则本机启动服务端",
                "手动连接" + (manualCurrent ? "（当前）" : "")
                        + "：输入 IP 或服务器地址",
                "本机作为主机" + (MODE_HOST.equals(current) ? "（当前）" : "")
                        + "：立即启动服务端",
                "离线单机" + (MODE_OFFLINE.equals(current) ? "（当前）" : "")
                        + "：不联网，不启动服务端"
        };
        new AlertDialog.Builder(this)
                .setTitle("连接模式（长按画面）")
                .setItems(items, new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        if (which == 0) {
                            prefs.edit().putString("mode", MODE_AUTO).apply();
                            runFlow(MODE_AUTO);
                        } else if (which == 1) {
                            showManualHostDialog();
                        } else if (which == 2) {
                            prefs.edit().putString("mode", MODE_HOST).apply();
                            runFlow(MODE_HOST);
                        } else {
                            prefs.edit().putString("mode", MODE_OFFLINE).apply();
                            runFlow(MODE_OFFLINE);
                        }
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private void showManualHostDialog() {
        final EditText input = new EditText(this);
        input.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        String preset = prefs.getString("manualHost", "");
        if (preset != null && !preset.isEmpty()) {
            input.setText(new HostSpec(preset,
                    prefs.getInt("manualPort", 3000),
                    prefs.getBoolean("manualTls", false)).display());
        } else {
            input.setText(prefs.getString("url", ""));
        }
        input.setHint("例如 192.168.1.100 或 192.168.1.100:3000");

        new AlertDialog.Builder(this)
                .setTitle("手动连接主机")
                .setMessage("输入 IP 或服务器地址；留空并确定会切回自动发现")
                .setView(input)
                .setPositiveButton("确定", new DialogInterface.OnClickListener() {
                    @Override
                    public void onClick(DialogInterface dialog, int which) {
                        String value = input.getText().toString().trim();
                        if (value.isEmpty()) {
                            prefs.edit().putString("mode", MODE_AUTO).apply();
                            runFlow(MODE_AUTO);
                            return;
                        }
                        connectManualHost(value);
                    }
                })
                .setNegativeButton("取消", null)
                .show();
    }

    private static final class HostSpec {
        final String host;
        final int port;
        final boolean tls;

        HostSpec(String host, int port, boolean tls) {
            this.host = host;
            this.port = port;
            this.tls = tls;
        }

        private String authority() {
            return host.indexOf(':') >= 0 ? "[" + host + "]" : host;
        }

        String display() {
            return authority() + ":" + port;
        }

        String wsUrl() {
            return (tls ? "wss://" : "ws://") + authority() + ":" + port;
        }

        String webUrl() {
            return (tls ? "https://" : "http://") + authority() + ":" + port;
        }
    }

    /** 支持 192.168.1.100、192.168.1.100:3000、[::1]:3000、http(s)/ws(s)://地址。 */
    private static HostSpec parseHostSpec(String input) {
        if (input == null) return null;
        String raw = input.trim().replace('\uFF1A', ':');
        if (raw.isEmpty()) return null;

        boolean tls = false;
        int defaultPort = 3000;
        String lower = raw.toLowerCase(Locale.US);
        if (lower.startsWith("https://") || lower.startsWith("wss://")) {
            tls = true;
            defaultPort = 443;
            raw = raw.substring(raw.indexOf("://") + 3);
        } else if (lower.startsWith("http://") || lower.startsWith("ws://")) {
            raw = raw.substring(raw.indexOf("://") + 3);
        } else if (raw.contains("://")) {
            return null;
        } else if (raw.startsWith("//")) {
            raw = raw.substring(2);
        }

        int slash = raw.indexOf('/');
        if (slash >= 0) raw = raw.substring(0, slash);
        int question = raw.indexOf('?');
        if (question >= 0) raw = raw.substring(0, question);
        int hash = raw.indexOf('#');
        if (hash >= 0) raw = raw.substring(0, hash);
        raw = raw.trim();
        if (raw.isEmpty()) return null;

        String host;
        int port = defaultPort;
        if (raw.startsWith("[")) {
            int end = raw.indexOf(']');
            if (end < 0) return null;
            host = raw.substring(1, end);
            if (end + 1 < raw.length()) {
                if (raw.charAt(end + 1) != ':') return null;
                port = parsePort(raw.substring(end + 2));
                if (port < 0) return null;
            }
        } else {
            int firstColon = raw.indexOf(':');
            int lastColon = raw.lastIndexOf(':');
            if (firstColon >= 0 && firstColon == lastColon) {
                host = raw.substring(0, firstColon);
                port = parsePort(raw.substring(firstColon + 1));
                if (port < 0) return null;
            } else {
                host = raw;
            }
        }
        if (host.isEmpty() || host.indexOf(' ') >= 0 || host.indexOf('/') >= 0) return null;
        return new HostSpec(host, port, tls);
    }

    private static int parsePort(String raw) {
        try {
            int port = Integer.parseInt(raw.trim());
            return (port > 0 && port <= 65535) ? port : -1;
        } catch (Exception e) {
            return -1;
        }
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html")) return "text/html";
        if (p.endsWith(".js")) return "application/javascript";
        if (p.endsWith(".css")) return "text/css";
        if (p.endsWith(".json")) return "application/json";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".txt")) return "text/plain";
        return "application/octet-stream";
    }

    /** 只允许内置页面（https://teleprompter.local）触发搜索/手动连接，外部页面拿不到这个能力。 */
    private final class HostBridge {
        @JavascriptInterface
        public void searchHost() {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (destroyed || webView == null) return;
                    String url = webView.getUrl();
                    if (url == null || !url.startsWith("https://teleprompter.local/")) return;
                    searchHostManually();
                }
            });
        }

        @JavascriptInterface
        public void connectHost(final String input) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    if (destroyed || webView == null) return;
                    String url = webView.getUrl();
                    if (url == null || !url.startsWith("https://teleprompter.local/")) return;
                    connectManualHost(input);
                }
            });
        }
    }

    private void requestAudioPermission() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
            if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
                requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
            }
        }
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }

    @Override
    protected void onDestroy() {
        destroyed = true;
        flowToken++;
        stopServer();
        if (webView != null) {
            webView.stopLoading();
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        statusView = null;
        super.onDestroy();
    }
}
