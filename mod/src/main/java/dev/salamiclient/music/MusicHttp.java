package dev.salamiclient.music;

import dev.salamiclient.util.LimitedBody;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.Locale;

/**
 * Netzzugriff des Musik-Players: nur lesende Abrufe öffentlicher Seiten der Musikdienste, ohne Anmeldung, ohne
 * Cookies und ohne Daten des Spielers. Weiterleitungen werden von Hand verfolgt und nur zu https-Adressen.
 */
public final class MusicHttp implements PlaylistSource.Fetcher {
	/** Manche Dienste liefern die öffentliche Seite nur an etwas, das wie ein Browser aussieht. */
	private static final String USER_AGENT = "Mozilla/5.0 (compatible; SalamiClient-Music)";
	private static final int MAX_REDIRECTS = 5;

	private final HttpClient http = HttpClient.newBuilder()
		.connectTimeout(Duration.ofSeconds(8))
		.followRedirects(HttpClient.Redirect.NEVER)
		.build();

	private HttpRequest request(URI uri) {
		return HttpRequest.newBuilder(uri)
			.timeout(Duration.ofSeconds(15))
			.header("User-Agent", USER_AGENT)
			.header("Accept-Language", "de,en;q=0.8")
			.GET()
			.build();
	}

	private static URI https(String url) throws IOException {
		URI uri = MusicLinks.uri(url);
		if (uri == null || !url.regionMatches(true, 0, "https://", 0, 8)) {
			throw new IOException("keine https-Adresse");
		}
		return uri;
	}

	@Override
	public String get(String url, int maxBytes) throws IOException {
		URI uri = https(url);
		try {
			HttpResponse<String> response = http.send(request(uri), LimitedBody.utf8(maxBytes));
			if (response.statusCode() == 404) {
				throw new PlaylistSource.ImportException("not_found");
			}
			if (response.statusCode() != 200) {
				throw new IOException("HTTP " + response.statusCode());
			}
			return response.body();
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IOException("abgebrochen");
		}
	}

	/**
	 * Folgt den Weiterleitungen eines Kurzlinks (z. B. {@code link.deezer.com/s/…}) und liefert die Adresse, bei
	 * der sie enden. Jeder Schritt muss https sein und bei einem der bekannten Dienste bleiben.
	 */
	public String resolve(String url) throws IOException {
		URI uri = https(url);
		for (int hop = 0; hop < MAX_REDIRECTS; hop++) {
			if (!MusicLinks.knownHost(uri.getHost())) {
				throw new PlaylistSource.ImportException("unknown_link");
			}
			if (MusicLinks.parse(uri.toString()) != null) {
				return uri.toString();
			}
			HttpResponse<Void> response;
			try {
				response = http.send(request(uri), HttpResponse.BodyHandlers.discarding());
			} catch (InterruptedException e) {
				Thread.currentThread().interrupt();
				throw new IOException("abgebrochen");
			}
			String location = response.headers().firstValue("location").orElse(null);
			if (response.statusCode() / 100 != 3 || location == null) {
				throw new PlaylistSource.ImportException("unknown_link");
			}
			URI next = uri.resolve(location);
			if (!"https".equalsIgnoreCase(next.getScheme()) || next.getHost() == null) {
				throw new PlaylistSource.ImportException("unknown_link");
			}
			uri = next;
		}
		throw new PlaylistSource.ImportException("unknown_link");
	}

	/** Lädt eine kleine Datei (Vorschau) ganz in den Speicher; bricht über {@code maxBytes} ab. */
	public byte[] bytes(String url, int maxBytes) throws IOException {
		URI uri = https(url);
		try {
			HttpResponse<InputStream> response = http.send(request(uri), HttpResponse.BodyHandlers.ofInputStream());
			try (InputStream in = response.body()) {
				if (response.statusCode() != 200) {
					throw new IOException("HTTP " + response.statusCode());
				}
				ByteArrayOutputStream out = new ByteArrayOutputStream(512 * 1024);
				byte[] buffer = new byte[16 * 1024];
				int read;
				while ((read = in.read(buffer)) > 0) {
					if (out.size() + read > maxBytes) {
						throw new IOException("Datei größer als " + maxBytes + " Bytes");
					}
					out.write(buffer, 0, read);
				}
				return out.toByteArray();
			}
		} catch (InterruptedException e) {
			Thread.currentThread().interrupt();
			throw new IOException("abgebrochen");
		}
	}

	/** Kurze Beschreibung eines Fehlers fürs Log, ohne Adresse (die enthält bei Vorschauen ein Zugriffs-Token). */
	public static String describe(Throwable error) {
		String text = String.valueOf(error.getMessage());
		return error.getClass().getSimpleName() + ": " + (text.toLowerCase(Locale.ROOT).contains("http") && text.length() > 40 ? "Netzfehler" : text);
	}
}
