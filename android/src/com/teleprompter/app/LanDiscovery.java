package com.teleprompter.app;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.DatagramPacket;
import java.net.DatagramSocket;
import java.net.Inet4Address;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.InterfaceAddress;
import java.net.NetworkInterface;
import java.net.Socket;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.CompletionService;
import java.util.concurrent.ExecutorCompletionService;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * 局域网主机发现。
 *
 * 协议与 server.js / EmbeddedServer 保持一致：
 *   1) UDP 广播 41234 端口发送 TELEPROMPTER_DISCOVER_V1
 *      主机回复 TELEPROMPTER_HOST_V1 <port>
 *   2) 广播被拦截时，回退到逐个 TCP 探测当前网段 3000 端口的 /api/ping
 */
final class LanDiscovery {
    static final int DISCOVERY_PORT = 41234;
    static final String DISCOVERY_REQUEST = "TELEPROMPTER_DISCOVER_V1";
    static final String DISCOVERY_RESPONSE_PREFIX = "TELEPROMPTER_HOST_V1 ";
    private static final int HTTP_PORT = 3000;

    static final class Host {
        final String host;
        final int port;

        Host(String host, int port) {
            this.host = host;
            this.port = port;
        }
    }

    private LanDiscovery() {
    }

    /** 先 UDP 广播快速发现，失败后再扫当前网段，全部失败返回 null。 */
    static Host discover() {
        return discover(-1);
    }

    /**
     * @param ignoreLocalPort 手动“搜索主机”时传入本机正在监听的端口：忽略自己发出的应答，
     *                        但仍能发现局域网里其它主机；小于等于 0 表示不忽略。
     */
    static Host discover(int ignoreLocalPort) {
        Host viaUdp = discoverUdp(700, ignoreLocalPort);
        if (viaUdp != null) return viaUdp;
        return scanHttp(HTTP_PORT, 1500);
    }

    private static Host discoverUdp(long timeoutMs, int ignoreLocalPort) {
        DatagramSocket socket = null;
        try {
            socket = new DatagramSocket();
            socket.setBroadcast(true);
            List<InetAddress> targets = broadcastAddresses();
            Set<String> ownAddresses = ignoreLocalPort > 0
                    ? localIPv4Addresses() : Collections.<String>emptySet();
            byte[] payload = DISCOVERY_REQUEST.getBytes(StandardCharsets.UTF_8);
            byte[] buf = new byte[512];
            long deadline = System.currentTimeMillis() + timeoutMs;
            long nextSend = 0;

            while (System.currentTimeMillis() < deadline) {
                long now = System.currentTimeMillis();
                if (now >= nextSend) {
                    for (InetAddress target : targets) {
                        try {
                            socket.send(new DatagramPacket(payload, payload.length, target, DISCOVERY_PORT));
                        } catch (IOException ignored) {
                            // 某个网卡不允许广播时继续试其它网卡
                        }
                    }
                    nextSend = now + 220;
                }

                int wait = (int) Math.min(140, Math.max(1, deadline - now));
                socket.setSoTimeout(wait);
                try {
                    DatagramPacket response = new DatagramPacket(buf, buf.length);
                    socket.receive(response);
                    String text = new String(response.getData(), 0, response.getLength(),
                            StandardCharsets.UTF_8).trim();
                    if (text.startsWith(DISCOVERY_RESPONSE_PREFIX)) {
                        int port = parsePort(text.substring(DISCOVERY_RESPONSE_PREFIX.length()).trim());
                        if (port > 0) {
                            if (ignoreLocalPort > 0 && port == ignoreLocalPort
                                    && ownAddresses.contains(response.getAddress().getHostAddress())) {
                                continue;
                            }
                            return new Host(response.getAddress().getHostAddress(), port);
                        }
                    }
                } catch (SocketTimeoutException ignored) {
                    // 继续等下一个回包
                }
            }
        } catch (Exception ignored) {
            // 没有网络权限/网卡异常时视为未发现
        } finally {
            if (socket != null) socket.close();
        }
        return null;
    }

    static boolean isLocalAddress(String host) {
        return host != null && localIPv4Addresses().contains(host);
    }

    private static Set<String> localIPv4Addresses() {
        Set<String> result = new LinkedHashSet<>();
        try {
            result.add(InetAddress.getByName("127.0.0.1").getHostAddress());
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    if (ia.getAddress() instanceof Inet4Address) {
                        result.add(ia.getAddress().getHostAddress());
                    }
                }
            }
        } catch (Exception ignored) {
            // 忽略
        }
        return result;
    }

    private static int parsePort(String raw) {
        if (raw == null || raw.isEmpty()) return -1;
        int space = raw.indexOf(' ');
        if (space >= 0) raw = raw.substring(0, space);
        try {
            int port = Integer.parseInt(raw.trim());
            return (port > 0 && port <= 65535) ? port : -1;
        } catch (NumberFormatException e) {
            return -1;
        }
    }

    private static List<InetAddress> broadcastAddresses() {
        LinkedHashSet<InetAddress> result = new LinkedHashSet<>();
        try {
            result.add(InetAddress.getByName("255.255.255.255"));
        } catch (Exception ignored) {
            // 忽略
        }
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    if (!(ia.getAddress() instanceof Inet4Address)) continue;
                    InetAddress broadcast = ia.getBroadcast();
                    if (broadcast != null) result.add(broadcast);
                }
            }
        } catch (Exception ignored) {
            // 忽略
        }
        return new ArrayList<>(result);
    }

    /** TCP 兜底：探测当前网段内 3000 端口的提词器服务端（最多 512 个地址，48 并发）。 */
    private static Host scanHttp(final int port, long timeoutMs) {
        LinkedHashSet<InetAddress> candidates = new LinkedHashSet<>();
        Set<String> own = new LinkedHashSet<>();
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress address = ia.getAddress();
                    if (!(address instanceof Inet4Address)) continue;
                    own.add(address.getHostAddress());
                    int prefix = ia.getNetworkPrefixLength();
                    if (prefix <= 0 || prefix > 30) continue;
                    int ip = toInt(address);
                    int mask = 0xFFFFFFFF << (32 - prefix);
                    int base = ip & mask;
                    int size = 1 << (32 - prefix);
                    // 大网段只扫自己所在的 /24，避免一次探测几千个地址
                    if (prefix < 24) {
                        base = ip & 0xFFFFFF00;
                        size = 256;
                    }
                    for (int i = 1; i < size - 1; i++) {
                        candidates.add(fromInt(base | i));
                        if (candidates.size() >= 512) break;
                    }
                    if (candidates.size() >= 512) break;
                }
                if (candidates.size() >= 512) break;
            }
        } catch (Exception ignored) {
            // 忽略
        }
        for (String self : own) {
            try {
                candidates.remove(InetAddress.getByName(self));
            } catch (Exception ignored) {
                // 忽略
            }
        }
        if (candidates.isEmpty()) return null;

        final AtomicInteger threadNo = new AtomicInteger();
        ExecutorService pool = Executors.newFixedThreadPool(
                Math.min(48, Math.max(8, candidates.size())),
                r -> {
                    Thread t = new Thread(r, "tp-scan-" + threadNo.incrementAndGet());
                    t.setDaemon(true);
                    return t;
                });
        CompletionService<Host> completion = new ExecutorCompletionService<>(pool);
        int submitted = 0;
        for (final InetAddress candidate : candidates) {
            completion.submit(() -> probe(candidate, port));
            submitted++;
        }

        long deadline = System.currentTimeMillis() + timeoutMs;
        try {
            for (int i = 0; i < submitted; i++) {
                long remain = deadline - System.currentTimeMillis();
                if (remain <= 0) break;
                Future<Host> future = completion.poll(remain, TimeUnit.MILLISECONDS);
                if (future == null) break;
                try {
                    Host host = future.get();
                    if (host != null) return host;
                } catch (Exception ignored) {
                    // 这个地址不是
                }
            }
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        } finally {
            pool.shutdownNow();
        }
        return null;
    }

    private static Host probe(InetAddress ip, int port) {
        Socket socket = new Socket();
        try {
            socket.connect(new InetSocketAddress(ip, port), 220);
            socket.setSoTimeout(450);
            OutputStream out = socket.getOutputStream();
            String request = "GET /api/ping HTTP/1.0\r\nHost: " + ip.getHostAddress()
                    + "\r\nConnection: close\r\n\r\n";
            out.write(request.getBytes(StandardCharsets.UTF_8));
            out.flush();

            InputStream in = socket.getInputStream();
            ByteArrayOutputStream body = new ByteArrayOutputStream();
            byte[] buf = new byte[512];
            int total = 0;
            int n;
            while ((n = in.read(buf)) != -1 && total < 4096) {
                body.write(buf, 0, n);
                total += n;
            }
            String text = new String(body.toByteArray(), StandardCharsets.UTF_8)
                    .toLowerCase(Locale.US);
            if (text.contains("teleprompter")) {
                return new Host(ip.getHostAddress(), port);
            }
        } catch (Exception ignored) {
            // 连接失败/超时：不是主机
        } finally {
            try {
                socket.close();
            } catch (IOException ignored) {
                // 忽略
            }
        }
        return null;
    }

    /** 当前设备局域网 IPv4，优先 wlan/eth 网卡，没有则返回 null。 */
    static String getPrimaryLocalIp() {
        String fallback = null;
        try {
            for (NetworkInterface ni : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!ni.isUp() || ni.isLoopback()) continue;
                String name = ni.getName() == null ? "" : ni.getName();
                for (InterfaceAddress ia : ni.getInterfaceAddresses()) {
                    InetAddress address = ia.getAddress();
                    if (!(address instanceof Inet4Address) || address.isLoopbackAddress()) continue;
                    String ip = address.getHostAddress();
                    if (name.startsWith("wlan") || name.startsWith("eth") || name.startsWith("en")) {
                        return ip;
                    }
                    if (fallback == null) fallback = ip;
                }
            }
        } catch (Exception ignored) {
            // 忽略
        }
        return fallback;
    }

    private static int toInt(InetAddress address) {
        byte[] b = address.getAddress();
        return ((b[0] & 0xFF) << 24)
                | ((b[1] & 0xFF) << 16)
                | ((b[2] & 0xFF) << 8)
                | (b[3] & 0xFF);
    }

    private static InetAddress fromInt(int value) throws IOException {
        return InetAddress.getByAddress(new byte[]{
                (byte) (value >>> 24),
                (byte) (value >>> 16),
                (byte) (value >>> 8),
                (byte) value
        });
    }
}
