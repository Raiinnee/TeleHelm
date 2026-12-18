package com.teleprompter.app;

import android.content.Context;
import android.net.wifi.WifiManager;
import android.util.Base64;
import android.util.Log;

import org.json.JSONObject;

import java.io.BufferedInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.net.SocketException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * App 内置的局域网服务端：同一端口提供
 *   - 静态页面（assets/www，供电脑/浏览器加入）
 *   - WebSocket 房间同步（协议与 server.js 保持一致）
 *   - UDP 局域网发现应答 + HTTP /api/ping
 *
 * 纯 Java 实现，不依赖 Node/Gradle/第三方库，随 APK 离线运行。
 */
final class EmbeddedServer {
    private static final String TAG = "TeleprompterServer";
    private static final int FIRST_PORT = 3000;
    private static final int PORT_TRIES = 10;
    private static final int MAX_MESSAGE = 8 * 1024 * 1024;
    private static final int MAX_HEADER_LINE = 8192;
    private static final String WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";

    private final Context context;
    private final Map<String, Room> rooms = new ConcurrentHashMap<>();
    private final Set<WsClient> clients = Collections.newSetFromMap(new ConcurrentHashMap<WsClient, Boolean>());
    private final AtomicInteger threadNo = new AtomicInteger();

    private final ExecutorService workers = Executors.newCachedThreadPool(r -> {
        Thread t = new Thread(r, "tp-conn-" + threadNo.incrementAndGet());
        t.setDaemon(true);
        return t;
    });

    private final ScheduledExecutorService scheduler = Executors.newSingleThreadScheduledExecutor(r -> {
        Thread t = new Thread(r, "tp-timer");
        t.setDaemon(true);
        return t;
    });

    private final AtomicBoolean running = new AtomicBoolean(false);
    private ServerSocket serverSocket;
    private DatagramSocket discoverySocket;
    private WifiManager.MulticastLock multicastLock;
    private volatile int port = -1;

    EmbeddedServer(Context context) {
        this.context = context.getApplicationContext();
    }

    int getPort() {
        return port;
    }

    /** 尝试 3000..3009，返回实际监听端口。 */
    synchronized int start() throws IOException {
        if (running.get()) return port;
        IOException lastError = null;
        ServerSocket socket = null;
        int chosen = -1;
        for (int p = FIRST_PORT; p < FIRST_PORT + PORT_TRIES; p++) {
            ServerSocket candidate = null;
            try {
                candidate = new ServerSocket();
                candidate.setReuseAddress(true);
                candidate.bind(new InetSocketAddress(p), 50);
                socket = candidate;
                chosen = p;
                break;
            } catch (IOException e) {
                lastError = e;
                closeQuietly(candidate);
            }
        }
        if (socket == null) {
            throw lastError != null ? lastError : new IOException("No free port");
        }

        serverSocket = socket;
        port = chosen;
        running.set(true);
        startDiscoveryResponder();

        Thread acceptThread = new Thread(this::acceptLoop, "tp-accept");
        acceptThread.setDaemon(true);
        acceptThread.start();
        Log.i(TAG, "server started on port " + port);
        return port;
    }

    synchronized void stop() {
        if (!running.get() && serverSocket == null && discoverySocket == null) return;
        running.set(false);
        closeQuietly(serverSocket);
        serverSocket = null;
        closeQuietly(discoverySocket);
        discoverySocket = null;

        for (WsClient client : new ArrayList<>(clients)) client.close();
        clients.clear();
        for (Room room : new ArrayList<>(rooms.values())) {
            synchronized (room) {
                cancelTakeover(room);
            }
        }
        rooms.clear();

        workers.shutdownNow();
        scheduler.shutdownNow();
        if (multicastLock != null) {
            try {
                if (multicastLock.isHeld()) multicastLock.release();
            } catch (Exception ignored) {
                // 忽略
            }
            multicastLock = null;
        }
        Log.i(TAG, "server stopped");
    }

    // ───────────────────────── 发现 ─────────────────────────

    private void startDiscoveryResponder() {
        try {
            WifiManager wm = (WifiManager) context.getSystemService(Context.WIFI_SERVICE);
            if (wm != null) {
                multicastLock = wm.createMulticastLock("teleprompter-lan-discovery");
                multicastLock.setReferenceCounted(false);
                multicastLock.acquire();
            }
        } catch (Exception e) {
            Log.w(TAG, "multicast lock unavailable: " + e);
        }

        try {
            DatagramSocket socket = new DatagramSocket(null);
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(LanDiscovery.DISCOVERY_PORT));
            discoverySocket = socket;
            Thread thread = new Thread(() -> {
                byte[] buf = new byte[256];
                while (running.get()) {
                    try {
                        DatagramPacket packet = new DatagramPacket(buf, buf.length);
                        socket.receive(packet);
                        String text = new String(packet.getData(), 0, packet.getLength(),
                                StandardCharsets.UTF_8).trim();
                        if (!LanDiscovery.DISCOVERY_REQUEST.equals(text)) continue;
                        byte[] reply = (LanDiscovery.DISCOVERY_RESPONSE_PREFIX + port)
                                .getBytes(StandardCharsets.UTF_8);
                        socket.send(new DatagramPacket(reply, reply.length,
                                packet.getAddress(), packet.getPort()));
                    } catch (IOException e) {
                        if (!running.get()) break;
                    }
                }
            }, "tp-discovery");
            thread.setDaemon(true);
            thread.start();
        } catch (Exception e) {
            // UDP 发现不可用时仍可通过 HTTP 扫描找到
            Log.w(TAG, "UDP discovery unavailable: " + e);
        }
    }

    // ───────────────────────── HTTP 接入 ─────────────────────────

    private void acceptLoop() {
        while (running.get()) {
            try {
                Socket socket = serverSocket.accept();
                socket.setTcpNoDelay(true);
                try {
                    workers.execute(() -> handle(socket));
                } catch (RejectedExecutionException e) {
                    closeQuietly(socket);
                }
            } catch (IOException e) {
                if (running.get()) Log.w(TAG, "accept failed: " + e);
                else break;
            }
        }
    }

    private void handle(Socket socket) {
        try {
            socket.setSoTimeout(15000);
            BufferedInputStream in = new BufferedInputStream(socket.getInputStream(), 16384);
            OutputStream out = socket.getOutputStream();

            String requestLine = readLine(in, MAX_HEADER_LINE);
            if (requestLine == null || requestLine.isEmpty()) return;
            String[] parts = requestLine.split(" ");
            if (parts.length < 2) {
                sendHttpText(out, 400, "Bad Request", "Bad Request");
                return;
            }
            String method = parts[0].toUpperCase(Locale.US);
            String target = parts[1];

            Map<String, String> headers = new HashMap<>();
            int count = 0;
            String line;
            while ((line = readLine(in, MAX_HEADER_LINE)) != null && !line.isEmpty()) {
                if (++count > 100) {
                    sendHttpText(out, 431, "Request Header Fields Too Large", "Header too large");
                    return;
                }
                int colon = line.indexOf(':');
                if (colon > 0) {
                    headers.put(line.substring(0, colon).trim().toLowerCase(Locale.US),
                            line.substring(colon + 1).trim());
                }
            }

            String upgrade = headers.get("upgrade");
            if (upgrade != null && upgrade.equalsIgnoreCase("websocket")) {
                handleWebSocket(socket, in, out, headers, target);
            } else {
                serveHttp(method, target, out);
            }
        } catch (IOException e) {
            if (running.get() && !(e instanceof SocketException)) {
                Log.w(TAG, "connection error: " + e);
            }
        } catch (Exception e) {
            Log.w(TAG, "handler error: " + e);
        } finally {
            closeQuietly(socket);
        }
    }

    private void serveHttp(String method, String target, OutputStream out) throws IOException {
        String path = target;
        int query = path.indexOf('?');
        if (query >= 0) path = path.substring(0, query);
        if (path.startsWith("http://") || path.startsWith("https://")) {
            try {
                path = new java.net.URL(path).getPath();
            } catch (Exception ignored) {
                // 保持原样
            }
        }
        try {
            path = URLDecoder.decode(path, "UTF-8");
        } catch (Exception e) {
            sendHttpText(out, 400, "Bad Request", "Bad Request");
            return;
        }
        if (path.isEmpty()) path = "/";
        if (!path.startsWith("/")) path = "/" + path;
        if (path.indexOf('\0') >= 0) {
            sendHttpText(out, 400, "Bad Request", "Bad Request");
            return;
        }
        for (String segment : path.split("/")) {
            if ("..".equals(segment)) {
                sendHttpText(out, 403, "Forbidden", "Forbidden");
                return;
            }
        }

        if (path.equals("/api/ping")) {
            if (!"GET".equals(method) && !"HEAD".equals(method)) {
                sendHttpText(out, 405, "Method Not Allowed", "Method Not Allowed");
                return;
            }
            String lanIp = LanDiscovery.getPrimaryLocalIp();
            if (lanIp == null || lanIp.isEmpty()) lanIp = "127.0.0.1";
            byte[] body = ("{\"service\":\"teleprompter\",\"version\":1,\"ws\":true,\"port\":"
                    + port + ",\"ip\":\"" + lanIp + "\",\"url\":\"http://" + lanIp + ":" + port + "/\"}")
                    .getBytes(StandardCharsets.UTF_8);
            String headers = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: application/json; charset=utf-8\r\n"
                    + "Content-Length: " + body.length + "\r\n"
                    + "Cache-Control: no-store\r\n"
                    + "Access-Control-Allow-Origin: *\r\n"
                    + "Connection: close\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            if (!"HEAD".equals(method)) out.write(body);
            out.flush();
            return;
        }

        if (!"GET".equals(method) && !"HEAD".equals(method)) {
            sendHttpText(out, 405, "Method Not Allowed", "Method Not Allowed");
            return;
        }

        String assetPath = "/".equals(path) ? "/index.html" : path;
        InputStream stream = openAsset(assetPath);
        if (stream == null && noExtension(path)) {
            assetPath = "/index.html";
            stream = openAsset(assetPath);
        }
        if (stream == null) {
            sendHttpText(out, 404, "Not Found", "Not Found");
            return;
        }

        try {
            String headers = "HTTP/1.1 200 OK\r\n"
                    + "Content-Type: " + mimeOf(assetPath) + "\r\n"
                    + "Connection: close\r\n"
                    + (assetPath.startsWith("/wasm/")
                    ? "Cache-Control: public, max-age=31536000, immutable\r\n" : "")
                    + "X-Content-Type-Options: nosniff\r\n"
                    + "Accept-Ranges: none\r\n\r\n";
            out.write(headers.getBytes(StandardCharsets.UTF_8));
            if (!"HEAD".equals(method)) {
                byte[] buf = new byte[16384];
                int n;
                while ((n = stream.read(buf)) != -1) {
                    out.write(buf, 0, n);
                }
            }
            out.flush();
        } finally {
            closeQuietly(stream);
        }
    }

    private InputStream openAsset(String path) {
        try {
            return context.getAssets().open("www" + path);
        } catch (IOException e) {
            return null;
        }
    }

    private static boolean noExtension(String path) {
        int slash = path.lastIndexOf('/');
        String name = slash >= 0 ? path.substring(slash + 1) : path;
        return name.indexOf('.') < 0;
    }

    private static void sendHttpText(OutputStream out, int status, String reason, String text)
            throws IOException {
        byte[] body = text.getBytes(StandardCharsets.UTF_8);
        String headers = "HTTP/1.1 " + status + " " + reason + "\r\n"
                + "Content-Type: text/plain; charset=utf-8\r\n"
                + "Content-Length: " + body.length + "\r\n"
                + "Connection: close\r\n\r\n";
        out.write(headers.getBytes(StandardCharsets.UTF_8));
        out.write(body);
        out.flush();
    }

    private static String mimeOf(String path) {
        String p = path.toLowerCase(Locale.US);
        if (p.endsWith(".html")) return "text/html; charset=utf-8";
        if (p.endsWith(".js") || p.endsWith(".mjs")) return "application/javascript; charset=utf-8";
        if (p.endsWith(".css")) return "text/css; charset=utf-8";
        if (p.endsWith(".json")) return "application/json; charset=utf-8";
        if (p.endsWith(".wasm")) return "application/wasm";
        if (p.endsWith(".png")) return "image/png";
        if (p.endsWith(".jpg") || p.endsWith(".jpeg")) return "image/jpeg";
        if (p.endsWith(".webp")) return "image/webp";
        if (p.endsWith(".svg")) return "image/svg+xml";
        if (p.endsWith(".ico")) return "image/x-icon";
        if (p.endsWith(".woff2")) return "font/woff2";
        if (p.endsWith(".woff")) return "font/woff";
        if (p.endsWith(".ttf")) return "font/ttf";
        if (p.endsWith(".txt")) return "text/plain; charset=utf-8";
        return "application/octet-stream";
    }

    private static String readLine(InputStream in, int max) throws IOException {
        ByteArrayOutputStream buf = new ByteArrayOutputStream(128);
        int c;
        int n = 0;
        while ((c = in.read()) != -1) {
            if (c == '\n') break;
            if (c != '\r') {
                if (++n > max) throw new IOException("header line too long");
                buf.write(c);
            }
        }
        if (c == -1 && buf.size() == 0) return null;
        return new String(buf.toByteArray(), StandardCharsets.UTF_8);
    }

    // ───────────────────────── WebSocket ─────────────────────────

    private void handleWebSocket(Socket socket, BufferedInputStream in, OutputStream out,
                                 Map<String, String> headers, String target) throws IOException {
        String key = headers.get("sec-websocket-key");
        if (key == null || key.trim().isEmpty()) {
            sendHttpText(out, 400, "Bad Request", "Missing Sec-WebSocket-Key");
            return;
        }
        String accept;
        try {
            MessageDigest sha1 = MessageDigest.getInstance("SHA-1");
            accept = Base64.encodeToString(sha1.digest(
                    (key.trim() + WS_GUID).getBytes(StandardCharsets.UTF_8)), Base64.NO_WRAP);
        } catch (Exception e) {
            sendHttpText(out, 500, "Internal Server Error", "Handshake failed");
            return;
        }

        String response = "HTTP/1.1 101 Switching Protocols\r\n"
                + "Upgrade: websocket\r\n"
                + "Connection: Upgrade\r\n"
                + "Sec-WebSocket-Accept: " + accept + "\r\n\r\n";
        out.write(response.getBytes(StandardCharsets.UTF_8));
        out.flush();
        socket.setSoTimeout(0);

        String roomCode = queryParam(target, "room");
        if (roomCode == null || roomCode.isEmpty()) roomCode = "default";

        WsClient client = new WsClient(socket, out, roomCode,
                socket.getInetAddress().isLoopbackAddress());
        clients.add(client);
        Room room = getOrCreateRoom(roomCode);
        onOpen(room, client);
        try {
            readFrames(client, in);
        } catch (IOException e) {
            if (running.get()) Log.i(TAG, "ws closed: " + e.getMessage());
        } finally {
            onClose(room, client);
            clients.remove(client);
        }
    }

    private Room getOrCreateRoom(String code) {
        Room room = rooms.get(code);
        if (room != null) return room;
        Room created = new Room(code);
        Room previous = rooms.putIfAbsent(code, created);
        return previous != null ? previous : created;
    }

    private void onOpen(Room room, WsClient client) {
        synchronized (room) {
            room.clients.add(client);
            if (room.master == null || !room.master.isOpen()) {
                room.master = client;
                send(client, message("role", "role", "master"));
            } else if (client.loopback) {
                // 本机 App 自己的 WebView 永远优先当主控（避免其它设备抢在它前面连上）
                claimMasterLocked(room, client);
            } else {
                send(client, message("role", "role", "slave"));
                send(room.master, message("syncRequest", "message", "New slave connected"));
            }
        }
    }

    private void onClose(Room room, WsClient client) {
        synchronized (room) {
            room.clients.remove(client);
            if (room.takeoverTarget == client || room.takeoverSource == client) {
                cancelTakeover(room);
            }
            if (room.master == client) {
                room.master = null;
                cancelTakeover(room);
                broadcast(room, message("masterDisconnected"), null);
                // 本机页面还在房间里时，把主控还给它
                for (WsClient candidate : room.clients) {
                    if (candidate.loopback && candidate.isOpen()) {
                        room.master = candidate;
                        send(candidate, message("role", "role", "master"));
                        broadcast(room, message("masterChanged"), candidate);
                        break;
                    }
                }
            }
            if (room.clients.isEmpty()) rooms.remove(room.code, room);
        }
    }

    private void handleMessage(Room room, WsClient client, String text) {
        JSONObject incoming;
        try {
            incoming = new JSONObject(text);
        } catch (Exception e) {
            return;
        }
        String type = incoming.optString("type", "");
        switch (type) {
            case "claimMaster":
                synchronized (room) {
                    claimMasterLocked(room, client);
                }
                break;
            case "releaseMaster":
                synchronized (room) {
                    releaseMasterLocked(room, client);
                }
                break;
            case "sync": {
                if (!isMaster(room, client)) break;
                JSONObject out = message("sync");
                Object data = incoming.opt("data");
                if (data != null) put(out, "data", data);
                broadcast(room, out, client);
                break;
            }
            case "play": {
                if (!isMaster(room, client)) break;
                broadcast(room,
                        message("play", "isPlaying", incoming.optBoolean("isPlaying", false)),
                        client);
                break;
            }
            case "scroll": {
                if (!isMaster(room, client)) break;
                Object raw = incoming.opt("progress");
                if (!(raw instanceof Number)) break;
                double progress = ((Number) raw).doubleValue();
                if (Double.isNaN(progress) || Double.isInfinite(progress)) break;
                broadcast(room, message("scroll", "progress", progress), client);
                break;
            }
            case "fontSize": {
                if (!isMaster(room, client)) break;
                Object raw = incoming.opt("size");
                if (!(raw instanceof Number)) break;
                double size = ((Number) raw).doubleValue();
                if (Double.isNaN(size) || Double.isInfinite(size)) break;
                broadcast(room, message("fontSize", "size", size), client);
                break;
            }
            case "voice": {
                if (!isMaster(room, client)) break;
                broadcast(room,
                        message("voice", "enabled", incoming.optBoolean("enabled", false)),
                        client);
                break;
            }
            case "prompting": {
                if (!isMaster(room, client)) break;
                JSONObject out = message("prompting");
                put(out, "active", incoming.optBoolean("active", false));
                put(out, "countdown", incoming.optBoolean("countdown", false));
                broadcast(room, out, client);
                break;
            }
            case "requestState": {
                WsClient master;
                synchronized (room) {
                    master = room.master;
                }
                if (master != null && master.isOpen()) {
                    send(master, message("syncRequest", "message", "Client requesting state"));
                }
                break;
            }
            default:
                break;
        }
    }

    private boolean isMaster(Room room, WsClient client) {
        synchronized (room) {
            return room.master == client && client.isOpen();
        }
    }

    private void claimMasterLocked(final Room room, final WsClient client) {
        final WsClient current = room.master;
        if (client == current) {
            send(client, message("role", "role", "master"));
            return;
        }
        if (current == null || !current.isOpen()) {
            room.master = client;
            send(client, message("role", "role", "master"));
            broadcast(room, message("masterChanged"), client);
            return;
        }
        // 与 server.js 一致：先让旧主控推一份最新状态，短暂延迟后再交接
        send(current, message("syncRequest", "message", "Takeover requested"));
        cancelTakeover(room);
        room.takeoverTarget = client;
        room.takeoverSource = current;
        try {
            room.takeoverFuture = scheduler.schedule(() -> {
                synchronized (room) {
                    if (room.master != current || room.takeoverTarget != client) return;
                    if (!room.clients.contains(client) || !client.isOpen()) return;
                    room.master = client;
                    send(client, message("role", "role", "master"));
                    send(current, message("role", "role", "slave"));
                    broadcast(room, message("masterChanged"), client);
                    room.takeoverTarget = null;
                    room.takeoverSource = null;
                    room.takeoverFuture = null;
                }
            }, 250, TimeUnit.MILLISECONDS);
        } catch (RejectedExecutionException ignored) {
            // 服务端正在停止
        }
    }

    private void releaseMasterLocked(Room room, WsClient client) {
        if (room.master != client) return;
        WsClient next = null;
        for (WsClient candidate : room.clients) {
            if (candidate != client && candidate.isOpen()) {
                next = candidate;
                break;
            }
        }
        if (next == null) {
            send(client, message("role", "role", "master"));
            return;
        }
        cancelTakeover(room);
        room.master = next;
        send(next, message("role", "role", "master"));
        send(client, message("role", "role", "slave"));
        broadcast(room, message("masterChanged"), next);
    }

    private static void cancelTakeover(Room room) {
        if (room.takeoverFuture != null) {
            room.takeoverFuture.cancel(false);
            room.takeoverFuture = null;
        }
        room.takeoverTarget = null;
        room.takeoverSource = null;
    }

    private void broadcast(Room room, JSONObject message, WsClient exclude) {
        String data = message.toString();
        List<WsClient> snapshot;
        synchronized (room) {
            snapshot = new ArrayList<>(room.clients);
        }
        for (WsClient client : snapshot) {
            if (client != exclude) client.sendText(data);
        }
    }

    private void send(WsClient client, JSONObject message) {
        if (client != null) client.sendText(message.toString());
    }

    private static JSONObject message(String type) {
        JSONObject object = new JSONObject();
        put(object, "type", type);
        return object;
    }

    private static JSONObject message(String type, String key, Object value) {
        JSONObject object = message(type);
        put(object, key, value);
        return object;
    }

    private static void put(JSONObject object, String key, Object value) {
        try {
            object.put(key, value);
        } catch (Exception ignored) {
            // JSONObject 只接受可序列化值；调用处传入的都是
        }
    }

    private static String queryParam(String target, String name) {
        int query = target.indexOf('?');
        if (query < 0) return null;
        String raw = target.substring(query + 1);
        for (String pair : raw.split("&")) {
            int eq = pair.indexOf('=');
            String key = eq >= 0 ? pair.substring(0, eq) : pair;
            String value = eq >= 0 ? pair.substring(eq + 1) : "";
            if (name.equals(decode(key))) return decode(value);
        }
        return null;
    }

    private static String decode(String raw) {
        try {
            return URLDecoder.decode(raw, "UTF-8");
        } catch (Exception e) {
            return raw;
        }
    }

    private void readFrames(WsClient client, InputStream in) throws IOException {
        ByteArrayOutputStream fragment = null;
        int fragmentOpcode = -1;

        while (running.get() && client.isOpen()) {
            int b1 = in.read();
            if (b1 == -1) return;
            int b2 = in.read();
            if (b2 == -1) return;

            boolean fin = (b1 & 0x80) != 0;
            int opcode = b1 & 0x0F;
            boolean masked = (b2 & 0x80) != 0;
            long length = b2 & 0x7F;

            if (length == 126) {
                int hi = in.read();
                int lo = in.read();
                if (hi < 0 || lo < 0) return;
                length = (hi << 8) | lo;
            } else if (length == 127) {
                length = 0;
                for (int i = 0; i < 8; i++) {
                    int v = in.read();
                    if (v < 0) return;
                    length = (length << 8) | v;
                }
            }
            if (length < 0 || length > MAX_MESSAGE) {
                client.sendClose(1009);
                return;
            }
            if (!masked) {
                client.sendClose(1002);
                return;
            }

            byte[] mask = new byte[4];
            readFully(in, mask);
            byte[] payload = new byte[(int) length];
            readFully(in, payload);
            for (int i = 0; i < payload.length; i++) {
                payload[i] ^= mask[i & 3];
            }

            switch (opcode) {
                case 0x8: // close
                    client.sendClose(1000);
                    return;
                case 0x9: // ping
                    client.sendFrame(0xA, payload);
                    break;
                case 0xA: // pong
                    break;
                case 0x1:
                case 0x2:
                    if (fragment != null) {
                        client.sendClose(1002);
                        return;
                    }
                    if (fin) {
                        handleData(client, opcode, payload);
                    } else {
                        fragment = new ByteArrayOutputStream();
                        fragmentOpcode = opcode;
                        fragment.write(payload);
                    }
                    break;
                case 0x0:
                    if (fragment == null) {
                        client.sendClose(1002);
                        return;
                    }
                    if ((long) fragment.size() + payload.length > MAX_MESSAGE) {
                        client.sendClose(1009);
                        return;
                    }
                    fragment.write(payload);
                    if (fin) {
                        byte[] all = fragment.toByteArray();
                        int op = fragmentOpcode;
                        fragment = null;
                        fragmentOpcode = -1;
                        handleData(client, op, all);
                    }
                    break;
                default:
                    client.sendClose(1002);
                    return;
            }
        }
    }

    private void handleData(WsClient client, int opcode, byte[] payload) {
        if (opcode != 0x1) return;
        String text = new String(payload, StandardCharsets.UTF_8);
        Room room = rooms.get(client.roomCode);
        if (room != null) handleMessage(room, client, text);
    }

    private static void readFully(InputStream in, byte[] buf) throws IOException {
        int offset = 0;
        while (offset < buf.length) {
            int n = in.read(buf, offset, buf.length - offset);
            if (n < 0) throw new IOException("unexpected end of stream");
            offset += n;
        }
    }

    private static void closeQuietly(ServerSocket socket) {
        if (socket == null) return;
        try {
            socket.close();
        } catch (IOException ignored) {
            // 忽略
        }
    }

    private static void closeQuietly(DatagramSocket socket) {
        if (socket == null) return;
        try {
            socket.close();
        } catch (Exception ignored) {
            // 忽略
        }
    }

    private static void closeQuietly(Socket socket) {
        if (socket == null) return;
        try {
            socket.close();
        } catch (IOException ignored) {
            // 忽略
        }
    }

    private static void closeQuietly(InputStream in) {
        if (in == null) return;
        try {
            in.close();
        } catch (IOException ignored) {
            // 忽略
        }
    }

    private static final class Room {
        final String code;
        final Set<WsClient> clients =
                Collections.newSetFromMap(new ConcurrentHashMap<WsClient, Boolean>());
        WsClient master;
        ScheduledFuture<?> takeoverFuture;
        WsClient takeoverTarget;
        WsClient takeoverSource;

        Room(String code) {
            this.code = code;
        }
    }

    private static final class WsClient {
        private final Socket socket;
        private final OutputStream out;
        final String roomCode;
        final boolean loopback;
        private final Object sendLock = new Object();
        private volatile boolean open = true;

        WsClient(Socket socket, OutputStream out, String roomCode, boolean loopback) {
            this.socket = socket;
            this.out = out;
            this.roomCode = roomCode;
            this.loopback = loopback;
        }

        boolean isOpen() {
            return open;
        }

        void sendText(String text) {
            if (!open) return;
            synchronized (sendLock) {
                if (!open) return;
                try {
                    writeFrame(0x1, text.getBytes(StandardCharsets.UTF_8));
                } catch (IOException e) {
                    close();
                }
            }
        }

        void sendFrame(int opcode, byte[] payload) throws IOException {
            synchronized (sendLock) {
                writeFrame(opcode, payload);
            }
        }

        void sendClose(int code) {
            synchronized (sendLock) {
                if (!open) return;
                try {
                    writeFrame(0x8, new byte[]{
                            (byte) ((code >>> 8) & 0xFF),
                            (byte) (code & 0xFF)
                    });
                } catch (IOException ignored) {
                    // 对端可能已断开
                }
            }
            open = false;
        }

        void close() {
            open = false;
            try {
                socket.close();
            } catch (IOException ignored) {
                // 忽略
            }
        }

        private void writeFrame(int opcode, byte[] payload) throws IOException {
            out.write(0x80 | opcode);
            int len = payload.length;
            if (len <= 125) {
                out.write(len);
            } else if (len <= 65535) {
                out.write(126);
                out.write((len >>> 8) & 0xFF);
                out.write(len & 0xFF);
            } else {
                out.write(127);
                long l = len;
                for (int i = 7; i >= 0; i--) {
                    out.write((int) ((l >>> (8 * i)) & 0xFF));
                }
            }
            out.write(payload);
            out.flush();
        }
    }
}
