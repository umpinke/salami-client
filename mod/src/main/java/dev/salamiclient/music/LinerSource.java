package dev.salamiclient.music;

import org.jetbrains.annotations.Nullable;

import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Liner (tryliner.fun): geteilte Playlists stehen auf einer öffentlichen Seite
 * ({@code link.tryliner.fun/playlist?id=<uuid>}) als einfache Liste. Übernommen werden nur Titel, Interpret
 * und Länge, nie Ton – abgespielt wird in der Liner-App („In App öffnen“), gesteuert über „Läuft auf dem PC“.
 * Die Seite zeigt nur einen Teil sehr langer Playlists; mehr gibt Liner ohne App nicht heraus.
 */
public final class LinerSource implements PlaylistSource {
	private static final Pattern ID = Pattern.compile("(?:^|&)id=([0-9a-fA-F]{8})-?([0-9a-fA-F]{4})-?([0-9a-fA-F]{4})-?([0-9a-fA-F]{4})-?([0-9a-fA-F]{12})(?:&|$)");
	private static final Pattern ROW = Pattern.compile(
		"href=\"liner://track\\?id=([A-Za-z0-9_-]{6,20})\".*?<span class=\"name\">(.*?)</span><span class=\"by\">(.*?)</span>.*?<span class=\"dur\">([0-9:]{1,8})</span>",
		Pattern.DOTALL);
	private static final Pattern TITLE = Pattern.compile("<title>(.*?)</title>", Pattern.DOTALL);
	private static final Pattern TAG = Pattern.compile("<span class=\"e\"[^>]*>.*?</span>|<[^>]+>", Pattern.DOTALL);
	private static final Pattern ENTITY = Pattern.compile("&(#x?[0-9a-fA-F]{1,6}|amp|lt|gt|quot|apos);");
	private static final int MAX_BYTES = 4 * 1024 * 1024;

	@Override
	public String id() {
		return "liner";
	}

	@Override
	public String displayName() {
		return "Liner";
	}

	@Override
	public boolean ownsHost(String host) {
		return MusicLinks.hostIs(host, "tryliner.fun");
	}

	@Override
	public @Nullable Ref match(@Nullable URI uri, String raw) {
		if (uri == null || uri.getHost() == null || uri.getPath() == null || uri.getRawQuery() == null
			|| !ownsHost(uri.getHost().toLowerCase(Locale.ROOT)) || !uri.getPath().matches("^/playlist/?$")) {
			return null;
		}
		Matcher matcher = ID.matcher(uri.getRawQuery());
		if (!matcher.find()) {
			return null;
		}
		// gespeichert ohne Striche (Kennungen sind nur Buchstaben und Ziffern)
		return new Ref(this, "playlist", (matcher.group(1) + matcher.group(2) + matcher.group(3) + matcher.group(4) + matcher.group(5)).toLowerCase(Locale.ROOT));
	}

	@Override
	public Playlist fetch(Ref ref, Fetcher http) throws IOException {
		return parsePage(ref, http.get(link(ref.id()), MAX_BYTES));
	}

	/** Adresse der geteilten Playlist aus der gespeicherten Kennung (32 Hex-Zeichen). */
	static String link(String id) {
		String dashed = id.length() == 32
			? id.substring(0, 8) + "-" + id.substring(8, 12) + "-" + id.substring(12, 16) + "-" + id.substring(16, 20) + "-" + id.substring(20)
			: id;
		return "https://link.tryliner.fun/playlist?id=" + dashed;
	}

	// ------------------------------------------------------------------ reine Logik (Tests)

	/** Liest die Titelliste aus der geteilten Seite; {@code ImportException("liner")}, wenn dort keine steht. */
	static Playlist parsePage(Ref ref, String html) throws ImportException {
		List<Track> tracks = new ArrayList<>();
		Matcher row = ROW.matcher(html);
		while (row.find() && tracks.size() < Playlist.MAX_TRACKS) {
			String title = text(row.group(2));
			if (!title.isBlank()) {
				tracks.add(new Track(row.group(1), title, text(row.group(3)), seconds(row.group(4)), ""));
			}
		}
		if (tracks.isEmpty()) {
			throw new ImportException("liner");
		}
		Matcher title = TITLE.matcher(html);
		String name = title.find() ? text(title.group(1)) : "";
		return new Playlist("liner", ref.id(), "playlist", name.isBlank() ? "Liner" : name, link(ref.id()), false, tracks);
	}

	/** „3:34“ oder „1:02:03“ in Sekunden. */
	static int seconds(String text) {
		int total = 0;
		for (String part : text.split(":")) {
			if (part.isEmpty() || part.length() > 3) {
				return 0;
			}
			total = total * 60 + Integer.parseInt(part);
		}
		return total;
	}

	/** HTML-Schnipsel als Text: Markierungen („E“ für explizit) und Tags raus, Zeichen-Kürzel auflösen. */
	static String text(String html) {
		String plain = TAG.matcher(html).replaceAll("");
		Matcher matcher = ENTITY.matcher(plain);
		StringBuilder out = new StringBuilder();
		while (matcher.find()) {
			String name = matcher.group(1);
			String value = switch (name) {
				case "amp" -> "&";
				case "lt" -> "<";
				case "gt" -> ">";
				case "quot" -> "\"";
				case "apos" -> "'";
				default -> {
					try {
						int code = name.startsWith("#x") || name.startsWith("#X") ? Integer.parseInt(name.substring(2), 16) : Integer.parseInt(name.substring(1));
						yield Character.isValidCodePoint(code) ? new String(Character.toChars(code)) : "";
					} catch (NumberFormatException e) {
						yield "";
					}
				}
			};
			matcher.appendReplacement(out, Matcher.quoteReplacement(value));
		}
		matcher.appendTail(out);
		return out.toString().strip();
	}
}
