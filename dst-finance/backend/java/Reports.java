import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.Charset;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Executors;

/**
 * Report service. The Python API sends rows as CSV (first row is the heading) and gets back
 * a finished CSV or PDF file. It listens inside the project only and needs the shared token.
 */
public final class Reports {
    private static final Charset PDF_TEXT = Charset.forName("windows-1252");
    private static final int MAX_BODY = 20_000_000;

    private Reports() {}

    // ---- CSV ----

    static List<List<String>> parse(String text) {
        List<List<String>> rows = new ArrayList<>();
        List<String> row = new ArrayList<>();
        StringBuilder cell = new StringBuilder();
        boolean quoted = false;
        for (int i = 0; i < text.length(); i++) {
            char c = text.charAt(i);
            if (quoted) {
                if (c != '"') cell.append(c);
                else if (i + 1 < text.length() && text.charAt(i + 1) == '"') { cell.append('"'); i++; }
                else quoted = false;
            } else if (c == '"') quoted = true;
            else if (c == ',') { row.add(cell.toString()); cell.setLength(0); }
            else if (c == '\n') { row.add(cell.toString()); cell.setLength(0); rows.add(row); row = new ArrayList<>(); }
            else if (c != '\r') cell.append(c);
        }
        if (cell.length() > 0 || !row.isEmpty()) { row.add(cell.toString()); rows.add(row); }
        return rows;
    }

    /** A cell that a spreadsheet could run as a formula gets a leading apostrophe. */
    static String safe(String v) {
        boolean number = v.matches("-?\\d+(\\.\\d+)?");
        return !number && !v.isEmpty() && "=+-@\t".indexOf(v.charAt(0)) >= 0 ? "'" + v : v;
    }

    static byte[] csv(List<List<String>> rows) {
        StringBuilder out = new StringBuilder("\uFEFF");
        for (List<String> row : rows) {
            for (int i = 0; i < row.size(); i++) {
                String v = safe(row.get(i));
                if (i > 0) out.append(',');
                out.append(v.matches("(?s).*[\",\n].*") ? '"' + v.replace("\"", "\"\"") + '"' : v);
            }
            out.append("\r\n");
        }
        return out.toString().getBytes(StandardCharsets.UTF_8);
    }

    // ---- PDF: A4 landscape, built by hand so the project needs no extra library ----

    private static final class Pdf {
        private final List<byte[]> objects = new ArrayList<>();
        int add(byte[] body) { objects.add(body); return objects.size(); }
        int add(String body) { return add(body.getBytes(PDF_TEXT)); }
        void set(int id, String body) { objects.set(id - 1, body.getBytes(PDF_TEXT)); }
        byte[] write(int root) throws IOException {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            out.write("%PDF-1.4\n".getBytes(PDF_TEXT));
            List<Integer> at = new ArrayList<>();
            for (int i = 0; i < objects.size(); i++) {
                at.add(out.size());
                out.write(((i + 1) + " 0 obj\n").getBytes(PDF_TEXT));
                out.write(objects.get(i));
                out.write("\nendobj\n".getBytes(PDF_TEXT));
            }
            int xref = out.size();
            StringBuilder t = new StringBuilder("xref\n0 " + (objects.size() + 1) + "\n0000000000 65535 f \n");
            for (int a : at) t.append(String.format("%010d 00000 n \n", a));
            t.append("trailer\n<< /Size ").append(objects.size() + 1).append(" /Root ").append(root)
                .append(" 0 R >>\nstartxref\n").append(xref).append("\n%%EOF\n");
            out.write(t.toString().getBytes(PDF_TEXT));
            return out.toByteArray();
        }
    }

    private static String text(String font, int size, double x, double y, String v) {
        String esc = v.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)").replaceAll("[\\r\\n\\t]", " ");
        return "BT /" + font + " " + size + " Tf " + x + " " + y + " Td (" + esc + ") Tj ET\n";
    }

    static byte[] pdf(String title, String subtitle, List<List<String>> rows) throws IOException {
        final double width = 842, margin = 40, line = 18;
        final int cols = rows.isEmpty() ? 1 : rows.get(0).size(), perFirst = 24, perNext = 27;
        final double col = (width - margin * 2) / cols;
        final int fits = Math.max(4, (int) (col / 4.9));
        Pdf pdf = new Pdf();
        int root = pdf.add(""), pages = pdf.add("");
        int plain = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
        int bold = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
        StringBuilder kids = new StringBuilder();
        int at = Math.min(1, rows.size()), count = 0;
        do {
            StringBuilder s = new StringBuilder();
            double y = 545;
            int room = count == 0 ? perFirst : perNext;
            if (count == 0) {
                s.append(text("B", 20, margin, y, title)).append(text("F", 11, margin, y - 20, subtitle));
                y -= 55;
            }
            if (!rows.isEmpty()) {
                for (int c = 0; c < cols; c++) s.append(text("B", 9, margin + c * col, y, cut(rows.get(0).get(c), fits)));
                s.append("0.8 w ").append(margin).append(' ').append(y - 6).append(" m ").append(width - margin).append(' ').append(y - 6).append(" l S\n");
                y -= line + 2;
            }
            for (int r = 0; r < room && at < rows.size(); r++, at++, y -= line) {
                List<String> row = rows.get(at);
                for (int c = 0; c < Math.min(cols, row.size()); c++) s.append(text("F", 9, margin + c * col, y, cut(row.get(c), fits)));
            }
            count++;
            s.append(text("F", 9, width - margin - 30, 24, String.valueOf(count)));
            byte[] body = s.toString().getBytes(PDF_TEXT);
            int stream = pdf.add("<< /Length " + body.length + " >>\nstream\n" + new String(body, PDF_TEXT) + "\nendstream");
            int page = pdf.add("<< /Type /Page /Parent " + pages + " 0 R /MediaBox [0 0 842 595] /Resources << /Font << /F "
                + plain + " 0 R /B " + bold + " 0 R >> >> /Contents " + stream + " 0 R >>");
            kids.append(page).append(" 0 R ");
        } while (at < rows.size());
        pdf.set(root, "<< /Type /Catalog /Pages " + pages + " 0 R >>");
        pdf.set(pages, "<< /Type /Pages /Kids [" + kids + "] /Count " + count + " >>");
        return pdf.write(root);
    }

    private static String cut(String v, int n) { return v.length() <= n ? v : v.substring(0, Math.max(1, n - 1)) + "\u2026"; }

    // ---- HTTP ----

    private static void send(HttpExchange x, int code, String type, byte[] body) throws IOException {
        x.getResponseHeaders().set("Content-Type", type);
        x.sendResponseHeaders(code, body.length);
        try (var out = x.getResponseBody()) { out.write(body); }
    }

    private static Map<String, String> query(HttpExchange x) {
        Map<String, String> q = new HashMap<>();
        String raw = x.getRequestURI().getRawQuery();
        if (raw != null) for (String p : raw.split("&")) {
            String[] kv = p.split("=", 2);
            q.put(kv[0], kv.length > 1 ? URLDecoder.decode(kv[1], StandardCharsets.UTF_8) : "");
        }
        return q;
    }

    static HttpServer start(String host, int port, String token) throws IOException {
        HttpServer server = HttpServer.create(new InetSocketAddress(host, port), 0);
        server.setExecutor(Executors.newFixedThreadPool(4));
        server.createContext("/health", x -> send(x, 200, "text/plain", "ok".getBytes(StandardCharsets.UTF_8)));
        server.createContext("/report", x -> {
            try {
                String given = x.getRequestHeaders().getFirst("X-Internal-Token");
                if (given == null || !MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) {
                    send(x, 403, "text/plain", "forbidden".getBytes(StandardCharsets.UTF_8));
                    return;
                }
                byte[] body = x.getRequestBody().readNBytes(MAX_BODY + 1);
                if (body.length > MAX_BODY) { send(x, 413, "text/plain", "too large".getBytes(StandardCharsets.UTF_8)); return; }
                Map<String, String> q = query(x);
                List<List<String>> rows = parse(new String(body, StandardCharsets.UTF_8));
                if ("pdf".equals(q.get("format"))) send(x, 200, "application/pdf", pdf(q.getOrDefault("title", "DST FINANCE"), q.getOrDefault("subtitle", ""), rows));
                else send(x, 200, "text/csv; charset=utf-8", csv(rows));
            } catch (RuntimeException e) {
                send(x, 400, "text/plain", "bad report".getBytes(StandardCharsets.UTF_8));
            }
        });
        server.start();
        return server;
    }

    public static void main(String[] args) throws IOException {
        if (args.length > 0 && args[0].equals("test")) { test(); return; }
        String token = System.getenv("DST_INTERNAL_TOKEN");
        if (token == null || token.isBlank()) { System.err.println("DST_INTERNAL_TOKEN is not set"); System.exit(1); }
        String host = System.getenv().getOrDefault("DST_HOST", "127.0.0.1");
        start(host, 8082, token);
        System.out.println("reports (Java) on " + host + ":8082");
    }

    private static void test() throws IOException {
        var rows = parse("Name,Amount\n\"Café, \"\"Õnn\"\"\",-12.50\n=SUM(A1),3\n");
        check("quotes, commas and accents are read", rows.get(1).get(0).equals("Café, \"Õnn\""));
        String out = new String(csv(rows), StandardCharsets.UTF_8);
        check("a formula is made harmless", out.contains("'=SUM(A1)"));
        check("a negative amount stays a number", out.contains(",-12.50"));
        for (int i = 0; i < 80; i++) rows.add(List.of("Row " + i, "1.00"));
        String pdf = new String(pdf("DST FINANCE", "Test €", rows), PDF_TEXT);
        check("long reports get more pages", pdf.contains("/Count 4"));
        check("the PDF is complete", pdf.startsWith("%PDF-1.4") && pdf.endsWith("%%EOF\n"));
    }

    private static void check(String what, boolean ok) {
        System.out.println((ok ? "ok   " : "FAIL ") + what);
        if (!ok) System.exit(1);
    }
}
